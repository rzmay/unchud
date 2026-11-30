import os from "node:os";
import { statfs } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Hardware } from "./contracts.js";

const execute = promisify(execFile);
async function sysctl(key: string) {
  return (
    await execute("/usr/sbin/sysctl", ["-n", key], { timeout: 2000 })
  ).stdout.trim();
}

export interface HardwareInspector {
  inspect(path: string): Promise<Hardware>;
}

export const systemHardware: HardwareInspector = {
  async inspect(path) {
    const mac = process.platform === "darwin";
    const [storage, version, memory, pressure] = await Promise.all([
      statfs(path),
      mac
        ? sysctl("kern.osproductversion").catch(() =>
            execute("/usr/bin/sw_vers", ["-productVersion"], { timeout: 2000 })
              .then(({ stdout }) => stdout.trim())
              .catch(() => "unknown"),
          )
        : os.release(),
      mac
        ? execute("/usr/bin/memory_pressure", [], { timeout: 2500 })
            .then(({ stdout }) =>
              Number(
                stdout.match(
                  /System-wide memory free percentage:\s*(\d+)%/,
                )?.[1],
              ),
            )
            .catch(() => NaN)
        : NaN,
      mac ? sysctl("kern.memorystatus_vm_pressure_level").catch(() => "") : "",
    ]);
    return {
      platform: process.platform,
      arch: process.arch,
      version,
      cores: os.availableParallelism(),
      cpu: os.cpus()[0]?.model ?? process.arch,
      memory: os.totalmem(),
      available: Number.isFinite(memory)
        ? (os.totalmem() * memory) / 100
        : os.freemem(),
      storage: storage.bavail * storage.bsize,
      unified: mac && process.arch === "arm64",
      pressure:
        pressure === "4"
          ? "severe"
          : pressure === "2"
            ? "elevated"
            : pressure === "1"
              ? "normal"
              : "unknown",
    };
  },
};

export function supportsInstall(hardware: Hardware) {
  return (
    hardware.platform === "darwin" &&
    hardware.arch === "arm64" &&
    Number(hardware.version.split(".")[0]) >= 14
  );
}
