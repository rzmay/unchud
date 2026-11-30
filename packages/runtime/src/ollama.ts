import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { basename, join } from "node:path";
import { homedir } from "node:os";
import { constants } from "node:fs";
import { cp, lstat, mkdtemp, rename, rm } from "node:fs/promises";
import { z } from "zod";
import { modelId, type Progress } from "./contracts.js";
import { compatibleOllama, systemEnv } from "./install.js";

const tags = z.object({
  models: z.array(
    z.object({
      name: z.string(),
      digest: z.string(),
      size: z.number().nonnegative(),
      details: z
        .object({ quantization_level: z.string().optional() })
        .optional(),
    }),
  ),
});
const processList = z.object({
  models: z.array(
    z.object({ name: z.string(), size: z.number().nonnegative() }),
  ),
});
const metadata = z.object({
  capabilities: z.array(z.string()).default([]),
  remote_model: z.string().optional(),
  remote_host: z.string().optional(),
  model_info: z.record(z.string(), z.unknown()).default({}),
});
const generated = z.object({
  message: z.object({ content: z.string() }),
  done: z.literal(true),
  prompt_eval_count: z.number().optional(),
  prompt_eval_duration: z.number().optional(),
  eval_count: z.number().optional(),
  eval_duration: z.number().optional(),
});
const part = z.object({
  error: z.string().optional(),
  status: z.string().optional(),
  digest: z.string().optional(),
  completed: z.number().optional(),
  total: z.number().optional(),
});

export const externalOrigin = "http://127.0.0.1:11434";

export class OllamaClient {
  constructor(
    readonly origin: string,
    private readonly transport: typeof fetch = fetch,
  ) {
    const url = new URL(origin);
    if (
      url.origin !== origin ||
      url.protocol !== "http:" ||
      url.hostname !== "127.0.0.1"
    )
      throw new Error("Ollama requires a loopback HTTP origin.");
  }

