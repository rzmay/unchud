import { createHash } from "node:crypto";
import { z } from "zod";
import { parse } from "yaml";

export const stages = [
  "runtime-check",
  "profile",
  "job-evaluation",
  "resume",
  "correspondence",
  "cover-letter",
  "interview",
] as const;
export const stage = z.enum(stages);
export type Stage = z.infer<typeof stage>;
export const skillId = z
  .string()
  .max(64)
  .regex(/^[a-z\d]+(?:-[a-z\d]+)*$/);
export const frontmatter = z.strictObject({
  name: skillId,
  description: z.string().trim().min(1).max(1024),
  license: z.string().trim().max(160).optional(),
});
export const skillRevision = z.strictObject({
  name: skillId,
  description: z.string().max(1024),
  license: z.string().max(160).optional(),
  instructions: z.string().min(1).max(32_000),
  digest: z.string().regex(/^[a-f\d]{64}$/),
  commit: z
    .string()
    .regex(/^[a-f\d]{40}$/)
    .nullable(),
  installedAt: z.iso.datetime(),
});
export const githubSource = z.strictObject({
  owner: z.string().regex(/^[\w-]{1,100}$/),
  repository: z.string().regex(/^[\w.-]{1,100}$/),
  ref: z
    .string()
    .regex(/^[\w.-]{1,150}$/)
    .nullable(),
  path: z
    .string()
    .regex(/^(?:[\w.-]+\/)*SKILL\.md$/)
    .max(300)
    .refine(
      (input) =>
        !input.split("/").some((part) => part === "." || part === ".."),
    ),
});
export type GitHubSource = z.infer<typeof githubSource>;

export type CatalogEntry = {
  name: string;
  description: string;
  publisher: string;
  source: GitHubSource | null;
  stage: Stage;
  baseline: boolean;
  keywords: string[];
  license: string;
};
export type Skill = {
  id: string;
  name: string;
  stage: Stage;
  description: string;
  publisher: string;
  source: GitHubSource | null;
  preference: "default" | "enabled" | "disabled";
  baseline: boolean;
  keywords: string[];
  pinned: boolean;
  current: z.infer<typeof skillRevision> | null;
  previous: z.infer<typeof skillRevision> | null;
  checkedAt: string | null;
  available: string | null;
  autoUpdate?: boolean;
  updateError?: string;
};

function companionPaths(markdown: string) {
  return [
    ...new Set(
      [
        ...markdown.matchAll(/\b(?:examples|references)\/[a-z\d_-]+\.md\b/gi),
      ].map(([path]) => path),
    ),
  ];
}

export function parseSkill(
  markdown: string,
  commit: string | null = null,
  companions: Record<string, string> = {},
) {
  if (
    Buffer.byteLength(markdown, "utf8") > 32_000 ||
    markdown.includes("\u0000")
  )
    throw new Error("Choose a SKILL.md file smaller than 32 KB.");
  const normalized = markdown.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const match = normalized.match(/^---\n([\s\S]{1,2500}?)\n---\n([\s\S]+)$/);
  if (!match)
    throw new Error(
      "SKILL.md needs standard YAML frontmatter and an instruction body.",
    );
  const raw = parse(match[1], { maxAliasCount: 0 });
  const meta = frontmatter.safeParse(raw);
  if (!meta.success)
    throw new Error(
      "Skill metadata must contain a valid name and description. Skills requesting tools, hooks, or dependencies require separate review.",
    );
  const body = match[2].trim();
  const audited = body.replace(/^# yaml-language-server: \$schema=.+$/gm, "");
  if (
    !body ||
    /\b(?:scripts|assets|templates)\/[\w./-]+|\b(?:\.\.\/)+[\w]/i.test(
      audited,
    ) ||
    companionPaths(body).some((path) => !Object.hasOwn(companions, path))
  )
    throw new Error(
      "This skill references unsupported files or executable components.",
    );
  const instructions = [
    body,
    ...Object.entries(companions).map(([path, text]) => `### ${path}\n${text}`),
  ].join("\n\n");
  return skillRevision.parse({
    ...meta.data,
    instructions,
    digest: createHash("sha256")
      .update(normalized + JSON.stringify(companions))
      .digest("hex"),
    commit,
    installedAt: new Date().toISOString(),
  });
}

export function githubLocator(input: string) {
  try {
    const url = new URL(input);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.search ||
      url.hash
    )
      throw new Error();
    const [owner, repository, marker, ref, ...parts] = url.pathname
      .split("/")
      .filter(Boolean);
    if (url.hostname === "raw.githubusercontent.com" && marker && ref)
      return githubSource.parse({
        owner,
        repository,
        ref: marker,
        path: [ref, ...parts].join("/"),
      });
    if (url.hostname !== "github.com") throw new Error();
    if (!marker)
      return githubSource.parse({
        owner,
        repository: repository.replace(/\.git$/, ""),
        ref: null,
        path: "SKILL.md",
      });
    if (!ref || (marker !== "tree" && marker !== "blob")) throw new Error();
    const path = parts.join("/");
    return githubSource.parse({
      owner,
      repository,
      ref,
      path: path.endsWith("SKILL.md")
        ? path
        : [path, "SKILL.md"].filter(Boolean).join("/"),
    });
  } catch {
    throw new Error(
      "Use a GitHub repository, skill folder, or GitHub SKILL.md URL.",
    );
  }
}

