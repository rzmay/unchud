import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import {
  cp,
  mkdir,
  mkdtemp,
  rename,
  rm,
  readFile,
  readdir,
} from "node:fs/promises";
import { dirname, join, delimiter } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { tmpdir, homedir } from "node:os";
import { basePath, executable, run } from "./process.js";
import type { Dependency, Progress } from "./contracts.js";

export const pins = {
  node: {
    version: "24.22.3",
    bytes: 55_000_000,
    url: "https://nodejs.org/dist/v24.22.3/node-v24.22.3-darwin-arm64.tar.gz",
    sha256: "ff6e17d4874b76d272212b908cc020d6e815fba5a6c7eaaa06add725840307fd",
  },
  ollama: {
    version: "0.40.18",
    bytes: 221_000_000,
    url: "https://github.com/ollama/ollama/releases/download/v0.40.18/Ollama-darwin.zip",
    sha256: "1d990f4a8a76985c9defaa9a6ddd007556d117fd8ed586d7e9cbf25a6e9a4a23",
  },
  openclaw: {
    version: "2026.11.11",
    integrity:
      "sha512-WtdcNM9j4J65Uv/+0qoy44ydBLno1M2BN5S93kOZ1YYHGBJG9VsHT2TPmx1K1HnzjBbfMfEzL5RjTlRXN3TqTA==",
  },
} as const;

export const registry = [
  {
    id: "ollama",
    name: "Ollama",
    detail: "Local inference service",
    required: true,
  },
  {
    id: "node",
    name: "Node.js",
    detail: "OpenClaw execution runtime",
    required: true,
  },
  {
    id: "openclaw",
    name: "OpenClaw",
    detail: "On-demand agent runtime",
    required: true,
  },
  {
    id: "workspace",
    name: "Unchud workspace",
    detail: "Isolated instructions and runtime skill",
    required: true,
  },
  {
    id: "browser",
    name: "Browser runtime",
    detail: "Provisioned when browser workflows are available",
    required: false,
  },
  {
    id: "worker",
    name: "Background worker",
    detail: "Provisioned when persistent workflows are available",
    required: false,
  },
] as const;

type Installed = {
  path: string;
  version: string;
  owner: "managed" | "external";
};
export type Binaries = {
  node?: Installed;
  openclaw?: Installed;
  ollama?: Installed;
};
export const systemEnv = { PATH: basePath, TMPDIR: tmpdir() };
async function searchPaths() {
  const nvm = join(homedir(), ".nvm/versions/node");
  const versions = await readdir(nvm, { withFileTypes: true }).catch(() => []);
  return [
    ...new Set([
      "/opt/homebrew/bin",
      "/usr/local/bin",
      join(homedir(), ".local/bin"),
      ...(process.env.PATH ?? "")
        .split(delimiter)
        .filter((part) => part.startsWith("/")),
      ...versions
        .filter((entry) => entry.isDirectory() && /^v[0-9.]+$/.test(entry.name))
        .map((entry) => join(nvm, entry.name, "bin")),
    ]),
  ];
}

export function ollamaCliVersion(output: string) {
  return (
    output.match(/client version(?: is)?\s+(\d+\.\d+\.\d+)/i)?.[1] ??
    output.match(/(?:version(?: is)?)\s+(\d+\.\d+\.\d+)/i)?.[1]
  );
}

export function compatibleOllama(version: string) {
  const match = version.match(/^0\.(\d+)\.(\d+)$/);
  return !!match && Number(match[1]) >= 40;
}
function compatibleNode(version: string) {
  const match = version.match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return false;
  const [, major, minor, patch] = match.map(Number);
  return (
    (major === 24 && (minor > 22 || (minor === 22 && patch >= 1))) ||
    (major === 26 && (minor > 12 || (minor === 12 && patch >= 1)))
  );
}

