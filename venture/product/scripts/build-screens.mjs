import { build } from "esbuild";
import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();

async function bundle(entry) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: ["es2022"],
    jsx: "automatic",
    minify: true,
  });
  return result.outputFiles[0].text;
}

function htmlTemplate({ title, script, data }) {
  const safeData = JSON.stringify(data).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <title>${title}</title>
  <style>
    :root { color-scheme: light dark; }
    body { margin: 0; background: Canvas; color: CanvasText; }
    button:focus-visible, textarea:focus-visible, input:focus-visible { outline: 3px solid Highlight; outline-offset: 2px; }
    @media (max-width: 640px) { main { padding: 12px !important; } }
  </style>
</head>
<body>
  <div id="root"></div>
  <script id="review-data" type="application/json">${safeData}</script>
  <script>${script}</script>
</body>
</html>`;
}

function tsModule(exportName, html) {
  return `export const ${exportName} = ${JSON.stringify(html)};\n`;
}

const sampleData = {
  month: "",
  status: null,
  questions: []
};

const mcpJs = await bundle(path.join(root, "src/screens/ui/mcp-app.tsx"));
const linkJs = await bundle(path.join(root, "src/screens/ui/approval-link.tsx"));

const mcpHtml = htmlTemplate({ title: "October close review", script: mcpJs, data: sampleData });
const linkHtml = htmlTemplate({ title: "October close review (approval link)", script: linkJs, data: sampleData });

await fs.mkdir(path.join(root, "src/screens"), { recursive: true });
await fs.writeFile(path.join(root, "src/screens/review-screen-html.ts"), tsModule("REVIEW_SCREEN_HTML", mcpHtml));
await fs.writeFile(path.join(root, "src/screens/approval-link-html.ts"), tsModule("APPROVAL_LINK_HTML", linkHtml));
console.log("Built screen bundles:", { mcpBytes: Buffer.byteLength(mcpHtml), approvalLinkBytes: Buffer.byteLength(linkHtml) });
