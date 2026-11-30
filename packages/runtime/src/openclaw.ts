import { randomUUID } from "node:crypto";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import type { AgentResult, Model } from "./contracts.js";
import type { Binaries } from "./install.js";
import { systemEnv } from "./install.js";
import { basePath, run } from "./process.js";

const resultSchema = z.object({
  payloads: z.array(z.object({ text: z.string().optional() })),
  meta: z
    .object({
      aborted: z.boolean().optional(),
      error: z.unknown().optional(),
      agentMeta: z
        .object({
          usage: z
            .object({
              input: z.number().optional(),
              output: z.number().optional(),
            })
            .optional(),
        })
        .optional(),
    })
    .optional(),
});

export interface AgentRuntime {
  executeCheck(
    model: Model,
    origin: string,
    context: number,
    binaries: Binaries,
    signal: AbortSignal,
  ): Promise<AgentResult>;
}

export function isolatedConfig(
  workspace: string,
  model: string,
  origin: string,
  context: number,
) {
  return {
    agents: {
      defaults: {
        workspace,
        skipBootstrap: true,
        model: { primary: `ollama/${model}`, fallbacks: [] },
      },
    },
    models: {
      mode: "replace",
      providers: {
        ollama: {
          baseUrl: origin,
          api: "ollama",
          apiKey: "ollama-local",
          models: [
            {
              id: model,
              name: model,
              input: ["text"],
              contextWindow: context,
              maxTokens: 1024,
            },
          ],
        },
      },
    },
    tools: {
      deny: ["*"],
      elevated: { enabled: false },
      exec: { security: "deny", ask: "off" },
    },
    plugins: {
      allow: ["ollama"],
      slots: { memory: "none" },
      entries: { ollama: { enabled: true } },
    },
    browser: { enabled: false },
    discovery: { mdns: { mode: "off" } },
    skills: { allowBundled: [] },
  };
}

export class OpenClawCli implements AgentRuntime {
  readonly state: string;
  readonly workspace: string;
  constructor(
    root: string,
    readonly bundle: string,
  ) {
    this.state = join(root, "openclaw");
    this.workspace = join(this.state, "workspace");
  }

  async provision() {
    await mkdir(this.workspace, { recursive: true, mode: 0o700 });
    await cp(
      join(this.bundle, "AGENTS.md"),
      join(this.workspace, "AGENTS.md"),
      { force: true },
    );
    await rm(join(this.workspace, "skills/runtime-check"), {
      recursive: true,
      force: true,
    });
  }

  async executeCheck(
    model: Model,
    origin: string,
    context: number,
    binaries: Binaries,
    signal: AbortSignal,
    skill?: { instructions: string; digest: string },
  ) {
    if (!binaries.node || !binaries.openclaw)
      throw new Error(
        "Provision Node.js and OpenClaw before running the agent check.",
      );
    await this.provision();
    const configPath = join(this.state, "openclaw.json");
    await writeFile(
      configPath,
      JSON.stringify(
        isolatedConfig(this.workspace, model.name, origin, context),
      ),
      { mode: 0o600 },
    );
    const env = {
      ...systemEnv,
      HOME: this.state,
      OPENCLAW_HOME: this.state,
      OPENCLAW_STATE_DIR: this.state,
      OPENCLAW_CONFIG_PATH: configPath,
      OPENCLAW_SKIP_CHANNELS: "1",
      OPENCLAW_DISABLE_AUTO_UPDATE: "1",
      PATH: `${dirname(binaries.node.path)}:${basePath}`,
    };
    const cmd = (args: string[]) =>
      run(
        binaries.node!.path,
        [binaries.openclaw!.path, ...args],
        env,
        signal,
        this.workspace,
      );
    await cmd(["config", "validate", "--json"]).catch((error) => {
      signal.throwIfAborted();
      throw new Error(
        "The isolated OpenClaw profile failed configuration validation.",
        { cause: error },
      );
    });
    const start = performance.now();
    const raw = await cmd([
      "agent",
      "--local",
      "--json",
      "--session-id",
      randomUUID(),
      "--timeout",
      "180",
      "--message",
      "Unchud runtime check. Based only on this synthetic listing, extract the role title and location. Listing: Cedar Studio seeks a Data Engineer in Boston. Reply with a single JSON object with the exact keys title and location. Do not call any tools." +
        (skill ? `\nOptional formatting guidance:\n${skill.instructions}` : ""),
    ]).catch((error) => {
      signal.throwIfAborted();
      throw new Error(
        "OpenClaw could not complete the local check. Verify direct inference in the benchmark and try again.",
        { cause: error },
      );
    });
    const result = resultSchema.parse(JSON.parse(raw));
    if (result.meta?.aborted || result.meta?.error)
      throw new Error("OpenClaw reported an incomplete run.");
    const text = result.payloads
      .map((payload) => payload.text ?? "")
      .join("\n")
      .trim();
    const parsed = z
      .object({
        title: z.literal("Data Engineer"),
        location: z.literal("Boston"),
      })
      .strict()
      .safeParse(parseAgentJson(text));
    if (!parsed.success)
      throw new Error(
        "The agent replied, but its structured answer did not match the runtime fixture.",
      );
    return {
      model: model.name,
      date: new Date().toISOString(),
      durationMs: Math.round(performance.now() - start),
      text: JSON.stringify(parsed.data, null, 2),
      skillDigest: skill?.digest,
      inputTokens: result.meta?.agentMeta?.usage?.input,
      outputTokens: result.meta?.agentMeta?.usage?.output,
    };
  }
}

function parseAgentJson(text: string): unknown {
  try {
    return JSON.parse(text.replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1"));
  } catch {
    return null;
  }
}
