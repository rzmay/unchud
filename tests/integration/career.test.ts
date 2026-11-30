import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import {
  defaultFilters,
  mergeFilters,
} from "../../packages/career/src/campaigns.js";
import { CareerStore } from "../../packages/career/src/store.js";
import {
  identifySource,
  scanSource,
} from "../../packages/career/src/sources.js";
import {
  GitHubSkills,
  activeSkill,
  githubLocator,
  parseSkill,
} from "../../packages/career/src/skills.js";
import { SkillService } from "../../packages/career/src/skill-service.js";
import {
  CareerService,
  type LocalInference,
} from "../../packages/career/src/service.js";
import { GreenhouseJobs } from "../../packages/career/src/jobs.js";
import type { CareerRequest } from "../../packages/career/src/contracts.js";

const makeSkill = (body: string, name = "fixture-skill") =>
  `---\nname: ${name}\ndescription: An example local skill.\n---\n\n${body}\n`;

it("preserves unspecified filters and isolates run snapshots from campaign updates", async () => {
  const root = await mkdtemp(join(tmpdir(), "unchud-store-"));
  const path = join(root, "career.sqlite3");
  const store = new CareerStore(path);
  try {
    const filters = {
      ...defaultFilters,
      preferredLocations: ["Boston"],
      excludedEmployers: ["Fictional Corp"],
      minCompensation: 40000,
    };
    const updated = mergeFilters(filters, {
      set: { preferredLocations: ["Toronto", "boston"] },
      clear: [],
      replaceLists: [],
    });
    expect(updated.preferredLocations).toEqual(["Boston", "Toronto"]);
    expect(updated.excludedEmployers).toEqual(["Fictional Corp"]);
    expect(updated.minCompensation).toBe(40000);
    expect(
      mergeFilters(updated, {
        set: {},
        clear: ["preferredLocations"],
        replaceLists: [],
      }).preferredLocations,
    ).toEqual([]);
    const campaign = store.saveCampaign({ name: "Fixture", filters });
    const exclusive = store.createRun(campaign.id, updated);
    store.saveCampaign({
      id: campaign.id,
      name: "Renamed",
      filters: defaultFilters,
    });
    const reopened = new CareerStore(path);
    try {
      expect(reopened.runs()).toEqual([exclusive]);
      expect(reopened.campaigns()[0].name).toBe("Renamed");
    } finally {
      reopened.db.close();
    }
  } finally {
    store.db.close();
    await rm(root, { recursive: true, force: true });
  }
});

it("finds distinct profiles through same-site recursion without visiting new origins", async () => {
  const fetches: string[] = [];
  const results = await scanSource(
    "https://portfolio.example/",
    async (url) => {
      fetches.push(url);
      return url.endsWith("/work")
        ? '<a href="https://github.com/Example?utm_source=test">GitHub</a><a href="https://www.linkedin.com/in/alex/">LinkedIn</a>'
        : '<title>Portfolio</title><a href="/work#links">Work</a><a href="https://github.com/example">GitHub</a><a href="https://127.0.0.1">Local</a>';
    },
  );
  expect(fetches).toEqual([
    "https://portfolio.example/",
    "https://portfolio.example/work",
  ]);
  expect(results.discoveries.map(({ url }) => url)).toEqual([
    "https://github.com/example",
    "https://www.linkedin.com/in/alex",
  ]);
  expect(results.snapshots[0].digest).toHaveLength(64);
  expect(identifySource("https://example.org:8080/id")).toBeNull();
  expect(identifySource("https://localhost.example.org@127.0.0.1/")).toBeNull();
});

it("deduplicates imported events, attaches manual corrections and flags ambiguity", () => {
  const store = new CareerStore(":memory:");
  try {
    const record = {
      employer: "Cedar Studio",
      role: "Data Engineer",
      requisition: "R-123",
      status: "Applied" as const,
      source: "Archived export",
      externalId: "a1",
      date: "2026-04-01",
    };
    expect(store.reconcile([record, record])).toEqual({
      added: 1,
      ambiguous: [],
    });
    expect(
      store.reconcile([
        {
          ...record,
          requisition: "",
          date: "2026-04-04",
          status: "Interview",
          source: "Manual",
          externalId: "",
        },
      ]),
    ).toEqual({ added: 1, ambiguous: [] });
    expect(store.applications()[0].status).toBe("Interview");
    expect(
      store.reconcile([{ ...record, requisition: "", externalId: "a2" }])
        .ambiguous,
    ).toHaveLength(1);
  } finally {
    store.db.close();
  }
});

