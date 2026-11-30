import { PDFDocument } from "pdf-lib";
import { resolve } from "node:path";
import {
  RenderCv,
  renderCvSource,
  themes,
} from "../dist/node/packages/career/src/resume-render.js";
import { emptyPortfolio } from "../dist/node/packages/career/src/portfolio.js";

const engine = new RenderCv(
  process.env.UNCHUD_RENDERCV ?? resolve(".local/rendercv/bin/rendercv"),
);
const entries = [
  {
    ...emptyPortfolio,
    kind: "Employment",
    name: "Software Engineer",
    organization: "Example Studio",
    summary: "Built reliable graphics tools for a product team.",
    start: "2023-01",
    end: "present",
  },
  {
    ...emptyPortfolio,
    name: "Renderer",
    summary: "Designed a TypeScript preview.",
    start: "2024",
  },
  {
    ...emptyPortfolio,
    kind: "Education",
    name: "Computer Science",
    organization: "Example College",
    summary: "Studied graphics systems.",
    start: "2019",
    end: "2023",
  },
];
for (const theme of themes) {
  const source = renderCvSource({ theme, name: "Alex Example" }, entries, [
    "TypeScript",
    "Graphics",
  ]);
  const bytes = await engine.render(source);
  const document = await PDFDocument.load(bytes);
  if (document.getPageCount() !== 1)
    throw new Error(`${theme}: expected a readable one-page fixture`);
  console.log(`${theme}: 1 page, ${bytes.byteLength} bytes`);
}
