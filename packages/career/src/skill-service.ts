import { z } from "zod";
import type { CareerStore } from "./store.js";
import {
  GitHubSkills,
  githubLocator,
  githubSource,
  parseSkill,
  recommendSkills,
  resolveSkill,
  type CatalogEntry,
  type Skill,
  type Stage,
} from "./skills.js";

export const skillPreview = z.strictObject({
  token: z.uuid(),
  stage: z.string(),
  name: z.string(),
  description: z.string(),
  instructions: z.string(),
  commit: z.string().nullable(),
  digest: z.string(),
});
type Candidate = Omit<NonNullable<Skill["current"]>, "installedAt"> & {
  installedAt: string;
};
type Preview = z.infer<typeof skillPreview>;
const day = 24 * 60 * 60 * 1000;
export const catalog: CatalogEntry[] = [
  {
    name: "runtime-check",
    description:
      "Check that the embedded agent can return a structured local response.",
    publisher: "Unchud",
    source: null,
    stage: "runtime-check",
    baseline: true,
    keywords: [],
    license: "Bundled with Unchud",
  },
  {
    name: "rendercv",
    description:
      "Official documentation for RenderCV templates and structured resume generation.",
    publisher: "RenderCV",
    stage: "resume",
    baseline: false,
    keywords: ["resume", "engineering", "research"],
    license: "Upstream",
    source: {
      owner: "rendercv",
      repository: "rendercv-skill",
      ref: "fc14e727b2d4a36c612ef0989726bd18411218d7",
      path: "skills/rendercv/SKILL.md",
    },
  },
  {
    name: "cover-letter-writer",
    description:
      "Draft evidence-based cover letters using supplied achievements and role information.",
    publisher: "JayRHa",
    stage: "cover-letter",
    baseline: false,
    keywords: ["cover letter", "career change", "motivation letter"],
    license: "MIT",
    source: {
      owner: "JayRHa",
      repository: "agent-skills",
      ref: null,
      path: "cover-letter-writer/SKILL.md",
    },
  },
];

export class SkillService {
  readonly #previews = new Map<
    string,
    {
      candidate: Candidate;
      stage: Stage;
      source: Skill["source"];
      expires: number;
    }
  >();
  constructor(
    readonly store: CareerStore,
    readonly github = new GitHubSkills(),
  ) {}

  initialize(bundledSkill: string) {
    const builtin = parseSkill(bundledSkill);
    this.store.transaction(() => {
      for (const entry of catalog) {
        const id = entry.source
          ? `${entry.source.owner}/${entry.source.repository}/${entry.source.path}`
          : `bundled/${entry.name}`;
        if (this.read().some((skill) => skill.id === id)) continue;
        this.write({
          ...entry,
          id,
          preference: "default",
          pinned: false,
          current: entry.source ? null : builtin,
          previous: null,
          checkedAt: null,
          available: null,
        });
      }
    });
  }

  read(): Skill[] {
    return this.store.db
      .prepare("SELECT data FROM skills ORDER BY rowid")
      .all()
      .map(({ data }) => JSON.parse(String(data)) as Skill);
  }

  private write(skill: Skill) {
    this.store.db
      .prepare(
        "INSERT INTO skills VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
      )
      .run(skill.id, JSON.stringify(skill));
    return skill;
  }

  private one(id: string) {
    const row = this.store.db
      .prepare("SELECT data FROM skills WHERE id=?")
      .get(id);
    if (!row) throw new Error("That skill is no longer registered.");
    return JSON.parse(String(row.data)) as Skill;
  }

  async listGithub(url: string) {
    const source = githubLocator(url);
    const commit = await this.github.resolve(source);
    const paths = await this.github.list(source, commit);
    return { source, commit, paths };
  }

  async previewGithub(source: Skill["source"], commit: string, stage: Stage) {
    const verified = githubSource.parse(source);
    return this.preview(
      await this.github.download(verified, commit),
      stage,
      verified,
    );
  }

  previewLocal(markdown: string, stage: Stage) {
    return this.preview(parseSkill(markdown), stage, null);
  }

  private preview(
    candidate: Candidate,
    stage: Stage,
    source: Skill["source"],
  ): Preview {
    const token = crypto.randomUUID();
    for (const [key, preview] of this.#previews)
      if (preview.expires < Date.now()) this.#previews.delete(key);
    if (this.#previews.size >= 24)
      this.#previews.delete(this.#previews.keys().next().value!);
    this.#previews.set(token, {
      candidate,
      stage,
      source,
      expires: Date.now() + 300_000,
    });
    return {
      token,
      stage,
      name: candidate.name,
      description: candidate.description,
      instructions: candidate.instructions,
      commit: candidate.commit,
      digest: candidate.digest,
    };
  }