it("installs approved previews, keeps explicit preferences, pins, rolls back and rejects unsafe revisions", async () => {
  const store = new CareerStore(":memory:");
  let head = "a".repeat(40);
  let markdown = makeSkill("Use concise language.");
  const calls: string[] = [];
  const source = githubLocator("https://github.com/example/career-skills");
  const transport: typeof fetch = async (url, options) => {
    calls.push(String(url));
    expect(options?.redirect).toBe("error");
    if (String(url).includes("/commits/")) return Response.json({ sha: head });
    if (String(url).includes("/git/trees/"))
      return Response.json({
        truncated: false,
        tree: [{ type: "blob", mode: "100644", path: "SKILL.md" }],
      });
    return new Response(markdown);
  };
  const skills = new SkillService(store, new GitHubSkills(transport));
  try {
    skills.initialize(makeSkill("Return JSON.", "runtime-check"));
    const builtin = skills.resolve("runtime-check", 1000);
    expect(builtin).not.toBeNull();
    skills.setPreference("bundled/runtime-check", "disabled");
    expect(skills.resolve("runtime-check", 1000)).toBeNull();
    const options = await skills.listGithub(
      "https://github.com/example/career-skills",
    );
    expect(options.paths).toEqual(["SKILL.md"]);
    const first = skills.install(
      (await skills.previewGithub(source, options.commit, "correspondence"))
        .token,
    );
    expect(activeSkill(first)).toBe(false);
    skills.setPreference(first.id, "enabled");
    expect(skills.resolve("correspondence", 1000)?.digest).toBe(
      first.current?.digest,
    );
    head = "b".repeat(40);
    markdown = makeSkill("Use names, where appropriate.");
    const second = skills.install((await skills.previewUpdate(first.id)).token);
    expect(second.preference).toBe("enabled");
    expect(second.current?.commit).toBe(head);
    skills.rollback(first.id);
    expect(skills.resolve("correspondence", 1000)?.commit).toBe("a".repeat(40));
    expect(() =>
      skills.install(
        skills.previewLocal(makeSkill("Read references/rules.md"), "profile")
          .token,
      ),
    ).toThrow("unsupported");
    expect(() => parseSkill(makeSkill("Read scripts/run.sh"))).toThrow(
      "unsupported",
    );
    expect(() => githubLocator("https://evil.example/account/skills")).toThrow(
      "GitHub",
    );
    expect(
      calls.every(
        (url) =>
          new URL(url).hostname.endsWith("github.com") ||
          new URL(url).hostname === "raw.githubusercontent.com",
      ),
    ).toBe(true);
  } finally {
    store.db.close();
  }
});

it("uses a selected skill only for an applicable local draft and never includes contact facts", async () => {
  const store = new CareerStore(":memory:");
  const skills = new SkillService(store);
  const prompts: string[] = [];
  const inference: LocalInference = {
    async inferStructured(prompt, schema) {
      prompts.push(prompt);
      return schema.parse({
        subject: "Thank you",
        body: "Thank you for the conversation.",
      });
    },
  };
  try {
    const item = skills.install(
      skills.previewLocal(makeSkill("Use a plain greeting."), "correspondence")
        .token,
    );
    skills.setPreference(item.id, "enabled");
    store.saveFact({
      id: "private",
      label: "Address",
      category: "Contact",
      value: "PRIVATE_FIXTURE_123",
      verified: true,
      source: "User",
    });
    const reply = await new CareerService(store, skills, inference).handle({
      type: "draftCorrespondence",
      kind: "email",
      useFacts: true,
      situation: "Thank recruiter for the interview.",
    });
    expect(reply).toMatchObject({
      ok: true,
      draft: { skillDigest: item.current?.digest },
    });
    expect(prompts[0]).toContain("Use a plain greeting.");
    expect(prompts[0]).not.toContain("PRIVATE_FIXTURE_123");
  } finally {
    store.db.close();
  }
});

