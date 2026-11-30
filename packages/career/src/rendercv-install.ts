import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { download } from "../../runtime/src/install.js";
import { basePath, executable, run } from "../../runtime/src/process.js";

const uv = {
  url: "https://github.com/astral-sh/uv/releases/download/0.13.10/uv-aarch64-apple-darwin.tar.gz",
  sha256: "e419bf07533bdbf48795fc793601c834dd79db57a8c49ce8e25cfe3a8639958d",
  bytes: 32_000_000,
};
export class RenderCvInstall {
  #active?: Promise<void>;
  constructor(
    readonly directory: string,
    readonly constraints: string,
  ) {}
  binary() {
    return join(this.directory, "bin", "rendercv");
  }
  install() {
    this.#active ??= this.provision().finally(() => {
      this.#active = undefined;
    });
    return this.#active;
  }
  private async provision() {
    if (process.platform !== "darwin" || process.arch !== "arm64")
      throw new Error("Managed RenderCV setup supports Apple Silicon Macs.");
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const bootstrap = join(this.directory, "uv");
    const signal = AbortSignal.timeout(240_000);
    const env = {
      PATH: basePath,
      HOME: this.directory,
      TMPDIR: this.directory,
      UV_PYTHON_INSTALL_DIR: join(this.directory, "python"),
      UV_TOOL_DIR: join(this.directory, "tools"),
      UV_TOOL_BIN_DIR: join(this.directory, "bin"),
      UV_CACHE_DIR: join(this.directory, "cache"),
      UV_PYTHON_DOWNLOADS: "automatic",
      NO_COLOR: "1",
    };
    if (!(await executable(bootstrap))) {
      const staging = await mkdtemp(join(this.directory, "fetch-"));
      try {
        const archive = join(staging, "uv.tar.gz");
        await download(uv, archive, signal, () => {});
        await run(
          "/usr/bin/tar",
          ["-xzf", archive, "-C", staging, "--strip-components", "1"],
          env,
          signal,
          staging,
        );
        await rename(join(staging, "uv"), bootstrap);
      } finally {
        await rm(staging, { recursive: true, force: true });
      }
    }
    try {
      await run(
        bootstrap,
        [
          "--no-config",
          "tool",
          "install",
          "--reinstall",
          "--managed-python",
          "--python",
          "3.13",
          "--no-build",
          "--constraint",
          this.constraints,
          "rendercv[full]==2.8",
        ],
        env,
        signal,
        this.directory,
      );
      const version = await run(
        this.binary(),
        ["--version"],
        env,
        signal,
        this.directory,
        true,
      );
      if (!/\bv2\.8\b/.test(version))
        throw new Error("Unexpected RenderCV version.");
    } catch (error) {
      throw new Error(
        "The managed RenderCV setup did not complete. Check your connection and retry.",
        { cause: error },
      );
    }
  }
}
