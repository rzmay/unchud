import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Arch, Platform, build } from "electron-builder";
import { readOAuthClient } from "../dist/node/apps/desktop/main/creator-files.js";

const manifest = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);
const config = manifest.build;
const platform = {
  darwin: { id: "mac", target: "dmg", platform: Platform.MAC, arch: "arm64" },
  win32: {
    id: "windows",
    target: "nsis",
    platform: Platform.WINDOWS,
    arch: "x64",
  },
  linux: {
    id: "linux",
    target: "AppImage",
    platform: Platform.LINUX,
    arch: "x64",
  },
}[process.platform];
if (!platform || process.arch !== platform.arch)
  throw new Error("Build on Apple Silicon macOS, x64 Windows, or x64 Linux.");
config.artifactName =
  "Unchud-" + platform.id + "-" + platform.arch + "." + "${ext}";
config.mac = {
  ...config.mac,
  identity: "-",
  hardenedRuntime: false,
  notarize: false,
};
config.win = { icon: config.mac.icon };
config.linux = { icon: config.mac.icon, category: "Office" };
config.files.push("!dist/renderer/brand/unchud_reference.jpg");
const input = process.env.UNCHUD_GOOGLE_DESKTOP_CLIENT_FILE;
const client = input ? await readOAuthClient(input) : undefined;
const staging = client
  ? await mkdtemp(join(tmpdir(), "unchud-publisher-oauth-"))
  : undefined;

try {
  if (staging) {
    const path = join(staging, "google-desktop-client.json");
    await writeFile(
      path,
      JSON.stringify({
        installed: { client_id: client.id, client_secret: client.secret },
      }),
      { mode: 0o600, flag: "wx" },
    );
    config.extraResources.push({
      from: path,
      to: "google-desktop-client.json",
    });
  }

  await build({
    targets: platform.platform.createTarget(
      [platform.target],
      Arch[platform.arch],
    ),
    publish: "never",
    config,
  });
} finally {
  if (staging) await rm(staging, { recursive: true, force: true });
}
