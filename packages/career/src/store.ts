import { randomUUID } from "node:crypto";
import { chmodSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  validateFilters,
  type Campaign,
  type Filters,
  type Run,
} from "./campaigns.js";
import {
  type Answer,
  type Application,
  type ApplicationEvent,
  type Fact,
  type Knowledge,
  normalize,
} from "./records.js";
import type { JobSearch } from "./jobs.js";
import type { Source, SourceSnapshot } from "./sources.js";

import type {
  Media,
  PortfolioInput,
  PortfolioItem,
  WritingProfile,
} from "./portfolio.js";

export class CareerStore {
  readonly db: DatabaseSync;
  constructor(path: string) {
    if (path !== ":memory:")
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(path);
    if (path !== ":memory:") chmodSync(path, 0o600);
    this.db.exec(
      "PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;",
    );
    const version = Number(
      this.db.prepare("PRAGMA user_version").get()?.user_version,
    );
    if (version > 4)
      throw new Error(
        "This database was created by a newer version of Unchud.",
      );
    if (version === 0)
      this.db.exec(`BEGIN;
      CREATE TABLE campaigns (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE runs (id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns(id), data TEXT NOT NULL);
      CREATE TABLE sources (url TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE snapshots (url TEXT NOT NULL, digest TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(url, digest));
      CREATE TABLE facts (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE answers (id TEXT PRIMARY KEY, normalized TEXT NOT NULL, scope TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(normalized, scope));
      CREATE TABLE knowledge (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE applications (id TEXT PRIMARY KEY, match_key TEXT NOT NULL UNIQUE, data TEXT NOT NULL);
      CREATE TABLE application_events (dedupe_key TEXT PRIMARY KEY, application_id TEXT NOT NULL REFERENCES applications(id));
      CREATE TABLE skills (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      PRAGMA user_version = 1;
      COMMIT;`);
    if (version < 2)
      this.db.exec(`BEGIN;
      CREATE TABLE resumes (id TEXT PRIMARY KEY, digest TEXT NOT NULL UNIQUE, data TEXT NOT NULL);
      PRAGMA user_version = 2;
      COMMIT;`);
    if (version < 3)
      this.db.exec(`BEGIN;
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      PRAGMA user_version = 3;
      COMMIT;`);
    if (version < 4)
      this.db.exec(`BEGIN;
      CREATE TABLE portfolio (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE portfolio_media (id TEXT PRIMARY KEY, record_id TEXT REFERENCES portfolio(id) ON DELETE CASCADE, name TEXT NOT NULL, kind TEXT NOT NULL, content BLOB NOT NULL);
      CREATE TABLE resume_variants (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      PRAGMA user_version = 4;
      COMMIT;`);
  }

  portfolio() {
    return this.rows<PortfolioItem>(
      "SELECT data FROM portfolio ORDER BY rowid DESC",
    );
  }

  savePortfolio(
    value: PortfolioInput,
    original: string,
    id: string = randomUUID(),
    provenance = "Confirmed by user",
  ) {
    if (
      value.start &&
      value.end &&
      value.end.toLowerCase() !== "present" &&
      value.end < value.start
    )
      throw new Error("The end date must follow the start.");
    const previous = this.portfolio().find((item) => item.id === id);
    const item = {
      ...value,
      id,
      original: previous?.original || original,
      provenance: previous?.provenance ?? provenance,
      updatedAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        "INSERT INTO portfolio VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
      )
      .run(id, JSON.stringify(item));
    return item;
  }

  writingProfile(): WritingProfile | null {
    const row = this.db
      .prepare("SELECT value FROM settings WHERE key='writingProfile'")
      .get();
    return row ? (JSON.parse(String(row.value)) as WritingProfile) : null;
  }