  private async fetch(
    path: string,
    signal: AbortSignal,
    body?: unknown,
    method = "POST",
  ) {
    const response = await this.transport(this.origin + path, {
      redirect: "error",
      signal,
      ...(body !== undefined && {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
    if (!response.ok)
      throw new Error(`Ollama ${path} returned HTTP ${response.status}.`);
    return response;
  }

  async version(signal: AbortSignal) {
    const res = await this.fetch("/api/version", signal);
    return z.object({ version: z.string().max(40) }).parse(await res.json())
      .version;
  }

  async models(signal: AbortSignal) {
    const res = await this.fetch("/api/tags", signal);
    return tags
      .parse(await res.json())
      .models.filter(({ name }) => modelId.safeParse(name).success)
      .map(({ name, digest, size, details }) => ({
        name,
        digest,
        size,
        quantization: details?.quantization_level ?? "",
      }));
  }

  async loaded(signal: AbortSignal) {
    return processList.parse(await (await this.fetch("/api/ps", signal)).json())
      .models;
  }

  async show(name: string, signal: AbortSignal) {
    const res = await this.fetch("/api/show", signal, {
      model: modelId.parse(name),
    });
    const data = metadata.parse(await res.json());
    if (
      data.remote_host ||
      data.remote_model ||
      !data.capabilities.includes("completion")
    )
      throw new Error(
        "Choose an installed model with local text generation support.",
      );
    return data;
  }

  async pull(
    name: string,
    signal: AbortSignal,
    progress: (value: Progress) => void,
  ) {
    const res = await this.fetch("/api/pull", signal, {
      model: modelId.parse(name),
      stream: true,
    });
    if (!res.body) throw new Error("Ollama did not provide download progress.");
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = "";
    let complete = false;
    const layers = new Map<string, { bytes: number; total: number }>();
    const consume = (line: string) => {
      if (!line.trim()) return;
      const event = part.parse(JSON.parse(line));
      if (event.error)
        throw new Error(
          "Ollama could not download the selected model. Check your connection and available disk space.",
        );
      if (event.status === "success") complete = true;
      if (event.digest && event.total !== undefined)
        layers.set(event.digest, {
          bytes: event.completed ?? 0,
          total: event.total,
        });
      progress({
        phase: "Downloading",
        detail: event.digest
          ? "Downloading model data…"
          : "Preparing or verifying model data…",
        ...(layers.size > 0 && {
          bytes: [...layers.values()].reduce(
            (sum, layer) => sum + layer.bytes,
            0,
          ),
          total: [...layers.values()].reduce(
            (sum, layer) => sum + layer.total,
            0,
          ),
        }),
      });
    };
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        const lines = (pending + chunk.value).split("\n");
        pending = lines.pop() ?? "";
        if (pending.length > 100_000)
          throw new Error("Ollama sent an oversized download progress event.");
        lines.forEach(consume);
      }
      consume(pending);
      if (!complete)
        throw new Error(
          "Download ended before Ollama confirmed success. Retry to resume.",
        );
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }

  async remove(name: string, signal: AbortSignal) {
    await this.fetch(
      "/api/delete",
      signal,
      { model: modelId.parse(name) },
      "DELETE",
    );
  }

  async chat(
    name: string,
    prompt: string,
    schema: Record<string, unknown>,
    options: { context: number; keepAlive: number; maxOutput?: number },
    signal: AbortSignal,
  ) {
    const res = await this.fetch("/api/chat", signal, {
      model: modelId.parse(name),
      messages: [{ role: "user", content: prompt }],
      stream: false,
      ...(name.startsWith("gpt-oss:") && { think: "low" }),
      format: schema,
      options: {
        num_ctx: options.context,
        num_predict: options.maxOutput ?? 512,
        temperature: 0,
      },
      keep_alive: options.keepAlive,
    });
    return generated.parse(await res.json());
  }

  async unload(model: string, signal: AbortSignal) {
    await this.fetch("/api/generate", signal, {
      model: modelId.parse(model),
      keep_alive: 0,
      stream: false,
    });
  }
}

export class OllamaService {
  #child?: ChildProcess;
  #client?: OllamaClient;
  readonly external: OllamaClient;
  constructor(
    readonly root: string,
    external = new OllamaClient(externalOrigin),
  ) {
    this.external = external;
  }

  async discover(signal: AbortSignal) {
    const client = this.#client ?? this.external;
    const polling = AbortSignal.any([signal, AbortSignal.timeout(1000)]);
    const version = await client.version(polling).catch(() => undefined);
    if (!version) return;
    return {
      client,
      version,
      owner:
        client === this.external ? ("external" as const) : ("managed" as const),
    };
  }

  async ensure(binary: string | undefined, signal: AbortSignal) {
    const detected = await this.discover(signal);
    if (detected && compatibleOllama(detected.version)) return detected;
    if (!binary)
      throw new Error("Provision Ollama before starting local inference.");
    if (this.#child) await this.stop();
    const server = createServer();
    const [port] = await new Promise<[number]>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        server.close((error) =>
          error || !address || typeof address === "string"
            ? reject(error ?? new Error("Could not allocate local port."))
            : resolve([address.port]),
        );
      });
    });
    signal.throwIfAborted();
    if (process.platform === "darwin") await cloneExistingModels(this.root);
    signal.throwIfAborted();
    const client = new OllamaClient(`http://127.0.0.1:${port}`);
    const child = spawn(binary, ["serve"], {
      stdio: "ignore",
      env: {
        ...systemEnv,
        HOME: this.root,
        OLLAMA_HOST: `127.0.0.1:${port}`,
        OLLAMA_MODELS: join(this.root, "models"),
        OLLAMA_NO_CLOUD: "1",
        OLLAMA_MAX_LOADED_MODELS: "1",
        OLLAMA_NUM_PARALLEL: "1",
      },
    });
    this.#child = child;
    let failure = false;
    child.once("error", () => {
      failure = true;
    });
    child.once("close", () => {
      if (this.#child === child) {
        this.#child = undefined;
        this.#client = undefined;
      }
    });
    try {
      for (
        let attempt = 0;
        attempt < 60 && !failure && child.exitCode === null;
        attempt++
      ) {
        const version = await client
          .version(AbortSignal.any([signal, AbortSignal.timeout(500)]))
          .catch(() => undefined);
        if (
          version &&
          compatibleOllama(version) &&
          child.exitCode === null &&
          !failure
        ) {
          this.#client = client;
          return { client, version, owner: "managed" as const };
        }
        await delay(250, undefined, { signal });
      }
      throw new Error(
        "Ollama did not start. Use Repair runtime or refresh the service diagnostics.",
      );
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  async stop() {
    const child = this.#child;
    if (
      !child ||
      child.exitCode !== null ||
      child.signalCode !== null ||
      !child.pid
    )
      return;
    const closed = once(child, "close").catch(() => []);
    child.kill("SIGTERM");
    const timer = setTimeout(() => child.kill("SIGKILL"), 2000);
    await closed;
    clearTimeout(timer);
  }
}

// Clone on APFS so the private service can reuse weights without modifying the user's store.
async function cloneExistingModels(root: string) {
  const external = join(homedir(), ".ollama/models");
  const own = join(root, "models");
  if (
    (await lstat(own).catch(() => null)) ||
    !(await lstat(external).catch(() => null))?.isDirectory()
  )
    return;
  const staging = await mkdtemp(join(root, ".models-"));
  try {
    for (const name of ["blobs", "manifests"]) {
      await cp(join(external, name), join(staging, name), {
        recursive: true,
        mode: constants.COPYFILE_FICLONE_FORCE,
        filter: async (source) => {
          const info = await lstat(source);
          return (
            info.isDirectory() ||
            (info.isFile() &&
              (name === "manifests" ||
                /^sha256-[0-9a-f]{64}$/.test(basename(source))))
          );
        },
      });
    }
    await rename(staging, own);
  } catch {
    // Unsupported filesystems and incomplete caches fall back to the empty managed store.
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