export class Installations {
  readonly managed: string;
  constructor(
    readonly root: string,
    readonly assets: string,
  ) {
    this.managed = join(root, "runtime");
  }
  nodePath = () =>
    join(this.managed, `node-${pins.node.version}`, "bin", "node");
  ollamaPath = () =>
    join(
      this.managed,
      `ollama-${pins.ollama.version}`,
      "Ollama.app",
      "Contents",
      "Resources",
      "ollama",
    );
  clawPath = () =>
    join(
      this.managed,
      `openclaw-${pins.openclaw.version}`,
      "node_modules",
      "openclaw",
      "openclaw.mjs",
    );

  async detect(signal: AbortSignal): Promise<Binaries> {
    if (process.platform === "win32") return {};
    const search = await searchPaths();
    const probe = async (file: string, args: string[]) =>
      run(
        file,
        args,
        { ...systemEnv, HOME: this.root },
        AbortSignal.any([signal, AbortSignal.timeout(5000)]),
        undefined,
        true,
      ).catch(() => "");
    async function locate(
      paths: string[],
      match: (file: string) => Promise<string | false | undefined>,
    ) {
      for (const [index, path] of paths.entries()) {
        signal.throwIfAborted();
        if (!(await executable(path))) continue;
        const version = await match(path);
        if (version)
          return {
            path,
            version,
            owner: index === 0 ? ("managed" as const) : ("external" as const),
          };
      }
    }
    const [node, ollama] = await Promise.all([
      locate(
        [this.nodePath(), ...search.map((dir) => join(dir, "node"))],
        async (file) => {
          const version = await probe(file, ["--version"]);
          return compatibleNode(version) && version.replace(/^v/, "");
        },
      ),
      locate(
        [
          this.ollamaPath(),
          "/Applications/Ollama.app/Contents/Resources/ollama",
          join(homedir(), "Applications/Ollama.app/Contents/Resources/ollama"),
          ...search.map((dir) => join(dir, "ollama")),
        ],
        async (file) => {
          const version = ollamaCliVersion(await probe(file, ["--version"]));
          return version && compatibleOllama(version) && version;
        },
      ),
    ]);
    const openclaw = node
      ? await locate(
          [this.clawPath(), ...search.map((dir) => join(dir, "openclaw"))],
          async (file) =>
            (await probe(node.path, [file, "--version"])).includes(
              pins.openclaw.version,
            ) && pins.openclaw.version,
        )
      : undefined;
    return { node, openclaw, ollama };
  }

