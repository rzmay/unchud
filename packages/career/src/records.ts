import { z } from "zod";
import { phrase } from "./campaigns.js";

const details = z.string().trim().min(1).max(8000);
export const factInput = z.strictObject({
  label: phrase,
  value: details,
  category: z.enum([
    "Contact",
    "Education",
    "Experience",
    "Skill",
    "Project",
    "Certification",
    "Publication",
    "Other",
  ]),
});
export type Fact = z.infer<typeof factInput> & {
  id: string;
  verified: boolean;
  skillDigest?: string;
  source: string;
  updatedAt: string;
};
export const answerInput = z.strictObject({
  question: details,
  answer: details,
  kind: z.enum(["text", "yes-no", "number", "date"]),
  scope: z.string().trim().max(160),
});
export type Answer = z.infer<typeof answerInput> & {
  id: string;
  normalized: string;
  verified: boolean;
  updatedAt: string;
};

export const applicationStatuses = [
  "Applied",
  "Assessment",
  "Interview",
  "Rejected",
  "Offer",
  "Withdrawn",
] as const;
export const applicationInput = z.strictObject({
  employer: phrase,
  role: phrase,
  requisition: z.string().trim().max(100),
  date: z.iso.date(),
  status: z.enum(applicationStatuses),
  externalId: z.string().trim().max(160),
  source: phrase,
});
export type ApplicationEvent = z.infer<typeof applicationInput> & {
  id: string;
  importedAt: string;
};
export type Application = {
  id: string;
  employer: string;
  role: string;
  requisition: string;
  status: (typeof applicationStatuses)[number];
  events: ApplicationEvent[];
};
export const knowledgeInput = z.strictObject({
  subject: phrase,
  note: details,
  provenance: phrase,
  kind: z.enum(["Research", "Observation", "Correction"]),
});
export type Knowledge = z.infer<typeof knowledgeInput> & {
  id: string;
  recordedAt: string;
};

export const normalize = (value: string) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
