import { copyFile, mkdir } from "node:fs/promises";
import { build } from "esbuild";
import { spawnSync } from "node:child_process";

await mkdir("dist/assets", { recursive: true });
function buildStylesheet(name, options) {
  const result = spawnSync(process.execPath, ["node_modules/tailwindcss/lib/cli.js",
    "--input", `app/${name}.css`, "--output", `dist/assets/${name}.css`, ...options, "--minify"],
    { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Could not build the ${name} stylesheet.`);
}
buildStylesheet("home", ["--content", "app/home.html"]);
buildStylesheet("auth", ["--config", "scripts/auth-tailwind.mjs"]);

await Promise.all([
  build({
    entryPoints: ["app/browser-encoder.jsx"],
    outdir: "dist/assets",
    bundle: true, minify: true, format: "esm", target: "es2022",
  }),
  build({
    entryPoints: ["app/studio.tsx", "app/studio.css"],
    outdir: "dist/assets",
    bundle: true,
    external: ["/assets/*"],
    minify: true,
    target: "es2022",
    format: "esm",
  }),
  build({
    entryPoints: { server: "app/server.ts", "recover-local-projects": "app/recover-local-projects.ts" },
    outdir: "dist",
    outExtension: { ".js": ".mjs" },
    bundle: true,
    platform: "node",
    external: ["mongodb", "@aws-sdk/client-s3", "@aws-sdk/s3-request-presigner", "microsoft-cognitiveservices-speech-sdk"],
    target: "node22",
    format: "esm",
  }),
]);

const staticFiles = [
  ["app/kokoro-worker.js", "assets/kokoro-worker.js"],
  ["node_modules/kokoro-js/dist/kokoro.web.js", "assets/kokoro.web.js"],
  ["app/auth.js", "assets/auth.js"],
  ["app/sign-in.html", "sign-in.html"],
  ["app/sign-up.html", "sign-up.html"],
  ["app/home.js", "assets/home.js"],
  ["app/home.html", "home.html"],
  ["app/index.html", "index.html"],
  ["app/project-unavailable.html", "project-unavailable.html"],
  ["app/media/circuit-demo.mp4", "assets/circuit-demo.mp4"],
  ["app/media/circuit-demo.png", "assets/circuit-demo.png"],
  ["app/media/studio-empty-illustration.jpg", "assets/studio-empty-illustration.jpg"],
  ["app/media/idea-workspace.jpg", "assets/idea-workspace.jpg"],
  ["app/media/idea-planning.jpg", "assets/idea-planning.jpg"],
  ["node_modules/@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2", "assets/hanken-grotesk.woff2"],
  ["node_modules/@fontsource/space-mono/files/space-mono-latin-400-normal.woff2", "assets/space-mono.woff2"],
  ["node_modules/@fontsource/space-mono/files/space-mono-latin-700-normal.woff2", "assets/space-mono-bold.woff2"],
  ["app/teachscene-icon.svg", "assets/teachscene-icon.svg"],
  ["app/teachscene-touch-icon.png", "assets/teachscene-touch-icon.png"],
  ["node_modules/@fontsource-variable/hanken-grotesk/LICENSE", "assets/hanken-grotesk-license.txt"],
  ["node_modules/@fontsource/space-mono/LICENSE", "assets/space-mono-license.txt"],
];
await Promise.all(staticFiles.map(([source, destination]) => copyFile(source, `dist/${destination}`)));
