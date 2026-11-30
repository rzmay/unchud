import { z } from "zod";
import type { JobSearch } from "./jobs.js";

export const phrase = z.string().trim().min(1).max(160);
const phrases = z.array(phrase).max(40);
const date = z.iso.date().nullable();
const amount = z.number().nonnegative().max(100_000_000).nullable();

export const filters = z.strictObject({
  preferredLocations: phrases,
  acceptableLocations: phrases,
  excludedLocations: phrases,
  workplace: z.array(z.enum(["remote", "hybrid", "in-person"])).max(3),
  relocation: z.enum(["unspecified", "open", "unavailable"]),
  jobTypes: z
    .array(
      z.enum([
        "internship",
        "co-op",
        "full-time",
        "part-time",
        "contract",
        "temporary",
      ]),
    )
    .max(6),
  seniority: phrases,
  maxExperienceYears: z.number().min(0).max(50).nullable(),
  roles: phrases,
  responsibilities: phrases,
  industries: phrases,
  earliestStart: date,
  latestEnd: date,
  graduation: phrases,
  eligibility: phrases,
  maxPostingAgeDays: z.number().int().min(1).max(365).nullable(),
  deadlineFrom: date,
  deadlineThrough: date,
  minCompensation: amount,
  preferredCompensation: amount,
  maxCompensation: amount,
  compensationUnit: z.enum(["hour", "year", "month", "project"]),
  currency: z.string().regex(/^[A-Z]{3}$/),
  undisclosedCompensation: z.enum(["allow", "exclude", "review"]),
  authorization: phrases,
  sponsorship: z.enum(["unspecified", "required", "unnecessary"]),
  preferredEmployers: phrases,
  excludedEmployers: phrases,
  excludedRoles: phrases,
  excludedIndustries: phrases,
  excludedKeywords: phrases,
  requiredQualifications: phrases,
  preferredQualifications: phrases,
  maxApplications: z.number().int().min(1).max(100),
  allowResumeModification: z.boolean(),
  resumeModificationInstructions: z.string().max(4000),
});

export type Filters = z.infer<typeof filters>;
export const defaultFilters: Filters = {
  preferredLocations: [],
  acceptableLocations: [],
  excludedLocations: [],
  workplace: [],
  relocation: "unspecified",
  jobTypes: [],
  seniority: [],
  maxExperienceYears: null,
  roles: [],
  responsibilities: [],
  industries: [],
  earliestStart: null,
  latestEnd: null,
  graduation: [],
  eligibility: [],
  maxPostingAgeDays: null,
  deadlineFrom: null,
  deadlineThrough: null,
  minCompensation: null,
  preferredCompensation: null,
  maxCompensation: null,
  compensationUnit: "year",
  currency: "USD",
  undisclosedCompensation: "review",
  authorization: [],
  sponsorship: "unspecified",
  preferredEmployers: [],
  excludedEmployers: [],
  excludedRoles: [],
  excludedIndustries: [],
  excludedKeywords: [],
  requiredQualifications: [],
  preferredQualifications: [],
  maxApplications: 10,
  allowResumeModification: false,
  resumeModificationInstructions: "",
};
export const researchPrompt = z.string().trim().max(1600);
export const campaign = z.strictObject({
  name: phrase,
  filters,
  researchPrompt: researchPrompt.optional(),
});
export const campaignDraft = campaign.extend({ name: phrase.optional() });
export type CampaignDraft = z.infer<typeof campaignDraft>;
export type Campaign = z.infer<typeof campaign> & {
  id: string;
  updatedAt: string;
};
export type Run = {
  id: string;
  name?: string;
  campaignId: string;
  campaignName: string;
  createdAt: string;
  filters: Filters;
  researchPrompt?: string;
  search?: JobSearch;
};

export const filterPatch = z.strictObject({
  set: filters.partial(),
  clear: z
    .array(
      z.enum([
        "preferredLocations",
        "acceptableLocations",
        "excludedLocations",
        "workplace",
        "jobTypes",
        "seniority",
        "maxExperienceYears",
        "roles",
        "responsibilities",
        "industries",
        "earliestStart",
        "latestEnd",
        "graduation",
        "eligibility",
        "maxPostingAgeDays",
        "deadlineFrom",
        "deadlineThrough",
        "minCompensation",
        "preferredCompensation",
        "maxCompensation",
        "authorization",
        "preferredEmployers",
        "excludedEmployers",
        "excludedRoles",
        "excludedIndustries",
        "excludedKeywords",
        "requiredQualifications",
        "preferredQualifications",
        "resumeModificationInstructions",
      ]),
    )
    .max(30),
  replaceLists: z.array(filters.keyof()).max(30),
});

export function validateFilters(input: unknown) {
  const value = filters.parse(input);
  const {
    minCompensation,
    maxCompensation,
    preferredCompensation,
    earliestStart,
    latestEnd,
    deadlineFrom,
    deadlineThrough,
  } = value;
  if (
    (minCompensation !== null &&
      maxCompensation !== null &&
      minCompensation > maxCompensation) ||
    (preferredCompensation !== null &&
      ((minCompensation !== null && preferredCompensation < minCompensation) ||
        (maxCompensation !== null && preferredCompensation > maxCompensation)))
  )
    throw new Error("Preferred compensation must fit the minimum and maximum.");
  if (
    (earliestStart && latestEnd && earliestStart > latestEnd) ||
    (deadlineFrom && deadlineThrough && deadlineFrom > deadlineThrough)
  )
    throw new Error("An end date must follow its start date.");
  return value;
}

export function mergeFilters(base: Filters, proposed: unknown): Filters {
  const patch = filterPatch.parse(proposed);
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch.set)) {
    if (
      Array.isArray(value) &&
      key in base &&
      !patch.replaceLists.some((field) => field === key)
    ) {
      const previous = base[key as keyof Filters];
      if (Array.isArray(previous)) {
        const values = new Map<string, string>();
        for (const item of [...previous, ...value])
          if (!values.has(item.toLowerCase()))
            values.set(item.toLowerCase(), item);
        result[key] = [...values.values()];
        continue;
      }
    }
    result[key] = value;
  }
  for (const key of patch.clear) result[key] = defaultFilters[key];
  return validateFilters(result);
}
