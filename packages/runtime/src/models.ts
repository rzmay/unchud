import type { Hardware, Model } from "./contracts.js";

const GB = 1_000_000_000;
export const GiB = 2 ** 30;
export const presets = [
  {
    id: "qwen3.5:4b",
    label: "Qwen 3.5 4B",
    memory: 8,
    bytes: 4 * GB,
    quantization: "Q4_K_M",
    license: "Apache 2.0",
    vision: true,
  },
  {
    id: "qwen3.5:9b",
    label: "Qwen 3.5 9B",
    memory: 16,
    bytes: 7.6 * GB,
    quantization: "Q4_K_M",
    license: "Apache 2.0",
    vision: true,
  },
  {
    id: "gpt-oss:20b",
    label: "GPT-OSS 20B",
    memory: 24,
    bytes: 14 * GB,
    quantization: "MXFP4",
    license: "Apache 2.0",
    vision: false,
  },
  {
    id: "qwen3.5:35b",
    label: "Qwen 3.5 35B-A3B",
    memory: 32,
    bytes: 22 * GB,
    quantization: "Q4_K_M",
    license: "Apache 2.0",
    vision: true,
  },
] as const;

export function recommend(hardware: Hardware, installed: Model[]) {
  const fits = presets.filter(
    (model) =>
      hardware.memory >= model.memory * GiB &&
      hardware.available >= model.bytes + 1.5 * GiB &&
      (installed.some(({ name }) => name === model.id) ||
        hardware.storage >= model.bytes + 2 * GiB),
  );
  return (
    ["gpt-oss:20b", "qwen3.5:9b", "qwen3.5:4b", "qwen3.5:35b"].find(
      (id) =>
        fits.some((model) => model.id === id) &&
        installed.some(({ name }) => name === id),
    ) ??
    ["qwen3.5:9b", "qwen3.5:4b", "gpt-oss:20b", "qwen3.5:35b"].find((id) =>
      fits.some((model) => model.id === id),
    ) ??
    null
  );
}
