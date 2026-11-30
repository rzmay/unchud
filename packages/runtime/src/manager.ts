import { z } from "zod";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { benchmark } from "./benchmark.js";
import type { Progress, Request, Snapshot } from "./contracts.js";
import {
  supportsInstall,
  systemHardware,
  type HardwareInspector,
} from "./hardware.js";
import {
  compatibleOllama,
  dependencyStates,
  Installations,
} from "./install.js";
import { GiB, presets, recommend } from "./models.js";
import { OllamaService } from "./ollama.js";
import { OpenClawCli } from "./openclaw.js";
import { load, save } from "./preferences.js";

type SkillContext = { instructions: string; digest: string };
type Action = Exclude<Request, { type: "inspect" | "cancel" }>;
export class RuntimeManager {
  readonly installations: Installations;
  readonly ollama: OllamaService;
  readonly claw: OpenClawCli;
  readonly preferences: string;
  #active?: { controller: AbortController; done: Promise<unknown> };

  constructor(
    readonly root: string,
    workspace: string,
    manifest: string,
    readonly hardware: HardwareInspector = systemHardware,
    ollama = new OllamaService(root),
  ) {
    this.installations = new Installations(root, manifest);
    this.ollama = ollama;
    this.claw = new OpenClawCli(root, workspace);
    this.preferences = join(root, "preferences.json");
  }

  async inspect(signal = AbortSignal.timeout(45_000)): Promise<Snapshot> {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    const [hardware, binaries, service, prefs] = await Promise.all([
      this.hardware.inspect(this.root),
      this.installations.detect(signal),
      this.ollama.discover(signal),
      load(this.preferences),
    ]);
    const api = this.usable(service);
    const [models, loaded] = api
      ? await Promise.all([
          api.models(AbortSignal.any([signal, AbortSignal.timeout(2500)])),
          api.loaded(AbortSignal.any([signal, AbortSignal.timeout(2500)])),
        ])
      : [[], []];
    return {
      hardware,
      dependencies: dependencyStates(binaries, service),
      models,
      loaded: loaded.map(({ name }) => name),
      selected: prefs.selected,
      selectedDigest: prefs.digest,
      recommended: recommend(hardware, models),
      benchmark:
        prefs.benchmarks.find(
          (entry) =>
            entry.model === prefs.selected &&
            entry.digest ===
              models.find(({ name }) => name === prefs.selected)?.digest,
        ) ?? null,
      agent: prefs.agent?.model === prefs.selected ? prefs.agent : null,
      context: prefs.context,
      keepAlive: prefs.keepAlive,
    };
  }

  usable(service: Awaited<ReturnType<OllamaService["discover"]>>) {
    return service && compatibleOllama(service.version)
      ? service.client
      : undefined;
  }

  cancel() {
    this.#active?.controller.abort(new Error("Operation cancelled."));
  }

  act(
    action: Action,
    progress: (event: Progress) => void = () => {},
    skill?: SkillContext,
  ): Promise<Snapshot> {
    const timeout =
      action.type === "pull"
        ? 14_400_000
        : action.type === "provision"
          ? 1_800_000
          : 390_000;
    return this.exclusive(timeout, (signal) =>
      this.perform(action, signal, progress, skill),
    );
  }

