import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  defaultFilters,
  filterPatch,
  mergeFilters,
} from "../dist/node/packages/career/src/campaigns.js";
import { pins } from "../dist/node/packages/runtime/src/install.js";
import { RuntimeManager } from "../dist/node/packages/runtime/src/manager.js";

const root = await mkdtemp(join(tmpdir(), "unchud-live-"));
const manager = new RuntimeManager(
  root,
  resolve("openclaw/workspace"),
  resolve("runtime-dist/openclaw"),
);
let previous;
const progress = (event) => {
  if (previous !== event.detail) console.log(event.detail);
  previous = event.detail;
};
try {
  if (process.argv.includes("--fresh")) {
    const signal = AbortSignal.timeout(600_000);
    await manager.installations.install("ollama", signal, progress);
    await manager.installations.install("openclaw", signal, progress);
    const binaries = await manager.installations.detect(signal);
    for (const component of ["node", "ollama", "openclaw"]) {
      if (
        binaries[component]?.owner !== "managed" ||
        binaries[component].version !== pins[component].version
      )
        throw new Error(
          `Fresh provisioning did not detect the pinned ${component} component.`,
        );
    }
    console.log("Verified all three pinned managed runtimes.");
  } else if (process.argv.includes("--provision")) {
    await manager.act({ type: "provision", approved: true }, progress);
  } else {
    await manager.act({ type: "restart" });
  }
  const model = process.env.UNCHUD_TEST_MODEL ?? "gpt-oss:20b";
  await manager.act({ type: "select", model });
  if (!process.argv.includes("--agent-only")) {
    const measured = await manager.act({ type: "benchmark" }, progress);
    console.log(JSON.stringify(measured.benchmark, null, 2));
    if (
      !measured.benchmark?.valid ||
      !measured.benchmark.extractionCorrect ||
      !measured.benchmark.matchCorrect
    )
      throw new Error("The benchmark fixture did not pass.");
  }
  if (process.argv.includes("--career")) {
    const base = {
      ...defaultFilters,
      excludedEmployers: ["Fictional employer"],
    };
    const patch = await manager.inferStructured(
      "Return a campaign patch that adds Toronto to preferred locations. Keep all other fields unchanged. Empty clear and replaceLists arrays.",
      filterPatch,
    );
    const filters = mergeFilters(base, patch);
    if (
      !filters.preferredLocations.includes("Toronto") ||
      filters.excludedEmployers[0] !== "Fictional employer"
    )
      throw new Error("Live campaign patch did not preserve the baseline.");
    console.log("Verified a local structured campaign patch.");
  }
  const checked = await manager.act({ type: "agent" }, progress);
  console.log(JSON.stringify(checked.agent, null, 2));
} finally {
  await manager.shutdown();
  await rm(root, { recursive: true, force: true });
}
