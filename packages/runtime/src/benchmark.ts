import { z } from "zod";
import type { Benchmark, Hardware, Model, Progress } from "./contracts.js";
import type { OllamaClient } from "./ollama.js";

const expected = {
  title: "Data Engineer",
  remote: true,
  minSalary: 115000,
  meetsRequirements: true,
};
const result = z
  .object({
    title: z.string(),
    remote: z.boolean(),
    minSalary: z.number().int(),
    meetsRequirements: z.boolean(),
  })
  .strict();
const fixture = `Extract the title, remote status and minimum annual salary from the listing.
Applicant: SQL and Python experience, exactly four years in data engineering.
Listing: Data Engineer. Fully remote. USD 115,000–140,000 annually. Requires Python, SQL and three years of data engineering.
Set meetsRequirements based on the listed experience and skills. Return the result using the supplied JSON schema.`;

export async function benchmark(
  client: OllamaClient,
  model: Model,
  hardware: Hardware,
  runtime: string,
  options: { context: number; keepAlive: number },
  signal: AbortSignal,
  progress: (event: Progress) => void,
): Promise<Benchmark> {
  const chat = async () => {
    const start = performance.now();
    const value = await client.chat(
      model.name,
      fixture,
      z.toJSONSchema(result),
      { ...options, keepAlive: 300 },
      signal,
    );
    return { ...value, ms: Math.round(performance.now() - start) };
  };
  const decode = (content: string) => {
    try {
      return result.parse(JSON.parse(content));
    } catch {
      return null;
    }
  };
  progress({
    phase: "Benchmark",
    detail: "Measuring the first fixture request…",
  });
  const first = await chat();
  progress({
    phase: "Benchmark",
    detail: "Measuring warm inference and checking the response…",
  });
  const warm = await chat();
  const a = decode(first.message.content);
  const b = decode(warm.message.content);
  const values = [a, b];
  const loaded = await client.loaded(signal).catch(() => []);
  const rate = (count?: number, duration?: number) =>
    count && duration ? Math.round((10 * count * 1e9) / duration) / 10 : 0;
  return {
    model: model.name,
    digest: model.digest,
    hardware,
    runtime,
    date: new Date().toISOString(),
    firstMs: first.ms,
    warmMs: warm.ms,
    promptPerSecond: rate(warm.prompt_eval_count, warm.prompt_eval_duration),
    tokensPerSecond: rate(warm.eval_count, warm.eval_duration),
    valid: values.every(Boolean),
    extractionCorrect: values.every(
      (value) =>
        value?.title === expected.title &&
        value.remote === expected.remote &&
        value.minSalary === expected.minSalary,
    ),
    matchCorrect: values.every(
      (value) => value?.meetsRequirements === expected.meetsRequirements,
    ),
    loadedBytes: loaded.find(({ name }) => name === model.name)?.size ?? null,
  };
}
