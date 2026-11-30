import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { expect, it, vi } from "vitest";
import { CareerStore } from "../../packages/career/src/store.js";
import {
  emptyPortfolio,
  masterMarkdown,
  styleSample,
} from "../../packages/career/src/portfolio.js";
import {
  ResumePipeline,
  type ResumeRequest,
} from "../../packages/career/src/resume-render.js";
import {
  CareerService,
  type LocalInference,
} from "../../packages/career/src/service.js";
import { SkillService } from "../../packages/career/src/skill-service.js";
import {
  GoogleIntegration,
  type GoogleVault,
} from "../../packages/career/src/integrations/google.js";

const portfolio = {
  ...emptyPortfolio,
  name: "Particle Preview",
  summary: "Built a deterministic graphics preview",
  skills: ["TypeScript"],
};

it("preserves portfolio input provenance and generates the master record from current verified data", () => {
  const store = new CareerStore(":memory:");
  try {
    const saved = store.savePortfolio(
      portfolio,
      "Initial notes",
      undefined,
      "Reviewed imported notes",
    );
    store.savePortfolio(
      { ...portfolio, summary: "Latest reviewed description" },
      "Replacement note",
      saved.id,
    );
    store.saveFact({
      id: crypto.randomUUID(),
      label: "Primary language",
      value: "TypeScript",
      category: "Skill",
      verified: true,
      source: "User",
    });
    store.saveFact({
      id: crypto.randomUUID(),
      label: "Unverified field",
      value: "Remove from export",
      category: "Other",
      verified: false,
      source: "Pending review",
    });
    const result = masterMarkdown(store.facts(), store.portfolio());
    expect(result).toContain("Latest reviewed description");
    expect(result).toContain("Initial notes");
    expect(result).toContain("Reviewed imported notes");
    expect(result).not.toContain("Remove from export");
  } finally {
    store.db.close();
  }
});

it("learns reusable traits locally from sanitized emails and posts, then shares only saved traits with profile drafting", async () => {
  const store = new CareerStore(":memory:");
  const promptLog: string[] = [];
  const inference: LocalInference = {
    async inferStructured(prompt, schema) {
      promptLog.push(prompt);
      return schema.parse(
        promptLog.length === 1
          ? {
              tone: "Reflective",
              rhythm: "Short sentences",
              vocabulary: "Plain",
              structure: "Lead with result",
              avoid: "Hype",
            }
          : {
              headline: "Software engineer",
              shortBio: "I build graphics tools.",
              bio: "I build graphics tools.",
            },
      );
    },
  };
  try {
    store.savePortfolio(portfolio, "");
    const service = new CareerService(
      store,
      new SkillService(store),
      inference,
    );
    const result = await service.handle({
      type: "learnWriting",
      posts: ["I built the first preview and shared it with the team."],
      sentSample:
        "Thanks for the helpful feedback. Email me at person@example.com.\n> Private reply",
      useSent: false,
    });
    if (!result.ok || !result.writingPreview)
      throw new Error("Expected a preview of learned traits.");
    const { updatedAt, emailCount, postCount, ...style } =
      result.writingPreview;
    expect(updatedAt).toBeTruthy();
    expect({ emailCount, postCount }).toEqual({ emailCount: 1, postCount: 1 });
    expect(
      styleSample(
        "Example conversation.\nOn Monday afternoon Sam wrote:\nPrior reply.",
      ),
    ).toBe("Example conversation.");
    expect(promptLog[0]).not.toContain("person@example.com");
    expect(promptLog[0]).not.toContain("Private reply");
    expect(store.writingProfile()).toBeNull();
    await service.handle({ type: "saveWriting", style, emailCount, postCount });
    await service.handle({
      type: "draftProfile",
      options: { platform: "github", objective: "", useStyle: true },
    });
    expect(promptLog[1]).toContain("Reflective");
    expect(promptLog[1]).not.toContain("Thanks for the helpful feedback");
  } finally {
    store.db.close();
  }
});

it("retrieves writing examples only from sent mail and avoids HTML or attached message parts", async () => {
  const grant = {
    client: {
      id: "example.apps.googleusercontent.com",
      secret: "fixture-secret",
    },
    refresh: "fixture-refresh",
  };
  const vault: GoogleVault = {
    get: async () => grant,
    put: async () => {},
    remove: async () => {},
  };
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    if (url.host === "oauth2.googleapis.com")
      return Response.json({
        access_token: "fixture-access",
        expires_in: 3600,
      });
    if (url.pathname.endsWith("/messages")) {
      expect(url.searchParams.get("labelIds")).toBe("SENT");
      return Response.json({ messages: [{ id: "fixture" }] });
    }
    expect(url.searchParams.get("format")).toBe("full");
    return Response.json({
      payload: {
        mimeType: "multipart/mixed",
        parts: [
          {
            mimeType: "text/plain",
            filename: "private.txt",
            body: { data: Buffer.from("Attachment").toString("base64url") },
          },
          {
            mimeType: "text/html",
            body: { data: Buffer.from("HTML").toString("base64url") },
          },
          {
            mimeType: "text/plain",
            body: { data: Buffer.from("Sent example.").toString("base64url") },
          },
        ],
      },
    });
  };
  const google = new GoogleIntegration(vault, async () => {}, fetcher);
  await expect(google.sentWritingSamples()).resolves.toEqual(["Sent example."]);
});

