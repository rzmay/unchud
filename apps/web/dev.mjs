import { fileURLToPath } from "node:url";
import { createServer, normalizePath } from "vite";
import {
  assetSources,
  pages,
  particleEntry,
  renderPage,
  webRoot,
} from "./pages.mjs";

const logo = fileURLToPath(assetSources["unchud.png"]);
const reloadSources = [
  ...Object.values(pages).map(({ source }) => fileURLToPath(source)),
  logo,
].map(normalizePath);
const assets = new Map(
  Object.entries(assetSources).map(([name, source]) => [
    "/" + name,
    "/@fs/" + normalizePath(fileURLToPath(source)),
  ]),
);

const server = await createServer({
  configFile: false,
  root: fileURLToPath(webRoot),
  publicDir: false,
  appType: "custom",
  resolve: {
    alias: {
      "/effects.js": fileURLToPath(assetSources["effects.js"]),
      "/particles.js": fileURLToPath(particleEntry),
    },
  },
  server: {
    host: "127.0.0.1",
    fs: {
      allow: [
        fileURLToPath(webRoot),
        logo,
        fileURLToPath(new URL("../../node_modules/", webRoot)),
      ],
    },
  },
  plugins: [
    {
      name: "unchud-web-pages",
      configureServer(vite) {
        vite.watcher.add(reloadSources);
        vite.watcher.on("change", (path) => {
          if (reloadSources.includes(normalizePath(path))) {
            vite.ws.send({ type: "full-reload" });
          }
        });
        vite.middlewares.use(async (request, response, next) => {
          const url = new URL(request.url ?? "/", "http://localhost");
          const asset = assets.get(url.pathname);
          if (asset) {
            request.url = asset + url.search;
            return next();
          }
          const route = url.pathname.replace(/\/$/, "") || "/";
          if (!Object.hasOwn(pages, route)) return next();
          try {
            const html = await vite.transformIndexHtml(
              url.pathname,
              await renderPage(route),
            );
            response.setHeader("Content-Type", "text/html; charset=utf-8");
            response.end(html);
          } catch (error) {
            vite.ssrFixStacktrace(error);
            next(error);
          }
        });
      },
    },
  ],
});
await server.listen();
server.printUrls();
