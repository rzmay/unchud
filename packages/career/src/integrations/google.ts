import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { z } from "zod";

export const googleKind = z.enum(["gmail", "calendar"]);
export type GoogleKind = z.infer<typeof googleKind>;
const scopes: Record<GoogleKind, string> = {
  gmail: "https://www.googleapis.com/auth/gmail.readonly",
  calendar: "https://www.googleapis.com/auth/calendar.freebusy",
};
export const googleClient = z.strictObject({
  id: z
    .string()
    .trim()
    .regex(/^[\w.-]+\.apps\.googleusercontent\.com$/)
    .max(200),
  secret: z.string().trim().min(1).max(300),
});
export const googleGrant = z.strictObject({
  client: googleClient,
  refresh: z.string().min(1).max(2048),
});
type Grant = z.infer<typeof googleGrant>;
export interface GoogleVault {
  get(kind: GoogleKind): Promise<Grant | null>;
  put(kind: GoogleKind, grant: Grant): Promise<void>;
  remove(kind: GoogleKind): Promise<void>;
}
export const gmailSearch = z.strictObject({
  from: z.iso.date(),
  through: z.iso.date(),
  employer: z.string().trim().max(100),
});
export type MailCandidate = {
  id: string;
  date: string;
  sender: string;
  subject: string;
  status:
    "Applied" | "Assessment" | "Interview" | "Rejected" | "Offer" | "Review";
};
export const freeBusyInput = z.strictObject({
  calendars: z.array(z.string().trim().min(1).max(255)).min(1).max(10),
  start: z.iso.datetime({ offset: true }),
  end: z.iso.datetime({ offset: true }),
  minutes: z.number().int().min(10).max(240),
  buffer: z.number().int().min(0).max(120),
});
export type Slot = { start: string; end: string };

const tokenSchema = z.object({
  access_token: z.string().min(1).max(4096),
  refresh_token: z.string().min(1).max(2048).optional(),
  expires_in: z.number().int().positive(),
  scope: z.string().optional(),
  token_type: z.string().optional(),
});
const message = z.object({
  id: z.string(),
  internalDate: z.string().regex(/^\d+$/),
  payload: z.object({
    headers: z.array(z.object({ name: z.string(), value: z.string() })),
  }),
});
const busyResponse = z.object({
  calendars: z.record(
    z.string(),
    z.object({
      busy: z
        .array(
          z.object({
            start: z.iso.datetime({ offset: true }),
            end: z.iso.datetime({ offset: true }),
          }),
        )
        .default([]),
      errors: z.array(z.unknown()).optional(),
    }),
  ),
});

export class GoogleIntegration {
  readonly #active = new Set<GoogleKind>();
  readonly #tokens = new Map<GoogleKind, { token: string; expires: number }>();
  constructor(
    readonly vault: GoogleVault,
    private readonly openBrowser: (url: string) => Promise<void>,
    private readonly transport: typeof fetch = fetch,
  ) {}

  async status() {
    const [gmail, calendar] = await Promise.all([
      this.vault.get("gmail"),
      this.vault.get("calendar"),
    ]);
    return { gmail: !!gmail, calendar: !!calendar };
  }

