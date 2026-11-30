import { readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";

export const webRoot = new URL("./", import.meta.url);
const icons = new URL("src/icons/", webRoot);
export const assetSources = {
  "unchud.png": new URL("../desktop/renderer/public/brand/unchud.png", webRoot),
  ...Object.fromEntries(
    readdirSync(icons)
      .filter((name) => name.endsWith(".png"))
      .map((name) => ["icons/" + name, new URL(name, icons)]),
  ),
  ...Object.fromEntries(
    [
      "site.css",
      "downloads.js",
      "effects.js",
      "workspace.png",
      "campaigns.png",
    ].map((name) => [name, new URL("src/" + name, webRoot)]),
  ),
};
export const particleEntry = new URL("src/particles.ts", webRoot);
export const pages = {
  "/": {
    filename: "index.html",
    source: new URL("src/home.html", webRoot),
    title: "Unchud — Get a job.",
  },
  "/privacy": {
    filename: "privacy.html",
    source: new URL("../../docs/privacy.md", webRoot),
    title: "Unchud Privacy Policy",
  },
  "/terms": {
    filename: "terms.html",
    source: new URL("../../docs/terms.md", webRoot),
    title: "Unchud Terms of Use",
  },
};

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

export async function renderPage(route) {
  const { source, title } = pages[route];
  const text = await readFile(source, "utf8");
  const home = route === "/";
  return page({
    title,
    description: home
      ? "A local-first job search workspace. Find openings, tailor your resume, and track applications."
      : title,
    route,
    home,
    body: home
      ? text
      : '<article class="legal shell">' + legalMarkdown(text) + "</article>",
  });
}
