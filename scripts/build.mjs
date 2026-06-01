import * as esbuild from "esbuild";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const watch = process.argv.includes("--watch");
const root = process.cwd();
const dist = path.join(root, "dist");

async function buildOnce() {
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });

  await esbuild.build({
    entryPoints: [path.join(root, "src", "code.ts")],
    bundle: true,
    outfile: path.join(dist, "code.js"),
    target: "es2017",
    format: "iife",
    sourcemap: "inline",
    logLevel: "info",
  });

  const uiBundle = await esbuild.build({
    entryPoints: [path.join(root, "src", "ui.ts")],
    bundle: true,
    write: false,
    target: "es2017",
    format: "iife",
    sourcemap: "inline",
    logLevel: "info",
  });

  const html = await readFile(path.join(root, "src", "ui.html"), "utf8");
  const css = await readFile(path.join(root, "src", "styles.css"), "utf8");
  const js = uiBundle.outputFiles[0].text;

  const inlinedHtml = html
    .replace("<!-- styles -->", `<style>${css}</style>`)
    .replace("<!-- scripts -->", `<script>${js}</script>`);

  await writeFile(path.join(dist, "ui.html"), inlinedHtml, "utf8");
  console.log("Built dist/code.js and dist/ui.html");
}

if (watch) {
  const ctxMain = await esbuild.context({
    entryPoints: [path.join(root, "src", "code.ts")],
    bundle: true,
    outfile: path.join(dist, "code.js"),
    target: "es2017",
    format: "iife",
    sourcemap: "inline",
  });

  await buildOnce();
  await ctxMain.watch();
  console.log(
    "Watching main plugin code. Re-run npm run build after UI edits.",
  );
} else {
  await buildOnce();
}
