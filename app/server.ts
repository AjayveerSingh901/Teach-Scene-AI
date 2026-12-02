import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import { projectApi } from "./project-routes.js";
import { byteRange, videoApi } from "./video-routes.js";
import { projectIdPattern } from "./project-types.js";
import { openProjects } from "./projects.js";

const port = Number(process.env.TEACHSCENE_PORT ?? "3000");
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("TEACHSCENE_PORT must be an integer from 1 to 65535.");
}

const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
const files = new Map([
  ["/", ["home.html", "text/html; charset=utf-8"]],
  ["/studio", ["index.html", "text/html; charset=utf-8"]],
  ["/assets/home.css", ["assets/home.css", "text/css; charset=utf-8"]],
  ["/assets/home.js", ["assets/home.js", "text/javascript; charset=utf-8"]],
  ["/assets/circuit-demo.mp4", ["assets/circuit-demo.mp4", "video/mp4"]],
  ["/assets/circuit-demo.png", ["assets/circuit-demo.png", "image/png"]],
  ["/assets/hanken-grotesk.woff2", ["assets/hanken-grotesk.woff2", "font/woff2"]],
  ["/assets/space-mono.woff2", ["assets/space-mono.woff2", "font/woff2"]],
  ["/assets/space-mono-bold.woff2", ["assets/space-mono-bold.woff2", "font/woff2"]],
  ["/assets/teachscene-icon.svg", ["assets/teachscene-icon.svg", "image/svg+xml"]],
  ["/favicon.ico", ["assets/teachscene-icon.svg", "image/svg+xml"]],
  ["/assets/hanken-grotesk-license.txt", ["assets/hanken-grotesk-license.txt", "text/plain; charset=utf-8"]],
  ["/assets/space-mono-license.txt", ["assets/space-mono-license.txt", "text/plain; charset=utf-8"]],
  ["/assets/studio.js", ["assets/studio.js", "text/javascript; charset=utf-8"]],
  ["/assets/studio.css", ["assets/studio.css", "text/css; charset=utf-8"]],
].map(([route, [path, type]]) => [
  route,
  { type, body: readFileSync(new URL(path, import.meta.url)) },
] as const));

function sendJson(response: ServerResponse, status: number, body: object, head: boolean) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(head ? undefined : JSON.stringify(body));
}

let handleProjects: ReturnType<typeof projectApi> | undefined;
let handleVideos: ReturnType<typeof videoApi> | undefined;

const server = createServer((request, response) => {
  const requestId = randomUUID();
  const head = request.method === "HEAD";
  response.setHeader("X-Request-Id", requestId);
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");

  function reject(status: number, code: string, message: string) {
    sendJson(response, status, { error: { code, message, retryable: false, requestId } }, head);
  }

  const host = request.headers.host ?? "";
  if (!hosts.has(host)) {
    return reject(403, "LOCAL_ORIGIN_REQUIRED", "Open TeachScene AI at its local address.");
  }

  const target = request.url ?? "";
  if (!target.startsWith("/")) return reject(400, "INVALID_PATH", "Use a local route.");
  const url = new URL(`http://${host}${target}`);
  const path = url.pathname;
  if (path.startsWith("/api/v1/videos/") || /^\/api\/v1\/projects\/[^/]+\/videos$/.test(path)) {
    if (!handleVideos) return reject(503, "STUDIO_STARTING", "TeachScene AI is starting.");
    void handleVideos(request, response, url);
    return;
  }
  if (path === "/api/v1/projects" || path.startsWith("/api/v1/projects/") ||
      path.startsWith("/api/v1/jobs/") || path.startsWith("/api/v1/storyboards/")) {
    if (!handleProjects) return reject(503, "STUDIO_STARTING", "TeachScene AI is starting.");
    void handleProjects(request, response, url, host);
    return;
  }

  const projectPage = path.startsWith("/projects/") && projectIdPattern.test(path.slice("/projects/".length));
  const asset = files.get(projectPage ? "/studio" : path);
  const health = path === "/api/v1/health";

  if (!asset && !health) return reject(404, "NOT_FOUND", "This route does not exist.");
  if (request.method !== "GET" && !head) {
    response.setHeader("Allow", "GET, HEAD");
    return reject(405, "METHOD_NOT_ALLOWED", "Use GET or HEAD for this route.");
  }

  if (health) return sendJson(response, 200, { status: "ok" }, head);
  if (asset?.type === "video/mp4") {
    const size = asset.body.length;
    const range = head || request.headers["if-range"] ? undefined : byteRange(request.headers.range, size);
    response.setHeader("Accept-Ranges", "bytes");
    if (range === "unsatisfiable") {
      response.setHeader("Content-Range", `bytes */${size}`);
      return reject(416, "RANGE_NOT_SATISFIABLE", "The requested position is outside this video.");
    }
    if (range) {
      const body = asset.body.subarray(range.start, range.end + 1);
      response.writeHead(206, { "Content-Type": asset.type, "Content-Length": body.length,
        "Content-Range": `bytes ${range.start}-${range.end}/${size}` });
      return response.end(body);
    }
  }
  if (asset) {
    response.writeHead(200, { "Content-Type": asset.type, "Content-Length": asset.body.length });
    response.end(head ? undefined : asset.body);
  }
});

server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(`Port ${port} is already in use. Stop the existing server or set TEACHSCENE_PORT to a free port and try again.`);
  } else {
    console.error(`TeachScene AI could not listen on port ${port}: ${error.message}`);
  }
  process.exitCode = 1;
});

process.once("SIGINT", () => server.close());
process.once("SIGTERM", () => server.close());

server.listen(port, "127.0.0.1", () => {
  try {
    const projects = openProjects();
    const stopStoryboardWorker = projects.storyboards.start();
    const stopRenderWorker = projects.renders.start();
    handleProjects = projectApi(projects);
    handleVideos = videoApi(projects);
    server.once("close", () => {
      stopStoryboardWorker();
      stopRenderWorker();
      projects.close();
    });
    console.log(`TeachScene AI is running at http://127.0.0.1:${port}`);
  } catch (error) {
    console.error("TeachScene AI could not open the local workspace.", error instanceof Error ? error.message : "");
    process.exitCode = 1;
    server.close();
  }
});