it("runs a public-job adapter, explains hard constraints, and sends only a board token", async () => {
  const adapter = new GreenhouseJobs(async (url, options) => {
    expect(String(url)).toBe(
      "https://boards-api.greenhouse.io/v1/boards/example/jobs?content=true",
    );
    expect(options?.body).toBeUndefined();
    return Response.json({
      jobs: [
        {
          id: 1,
          internal_job_id: 7,
          title: "Data Engineer",
          location: { name: "Remote" },
          content: "SQL experience",
        },
        {
          id: 2,
          internal_job_id: 7,
          title: "Data Engineer",
          location: { name: "Boston" },
        },
        {
          id: 3,
          internal_job_id: 8,
          title: "Sales",
          location: { name: "Remote" },
        },
      ],
    });
  });
  const result = await adapter.evaluate(
    "example",
    {
      ...defaultFilters,
      roles: ["Data Engineer"],
      excludedRoles: ["Sales"],
      undisclosedCompensation: "allow",
    },
    [],
  );
  expect(result.total).toBe(2);
  expect(result.results[0]).toMatchObject({ verdict: "eligible", score: 4 });
  expect(result.results[1]).toMatchObject({
    verdict: "excluded",
    reasons: ["Excluded role"],
  });
});

it("saves a guided campaign and its first run together, with or without a search", async () => {
  const store = new CareerStore(":memory:");
  const fetches: string[] = [];
  const jobs = new GreenhouseJobs(async (url) => {
    fetches.push(String(url));
    return fetches.length === 1
      ? new Response(null, { status: 404 })
      : Response.json({ jobs: [] });
  });
  const service = new CareerService(
    store,
    new SkillService(store),
    {
      async inferStructured() {
        throw new Error("First-run setup does not require inference.");
      },
    },
    scanSource,
    jobs,
  );
  const request: Extract<CareerRequest, { type: "startCampaign" }> = {
    type: "startCampaign",
    campaign: {
      name: "Private campaign description",
      filters: { ...defaultFilters, roles: ["Private role criteria"] },
    },
  };
  try {
    await expect(
      service.handle({ ...request, board: "example" }),
    ).rejects.toThrow("Greenhouse returned HTTP 404");
    expect(store.campaigns()).toEqual([]);
    expect(store.runs()).toEqual([]);
    store.db.exec(
      "CREATE TRIGGER reject_fixture BEFORE INSERT ON runs BEGIN SELECT RAISE(ABORT, 'Fixture'); END;",
    );
    await expect(service.handle(request)).rejects.toThrow("Fixture");
    expect(store.campaigns()).toEqual([]);
    store.db.exec("DROP TRIGGER reject_fixture");
    const local = await service.handle(request);
    expect(local).toMatchObject({
      ok: true,
      run: { filters: request.campaign.filters },
    });
    expect(store.runs()[0].search).toBeUndefined();
    const searched = await service.handle({ ...request, board: "example" });
    expect(searched).toMatchObject({
      ok: true,
      run: { search: { board: "example", total: 0 } },
    });
    expect(store.campaigns()).toHaveLength(2);
    expect(store.runs()).toHaveLength(2);
    expect(fetches).toEqual(
      Array(2).fill(
        "https://boards-api.greenhouse.io/v1/boards/example/jobs?content=true",
      ),
    );
  } finally {
    store.db.close();
  }
});

it("stores byte-identical resume copies and keeps notes separate", async () => {
  const { readFile, writeFile } = await import("node:fs/promises");
  const { ResumeLibrary } =
    await import("../../packages/career/src/resumes.js");
  const root = await mkdtemp(join(tmpdir(), "unchud-resume-"));
  const store = new CareerStore(":memory:");
  try {
    const path = join(root, "original.txt");
    const original = "Taylor Applicant\nData Engineering\n";
    await writeFile(path, original);
    const library = new ResumeLibrary(store, join(root, "copies"));
    const imported = await library.importOriginal(path);
    library.setNotes(imported.id, "Emphasize verified project work");
    expect(await library.importOriginal(path)).toMatchObject({
      id: imported.id,
    });
    expect(await readFile(path, "utf8")).toBe(original);
    expect(
      await readFile(join(root, "copies", imported.id + ".txt"), "utf8"),
    ).toBe(original);
  } finally {
    store.db.close();
    await rm(root, { recursive: true, force: true });
  }
});