  async connect(kind: GoogleKind, client: z.infer<typeof googleClient>) {
    if (this.#active.has(kind))
      throw new Error("Finish the current Google connection first.");
    this.#active.add(kind);
    try {
      const grant = await this.authorize(kind, client);
      await this.vault.put(kind, grant);
      this.#tokens.delete(kind);
    } finally {
      this.#active.delete(kind);
    }
  }

  async disconnect(kind: GoogleKind) {
    if (this.#active.has(kind))
      throw new Error("Finish the current Google connection first.");
    this.#tokens.delete(kind);
    await this.vault.remove(kind);
  }

  private async authorize(
    kind: GoogleKind,
    client: z.infer<typeof googleClient>,
  ) {
    const state = randomBytes(32).toString("base64url");
    const verifier = randomBytes(48).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const signal = AbortSignal.timeout(150_000);
    const server = createServer();
    server.headersTimeout = 3000;
    server.requestTimeout = 4000;
    server.listen(0, "127.0.0.1");
    try {
      await once(server, "listening", { signal });
      const location = server.address();
      if (typeof location !== "object" || !location)
        throw new Error("Could not start the Google callback listener.");
      const base = `http://127.0.0.1:${location.port}`;
      const redirect = base + "/oauth/google";
      const callback = new Promise<string>((resolve, reject) => {
        signal.addEventListener(
          "abort",
          () =>
            reject(new Error("Google sign-in expired. Try connecting again.")),
          { once: true },
        );
        server.on("request", (request, response) => {
          const url = new URL(request.url ?? "/", base);
          response.setHeader("Content-Type", "text/plain; charset=utf-8");
          response.setHeader("Cache-Control", "no-store");
          response.setHeader("Connection", "close");
          if (
            request.method !== "GET" ||
            request.headers.host !== `127.0.0.1:${location.port}` ||
            url.pathname !== "/oauth/google" ||
            url.searchParams.get("state") !== state
          ) {
            response
              .writeHead(400)
              .end("This callback does not match your Unchud session.");
            return;
          }
          const code = url.searchParams.get("code");
          if (!code || code.length > 4096 || url.searchParams.has("error")) {
            response
              .writeHead(400)
              .end("Google did not authorize this connection.");
            reject(new Error("Google access was declined or cancelled."));
            return;
          }
          response
            .writeHead(200)
            .end(
              "Authorization received. Return to Unchud to finish the connection.",
            );
          resolve(code);
        });
      });
      const authorization = new URL(
        "https://accounts.google.com/o/oauth2/v2/auth",
      );
      authorization.search = new URLSearchParams({
        client_id: client.id,
        redirect_uri: redirect,
        response_type: "code",
        code_challenge: challenge,
        code_challenge_method: "S256",
        state,
        scope: scopes[kind],
        access_type: "offline",
        prompt: "consent",
      }).toString();
      const launch = this.openBrowser(authorization.href);
      const [, code] = await Promise.all([launch, callback]);
      const token = await this.exchange(
        {
          client_id: client.id,
          client_secret: client.secret,
          code,
          code_verifier: verifier,
          redirect_uri: redirect,
          grant_type: "authorization_code",
        },
        kind,
      );
      if (!token.refresh_token)
        throw new Error(
          "Google did not issue a refresh token. Reconnect and grant access.",
        );
      return googleGrant.parse({ client, refresh: token.refresh_token });
    } finally {
      server.close();
      server.closeAllConnections();
    }
  }

  private async exchange(values: Record<string, string>, kind: GoogleKind) {
    const response = await this.transport(
      "https://oauth2.googleapis.com/token",
      {
        method: "POST",
        body: new URLSearchParams(values),
        redirect: "error",
        signal: AbortSignal.timeout(12_000),
      },
    );
    if (!response.ok)
      throw new Error(
        "Google could not authorize this connection. Reconnect and review the OAuth client configuration.",
      );
    const token = tokenSchema.parse(await response.json());
    if (token.token_type && token.token_type.toLowerCase() !== "bearer")
      throw new Error("Google did not provide a bearer token.");
    if (token.scope && !token.scope.split(/\s+/).includes(scopes[kind]))
      throw new Error("Google did not grant the requested access.");
    return token;
  }

  private async access(kind: GoogleKind) {
    const cached = this.#tokens.get(kind);
    if (cached && cached.expires > Date.now() + 60_000) return cached.token;
    const grant = await this.vault.get(kind);
    if (!grant) throw new Error("Connect this Google service first.");
    const token = await this.exchange(
      {
        client_id: grant.client.id,
        client_secret: grant.client.secret,
        refresh_token: grant.refresh,
        grant_type: "refresh_token",
      },
      kind,
    );
    this.#tokens.set(kind, {
      token: token.access_token,
      expires: Date.now() + token.expires_in * 1000,
    });
    return token.access_token;
  }

  private async api(kind: GoogleKind, url: URL, body?: unknown) {
    const token = await this.access(kind);
    const result = await this.transport(url, {
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      ...(body !== undefined && { method: "POST", body: JSON.stringify(body) }),
    });
    if (result.status === 401 || result.status === 403) {
      this.#tokens.delete(kind);
      throw new Error(
        "Google rejected this connection. Reconnect and grant the required access.",
      );
    }
    if (!result.ok) throw new Error(`Google returned HTTP ${result.status}.`);
    return result.json();
  }

