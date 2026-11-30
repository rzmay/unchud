import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { z } from "zod";
import { modelId } from "./contracts.js";

const hardware = z.object({
  platform: z.string(),
  arch: z.string(),
  version: z.string(),
  cores: z.number(),
  cpu: z.string(),
  memory: z.number(),
  available: z.number(),
  storage: z.number(),
  unified: z.boolean(),
  pressure: z.enum(["normal", "elevated", "severe", "unknown"]),
});
const benchmark = z.object({
  model: modelId,
  digest: z.string(),
  hardware,
  runtime: z.string(),
  date: z.string(),
  firstMs: z.number(),
  warmMs: z.number(),
  promptPerSecond: z.number(),
  tokensPerSecond: z.number(),
  extractionCorrect: z.boolean(),
  matchCorrect: z.boolean(),
  valid: z.boolean(),
  loadedBytes: z.number().nullable(),
});
const schema = z.object({
  selected: modelId.nullable().default(null),
  digest: z.string().nullable().default(null),
  context: z.number().int().min(4096).max(32768).default(8192),
  keepAlive: z.number().int().min(0).max(1800).default(120),
  benchmarks: z.array(benchmark).max(32).default([]),
  agent: z
    .object({
      model: modelId,
      date: z.string(),
      durationMs: z.number(),
      text: z.string(),
      skillDigest: z.string().optional(),
      inputTokens: z.number().optional(),
      outputTokens: z.number().optional(),
    })
    .nullable()
    .default(null),
});
export type Preferences = z.infer<typeof schema>;

export async function load(path: string): Promise<Preferences> {
  try {
    return schema.parse(JSON.parse(await readFile(path, "utf8")));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return schema.parse({});
    throw new Error(
      "Runtime preferences could not be read. Restore a valid preferences.json from the Unchud data folder.",
      { cause: error },
    );
  }
}
export async function save(path: string, preferences: Preferences) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(preferences), {
      mode: 0o600,
      flag: "wx",
    });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}