export class GitHubSkills {
  constructor(private readonly fetcher: typeof fetch = fetch) {}

  private async response(url: string, accept: string) {
    const signal = AbortSignal.timeout(12_000);
    const response = await this.fetcher(url, {
      redirect: "error",
      signal,
      headers: { Accept: accept },
    });
    if (!response.ok || !response.body)
      throw new Error(
        `GitHub returned HTTP ${response.status} for this skill source.`,
      );
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.length;
        if (bytes > 450_000)
          throw new Error("The GitHub response exceeded the size limit.");
        chunks.push(chunk.value);
      }
      return new TextDecoder("utf-8", { fatal: true }).decode(
        Buffer.concat(chunks),
      );
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }

  private api(source: GitHubSource, path: string) {
    return this.response(
      `https://api.github.com/repos/${source.owner}/${source.repository}/${path}`,
      "application/vnd.github+json",
    );
  }

  async resolve(source: GitHubSource) {
    const ref = source.ref ?? "HEAD";
    const response = await this.api(source, `commits/${ref}`);
    return z
      .object({ sha: z.string().regex(/^[a-f\d]{40}$/) })
      .parse(JSON.parse(response)).sha;
  }

  async list(source: GitHubSource, commit: string) {
    if (source.path !== "SKILL.md") return [source.path];
    const parsed = z
      .object({
        truncated: z.boolean(),
        tree: z.array(
          z.object({ path: z.string(), type: z.string(), mode: z.string() }),
        ),
      })
      .parse(
        JSON.parse(await this.api(source, `git/trees/${commit}?recursive=1`)),
      );
    if (parsed.truncated)
      throw new Error(
        "This repository is too large to scan. Use a skill folder URL.",
      );
    return parsed.tree
      .filter(
        ({ path, type, mode }) =>
          type === "blob" &&
          mode === "100644" &&
          githubSource.safeParse({ ...source, path }).success &&
          !path.split("/").some((part) => part.startsWith(".")),
      )
      .slice(0, 30)
      .map(({ path }) => path);
  }

  async download(source: GitHubSource, commit: string) {
    const verified = githubSource.parse(source);
    if (!/^[a-f\d]{40}$/.test(commit))
      throw new Error("A resolved GitHub revision is required.");
    const prefix = `https://raw.githubusercontent.com/${verified.owner}/${verified.repository}/${commit}/`;
    const path = verified.path.split("/").map(encodeURIComponent).join("/");
    const markdown = await this.response(prefix + path, "text/plain");
    const dependencies = companionPaths(markdown);
    if (dependencies.length > 4)
      throw new Error("This skill references too many companion documents.");
    const directory = path.slice(0, path.lastIndexOf("/") + 1);
    const files = await Promise.all(
      dependencies.map(async (name) => {
        const value = await this.response(
          prefix + directory + name,
          "text/plain",
        );
        if (Buffer.byteLength(value) > 6_000 || value.includes("\u0000"))
          throw new Error("A companion document exceeds its size limit.");
        return [name, value] as const;
      }),
    );
    return parseSkill(markdown, commit, Object.fromEntries(files));
  }
}

export function recommendSkills(skills: Skill[], profileTokens: string[]) {
  const profile =
    profileTokens
      .join(" ")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  return skills.flatMap((skill) => {
    const matched = skill.keywords.filter((keyword) =>
      profile.join(" ").includes(keyword.toLowerCase()),
    );
    if (!skill.baseline && !matched.length) return [];
    return [
      {
        id: skill.id,
        reason: skill.baseline
          ? "Default runtime capability"
          : `Matches your profile or campaigns · ${matched.join(", ")}`,
      },
    ];
  });
}

export function activeSkill(skill: Skill) {
  return (
    !!skill.current &&
    (skill.preference === "enabled" ||
      (skill.preference === "default" && skill.baseline))
  );
}

export function resolveSkill(
  skills: Skill[],
  task: Stage,
  contextBudget: number,
) {
  return (
    skills
      .filter(
        (skill) =>
          skill.stage === task &&
          activeSkill(skill) &&
          (skill.current?.instructions.length ?? Infinity) <= contextBudget,
      )
      .sort(
        (a, b) =>
          Number(b.preference === "enabled") -
            Number(a.preference === "enabled") || a.id.localeCompare(b.id),
      )[0]?.current ?? null
  );
}