  async scanMessages(
    input: z.infer<typeof gmailSearch>,
  ): Promise<MailCandidate[]> {
    if (input.from > input.through)
      throw new Error("The search end must follow the start.");
    const until = new Date(Date.parse(input.through) + 86_400_000)
      .toISOString()
      .slice(0, 10);
    const since = input.from.replaceAll("-", "/");
    const through = until.replaceAll("-", "/");
    const employer = input.employer.replace(/[^\p{L}\p{N}\s.-]/gu, " ").trim();
    const url = new URL(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages",
    );
    url.searchParams.set(
      "q",
      `after:${since} before:${through} {application interview assessment recruiter offer}${employer ? ` "${employer}"` : ""}`,
    );
    url.searchParams.set("maxResults", "30");
    const list = z
      .object({
        messages: z
          .array(z.object({ id: z.string().regex(/^[\w-]{1,100}$/) }))
          .max(30)
          .default([]),
      })
      .parse(await this.api("gmail", url));
    const candidates: MailCandidate[] = [];
    for (let start = 0; start < list.messages.length; start += 5) {
      const batch = await Promise.all(
        list.messages.slice(start, start + 5).map(async ({ id }) => {
          const detail = new URL(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}`,
          );
          detail.searchParams.set("format", "metadata");
          for (const header of ["From", "Subject"])
            detail.searchParams.append("metadataHeaders", header);
          const row = message.parse(await this.api("gmail", detail));
          const header = (key: string) =>
            row.payload.headers
              .find(({ name }) => name.toLowerCase() === key)
              ?.value.slice(0, 400) ?? "";
          const subject = header("subject");
          return {
            id: row.id,
            date: new Date(Number(row.internalDate)).toISOString().slice(0, 10),
            sender: header("from"),
            subject,
            status: classifySubject(subject),
          };
        }),
      );
      candidates.push(...batch);
    }
    return candidates;
  }

  async sentWritingSamples() {
    const url = new URL(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages",
    );
    url.searchParams.set("labelIds", "SENT");
    url.searchParams.set(
      "q",
      "{subject:project subject:application subject:interview subject:meeting subject:feedback subject:proposal}",
    );
    url.searchParams.set("maxResults", "8");
    const response = z
      .object({
        messages: z
          .array(z.object({ id: z.string().regex(/^[\w-]{1,100}$/) }))
          .max(8)
          .default([]),
      })
      .parse(await this.api("gmail", url));
    const node = z.object({
      mimeType: z.string().optional(),
      filename: z.string().optional(),
      body: z.object({ data: z.string().max(150000).optional() }).optional(),
      parts: z.array(z.unknown()).optional(),
    });
    const plaintext = (input: unknown, depth = 0): string => {
      if (depth > 5) return "";
      const part = node.safeParse(input);
      if (
        !part.success ||
        part.data.filename ||
        part.data.mimeType === "message/rfc822"
      )
        return "";
      if (part.data.mimeType === "text/plain" && part.data.body?.data)
        return Buffer.from(part.data.body.data, "base64url")
          .toString("utf8")
          .slice(0, 3500);
      return (
        (part.data.parts ?? [])
          .slice(0, 20)
          .map((item) => plaintext(item, depth + 1))
          .find(Boolean) ?? ""
      );
    };
    return Promise.all(
      response.messages.map(async ({ id }) => {
        const detail = new URL(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}`,
        );
        detail.searchParams.set("format", "full");
        detail.searchParams.set(
          "fields",
          "payload(mimeType,filename,body(data),parts)",
        );
        const result = z
          .object({ payload: z.unknown() })
          .parse(await this.api("gmail", detail));
        return plaintext(result.payload);
      }),
    );
  }

  async availability(input: z.infer<typeof freeBusyInput>) {
    const start = Date.parse(input.start);
    const end = Date.parse(input.end);
    if (end <= start || end - start > 7 * 86_400_000)
      throw new Error("Choose an availability window up to seven days.");
    const calendars = [...new Set(input.calendars)];
    const reply = busyResponse.parse(
      await this.api(
        "calendar",
        new URL("https://www.googleapis.com/calendar/v3/freeBusy"),
        {
          timeMin: input.start,
          timeMax: input.end,
          items: calendars.map((id) => ({ id })),
        },
      ),
    );
    if (
      calendars.some(
        (id) =>
          !Object.hasOwn(reply.calendars, id) ||
          reply.calendars[id].errors?.length,
      )
    )
      throw new Error(
        "One or more selected calendars are unavailable. Verify the calendar IDs and permissions.",
      );
    const busy = calendars.flatMap((id) => reply.calendars[id].busy);
    return chooseSlots(start, end, input.minutes, input.buffer, busy);
  }
}

function classifySubject(subject: string): MailCandidate["status"] {
  if (
    /not (?:moving forward|selected)|unfortunately|application update.*declined/i.test(
      subject,
    )
  )
    return "Rejected";
  if (/assessment|coding challenge|take.home task/i.test(subject))
    return "Assessment";
  if (/interview|schedule a call/i.test(subject)) return "Interview";
  if (/job offer|offer letter/i.test(subject)) return "Offer";
  if (
    /application received|thank you for applying|application confirmation/i.test(
      subject,
    )
  )
    return "Applied";
  return "Review";
}

export function chooseSlots(
  start: number,
  end: number,
  minutes: number,
  buffer: number,
  busy: Slot[],
): Slot[] {
  const result: Slot[] = [];
  const duration = minutes * 60_000;
  const margin = buffer * 60_000;
  const blocked = busy.map((event) => [
    Date.parse(event.start) - margin,
    Date.parse(event.end) + margin,
  ]);
  for (
    let time = start;
    time + duration <= end && result.length < 12;
    time += 15 * 60_000
  ) {
    if (
      blocked.some(
        ([from, through]) => time < through && time + duration > from,
      )
    )
      continue;
    result.push({
      start: new Date(time).toISOString(),
      end: new Date(time + duration).toISOString(),
    });
  }
  return result;
}
