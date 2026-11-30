import { expect, it } from "vitest";
import {
  GoogleIntegration,
  type GoogleVault,
  type GoogleKind,
} from "../../packages/career/src/integrations/google.js";

const grant = {
  client: {
    id: "synthetic.apps.googleusercontent.com",
    secret: "synthetic-client-secret",
  },
  refresh: "synthetic-refresh",
};
const vault = (available: GoogleKind): GoogleVault => ({
  async get(kind) {
    return kind === available ? grant : null;
  },
  async put() {
    throw new Error("This fixture uses a saved grant.");
  },
  async remove() {},
});

it("refreshes a saved Gmail grant, requests only headers, and returns candidates for manual review", async () => {
  const paths: string[] = [];
  const transport: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    paths.push(url.host);
    expect(init?.redirect).toBe("error");
    if (url.hostname === "oauth2.googleapis.com") {
      const body = new URLSearchParams(String(init?.body));
      expect(body.get("refresh_token")).toBe(grant.refresh);
      return Response.json({
        access_token: "synthetic-access",
        expires_in: 3600,
        token_type: "Bearer",
      });
    }
    expect(init?.headers).toEqual({ Authorization: "Bearer synthetic-access" });
    expect(url.searchParams.has("access_token")).toBe(false);
    if (url.pathname.endsWith("/messages")) {
      expect(url.searchParams.get("q")).toContain(
        "after:2026/04/01 before:2026/05/01",
      );
      return Response.json({ messages: [{ id: "synthetic-message" }] });
    }
    expect(url.searchParams.get("format")).toBe("metadata");
    expect(url.searchParams.getAll("metadataHeaders")).toEqual([
      "From",
      "Subject",
    ]);
    return Response.json({
      id: "synthetic-message",
      internalDate: String(Date.parse("2026-04-02T12:00:00Z")),
      payload: {
        headers: [
          {
            name: "From",
            value: "Fictional Recruiter <recruiter@example.org>",
          },
          { name: "Subject", value: "Thank you for applying" },
        ],
      },
    });
  };
  const google = new GoogleIntegration(
    vault("gmail"),
    async () => {},
    transport,
  );
  expect(await google.status()).toEqual({ gmail: true, calendar: false });
  const messages = await google.scanMessages({
    from: "2026-04-01",
    through: "2026-04-30",
    employer: "Cedar Studio",
  });
  expect(messages).toEqual([
    {
      id: "synthetic-message",
      date: "2026-04-02",
      sender: "Fictional Recruiter <recruiter@example.org>",
      subject: "Thank you for applying",
      status: "Applied",
    },
  ]);
  expect(paths).toEqual([
    "oauth2.googleapis.com",
    "gmail.googleapis.com",
    "gmail.googleapis.com",
  ]);
});

it("finds open Calendar intervals with a buffer and rejects unavailable calendars without fabricating availability", async () => {
  let denied = false;
  const transport: typeof fetch = async (input, init) => {
    if (String(input).startsWith("https://oauth2.googleapis.com"))
      return Response.json({
        access_token: "synthetic-access",
        expires_in: 3600,
      });
    expect(String(input)).toBe(
      "https://www.googleapis.com/calendar/v3/freeBusy",
    );
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body)).items).toEqual([{ id: "primary" }]);
    return Response.json({
      calendars: {
        primary: denied
          ? { errors: [{ reason: "notFound" }] }
          : {
              busy: [
                { start: "2026-04-02T10:00:00Z", end: "2026-04-02T11:00:00Z" },
              ],
            },
      },
    });
  };
  const google = new GoogleIntegration(
    vault("calendar"),
    async () => {},
    transport,
  );
  const input = {
    calendars: ["primary"],
    start: "2026-04-02T09:00:00Z",
    end: "2026-04-02T12:00:00Z",
    minutes: 30,
    buffer: 15,
  };
  const open = await google.availability(input);
  expect(open.map(({ start }) => start)).toEqual([
    "2026-04-02T09:00:00.000Z",
    "2026-04-02T09:15:00.000Z",
    "2026-04-02T11:15:00.000Z",
    "2026-04-02T11:30:00.000Z",
  ]);
  denied = true;
  await expect(google.availability(input)).rejects.toThrow("unavailable");
});