it("validates pages and saves evidence-grounded PDF and YAML variants separately", async () => {
  const store = new CareerStore(":memory:");
  const dir = await mkdtemp(join(tmpdir(), "unchud-resume-variant-"));
  const options: ResumeRequest = {
    name: "Alex Example",
    target: "Software Engineer",
    industry: "",
    jobText: "",
    jobUrl: "",
    emphasize: "",
    exclude: "Confidential",
    instructions: "",
    theme: "engineeringresumes",
    pages: 1,
    useInference: false,
    useStyle: false,
    styleId: null,
  };
  const document = await PDFDocument.create();
  document.addPage();
  document.addPage();
  const bytes = await document.save();
  const render = vi.fn(async () => bytes);
  const inference: LocalInference = {
    async inferStructured() {
      throw new Error("Unexpected inference");
    },
  };
  try {
    const chosen = store.savePortfolio(portfolio, "");
    store.savePortfolio({ ...portfolio, name: "Confidential Project" }, "");
    const pipeline = new ResumePipeline(
      store,
      dir,
      inference,
      { render },
      () => undefined,
    );
    const variant = await pipeline.generate(options);
    const input = await readFile(pipeline.file(variant.id, "yaml"), "utf8");
    expect(input).toContain("Particle Preview");
    expect(input).not.toContain("Confidential Project");
    expect(variant.evidence).toEqual([chosen.id]);
    expect(variant.note).toContain("Over target");
    expect(await readFile(pipeline.file(variant.id, "pdf"))).toEqual(
      Buffer.from(bytes),
    );
    expect(pipeline.list()).toHaveLength(1);
  } finally {
    store.db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

it("uses an editable resume as a style reference without changing its original bytes", async () => {
  const { writeFile } = await import("node:fs/promises");
  const { ResumeLibrary } =
    await import("../../packages/career/src/resumes.js");
  const directory = await mkdtemp(join(tmpdir(), "unchud-style-reference-"));
  const store = new CareerStore(":memory:");
  try {
    const original = join(directory, "reference.tex");
    const source =
      "\\documentclass[a4paper]{article}\n\\usepackage{geometry}\n";
    await writeFile(original, source);
    const library = new ResumeLibrary(store, join(directory, "originals"));
    const imported = await library.importOriginal(original);
    const record = store.savePortfolio(portfolio, "");
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const bytes = await pdf.save();
    const engine = vi.fn(async () => bytes);
    const noModel: LocalInference = {
      async inferStructured() {
        throw new Error("Unexpected model call");
      },
    };
    const renderer = new ResumePipeline(
      store,
      join(directory, "variants"),
      noModel,
      { render: engine },
      (id) => library.styleReference(id),
    );
    const variant = await renderer.generate({
      name: "Alex Example",
      target: "",
      industry: "",
      jobText: "",
      jobUrl: "",
      emphasize: "",
      exclude: "",
      instructions: "",
      theme: "classic",
      pages: 1,
      useInference: false,
      useStyle: false,
      styleId: imported.id,
    });
    expect(await readFile(original, "utf8")).toBe(source);
    expect(
      await readFile(
        join(directory, "originals", imported.id + ".tex"),
        "utf8",
      ),
    ).toBe(source);
    expect(variant.evidence).toEqual([record.id]);
    expect(engine.mock.calls[0]).toEqual([expect.stringContaining("size: a4")]);
  } finally {
    store.db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

it("reads recognized PDF font families and paper size without copying applicant text into the style hints", async () => {
  const { writeFile } = await import("node:fs/promises");
  const { ResumeLibrary } =
    await import("../../packages/career/src/resumes.js");
  const directory = await mkdtemp(join(tmpdir(), "unchud-pdf-reference-"));
  const store = new CareerStore(":memory:");
  try {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([842, 595]);
    page.drawText("Private resume content", {
      font: await pdf.embedFont(StandardFonts.TimesRoman),
    });
    const original = join(directory, "reference.pdf");
    await writeFile(original, await pdf.save());
    const library = new ResumeLibrary(store, join(directory, "originals"));
    const imported = await library.importOriginal(original);
    const hints = await library.styleReference(imported.id);
    expect(hints).toContain("Paper size: A4");
    expect(hints).toContain("Times / Times New Roman (serif)");
    expect(hints).not.toContain("Private resume content");
  } finally {
    store.db.close();
    await rm(directory, { recursive: true, force: true });
  }
});
