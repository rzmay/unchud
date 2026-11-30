import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import {
  assetSources,
  pages,
  particleEntry,
  renderPage,
  webRoot,
} from "./pages.mjs";

const dist = new URL("dist/", webRoot);
await mkdir(new URL("icons/", dist), { recursive: true });
await Promise.all([
  ...Object.entries(pages).map(async ([route, { filename }]) =>
    writeFile(new URL(filename, dist), await renderPage(route)),
  ),
  ...Object.entries(assetSources).map(([name, source]) =>
    copyFile(source, new URL(name, dist)),
  ),
]);
await build({
  configFile: false,
  root: fileURLToPath(webRoot),
  publicDir: false,
  build: {
    outDir: fileURLToPath(dist),
    emptyOutDir: false,
    minify: true,
    lib: {
      entry: fileURLToPath(particleEntry),
      formats: ["es"],
      fileName: () => "particles.js",
    },
  },
});
