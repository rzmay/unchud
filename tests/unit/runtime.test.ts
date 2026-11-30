import { describe, expect, it } from "vitest";
import {
  request,
  type Hardware,
} from "../../packages/runtime/src/contracts.js";
import { GiB, recommend } from "../../packages/runtime/src/models.js";
import {
  compatibleOllama,
  ollamaCliVersion,
  dependencyStates,
} from "../../packages/runtime/src/install.js";
import { isolatedConfig } from "../../packages/runtime/src/openclaw.js";

const hardware: Hardware = {
  platform: "darwin",
  arch: "arm64",
  version: "26.0",
  cores: 12,
  cpu: "Apple",
  memory: 32 * GiB,
  available: 22 * GiB,
  storage: 70 * GiB,
  unified: true,
  pressure: "normal",
};

describe("runtime policy", () => {
  it("prefers installed GPT-OSS where it fits and avoids choosing the largest model by default", () => {
    expect(recommend(hardware, [])).toBe("qwen3.5:9b");
    expect(
      recommend(hardware, [
        {
          name: "gpt-oss:20b",
          digest: "verified",
          size: 14e9,
          quantization: "MXFP4",
        },
      ]),
    ).toBe("gpt-oss:20b");
    expect(recommend({ ...hardware, available: 512e6 }, [])).toBeNull();
  });

  it("requires confirmation and rejects remote tags and malformed values", () => {
    expect(
      request.safeParse({ type: "remove", model: "gpt-oss:20b" }).success,
    ).toBe(false);
    expect(
      request.safeParse({
        type: "pull",
        model: "gpt-oss:20b-cloud",
        approved: true,
      }).success,
    ).toBe(false);
    expect(
      request.safeParse({ type: "select", model: "foo/../bar:tag" }).success,
    ).toBe(false);
    expect(
      request.safeParse({ type: "options", context: 8192, keepAlive: -1 })
        .success,
    ).toBe(false);
  });

  it("keeps third-party service ownership and reports incompatible versions", () => {
    expect(compatibleOllama("0.40.18")).toBe(true);
    expect(compatibleOllama("0.39.99")).toBe(false);
    expect(
      dependencyStates({}, { version: "0.39.0", owner: "external" })[0],
    ).toMatchObject({ owner: "external", state: "incompatible" });
  });

  it("distinguishes the CLI version from a different running daemon", () => {
    expect(
      ollamaCliVersion(
        "ollama version is 0.40.19\nWarning: client version is 0.40.18",
      ),
    ).toBe("0.40.18");
  });

  it("denies all tools, registers only the Ollama provider and configures no fallback", () => {
    const config = isolatedConfig(
      "/tmp/workspace",
      "gpt-oss:20b",
      "http://127.0.0.1:11434",
      8192,
    );
    expect(config.tools.deny).toEqual(["*"]);
    expect(config.browser.enabled).toBe(false);
    expect(config.plugins.allow).toEqual(["ollama"]);
    expect(config.agents.defaults.model.fallbacks).toEqual([]);
    expect(config.models.providers.ollama.models[0].input).toEqual(["text"]);
  });
});