  private exclusive<T>(
    timeout: number,
    work: (signal: AbortSignal) => Promise<T>,
  ) {
    if (this.#active)
      return Promise.reject(
        new Error("Finish or cancel the current runtime operation."),
      );
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(timeout),
    ]);
    const done = work(signal).finally(() => {
      this.#active = undefined;
    });
    this.#active = { controller, done };
    return done;
  }

  inferStructured<T>(
    prompt: string,
    schema: z.ZodType<T>,
    limits?: { timeoutMs?: number; maxOutput?: number },
  ) {
    return this.exclusive(limits?.timeoutMs ?? 180_000, async (signal) => {
      await mkdir(this.root, { recursive: true, mode: 0o700 });
      const prefs = await load(this.preferences);
      if (!prefs.selected)
        throw new Error("Select an installed local model in Models first.");
      const hardware = await this.hardware.inspect(this.root);
      if (hardware.pressure === "severe")
        throw new Error("Free up memory before running local inference.");
      const binaries = await this.installations.detect(signal);
      const runtime = await this.ollama.ensure(binaries.ollama?.path, signal);
      const models = await runtime.client.models(signal);
      const model = models.find(
        ({ name, digest }) =>
          name === prefs.selected && digest === prefs.digest,
      );
      if (!model)
        throw new Error(
          "The selected model is missing or changed. Select it again in Models.",
        );
      const metadata = await runtime.client.show(model.name, signal);
      const limit = Object.entries(metadata.model_info).find(
        ([key, value]) =>
          key.endsWith(".context_length") && typeof value === "number",
      )?.[1];
      const context =
        typeof limit === "number"
          ? Math.min(prefs.context, limit)
          : prefs.context;
      if (context < 4096)
        throw new Error(
          "Choose a local model with at least 4,096 context tokens.",
        );
      const format = z.toJSONSchema(schema);
      const options = {
        context,
        keepAlive: prefs.keepAlive,
        maxOutput: limits?.maxOutput ?? 1536,
      };
      for (const instruction of [
        prompt,
        prompt +
          "\nReturn only the JSON object or array specified by the schema.",
      ]) {
        const reply = await runtime.client.chat(
          model.name,
          instruction,
          format,
          options,
          signal,
        );
        try {
          const parsed = schema.safeParse(JSON.parse(reply.message.content));
          if (parsed.success) return parsed.data;
        } catch {
          // A truncated or malformed result is safe to retry once locally.
        }
      }
      throw new Error(
        "The local model did not return the expected structure. Review the prompt or enter the information manually.",
      );
    });
  }

  async shutdown() {
    this.cancel();
    await this.#active?.done.catch(() => {});
    await this.ollama.stop();
  }

  private async perform(
    action: Action,
    signal: AbortSignal,
    progress: (event: Progress) => void,
    skill?: SkillContext,
  ) {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    const prefs = await load(this.preferences);
    if (action.type === "options") {
      await save(this.preferences, {
        ...prefs,
        context: action.context,
        keepAlive: action.keepAlive,
      });
      return this.inspect(signal);
    }
    let binaries = await this.installations.detect(signal);
    const hardware = await this.hardware.inspect(this.root);
    if (action.type === "provision") {
      if (!supportsInstall(hardware))
        throw new Error(
          "Managed installation requires macOS 14 or newer on Apple Silicon.",
        );
      const service = await this.ollama.discover(signal);
      if (!binaries.ollama && !this.usable(service))
        await this.installations.install("ollama", signal, progress);
      if (!binaries.node) {
        await this.installations.install("node", signal, progress);
        binaries = await this.installations.detect(signal);
      }
      if (!binaries.openclaw)
        await this.installations.install("openclaw", signal, progress);
      progress({
        phase: "Configuring",
        detail: "Provisioning the isolated OpenClaw workspace…",
      });
      await this.claw.provision();
      binaries = await this.installations.detect(signal);
      if (!binaries.openclaw)
        throw new Error(
          "OpenClaw installation did not pass the version check.",
        );
    }
    if (action.type === "restart") await this.ollama.stop();
    const service = await this.ollama.ensure(binaries.ollama?.path, signal);
    if (action.type === "provision" || action.type === "restart")
      return this.inspect(signal);
    const client = service.client;
    if (action.type === "pull") {
      const preset = presets.find(({ id }) => id === action.model);
      if (!preset)
        throw new Error(
          "Only curated local model downloads are supported. Installed compatible models can also be selected.",
        );
      if (hardware.storage < preset.bytes + 2 * GiB)
        throw new Error("Free up disk space before downloading this model.");
      const installed = (await client.models(signal)).some(
        ({ name }) => name === action.model,
      );
      if (!installed) await client.pull(action.model, signal, progress);
    }
    const models = await client.models(signal);
    if (action.type === "remove") {
      if (!models.some(({ name }) => name === action.model))
        throw new Error("That model is no longer installed.");
      await client.remove(action.model, signal);
      if (prefs.selected === action.model)
        await save(this.preferences, {
          ...prefs,
          selected: null,
          digest: null,
          agent: null,
        });
      return this.inspect(signal);
    }
    const selected =
      action.type === "select" || action.type === "pull"
        ? action.model
        : prefs.selected;
    const model = models.find(({ name }) => name === selected);
    if (!model) throw new Error("Select an installed local model first.");
    const metadata = await client.show(model.name, signal);
    if (action.type === "select" || action.type === "pull") {
      if (
        service.owner === "managed" &&
        prefs.selected &&
        prefs.selected !== model.name &&
        (await client.loaded(signal)).some(
          ({ name }) => name === prefs.selected,
        )
      ) {
        await client.unload(prefs.selected, signal);
      }
      await save(this.preferences, {
        ...prefs,
        selected: model.name,
        digest: model.digest,
        agent:
          prefs.digest === model.digest && prefs.selected === model.name
            ? prefs.agent
            : null,
      });
    } else {
      if (prefs.digest !== model.digest)
        throw new Error(
          "The installed model changed. Select it again to confirm the new digest.",
        );
      if (hardware.pressure === "severe")
        throw new Error(
          "Memory pressure is severe. Free memory and retry inference.",
        );
      const limit = Object.entries(metadata.model_info).find(
        ([key, value]) =>
          key.endsWith(".context_length") && typeof value === "number",
      )?.[1];
      const context =
        typeof limit === "number"
          ? Math.min(prefs.context, limit)
          : prefs.context;
      if (context < 4096)
        throw new Error(
          "This model lacks the 4,096-token context required for the runtime check.",
        );
      if (action.type === "benchmark") {
        const result = await benchmark(
          client,
          model,
          hardware,
          service.version,
          { ...prefs, context },
          signal,
          progress,
        );
        await save(this.preferences, {
          ...prefs,
          benchmarks: [result, ...prefs.benchmarks].slice(0, 32),
        });
      } else {
        progress({
          phase: "Agent check",
          detail: "Running OpenClaw against the selected local model…",
        });
        const result = await this.claw.executeCheck(
          model,
          client.origin,
          context,
          binaries,
          signal,
          skill,
        );
        await save(this.preferences, { ...prefs, agent: result });
      }
    }
    return this.inspect(signal);
  }

  async startup() {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    const signal = AbortSignal.timeout(45_000);
    const binaries = await this.installations.detect(signal);
    // Only restart previously authorized, app-owned installations.
    if (
      binaries.ollama?.owner === "managed" ||
      (await load(this.preferences)).selected
    )
      await this.ollama.ensure(binaries.ollama?.path, signal);
  }
}