  saveWritingProfile(profile: WritingProfile | null) {
    if (!profile) {
      this.db.prepare("DELETE FROM settings WHERE key='writingProfile'").run();
      return;
    }
    this.db
      .prepare(
        "INSERT INTO settings VALUES ('writingProfile',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      )
      .run(JSON.stringify(profile));
  }

  media(): Media[] {
    return this.db
      .prepare(
        "SELECT id,name,kind,record_id AS recordId,length(content) AS bytes FROM portfolio_media ORDER BY rowid DESC",
      )
      .all()
      .map((row) => ({
        id: String(row.id),
        name: String(row.name),
        kind: String(row.kind),
        recordId: row.recordId === null ? null : String(row.recordId),
        bytes: Number(row.bytes),
      }));
  }

  saveMedia(
    name: string,
    kind: string,
    content: Uint8Array,
    recordId: string | null,
  ) {
    this.db
      .prepare("INSERT INTO portfolio_media VALUES (?,?,?,?,?)")
      .run(randomUUID(), recordId, name, kind, content);
  }

  mediaContent(id: string) {
    const row = this.db
      .prepare("SELECT content FROM portfolio_media WHERE id=?")
      .get(id);
    return row?.content instanceof Uint8Array ? row.content : null;
  }

  transaction<T>(work: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const value = work();
      this.db.exec("COMMIT");
      return value;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  private rows<T>(query: string): T[] {
    return this.db
      .prepare(query)
      .all()
      .map(({ data }) => JSON.parse(String(data)) as T);
  }
  campaigns() {
    return this.rows<Campaign>(
      "SELECT data FROM campaigns ORDER BY rowid DESC",
    );
  }
  runs() {
    return this.rows<Run>(
      "SELECT data FROM runs ORDER BY rowid DESC LIMIT 100",
    );
  }
  sources() {
    return this.rows<Source>("SELECT data FROM sources ORDER BY rowid DESC");
  }
  facts() {
    return this.rows<Fact>("SELECT data FROM facts ORDER BY rowid DESC");
  }
  answers() {
    return this.rows<Answer>("SELECT data FROM answers ORDER BY rowid DESC");
  }
  knowledge() {
    return this.rows<Knowledge>(
      "SELECT data FROM knowledge ORDER BY rowid DESC",
    );
  }
  applications() {
    return this.rows<Application>(
      "SELECT data FROM applications ORDER BY rowid DESC",
    );
  }
  snapshots() {
    return this.rows<SourceSnapshot>(
      "SELECT data FROM snapshots ORDER BY rowid DESC LIMIT 50",
    ).map(({ url, parent, title, fetchedAt, digest }) => ({
      url,
      parent,
      title,
      fetchedAt,
      digest,
    }));
  }

  saveCampaign(campaign: Omit<Campaign, "id" | "updatedAt"> & { id?: string }) {
    const value = {
      ...campaign,
      id: campaign.id ?? randomUUID(),
      filters: validateFilters(campaign.filters),
      updatedAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        "INSERT INTO campaigns(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
      )
      .run(value.id, JSON.stringify(value));
    return value;
  }

  createRun(
    campaignId: string,
    filters: Filters,
    search?: JobSearch,
    researchPrompt?: string,
    name?: string,
  ) {
    const result = this.db
      .prepare("SELECT data FROM campaigns WHERE id=?")
      .get(campaignId);
    if (!result) throw new Error("Save the campaign before creating a run.");
    const campaign = JSON.parse(String(result.data)) as Campaign;
    const value = {
      id: randomUUID(),
      name,
      campaignId,
      campaignName: campaign.name,
      filters: validateFilters(filters),
      researchPrompt: researchPrompt ?? campaign.researchPrompt,
      search,
      createdAt: new Date().toISOString(),
    };
    this.db
      .prepare("INSERT INTO runs VALUES(?,?,?)")
      .run(value.id, campaignId, JSON.stringify(value));
    return value;
  }

  queueSources(sources: Omit<Source, "status" | "lastRefreshed">[]) {
    const add = this.db.prepare("INSERT OR IGNORE INTO sources VALUES(?,?)");
    for (const source of sources)
      add.run(
        source.url,
        JSON.stringify({ ...source, status: "pending", lastRefreshed: null }),
      );
  }

  updateSource(url: string, status: Source["status"], lastRefreshed?: string) {
    const row = this.db
      .prepare("SELECT data FROM sources WHERE url=?")
      .get(url);
    if (!row) throw new Error("The source is no longer available.");
    const source = JSON.parse(String(row.data)) as Source;
    const next = {
      ...source,
      status,
      lastRefreshed: lastRefreshed ?? source.lastRefreshed,
    };
    this.db
      .prepare("UPDATE sources SET data=? WHERE url=?")
      .run(JSON.stringify(next), url);
    return next;
  }

  storeRefresh(
    url: string,
    snapshots: SourceSnapshot[],
    discoveries: Omit<Source, "status" | "lastRefreshed">[],
  ) {
    this.transaction(() => {
      const add = this.db.prepare(
        "INSERT OR IGNORE INTO snapshots VALUES(?,?,?)",
      );
      for (const snapshot of snapshots)
        add.run(snapshot.url, snapshot.digest, JSON.stringify(snapshot));
      this.queueSources(discoveries);
      this.updateSource(url, "connected", new Date().toISOString());
    });
  }

  sourceSnapshot(url: string, digest: string) {
    const row = this.db
      .prepare("SELECT data FROM snapshots WHERE url=? AND digest=?")
      .get(url, digest);
    return row ? (JSON.parse(String(row.data)) as SourceSnapshot) : null;
  }

  saveFact(input: Omit<Fact, "updatedAt">) {
    const value = { ...input, updatedAt: new Date().toISOString() };
    this.db
      .prepare(
        "INSERT INTO facts VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
      )
      .run(value.id, JSON.stringify(value));
  }

  saveAnswer(input: Omit<Answer, "normalized" | "updatedAt">) {
    const normalized = normalize(input.question);
    if (!normalized)
      throw new Error("Enter a question with letters or numbers.");
    const scope = normalize(input.scope);
    const prior = this.db
      .prepare("SELECT id FROM answers WHERE normalized=? AND scope=?")
      .get(normalized, scope);
    const value = {
      ...input,
      id: String(prior?.id ?? input.id),
      normalized,
      updatedAt: new Date().toISOString(),
    };
    if (
      prior &&
      input.id !== value.id &&
      this.answers().some(({ id }) => id === input.id)
    )
      throw new Error("An answer already exists for this question and scope.");
    this.db
      .prepare(
        "INSERT INTO answers VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET normalized=excluded.normalized, scope=excluded.scope, data=excluded.data",
      )
      .run(value.id, normalized, scope, JSON.stringify(value));
  }

  saveKnowledge(input: Omit<Knowledge, "id" | "recordedAt">) {
    const value = {
      ...input,
      id: randomUUID(),
      recordedAt: new Date().toISOString(),
    };
    this.db
      .prepare("INSERT INTO knowledge VALUES(?,?)")
      .run(value.id, JSON.stringify(value));
  }

  reconcile(inputs: Omit<ApplicationEvent, "id" | "importedAt">[]) {
    const recordedAt = new Date().toISOString();
    return this.transaction(() => {
      let added = 0;
      const ambiguous: string[] = [];
      for (const input of inputs) {
        const employer = normalize(input.employer);
        const role = normalize(input.role);
        const requisition = normalize(input.requisition);
        if (!employer || !role)
          throw new Error(
            "Enter an employer and role with letters or numbers.",
          );
        const dedupe = input.externalId
          ? JSON.stringify([input.source, input.externalId])
          : JSON.stringify([
              input.source,
              employer,
              role,
              requisition,
              input.status,
              input.date,
            ]);
        if (
          this.db
            .prepare("SELECT 1 FROM application_events WHERE dedupe_key=?")
            .get(dedupe)
        )
          continue;
        const records = this.applications().filter(
          (record) => normalize(record.employer) === employer,
        );
        const matches = records.filter(
          (record) => normalize(record.role) === role,
        );
        const byRequisition = requisition
          ? records.find(
              (record) => normalize(record.requisition) === requisition,
            )
          : undefined;
        const manualMatch =
          input.source === "Manual" && !requisition && matches.length === 1
            ? matches[0]
            : undefined;
        if (
          !byRequisition &&
          !manualMatch &&
          matches.length &&
          (!requisition || matches.some((record) => !record.requisition))
        ) {
          ambiguous.push(`${input.employer} · ${input.role}`);
          continue;
        }
        const event = { ...input, id: randomUUID(), importedAt: recordedAt };
        const application: Application = byRequisition ??
          manualMatch ?? {
            id: randomUUID(),
            employer: input.employer,
            role: input.role,
            requisition: input.requisition,
            status: input.status,
            events: [],
          };
        application.events.push(event);
        application.events.sort((a, b) => a.date.localeCompare(b.date));
        application.status = application.events.at(-1)!.status;
        const key = JSON.stringify([
          employer,
          normalize(application.requisition) ||
            `role:${normalize(application.role)}`,
        ]);
        this.db
          .prepare(
            "INSERT INTO applications VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
          )
          .run(application.id, key, JSON.stringify(application));
        this.db
          .prepare("INSERT INTO application_events VALUES(?,?)")
          .run(dedupe, application.id);
        added++;
      }
      return { added, ambiguous };
    });
  }

  remove(collection: "facts" | "answers" | "knowledge", id: string) {
    const statements = {
      facts: "DELETE FROM facts WHERE id=?",
      answers: "DELETE FROM answers WHERE id=?",
      knowledge: "DELETE FROM knowledge WHERE id=?",
    };
    this.db.prepare(statements[collection]).run(id);
  }
}
