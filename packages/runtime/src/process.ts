import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access } from "node:fs/promises";

export const basePath = "/usr/bin:/bin:/usr/sbin:/sbin";
export async function executable(path: string) {
  return access(path, constants.X_OK).then(
    () => true,
    () => false,
  );
}

export function run(
  file: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  signal: AbortSignal,
  cwd?: string,
  includeStderr = false,
) {
  signal.throwIfAborted();
  return new Promise<string>((resolve, reject) => {
    const child = spawn(file, args, {
      cwd,
      env,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let overflow = false;
    let killTimer: NodeJS.Timeout | undefined;
    function kill(sig: NodeJS.Signals) {
      if (!child.pid) return;
      try {
        process.kill(-child.pid, sig);
      } catch {
        /* exited */
      }
    }
    function cancel() {
      kill("SIGTERM");
      killTimer ??= setTimeout(() => kill("SIGKILL"), 3000);
    }
    signal.addEventListener("abort", cancel, { once: true });
    const capture = (chunk: string) => {
      if (overflow) return;
      stdout += chunk;
      if (stdout.length > 2_000_000) {
        overflow = true;
        cancel();
      }
    };
    child.stdout.setEncoding("utf8").on("data", capture);
    if (includeStderr) child.stderr.setEncoding("utf8").on("data", capture);
    else child.stderr.resume();
    child.once("error", reject);
    child.once("close", (code) => {
      signal.removeEventListener("abort", cancel);
      clearTimeout(killTimer);
      if (signal.aborted) reject(signal.reason);
      else if (overflow)
        reject(new Error("Runtime output exceeded the allowed size."));
      else if (code !== 0)
        reject(new Error(`Runtime command failed (exit ${code ?? "signal"}).`));
      else resolve(stdout.trim());
    });
  });
}
