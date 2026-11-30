import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, open, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { PDFDict, PDFDocument, PDFName, type PDFPage } from "pdf-lib";
import type { CareerStore } from "./store.js";

export const resumeFormats = [".pdf", ".docx", ".txt", ".md", ".tex"] as const;
export type ResumeFormat = (typeof resumeFormats)[number];
export type Resume = {
  id: string;
  name: string;
  format: ResumeFormat;
  digest: string;
  bytes: number;
  importedAt: string;
  notes: string;
};

const maxFileSize = 12_000_000;
const referenceFonts: [RegExp, string][] = [
  [/^(Times(?:NewRoman|-)|NimbusRoman)/i, "Times / Times New Roman (serif)"],
  [/^Georgia/i, "Georgia (serif)"],
  [/^(Helvetica|Arial|NimbusSans)/i, "Helvetica / Arial (sans serif)"],
  [/^Calibri/i, "Calibri (sans serif)"],
  [/^(Courier|NimbusMono)/i, "Courier (monospaced)"],
  [/^(LatinModern|LMRoman|CMR\d)/i, "Latin Modern / Computer Modern (serif)"],
];

function pdfFontHints(page: PDFPage) {
  try {
    const fonts = page.node
      .Resources()
      ?.lookupMaybe(PDFName.of("Font"), PDFDict);
    const hints = new Set<string>();
    for (const entry of fonts?.values().slice(0, 32) ?? []) {
      const font = page.doc.context.lookupMaybe(entry, PDFDict);
      const name = font
        ?.lookupMaybe(PDFName.of("BaseFont"), PDFName)
        ?.decodeText()
        .replace(/^[A-Z]{6}\+/, "");
      const family =
        name && referenceFonts.find(([pattern]) => pattern.test(name));
      if (family) hints.add(family[1]);
    }
    return hints.size
      ? `Recognized first-page font families: ${[...hints].join("; ")}.`
      : "";
  } catch {
    return "";
  }
}

export class ResumeLibrary {
  constructor(
    readonly store: CareerStore,
    readonly directory: string,
  ) {}
  list(): Resume[] {
    return this.store.db
      .prepare("SELECT data FROM resumes ORDER BY rowid DESC")
      .all()
      .map(({ data }) => JSON.parse(String(data)) as Resume);
  }

  async importOriginal(source: string) {
    const name = basename(source);
    const format = resumeFormats.find(
      (extension) => extension === extname(name).toLowerCase(),
    );
    if (!format)
      throw new Error("Choose a PDF, DOCX, TXT, Markdown, or LaTeX resume.");
    const from = await open(source, constants.O_RDONLY | constants.O_NOFOLLOW);
    let data: Buffer;
    try {
      const stat = await from.stat();
      if (!stat.isFile() || stat.size < 1 || stat.size > maxFileSize)
        throw new Error("Choose a regular resume file up to 12 MB.");
      const buffer = Buffer.alloc(stat.size + 1);
      const { bytesRead } = await from.read(buffer, 0, buffer.length, 0);
      if (bytesRead !== stat.size)
        throw new Error("The resume changed during import. Try again.");
      data = buffer.subarray(0, bytesRead);
    } finally {
      await from.close();
    }
    if (
      format === ".pdf" &&
      !data.subarray(0, 8).toString("ascii").startsWith("%PDF-")
    )
      throw new Error("This file does not have a PDF header.");
    if (
      format === ".docx" &&
      !data.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))
    )
      throw new Error("This file does not have a DOCX container header.");
    const digest = createHash("sha256").update(data).digest("hex");
    const previous = this.list().find((item) => item.digest === digest);
    if (previous) return previous;
    const resume = {
      id: randomUUID(),
      name,
      format,
      digest,
      bytes: data.length,
      notes: "",
      importedAt: new Date().toISOString(),
    };
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const path = this.path(resume);
    await writeFile(path, data, { mode: 0o600, flag: "wx" });
    try {
      this.store.db
        .prepare("INSERT INTO resumes VALUES(?, ?, ?)")
        .run(resume.id, digest, JSON.stringify(resume));
    } catch (error) {
      await rm(path, { force: true });
      const concurrent = this.list().find((item) => item.digest === digest);
      if (concurrent) return concurrent;
      throw error;
    }
    return resume;
  }

  setNotes(id: string, notes: string) {
    const resume = this.list().find((item) => item.id === id);
    if (!resume) throw new Error("This resume no longer exists.");
    this.store.db
      .prepare("UPDATE resumes SET data=? WHERE id=?")
      .run(JSON.stringify({ ...resume, notes }), id);
  }

  async remove(id: string) {
    const resume = this.list().find((item) => item.id === id);
    if (!resume) throw new Error("This resume no longer exists.");
    const path = this.path(resume);
    const staged = path + ".deleted";
    await rename(path, staged);
    try {
      this.store.db.prepare("DELETE FROM resumes WHERE id=?").run(id);
    } catch (error) {
      await rename(staged, path);
      throw error;
    }
    await rm(staged, { force: true });
  }

  async profileEvidence(id: string) {
    const resume = this.list().find((item) => item.id === id);
    if (!resume || ![".txt", ".md"].includes(resume.format))
      throw new Error(
        "Choose a plain-text or Markdown resume for fact extraction.",
      );
    const text = (await readFile(this.path(resume), "utf8")).slice(0, 7000);
    return { name: resume.name, text };
  }

  async styleReference(id: string) {
    const item = this.list().find((record) => record.id === id);
    if (!item) return undefined;
    const data = await readFile(this.path(item));
    if (item.format === ".tex") {
      const source = data.toString("utf8");
      const classes =
        source.match(/\\documentclass(?:\[[^\]]*\])?\{[\w-]+\}/g) ?? [];
      const packages =
        source.match(/\\usepackage(?:\[[^\]]*\])?\{[\w,-]+\}/g)?.slice(0, 12) ??
        [];
      return [item.notes, ...classes, ...packages].join("\n").slice(0, 1800);
    }
    if (item.format === ".pdf") {
      try {
        const pdf = await PDFDocument.load(data);
        const firstPage = pdf.getPage(0);
        const { width, height } = firstPage.getSize();
        const shorterSide = Math.min(width, height);
        const longerSide = Math.max(width, height);
        return [
          item.notes,
          `Reference page: ${Math.round(width)} × ${Math.round(height)} points.`,
          Math.abs(shorterSide - 595) < 4 && Math.abs(longerSide - 842) < 4
            ? "Paper size: A4"
            : Math.abs(shorterSide - 612) < 4 && Math.abs(longerSide - 792) < 4
              ? "Paper size: US Letter"
              : "",
          pdfFontHints(firstPage),
        ]
          .filter(Boolean)
          .join("\n");
      } catch {
        return item.notes;
      }
    }
    return item.notes;
  }

  private path(resume: Resume) {
    return join(this.directory, resume.id + resume.format);
  }
}