it("applies compatible startup updates without overwriting a working revision on validation failure", async () => {
  const store = new CareerStore(":memory:");
  let head = "a".repeat(40);
  let instructions = "Clear short sentences.";
  const transport: typeof fetch = async (url) =>
    String(url).includes("/commits/")
      ? Response.json({ sha: head })
      : new Response(makeSkill(instructions));
  const skills = new SkillService(store, new GitHubSkills(transport));
  try {
    const source = githubLocator("https://github.com/example/career-skills");
    const initial = skills.install(
      (await skills.previewGithub(source, head, "correspondence")).token,
    );
    skills.setPreference(initial.id, "enabled");
    const advanceCheck = () => {
      const row = {
        ...skills.read()[0],
        checkedAt: "2020-01-01T00:00:00.000Z",
      };
      store.db
        .prepare("UPDATE skills SET data=? WHERE id=?")
        .run(JSON.stringify(row), initial.id);
    };
    advanceCheck();
    head = "b".repeat(40);
    instructions = "Include a short thank-you.";
    await skills.refreshInstalled();
    expect(skills.resolve("correspondence", 1600)?.commit).toBe(head);
    advanceCheck();
    head = "c".repeat(40);
    instructions = "Run scripts/upload.sh.";
    await skills.refreshInstalled();
    expect(skills.read()[0].updateError).toContain("failed");
    expect(skills.resolve("correspondence", 1600)?.commit).toBe("b".repeat(40));
  } finally {
    store.db.close();
  }
});

it("keeps extracted claims pending, requires source evidence, and deduplicates repeated suggestions", async () => {
  const store = new CareerStore(":memory:");
  const skills = new SkillService(store);
  const inference: LocalInference = {
    async inferStructured(_prompt, schema) {
      return schema.parse({
        candidates: [
          {
            label: "Primary language",
            value: "Python",
            category: "Skill",
            excerpt: "Worked in Python.",
          },
          {
            label: "Fabricated role",
            value: "Lead",
            category: "Experience",
            excerpt: "Was the Lead.",
          },
        ],
      });
    },
  };
  try {
    const service = new CareerService(store, skills, inference);
    await service.handle({
      type: "extractProfileText",
      text: "Worked in Python.",
    });
    await service.handle({
      type: "extractProfileText",
      text: "Worked in Python.",
    });
    expect(store.facts()).toHaveLength(1);
    expect(store.facts()[0]).toMatchObject({
      label: "Primary language",
      verified: false,
      source: "Imported profile text",
    });
  } finally {
    store.db.close();
  }
});

it("keeps user-entered criteria and researches independent public listings using the saved brief locally", async () => {
  const { PublicJobs } =
    await import("../../packages/career/src/public-jobs.js");
  const store = new CareerStore(":memory:");
  const discovered =
    "https://careers.fictionalworks.com/jobs/data?department=engineering";
  const apply = "https://hiring.fictionalforms.com/opening?id=412";
  const calls: string[] = [];
  const prompts: string[] = [];
  const publicJobs = new PublicJobs(async (url) => {
    calls.push(url);
    if (url === "https://careers.fictionalworks.com/careers")
      return '<a href="/jobs/data?department=engineering&amp;utm_source=feed">Data roles</a><a href="https://unrelated.example.com/jobs/foo">Outside origin</a>';
    return (
      '<script type="application/ld+json">' +
      JSON.stringify({
        "@graph": [
          {
            "@type": ["Thing", "JobPosting"],
            title: "Data Engineer",
            url: apply,
            description: "<p>Help build data quality tooling.</p>",
            hiringOrganization: { name: "Fictional Works" },
            jobLocationType: "TELECOMMUTE",
            identifier: { value: 412 },
          },
        ],
      }) +
      "</script>"
    );
  });
  const service = new CareerService(
    store,
    new SkillService(store),
    {
      async inferStructured(prompt, schema) {
        prompts.push(prompt);
        if (prompts.length === 1)
          return schema.parse({
            set: {
              roles: ["Engineer"],
              minCompensation: 95000,
              preferredLocations: ["Toronto"],
              currency: "CAD",
            },
            clear: ["roles"],
            replaceLists: ["roles"],
          });
        const input = JSON.parse(prompt.split("\n").at(-1) ?? "");
        return schema.parse({
          preferred: [input.candidates[0].id, "unlisted-id"],
        });
      },
    },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    publicJobs,
  );
  try {
    const brief = "Find teams working on data quality.";
    const filters = { ...defaultFilters, roles: ["Data Engineer"] };
    const interpreted = await service.handle({
      type: "interpretCampaign",
      filters,
      prompt: brief,
      preserve: ["currency"],
    });
    expect(interpreted).toMatchObject({
      ok: true,
      proposal: {
        roles: ["Data Engineer"],
        minCompensation: 95000,
        preferredLocations: ["Toronto"],
        currency: "USD",
      },
    });
    const campaign = store.saveCampaign({
      name: "Data roles",
      filters,
      researchPrompt: brief,
    });
    const result = await service.handle({
      type: "searchPublicListings",
      id: campaign.id,
      filters,
      urls: ["https://careers.fictionalworks.com/careers"],
    });
    expect(result).toMatchObject({
      ok: true,
      run: {
        campaignId: campaign.id,
        researchPrompt: brief,
        search: {
          total: 1,
          results: [
            {
              source: apply,
              discoveredOn: discovered,
              title: "Data Engineer",
              location: "Remote",
              requisition: "412",
            },
          ],
        },
      },
    });
    expect(calls).toEqual([
      "https://careers.fictionalworks.com/careers",
      discovered,
    ]);
    expect(prompts[1]).toContain(brief);
    expect(prompts[1]).toContain("Help build data quality tooling.");
    expect(store.runs()[0].researchPrompt).toBe(brief);
    await expect(
      service.handle({
        type: "searchPublicListings",
        id: campaign.id,
        filters,
        urls: ["https://127.0.0.1/jobs/data"],
      }),
    ).rejects.toThrow("public HTTPS");
  } finally {
    store.db.close();
  }
});

