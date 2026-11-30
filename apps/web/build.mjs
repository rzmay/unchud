import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const project = new URL("./", import.meta.url);
const dist = new URL("dist/", project);
const site = "https://unchud.rzmay.com";

const escape = (text) =>
  text.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );

function inline(text) {
  return escape(text)
    .replace(
      /\[([^\]]+)\]\((https:\/\/[^)]+|privacy\.md)\)/g,
      (_, label, href) =>
        '<a href="' +
        (href === "privacy.md" ? "/privacy" : href) +
        '">' +
        label +
        "</a>",
    )
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

function legalMarkdown(source) {
  const body = source.replace(/^---\n[\s\S]*?\n---\n/, "").trim();
  return body
    .split(/\n\n+/)
    .map((block) => {
      if (block.startsWith("## "))
        return "<h2>" + inline(block.slice(3)) + "</h2>";
      if (block.startsWith("# "))
        return "<h1>" + inline(block.slice(2)) + "</h1>";
      if (block.startsWith("- ")) {
        return (
          "<ul>" +
          block
            .split("\n")
            .map((item) => "<li>" + inline(item.slice(2)) + "</li>")
            .join("") +
          "</ul>"
        );
      }
      return "<p>" + inline(block.replaceAll("\n", " ")) + "</p>";
    })
    .join("\n");
}

function page({ title, description, route, body, home = false }) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="description" content="${escape(description)}">
    <meta name="theme-color" content="#f7f5fc">
    <link rel="canonical" href="${site}${route}">
    <link rel="icon" type="image/png" href="/unchud.png">
    <link rel="stylesheet" href="/site.css">
    ${home ? '<script src="/downloads.js" defer></script><script type="module" src="/effects.js"></script>' : ""}
    <title>${escape(title)}</title>
  </head>
  <body>
    <a class="skip" href="#main">Skip to content</a>
    <header class="site-header">
      <div class="shell header-inner">
        <a class="brand" href="/"><img src="/unchud.png" width="34" height="34" alt="">Unchud</a>
        <nav aria-label="Main navigation">
          <a href="/#features">Features</a>
          <a class="button nav-download" href="/#download">Download</a>
        </nav>
      </div>
    </header>
    <main id="main">${body}</main>
    <footer class="site-footer">
      <div class="shell footer-inner">
        <a class="brand" href="/"><img src="/unchud.png" width="30" height="30" alt="">Unchud</a>
        <nav aria-label="Footer">
          <a href="/privacy"${route === "/privacy" ? ' aria-current="page"' : ""}>Privacy</a>
          <a href="/terms"${route === "/terms" ? ' aria-current="page"' : ""}>Terms</a>
          <a href="https://github.com/rzmay/unchud">GitHub</a>
        </nav>
      </div>
    </footer>
  </body>
</html>\n`;
}

await mkdir(dist, { recursive: true });
const read = (path) => readFile(new URL(path, project), "utf8");
await Promise.all([
  writeFile(
    new URL("index.html", dist),
    page({
      title: "Unchud — Get a job.",
      description:
        "A local-first job search workspace. Find openings, tailor your resume, and track applications.",
      route: "/",
      body: await read("src/home.html"),
      home: true,
    }),
  ),
  ...["privacy", "terms"].map(async (kind) => {
    const title =
      kind === "privacy" ? "Unchud Privacy Policy" : "Unchud Terms of Use";
    const body = legalMarkdown(await read("../../docs/" + kind + ".md"));
    await writeFile(
      new URL(kind + ".html", dist),
      page({
        title,
        description: title,
        route: "/" + kind,
        body: '<article class="legal shell">' + body + "</article>",
      }),
    );
  }),
  ...[
    "site.css",
    "downloads.js",
    "effects.js",
    "workspace.png",
    "campaigns.png",
  ].map((name) =>
    copyFile(new URL("src/" + name, project), new URL(name, dist)),
  ),
  copyFile(
    new URL("../desktop/renderer/public/brand/unchud.png", project),
    new URL("unchud.png", dist),
  ),
]);
await build({
  configFile: false,
  root: fileURLToPath(project),
  publicDir: false,
  build: {
    outDir: fileURLToPath(dist),
    emptyOutDir: false,
    minify: true,
    lib: {
      entry: fileURLToPath(
        new URL("../desktop/renderer/brand/particles-engine.ts", project),
      ),
      formats: ["es"],
      fileName: () => "particles.js",
    },
  },
});
