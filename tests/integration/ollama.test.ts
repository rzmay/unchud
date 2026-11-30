import { expect, it } from "vitest";
import { OllamaClient } from "../../packages/runtime/src/ollama.js";
import { benchmark } from "../../packages/runtime/src/benchmark.js";
import type {
  Hardware,
  Progress,
} from "../../packages/runtime/src/contracts.js";

const origin = "http://127.0.0.1:11434";

it("consumes split progress records and confirms completion", async () => {
  const source: typeof fetch = async () =>
    new Response(
      new ReadableStream({
        start(controller) {
          const encode = new TextEncoder();
          for (const chunk of [
            '{"digest":"a","comp',
            'leted":25,"total":50}\n{"digest":"b","completed":10,"total":10}\n',
            '{"status":"success"}',
          ])
            controller.enqueue(encode.encode(chunk));
          controller.close();
        },
      }),
    );
  const events: Progress[] = [];
  await new OllamaClient(origin, source).pull(
    "gpt-oss:20b",
    AbortSignal.timeout(1000),
    (event) => events.push(event),
  );
  expect(events.at(-1)).toMatchObject({ bytes: 35, total: 60 });
});

it("rejects incomplete downloads and remote model metadata", async () => {
  const pull = new OllamaClient(
    origin,
    async () => new Response('{"status":"pulling"}\n'),
  );
  await expect(
    pull.pull("gpt-oss:20b", AbortSignal.timeout(1000), () => {}),
  ).rejects.toThrow("confirmed success");
  const cloud = new OllamaClient(origin, async () =>
    Response.json({
      capabilities: ["completion"],
      remote_host: "https://example.org",
    }),
  );
  await expect(
    cloud.show("gpt-oss:20b", AbortSignal.timeout(1000)),
  ).rejects.toThrow("local text generation");
  expect(() => new OllamaClient("https://example.org")).toThrow("loopback");
});

it("benchmarks two requests and validates a structured result", async () => {
  let calls = 0;
  const source: typeof fetch = async (url, options) => {
    if (url === origin + "/api/ps")
      return Response.json({ models: [{ name: "gpt-oss:20b", size: 1024 }] });
    expect(url).toBe(origin + "/api/chat");
    expect(JSON.parse(String(options?.body)).format.type).toBe("object");
    calls++;
    return Response.json({
      done: true,
      message: {
        content: JSON.stringify({
          title: "Data Engineer",
          remote: true,
          minSalary: 115000,
          meetsRequirements: true,
        }),
      },
      prompt_eval_count: 10,
      prompt_eval_duration: 1e9,
      eval_count: 20,
      eval_duration: 1e9,
    });
  };
  const hardware: Hardware = {
    platform: "darwin",
    arch: "arm64",
    version: "26.0",
    cores: 12,
    cpu: "Apple",
    memory: 0,
    available: 0,
    storage: 0,
    unified: true,
    pressure: "normal",
  };
  const model = {
    name: "gpt-oss:20b",
    digest: "digest",
    size: 0,
    quantization: "",
  };
  const result = await benchmark(
    new OllamaClient(origin, source),
    model,
    hardware,
    "0.40.18",
    { context: 8192, keepAlive: 120 },
    AbortSignal.timeout(1000),
    () => {},
  );
  expect(calls).toBe(2);
  expect(result).toMatchObject({
    valid: true,
    extractionCorrect: true,
    matchCorrect: true,
    tokensPerSecond: 20,
    promptPerSecond: 10,
    loadedBytes: 1024,
    digest: "digest",
  });
});