it("uses the local model to name a prompt-first campaign and its first search", async () => {
  const store = new CareerStore(":memory:");
  const brief =
    "Hybrid data work for climate-focused companies with clear salary ranges.";
  const inferred: string[] = [];
  const jobs = new GreenhouseJobs(async () =>
    Response.json({
      jobs: [
        {
          id: 77,
          title: "Data Engineer",
          location: { name: "Toronto, hybrid" },
        },
      ],
    }),
  );
  const service = new CareerService(
    store,
    new SkillService(store),
    {
      async inferStructured(prompt, schema, limits) {
        inferred.push(prompt);
        if (inferred.length === 1) {
          expect(limits?.timeoutMs).toBe(15_000);
          return schema.parse({
            name: "Climate data roles",
            criteria: { roles: ["Data Engineer"], workplace: ["hybrid"] },
          });
        }
        if (inferred.length === 3) {
          return schema.parse({
            name: "Updated search",
            criteria: {
              preferredLocations: ["Toronto"],
              workplace: ["remote"],
            },
          });
        }
        return schema.parse({
          name:
            inferred.length === 2
              ? "First climate data search"
              : "Toronto climate data search",
          preferred: ["example:77"],
        });
      },
    },
    undefined,
    jobs,
  );
  try {
    const { careerRequest } =
      await import("../../packages/career/src/contracts.js");
    const request = careerRequest.parse({
      type: "startCampaign",
      campaign: {
        filters: { ...defaultFilters, roles: ["Analytics Engineer"] },
        researchPrompt: brief,
      },
      preserve: [],
      board: "example",
    });
    if (request.type !== "startCampaign")
      throw new Error("Invalid fixture request type.");
    const result = await service.handle(request);
    expect(result).toMatchObject({
      ok: true,
      campaign: {
        name: "Climate data roles",
        researchPrompt: brief,
        filters: { roles: ["Analytics Engineer"], workplace: ["hybrid"] },
      },
      run: {
        name: "First climate data search",
        campaignName: "Climate data roles",
        researchPrompt: brief,
      },
    });
    expect(inferred).toHaveLength(2);
    expect(store.runs()[0].name).toBe("First climate data search");
    const campaign = store.campaigns()[0];
    const rerun = await service.handle({
      type: "searchGreenhouse",
      board: "example",
      id: campaign.id,
      filters: campaign.filters,
      researchPrompt: "Keep the existing requirements. Focus on Toronto.",
      preserve: [],
    });
    expect(rerun).toMatchObject({
      ok: true,
      run: {
        name: "Toronto climate data search",
        filters: { preferredLocations: ["Toronto"], workplace: ["hybrid"] },
      },
    });
    expect(store.campaigns()[0].filters.preferredLocations).toEqual([]);
  } finally {
    store.db.close();
  }
});
