import { copyFile, mkdir } from "node:fs/promises";
import { build } from "esbuild";
import { spawnSync } from "node:child_process";

await mkdir("dist/assets", { recursive: true });
const stylesheet = spawnSync(process.execPath, ["node_modules/tailwindcss/lib/cli.js",
  "--input", "app/home.css", "--output", "dist/assets/home.css", "--content", "app/home.html", "--minify"],
  { stdio: "inherit" });
if (stylesheet.error) throw stylesheet.error;
if (stylesheet.status !== 0) throw new Error("Could not build the homepage stylesheet.");

await Promise.all([
  build({
    entryPoints: ["app/studio.tsx", "app/studio.css"],
    outdir: "dist/assets",
    bundle: true,
    minify: true,
    target: "es2022",
    format: "esm",
  }),
  build({
    entryPoints: ["app/server.ts"],
    outfile: "dist/server.mjs",
    bundle: true,
    platform: "node",
    target: "node22",
    format: "esm",
  }),
]);

const homepageAssets = [
  ["app/home.js", "assets/home.js"],
  ["app/home.html", "home.html"],
  ["app/index.html", "index.html"],
  ["app/media/circuit-demo.mp4", "assets/circuit-demo.mp4"],
  ["app/media/circuit-demo.png", "assets/circuit-demo.png"],
  ["node_modules/@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2", "assets/hanken-grotesk.woff2"],
  ["node_modules/@fontsource/space-mono/files/space-mono-latin-400-normal.woff2", "assets/space-mono.woff2"],
  ["node_modules/@fontsource/space-mono/files/space-mono-latin-700-normal.woff2", "assets/space-mono-bold.woff2"],
  ["app/teachscene-icon.svg", "assets/teachscene-icon.svg"],
  ["node_modules/@fontsource-variable/hanken-grotesk/LICENSE", "assets/hanken-grotesk-license.txt"],
  ["node_modules/@fontsource/space-mono/LICENSE", "assets/space-mono-license.txt"],
];
await Promise.all(homepageAssets.map(([source, destination]) => copyFile(source, `dist/${destination}`)));