  install(token: string) {
    const preview = this.#previews.get(token);
    if (!preview || preview.expires < Date.now())
      throw new Error("The skill preview expired. Review the source again.");
    this.#previews.delete(token);
    const { candidate, stage, source } = preview;
    const id = source
      ? `${source.owner}/${source.repository}/${source.path}`
      : `local/${candidate.name}`;
    const prior = this.read().find((skill) => skill.id === id);
    if (prior?.current?.digest === candidate.digest) return prior;
    if (prior?.pinned && prior.current)
      throw new Error(
        "Unpin this skill before replacing its installed revision.",
      );
    if (prior?.current && prior.name !== candidate.name)
      throw new Error("The new revision changed the skill identity.");
    return this.write({
      id,
      name: candidate.name,
      description: candidate.description,
      stage: prior?.stage ?? stage,
      source,
      publisher: source?.owner ?? "Local file",
      preference: prior?.preference ?? "disabled",
      pinned: prior?.pinned ?? false,
      autoUpdate: prior?.autoUpdate,
      baseline: prior?.baseline ?? false,
      keywords: prior?.keywords ?? [],
      current: candidate,
      previous: prior?.current ?? null,
      checkedAt: source ? new Date().toISOString() : null,
      available: candidate.commit,
    });
  }

  setPreference(id: string, preference: Skill["preference"]) {
    return this.write({ ...this.one(id), preference });
  }
  pin(id: string, pinned: boolean) {
    return this.write({ ...this.one(id), pinned });
  }

  remove(id: string) {
    const skill = this.one(id);
    if (id.startsWith("bundled/"))
      throw new Error("Disable the bundled runtime skill to stop loading it.");
    return this.write({
      ...skill,
      preference: "disabled",
      current: null,
      previous: null,
    });
  }

  rollback(id: string) {
    const skill = this.one(id);
    if (!skill.previous)
      throw new Error("No previous working revision is stored.");
    return this.write({
      ...skill,
      current: skill.previous,
      previous: skill.current,
      pinned: true,
    });
  }

  async check(id: string, automatic = false) {
    const before = this.one(id);
    if (
      !before.source ||
      (automatic &&
        (!before.current ||
          before.pinned ||
          (before.checkedAt &&
            Date.now() - Date.parse(before.checkedAt) < day)))
    )
      return before;
    const revision = await this.github.resolve(before.source);
    const current = this.one(id);
    if (current.current?.digest !== before.current?.digest) return current;
    return this.write({
      ...current,
      checkedAt: new Date().toISOString(),
      available: revision,
      updateError: undefined,
    });
  }

  async previewUpdate(id: string) {
    const skill = await this.check(id);
    if (!skill.source || !skill.available)
      throw new Error("This skill has no GitHub update source.");
    return this.previewGithub(skill.source, skill.available, skill.stage);
  }

  getAutomaticUpdates() {
    return (
      this.store.db
        .prepare("SELECT value FROM settings WHERE key=?")
        .get("skillAutoUpdate")?.value !== "off"
    );
  }

  setAutomaticUpdates(on: boolean) {
    this.store.db
      .prepare(
        "INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      )
      .run("skillAutoUpdate", on ? "on" : "off");
  }

  setSkillAutomaticUpdate(id: string, autoUpdate: boolean) {
    this.write({ ...this.one(id), autoUpdate });
  }

  async refreshInstalled() {
    const installed = this.read()
      .filter((skill) => skill.current && skill.source && !skill.pinned)
      .slice(0, 8);
    await Promise.allSettled(
      installed.map(async (before) => {
        if (before.checkedAt && Date.now() - Date.parse(before.checkedAt) < day)
          return;
        try {
          const checked = await this.check(before.id, true);
          if (
            !this.getAutomaticUpdates() ||
            checked.autoUpdate === false ||
            checked.pinned ||
            !checked.source ||
            !checked.current ||
            !checked.available ||
            checked.available === checked.current.commit
          )
            return;
          const revision = await this.github.download(
            checked.source,
            checked.available,
          );
          const current = this.one(checked.id);
          if (
            !this.getAutomaticUpdates() ||
            current.autoUpdate === false ||
            current.pinned ||
            current.current?.digest !== checked.current.digest
          )
            return;
          if (revision.name !== current.name)
            throw new Error("The revision changed skill identity.");
          this.write({
            ...current,
            current: revision,
            previous: current.current,
            description: revision.description,
            updateError: undefined,
          });
        } catch {
          const current = this.one(before.id);
          if (current.current?.digest !== before.current?.digest) return;
          this.write({
            ...current,
            checkedAt: new Date().toISOString(),
            updateError:
              "The upstream check or review failed. The installed version is still available.",
          });
        }
      }),
    );
  }

  recommendations() {
    const profile = this.store
      .facts()
      .filter(({ verified, category }) => verified && category !== "Contact")
      .flatMap(({ value, label }) => [value, label]);
    const campaign = this.store
      .campaigns()
      .flatMap(({ filters }) => [
        ...filters.roles,
        ...filters.industries,
        ...filters.preferredQualifications,
      ]);
    return recommendSkills(this.read(), [...profile, ...campaign]);
  }

  resolve(stage: Stage, budget: number) {
    return resolveSkill(this.read(), stage, budget);
  }
}
