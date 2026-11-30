import { createHash } from "node:crypto";
import { Resolver } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";
import { z } from "zod";

export const platforms = [
  {
    id: "github",
    name: "GitHub",
    host: "github.com",
    capability: "Public profile and project links",
  },
  {
    id: "linkedin",
    name: "LinkedIn",
    host: "linkedin.com",
    capability: "Public link or manually imported profile export",
  },
  {
    id: "handshake",
    name: "Handshake",
    host: "joinhandshake.com",
    capability: "Profile link and manual handoff",
  },
  {
    id: "website",
    name: "Website",
    host: "",
    capability: "Public page and professional links",
  },
] as const;
export const platformId = z.enum([
  "github",
  "linkedin",
  "handshake",
  "website",
]);
export type Source = {
  url: string;
  platform: z.infer<typeof platformId>;
  discoveredAt: string;
  discoveredFrom: string;
  status: "pending" | "connected" | "deferred" | "dismissed";
  lastRefreshed: string | null;
};
export type SourceSnapshot = {
  url: string;
  parent: string;
  fetchedAt: string;
  digest: string;
  title: string;
  text: string;
};

export function identifySource(input: string, base?: string) {
  try {
    const url = new URL(input.trim(), base);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      isIP(url.hostname) ||
      !url.hostname.includes(".") ||
      url.hostname.endsWith(".") ||
      url.href.length > 500
    )
      return null;
    if (/\.(local|localhost|internal|arpa|test)$/.test(url.hostname))
      return null;
    const host = url.hostname.replace(/^www\./, "");
    const parts = url.pathname.split("/").filter(Boolean);
    const canonical = new URL(url.origin);
    let platform: Source["platform"] = "website";
    if (
      host === "github.com" &&
      parts.length === 1 &&
      /^[\w-]+$/.test(parts[0]) &&
      !/^(about|login|settings|topics|search|explore|features|pricing|sponsors|organizations)$/i.test(
        parts[0],
      )
    ) {
      platform = "github";
      canonical.hostname = "github.com";
      canonical.pathname = parts[0].toLowerCase();
    } else if (
      host === "linkedin.com" &&
      parts[0] === "in" &&
      /^[\w-]+$/.test(parts[1] ?? "")
    ) {
      platform = "linkedin";
      canonical.hostname = "www.linkedin.com";
      canonical.pathname = `/in/${parts[1].toLowerCase()}`;
    } else if (
      (host === "joinhandshake.com" || host.endsWith(".joinhandshake.com")) &&
      parts.length
    ) {
      platform = "handshake";
      canonical.pathname = "/" + parts.join("/");
    } else {
      if (parts.some((part) => /%2f|%5c/i.test(part))) return null;
      canonical.pathname = "/" + parts.join("/");
    }
    return { platform, url: canonical.href };
  } catch {
    return null;
  }
}

export function linksIn(text: string, base?: string) {
  const found = new Map<
    string,
    NonNullable<ReturnType<typeof identifySource>>
  >();
  const matches = text.matchAll(
    /\bhref\s*=\s*["']([^"'\s]+)["']|\bhttps:\/\/[^\s"'<>\])}]+/gi,
  );
  let attempts = 0;
  for (const match of matches) {
    if (++attempts > 300 || found.size >= 80) break;
    const source = identifySource(
      (match[1] ?? match[0]).replace(/[.,;!?]+$/, ""),
      base,
    );
    if (source) found.set(source.url, source);
  }
  return [...found.values()];
}

const reserved = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  reserved.addSubnet(address, prefix);

export async function fetchPublicPage(
  value: string,
  signal: AbortSignal,
  preservePath = false,
) {
  const source = identifySource(value);
  if (!source) throw new Error("Enter a public HTTPS profile or website URL.");
  const url = new URL(preservePath ? value : source.url);
  const [address] = await new Resolver({ timeout: 1500, tries: 2 }).resolve4(
    url.hostname,
  );
  signal.throwIfAborted();
  if (!address || reserved.check(address))
    throw new Error("This source does not have a public IPv4 address.");
  return new Promise<string>((resolve, reject) => {
    const req = request(
      url,
      {
        agent: false,
        family: 4,
        signal,
        headers: { Accept: "text/html,text/plain" },
        lookup: (_hostname, _options, callback) => callback(null, address, 4),
      },
      (response) => {
        if (
          response.statusCode !== 200 ||
          !/^text\/(html|plain)(?:;|$)/i.test(
            String(response.headers["content-type"]),
          )
        ) {
          response.resume();
          reject(
            new Error(
              "This site did not return a public HTML or text page. Import its export or paste profile text instead.",
            ),
          );
          return;
        }
        let bytes = 0;
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > 1_000_000)
            return response.destroy(
              new Error("The public profile page exceeds 1 MB."),
            );
          chunks.push(chunk);
        });
        response.on("error", reject);
        response.on("end", () =>
          resolve(Buffer.concat(chunks).toString("utf8")),
        );
      },
    );
    req.on("error", reject);
    req.end();
  });
}

export async function scanSource(
  root: string,
  fetchPage = fetchPublicPage,
  signal = AbortSignal.timeout(15_000),
) {
  const first = identifySource(root);
  if (!first) throw new Error("Enter a valid public HTTPS URL.");
  const queue = [{ url: first.url, depth: 0 }];
  const visited = new Set([first.url]);
  const discoveries = new Map<
    string,
    Omit<Source, "status" | "lastRefreshed">
  >();
  const snapshots: SourceSnapshot[] = [];
  const host = new URL(first.url).origin;
  for (let index = 0; index < queue.length && index < 6; index++) {
    const { url, depth } = queue[index];
    const html = await fetchPage(url, signal).catch((error) => {
      if (depth === 0 || signal.aborted) throw error;
      return null;
    });
    if (html === null) continue;
    const fetchedAt = new Date().toISOString();
    const body = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
    const title = (
      body.match(/<title\b[^>]*>([^<]{1,300})<\/title>/i)?.[1] ?? ""
    ).trim();
    snapshots.push({
      url,
      parent: first.url,
      fetchedAt,
      title,
      digest: createHash("sha256").update(html).digest("hex"),
      text: body
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 20_000),
    });
    for (const candidate of linksIn(body, url)) {
      if (visited.has(candidate.url)) continue;
      visited.add(candidate.url);
      const sameOrigin = new URL(candidate.url).origin === host;
      if (
        sameOrigin &&
        depth < 2 &&
        queue.length < 6 &&
        first.platform === "website"
      ) {
        queue.push({ url: candidate.url, depth: depth + 1 });
      } else if (!sameOrigin && discoveries.size < 25) {
        discoveries.set(candidate.url, {
          ...candidate,
          discoveredAt: fetchedAt,
          discoveredFrom: url,
        });
      }
    }
  }
  return { discoveries: [...discoveries.values()], snapshots };
}