  async install(
    kind: "node" | "ollama" | "openclaw",
    signal: AbortSignal,
    progress: (p: Progress) => void,
  ) {
    await mkdir(this.managed, { recursive: true, mode: 0o700 });
    const staging = await mkdtemp(join(this.managed, ".install-"));
    const target = join(this.managed, `${kind}-${pins[kind].version}`);
    const tree = join(staging, "tree");
    try {
      await mkdir(tree);
      if (kind === "openclaw") {
        const managedNode = this.nodePath();
        if (!(await executable(managedNode)))
          await this.install("node", signal, progress);
        const bundle = this.assets;
        const lock = JSON.parse(
          await readFile(join(bundle, "package-lock.json"), "utf8"),
        );
        if (
          lock.packages?.["node_modules/openclaw"]?.integrity !==
          pins.openclaw.integrity
        )
          throw new Error(
            "Bundled OpenClaw lockfile failed its integrity check.",
          );
        await Promise.all(
          ["package.json", "package-lock.json"].map((name) =>
            cp(join(bundle, name), join(tree, name)),
          ),
        );
        progress({
          phase: "Installing",
          detail: "Installing the pinned OpenClaw package…",
        });
        const npm = join(
          dirname(managedNode),
          "../lib/node_modules/npm/bin/npm-cli.js",
        );
        await run(
          managedNode,
          [
            npm,
            "ci",
            "--omit=dev",
            "--no-audit",
            "--no-fund",
            "--registry=https://registry.npmjs.org",
            `--userconfig=${join(staging, "user.npmrc")}`,
            `--globalconfig=${join(staging, "global.npmrc")}`,
          ],
          {
            ...systemEnv,
            PATH: `${dirname(managedNode)}:${basePath}`,
            HOME: tree,
            npm_config_cache: join(this.managed, "npm-cache"),
          },
          signal,
          tree,
        );
        await run(
          managedNode,
          [join(tree, "node_modules/openclaw/openclaw.mjs"), "--version"],
          { ...systemEnv, HOME: tree },
          signal,
        );
      } else {
        const artifact = pins[kind];
        const archive = join(staging, "archive");
        await download(artifact, archive, signal, (bytes, total) =>
          progress({
            phase: "Downloading",
            detail:
              kind === "node" ? "Downloading Node.js…" : "Downloading Ollama…",
            bytes,
            total,
          }),
        );
        progress({
          phase: "Installing",
          detail: `Verifying and unpacking ${kind === "node" ? "Node.js" : "Ollama"}…`,
        });
        if (kind === "ollama") {
          await run(
            "/usr/bin/ditto",
            ["-x", "-k", archive, tree],
            systemEnv,
            signal,
          );
          await run(
            "/usr/bin/codesign",
            ["--verify", "--deep", "--strict", join(tree, "Ollama.app")],
            systemEnv,
            signal,
          );
          if (
            !(await executable(
              join(tree, "Ollama.app/Contents/Resources/ollama"),
            ))
          )
            throw new Error("Ollama CLI is missing from the signed archive.");
        } else {
          await run(
            "/usr/bin/tar",
            ["-xf", archive, "-C", tree, "--strip-components=1"],
            systemEnv,
            signal,
          );
          if (!(await executable(join(tree, "bin/node"))))
            throw new Error("Node.js executable is missing from the archive.");
        }
      }
      signal.throwIfAborted();
      const previous = join(staging, "previous");
      const moved = await rename(target, previous).then(
        () => true,
        (error: NodeJS.ErrnoException) => {
          if (error.code !== "ENOENT") throw error;
          return false;
        },
      );
      try {
        await rename(tree, target);
      } catch (error) {
        if (moved) await rename(previous, target);
        throw error;
      }
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }
}

export async function download(
  artifact: { url: string; bytes: number; sha256: string },
  to: string,
  signal: AbortSignal,
  progress: (bytes: number, total: number) => void,
) {
  // A digest pinned from the publisher covers the archive even across CDN redirects.
  const response = await fetch(artifact.url, { signal });
  if (
    !response.ok ||
    !response.body ||
    new URL(response.url).protocol !== "https:"
  )
    throw new Error(
      `Could not download the verified runtime archive (HTTP ${response.status}).`,
    );
  const total =
    Number(response.headers.get("content-length")) || artifact.bytes;
  const hash = createHash("sha256");
  let bytes = 0;
  let next = 0;
  const body = response.body;
  async function* chunks() {
    const reader = body.getReader();
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        yield Buffer.from(chunk.value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
  }
  await pipeline(
    chunks(),
    new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        bytes += chunk.length;
        if (bytes > artifact.bytes * 1.5)
          return callback(
            new Error("Runtime archive exceeds its expected size."),
          );
        hash.update(chunk);
        if (bytes >= next) {
          progress(bytes, total);
          next = bytes + 1024 * 1024;
        }
        callback(null, chunk);
      },
    }),
    createWriteStream(to, { mode: 0o600 }),
    { signal },
  );
  if (hash.digest("hex") !== artifact.sha256)
    throw new Error(
      "Runtime archive checksum did not match the official release.",
    );
}

export function dependencyStates(
  binaries: Binaries,
  service?: { version: string; owner: "managed" | "external" },
): Dependency[] {
  return registry.map((entry) => {
    const { id, name, detail } = entry;
    if (id === "workspace")
      return {
        id,
        name,
        detail,
        state: "bundled",
        owner: "bundled",
        version: "1",
      };
    if (id === "browser" || id === "worker")
      return { id, name, detail, state: "deferred", owner: "none" };
    if (id === "ollama" && service)
      return {
        id,
        name,
        detail,
        owner: service.owner,
        version: service.version,
        state: compatibleOllama(service.version) ? "running" : "incompatible",
      };
    const binary = binaries[id];
    return {
      id,
      name,
      detail,
      version: binary?.version,
      owner: binary?.owner ?? "none",
      state: binary ? (id === "ollama" ? "stopped" : "detected") : "missing",
    };
  });
}
