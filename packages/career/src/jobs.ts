import { z } from "zod";
import type { Filters } from "./campaigns.js";
import { normalize, type Application } from "./records.js";

export const boardToken = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const rawJob = z.object({
  id: z.number().int(),
  internal_job_id: z.number().int().nullish(),
  title: z.string(),
  location: z.object({ name: z.string() }),
  content: z.string().optional(),
  company_name: z.string().optional(),
  first_published: z.iso.datetime({ offset: true }).nullish(),
  updated_at: z.string().optional(),
  application_deadline: z.iso.datetime({ offset: true }).nullish(),
  requisition_id: z.union([z.string(), z.number()]).nullish(),
});
export type JobEvaluation = {
  id: string;
  employer: string;
  title: string;
  location: string;
  source: string;
  requisition: string;
  discoveredOn?: string;
  evidence?: string;
  updatedAt: string | null;
  verdict: "eligible" | "review" | "excluded";
  score: number;
  reasons: string[];
};
export type JobSearch = {
  board: string;
  total: number;
  notes?: string[];
  results: JobEvaluation[];
};

async function readBoard(response: Response) {
  if (!response.body) throw new Error("Greenhouse returned an empty response.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.length;
      if (bytes > 12_000_000)
        throw new Error(
          "This Greenhouse board exceeds the 12 MB retrieval limit.",
        );
      chunks.push(next.value);
    }
    return z
      .object({ jobs: z.array(z.unknown()).max(5000) })
      .parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export class GreenhouseJobs {
  constructor(private readonly transport: typeof fetch = fetch) {}

  async list(board: string, signal = AbortSignal.timeout(15_000)) {
    const token = boardToken.parse(board);
    const response = await this.transport(
      `https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true`,
      {
        signal,
        redirect: "error",
        headers: { Accept: "application/json" },
      },
    );
    if (!response.ok)
      throw new Error(
        `Greenhouse returned HTTP ${response.status}. Verify the public board token.`,
      );
    const { jobs } = await readBoard(response);
    return jobs.flatMap((item) => {
      const parsed = rawJob.safeParse(item);
      return parsed.success && parsed.data.internal_job_id !== null
        ? [parsed.data]
        : [];
    });
  }

  async evaluate(
    board: string,
    filters: Filters,
    history: Application[],
    applicantSkills: string[] = [],
  ): Promise<JobSearch> {
    const jobs = await this.list(board);
    const listings = jobs.map((job): JobListing => ({
      key: String(job.internal_job_id ?? job.id),
      id: `${board}:${job.id}`,
      employer: job.company_name ?? board,
      title: job.title,
      location: job.location.name,
      source: `https://job-boards.greenhouse.io/${board}/jobs/${job.id}`,
      requisition: String(job.requisition_id ?? ""),
      description: job.content,
      firstPublished: job.first_published,
      deadline: job.application_deadline,
      updatedAt: job.updated_at,
    }));
    return rankListings(board, listings, filters, history, applicantSkills);
  }
}

export type JobListing = {
  key: string;
  id: string;
  employer: string;
  title: string;
  location: string;
  source: string;
  discoveredOn?: string;
  requisition: string;
  description?: string;
  firstPublished?: string | null;
  deadline?: string | null;
  updatedAt?: string | null;
};

export const verdictOrder = { eligible: 0, review: 1, excluded: 2 } as const;

export function rankListings(
  source: string,
  listings: JobListing[],
  filters: Filters,
  history: Application[],
  applicantSkills: string[] = [],
): JobSearch {
  const seen = new Set<string>();
  const now = new Date();
  const results = listings.flatMap((listing) => {
    if (seen.has(listing.key)) return [];
    seen.add(listing.key);
    return [evaluateJob(listing, filters, history, now, applicantSkills)];
  });
  results.sort(
    (a, b) =>
      verdictOrder[a.verdict] - verdictOrder[b.verdict] ||
      b.score - a.score ||
      a.title.localeCompare(b.title),
  );
  return {
    board: source,
    total: results.length,
    results: results.slice(
      0,
      Math.min(Math.max(50, filters.maxApplications), 100),
    ),
  };
}

function evaluateJob(
  job: JobListing,
  filters: Filters,
  history: Application[],
  now: Date,
  applicantSkills: string[],
): JobEvaluation {
  const { employer, location, requisition } = job;
  const evidence = (job.description ?? "").replace(
    /&(?:amp;)?lt;.*?&(?:amp;)?gt;|<[^>]*>/g,
    " ",
  );
  const text = `${job.title} ${evidence}`;
  const hard: string[] = [];
  const unknown: string[] = [];
  const preferred: string[] = [];
  const match = (value: string, tokens: string[]) => {
    const searchable = ` ${normalize(value)} `;
    return tokens.some((token) => {
      const key = normalize(token);
      return key && searchable.includes(` ${key} `);
    });
  };
  if (match(employer, filters.excludedEmployers))
    hard.push("Excluded employer");
  if (match(job.title, filters.excludedRoles)) hard.push("Excluded role");
  if (match(location, filters.excludedLocations))
    hard.push("Excluded location");
  if (match(text, filters.excludedKeywords)) hard.push("Excluded keyword");
  if (filters.excludedIndustries.length)
    unknown.push("Industry requires confirmation");
  const allowedLocations = [
    ...filters.preferredLocations,
    ...filters.acceptableLocations,
  ];
  if (allowedLocations.length && !match(location, allowedLocations))
    unknown.push("Confirm location eligibility");
  if (
    history.some(
      (record) =>
        normalize(record.employer) === normalize(employer) &&
        ((requisition &&
          normalize(record.requisition) === normalize(requisition)) ||
          normalize(record.role) === normalize(job.title)),
    )
  )
    hard.push("Prior application recorded");
  const required = filters.requiredQualifications.filter(
    (qualification) => !match(text, [qualification]),
  );
  if (required.length) unknown.push("Verify requested qualifications");
  const arrangement = match(location, ["hybrid"])
    ? "hybrid"
    : match(location, ["remote"])
      ? "remote"
      : match(location, ["on-site", "in-person"])
        ? "in-person"
        : null;
  if (filters.workplace.length) {
    if (!arrangement) unknown.push("Work arrangement undisclosed");
    else if (!filters.workplace.includes(arrangement))
      hard.push("Work arrangement excluded");
  }
  if (filters.maxPostingAgeDays !== null) {
    if (!job.firstPublished) unknown.push("Publication date undisclosed");
    else if (
      now.getTime() - Date.parse(job.firstPublished) >
      filters.maxPostingAgeDays * 86_400_000
    )
      hard.push("Posting is too old");
  }
  if (job.deadline) {
    const deadline = job.deadline.slice(0, 10);
    if (
      Date.parse(job.deadline) < now.getTime() ||
      (filters.deadlineFrom && deadline < filters.deadlineFrom) ||
      (filters.deadlineThrough && deadline > filters.deadlineThrough)
    )
      hard.push("Application deadline outside the allowed window");
  } else if (filters.deadlineFrom || filters.deadlineThrough)
    unknown.push("Application deadline undisclosed");
  if (filters.undisclosedCompensation === "exclude")
    hard.push("No verified structured compensation");
  else if (
    filters.undisclosedCompensation === "review" ||
    filters.minCompensation !== null ||
    filters.maxCompensation !== null
  )
    unknown.push("Verify compensation");
  if (
    filters.authorization.length ||
    filters.sponsorship !== "unspecified" ||
    filters.eligibility.length ||
    filters.graduation.length
  )
    unknown.push("Verify authorization and eligibility");
  if (
    filters.earliestStart ||
    filters.latestEnd ||
    filters.relocation !== "unspecified" ||
    filters.jobTypes.length ||
    filters.maxExperienceYears !== null
  )
    unknown.push("Verify employment terms");
  const weighted = [
    [match(text, applicantSkills), 2, "Matches skills in your career record"],
    [match(job.title, filters.roles), 4, "Desired title"],
    [match(location, filters.preferredLocations), 3, "Preferred location"],
    [match(employer, filters.preferredEmployers), 2, "Preferred employer"],
    [match(job.title, filters.seniority), 2, "Preferred seniority"],
    [match(text, filters.industries), 1, "Industry terms"],
    [match(text, filters.responsibilities), 1, "Preferred responsibilities"],
    [
      match(text, filters.preferredQualifications),
      1,
      "Preferred qualifications",
    ],
  ] as const;
  let score = 0;
  for (const [matched, points, reason] of weighted)
    if (matched) {
      score += points;
      preferred.push(reason);
    }
  return {
    id: job.id,
    employer,
    title: job.title.slice(0, 300),
    location: location.slice(0, 300),
    source: job.source,
    discoveredOn: job.discoveredOn,
    evidence: evidence.trim().slice(0, 900) || undefined,
    requisition,
    updatedAt: job.updatedAt ?? null,
    verdict: hard.length ? "excluded" : unknown.length ? "review" : "eligible",
    score,
    reasons: [...hard, ...unknown, ...preferred],
  };
}
