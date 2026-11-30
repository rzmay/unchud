import { z } from "zod";
import type { Fact } from "./records.js";

const line = z.string().trim().max(280);
const text = z.string().trim().max(6000);
export const portfolioItem = z.strictObject({
  kind: z.enum([
    "Project",
    "Product",
    "Employment",
    "Research",
    "Education",
    "Accomplishment",
  ]),
  name: line.min(1),
  organization: line,
  summary: line,
  description: text,
  start: z.string().regex(/^(?:\d{4}(?:-(?:0[1-9]|1[0-2]))?)?$/),
  end: z.string().regex(/^(?:\d{4}(?:-(?:0[1-9]|1[0-2]))?|present)?$/i),
  duration: line,
  skills: z.array(line.min(1)).max(30),
  responsibilities: text,
  achievements: text,
  collaborators: line,
  links: z.array(z.url({ protocol: /^https?$/ }).max(500)).max(12),
  notes: text,
});
export type PortfolioInput = z.infer<typeof portfolioItem>;
export type PortfolioItem = PortfolioInput & {
  id: string;
  original: string;
  provenance: string;
  updatedAt: string;
};
export type Media = {
  id: string;
  name: string;
  kind: string;
  bytes: number;
  recordId: string | null;
};
export const writingProfile = z.strictObject({
  tone: line.min(1),
  rhythm: line,
  vocabulary: line,
  structure: line,
  avoid: line,
});
export type WritingProfile = z.infer<typeof writingProfile> & {
  emailCount: number;
  postCount: number;
  updatedAt: string;
};

export const emptyPortfolio: PortfolioInput = {
  kind: "Project",
  name: "",
  organization: "",
  summary: "",
  description: "",
  start: "",
  end: "",
  duration: "",
  skills: [],
  responsibilities: "",
  achievements: "",
  collaborators: "",
  links: [],
  notes: "",
};

export function masterMarkdown(facts: Fact[], portfolio: PortfolioItem[]) {
  const plain = (value: string) => value.replace(/[\r\n]+/g, " ").trim();
  const sections = new Map<string, string[]>();
  for (const fact of facts.filter(({ verified }) => verified)) {
    const group = sections.get(fact.category) ?? [];
    group.push(`- ${plain(fact.label)} — ${plain(fact.value)}`);
    sections.set(fact.category, group);
  }
  const entries = portfolio.map((record) =>
    [
      `### ${plain(record.name)}`,
      [
        record.kind,
        record.organization,
        record.start,
        record.end,
        record.duration,
      ]
        .filter(Boolean)
        .map(plain)
        .join(" · "),
      record.summary,
      record.description,
      record.responsibilities,
      record.achievements,
      record.skills.length
        ? `Skills: ${record.skills.map(plain).join(", ")}`
        : "",
      record.collaborators
        ? `Collaborators: ${plain(record.collaborators)}`
        : "",
      ...record.links,
      record.notes,
      `Source: ${plain(record.provenance)}`,
      record.original ? `Original notes:\n\n${record.original}` : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
  );
  return (
    [
      "# Master career record",
      ...[...sections].map(
        ([name, lines]) => `## ${name}\n\n${lines.join("\n")}`,
      ),
      ...(entries.length ? ["## Portfolio", ...entries] : []),
    ].join("\n\n") + "\n"
  );
}

export function styleSample(text: string) {
  return text
    .split(/\n(?:On .{5,260} wrote:|[- ]+Forwarded message|From: .+|>)/i)[0]
    .replace(/^>.*$/gm, "")
    .replace(/https?:\/\/\S+/g, "[link]")
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "[email]")
    .replace(/(?:\+?\d[ .()-]?){9,}\d/g, "[number]")
    .trim()
    .slice(0, 900);
}
