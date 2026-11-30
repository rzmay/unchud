import { z } from "zod";

export const modelId = z
  .string()
  .max(180)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._/-]*:[a-zA-Z0-9][a-zA-Z0-9._-]*$/)
  .refine(
    (value) =>
      !value.split(/[:/]/).some((part) => part === "." || part === "..") &&
      !/cloud/i.test(value),
    "Choose a local model tag.",
  );

export const request = z.discriminatedUnion("type", [
  z.object({ type: z.literal("inspect") }),
  z.object({ type: z.literal("cancel") }),
  z.object({ type: z.literal("provision"), approved: z.literal(true) }),
  z.object({ type: z.literal("restart") }),
  z.object({ type: z.literal("select"), model: modelId }),
  z.object({
    type: z.literal("pull"),
    model: modelId,
    approved: z.literal(true),
  }),
  z.object({
    type: z.literal("remove"),
    model: modelId,
    approved: z.literal(true),
  }),
  z.object({ type: z.literal("benchmark") }),
  z.object({ type: z.literal("agent") }),
  z.object({
    type: z.literal("options"),
    context: z.number().int().min(4096).max(32768),
    keepAlive: z.number().int().min(0).max(1800),
  }),
]);

export type Request = z.infer<typeof request>;
export type Progress = {
  phase: string;
  detail: string;
  bytes?: number;
  total?: number;
};

export type Hardware = {
  platform: string;
  arch: string;
  version: string;
  cores: number;
  cpu: string;
  memory: number;
  available: number;
  storage: number;
  unified: boolean;
  pressure: "normal" | "elevated" | "severe" | "unknown";
};

export type Dependency = {
  id: string;
  name: string;
  detail: string;
  version?: string;
  state:
    | "missing"
    | "detected"
    | "running"
    | "stopped"
    | "incompatible"
    | "unhealthy"
    | "bundled"
    | "deferred";
  owner: "managed" | "external" | "bundled" | "none";
};

export type Model = {
  name: string;
  digest: string;
  size: number;
  quantization: string;
};
export type Benchmark = {
  model: string;
  digest: string;
  hardware: Hardware;
  runtime: string;
  date: string;
  firstMs: number;
  warmMs: number;
  promptPerSecond: number;
  tokensPerSecond: number;
  extractionCorrect: boolean;
  matchCorrect: boolean;
  valid: boolean;
  loadedBytes: number | null;
};
export type AgentResult = {
  model: string;
  date: string;
  durationMs: number;
  text: string;
  skillDigest?: string;
  inputTokens?: number;
  outputTokens?: number;
};

export type Snapshot = {
  hardware: Hardware;
  dependencies: Dependency[];
  models: Model[];
  loaded: string[];
  selected: string | null;
  selectedDigest: string | null;
  recommended: string | null;
  benchmark: Benchmark | null;
  agent: AgentResult | null;
  context: number;
  keepAlive: number;
};

export type Reply =
  { ok: true; snapshot?: Snapshot } | { ok: false; message: string };
export type RuntimeBridge = {
  invoke: (request: Request) => Promise<Reply>;
  subscribe: (listener: (event: Progress) => void) => () => void;
};
