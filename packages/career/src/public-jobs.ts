import { createHash } from "node:crypto";
import { z } from "zod";
import { type JobListing } from "./jobs.js";
import { fetchPublicPage, identifySource } from "./sources.js";

export function publicListingUrl(input: string, base?: string) {
  try {
    const url = new URL(input.trim().replaceAll("&amp;", "&"), base);
    if (!identifySource(url.href)) return null;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_|^(gclid|fbclid)$/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url.href;
  } catch {
    return null;
  }
}

const oneOrMany = z.union([z.string(), z.array(z.string()).max(8)]);
const posting = z.object({
  "@type": oneOrMany,
  title: z.string().trim().min(1).max(300),
  description: z.string().max(100_000).optional(),
  hiringOrganization: z.object({ name: z.string().trim().min(1).max(240) }),
  jobLocation: z.unknown().optional(),
  jobLocationType: z.string().max(80).optional(),
  datePosted: z.string().max(45).optional(),
  validThrough: z.string().max(45).optional(),
  url: z.string().max(500).optional(),
  identifier: z
    .object({ value: z.union([z.string().max(120), z.number()]) })
    .optional(),
});
const address = z.object({
  address: z.union([
    z.string(),
    z.object({
      addressLocality: z.string().optional(),
      addressRegion: z.string().optional(),
      addressCountry: z.string().optional(),
    }),
  ]),
});
const standardDate = (date?: string) =>
  date &&
  /^\d{4}-\d{2}-\d{2}(?:T\S+)?$/.test(date) &&
  Number.isFinite(Date.parse(date))
    ? date
    : undefined;

export function extractPublicListings(
  html: string,
  page: string,
): JobListing[] {
  const rows: JobListing[] = [];
  const inspect = (value: unknown, depth: number): void => {
    if (depth > 5 || rows.length >= 25 || !value || typeof value !== "object")
      return;
    if (Array.isArray(value)) {
      for (const entry of value.slice(0, 50)) inspect(entry, depth + 1);
      return;
    }
    const item = posting.safeParse(value);
    if (item.success && [item.data["@type"]].flat().includes("JobPosting")) {
      const job = item.data;
      const url = (job.url && publicListingUrl(job.url, page)) || page;
      const location = [job.jobLocation]
        .flat()
        .slice(0, 5)
        .flatMap((place) => {
          const result = address.safeParse(place);
          if (!result.success) return [];
          const location = result.data.address;
          return typeof location === "string"
            ? [location]
            : [
                [
                  location.addressLocality,
                  location.addressRegion,
                  location.addressCountry,
                ]
                  .filter(Boolean)
                  .join(", "),
              ];
        })
        .filter(Boolean);
      if (job.jobLocationType === "TELECOMMUTE") location.unshift("Remote");
      const requisition = String(job.identifier?.value ?? "");
      const key = JSON.stringify([url, job.title, requisition]);
      rows.push({
        key,
        id:
          "web:" + createHash("sha256").update(key).digest("hex").slice(0, 32),
        employer: job.hiringOrganization.name,
        title: job.title,
        location: location.join(" · ").slice(0, 300),
        source: url,
        discoveredOn: page,
        requisition,
        description: job.description,
        firstPublished: standardDate(job.datePosted),
        deadline: standardDate(job.validThrough),
      });
    }
    if ("@graph" in value) inspect(value["@graph"], depth + 1);
  };
  const scripts = html.matchAll(
    /<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi,
  );
  for (const script of Array.from(scripts).slice(0, 20)) {
    try {
      inspect(JSON.parse(script[1]), 0);
    } catch {
      // Other structured job records on the same page can still be read.
    }
  }
  return rows;
}

export class PublicJobs {
  constructor(
    private readonly fetchPage = (url: string, signal: AbortSignal) =>
      fetchPublicPage(url, signal, true),
  ) {}

  async discover(urls: string[], signal = AbortSignal.timeout(20_000)) {
    const seeds = urls.map((input) => publicListingUrl(input));
    if (seeds.some((url) => !url))
      throw new Error("Enter public HTTPS listing or careers page URLs.");
    const visited = new Set<string>();
    const queue = [
      ...new Set(seeds.filter((url): url is string => Boolean(url))),
    ];
    const listings: JobListing[] = [];
    const notes: string[] = [];
    while (queue.length && visited.size < 12) {
      signal.throwIfAborted();
      const page = queue.shift()!;
      if (visited.has(page)) continue;
      visited.add(page);
      try {
        const html = await this.fetchPage(page, signal);
        const results = extractPublicListings(html, page);
        listings.push(...results);
        if (results.length) continue;
        const origin = new URL(page).origin;
        let discovered = 0;
        for (const [, href] of html.matchAll(
          /\bhref\s*=\s*["']([^"'\s]+)["']/gi,
        )) {
          const link = publicListingUrl(href, page);
          if (!link || visited.has(link) || queue.includes(link)) continue;
          const target = new URL(link);
          if (
            target.origin !== origin ||
            !/\/(?:jobs?|position|careers?|vacanc)\w*(?:\/|$)/i.test(
              target.pathname,
            )
          )
            continue;
          queue.push(link);
          if (++discovered >= 4) break;
        }
        if (!discovered)
          notes.push("No structured job posting found at " + page);
      } catch {
        notes.push("Could not read public listing at " + page);
      }
    }
    return { listings, notes };
  }
}
