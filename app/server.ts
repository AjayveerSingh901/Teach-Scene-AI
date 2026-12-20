import { S3ReadinessError } from "./atlas-media.js";
import { storageConfig } from "./storage-config.js";
import { browserExport } from "./browser-transfer.js";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { accountApi, redirect } from "./account-routes.js";
import { projectApi } from "./project-routes.js";
import { byteRange, videoApi } from "./video-routes.js";
import { projectIdPattern } from "./project-types.js";
import { instagramConfig, instagramProvider } from "./instagram-provider.js";
import { instagramApi, isInstagramRoute } from "./instagram-routes.js";
import { startInstagramWorker } from "./instagram-worker.js";
import { openProjects } from "./projects.js";
import { openAtlasWorkspace } from "./atlas-workspace.js";

const configuredOrigin = process.env.TEACHSCENE_PUBLIC_ORIGIN?.trim();
const publicUrl = configuredOrigin ? URL.parse(configuredOrigin) : null;
if (configuredOrigin && (!publicUrl || publicUrl.protocol !== "https:" || publicUrl.href !== publicUrl.origin + "/")) {
  throw new Error("TEACHSCENE_PUBLIC_ORIGIN must be an HTTPS origin.");
}
const upstreamHost = publicUrl ? process.env.TEACHSCENE_UPSTREAM_HOST?.trim().toLowerCase() : undefined;
if (upstreamHost && (!/^[a-z0-9.-]+(?::[0-9]+)?$/.test(upstreamHost) || !URL.canParse("https://" + upstreamHost))) {
  throw new Error("TEACHSCENE_UPSTREAM_HOST must be a hostname with an optional port.");
}

const port = Number((publicUrl ? process.env.PORT : undefined) ?? process.env.TEACHSCENE_PORT ?? "3000");
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("The server port must be an integer from 1 to 65535.");
}

const bindAddress = publicUrl ? "0.0.0.0" : "127.0.0.1";
const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
if (publicUrl) hosts.add(publicUrl.host);
if (upstreamHost) hosts.add(upstreamHost);
const { storage } = storageConfig();
const files = new Map([
  ...(browserExport ? [["/assets/browser-encoder.js", ["assets/browser-encoder.js", "text/javascript; charset=utf-8"]]] : []),
  ["/assets/auth.css", ["assets/auth.css", "text/css; charset=utf-8"]],
  ["/assets/auth.js", ["assets/auth.js", "text/javascript; charset=utf-8"]],
  ["/studio", ["index.html", "text/html; charset=utf-8"]],
  ["/assets/home.css", ["assets/home.css", "text/css; charset=utf-8"]],
  ["/assets/home.js", ["assets/home.js", "text/javascript; charset=utf-8"]],
  ["/assets/circuit-demo.mp4", ["assets/circuit-demo.mp4", "video/mp4"]],
  ["/assets/circuit-demo.png", ["assets/circuit-demo.png", "image/png"]],
  ["/assets/studio-empty-illustration.jpg", ["assets/studio-empty-illustration.jpg", "image/jpeg"]],
  ["/assets/idea-workspace.jpg", ["assets/idea-workspace.jpg", "image/jpeg"]],
  ["/assets/idea-planning.jpg", ["assets/idea-planning.jpg", "image/jpeg"]],
  ["/assets/hanken-grotesk.woff2", ["assets/hanken-grotesk.woff2", "font/woff2"]],
  ["/assets/space-mono.woff2", ["assets/space-mono.woff2", "font/woff2"]],
  ["/assets/space-mono-bold.woff2", ["assets/space-mono-bold.woff2", "font/woff2"]],
  ["/assets/teachscene-icon.svg", ["assets/teachscene-icon.svg", "image/svg+xml"]],
  ["/assets/teachscene-touch-icon.png", ["assets/teachscene-touch-icon.png", "image/png"]],
  ["/favicon.ico", ["assets/teachscene-icon.svg", "image/svg+xml"]],
  ["/assets/hanken-grotesk-license.txt", ["assets/hanken-grotesk-license.txt", "text/plain; charset=utf-8"]],
  ["/assets/space-mono-license.txt", ["assets/space-mono-license.txt", "text/plain; charset=utf-8"]],
  ["/assets/kokoro-worker.js", ["assets/kokoro-worker.js", "text/javascript; charset=utf-8"]],
  ["/assets/kokoro.web.js", ["assets/kokoro.web.js", "text/javascript; charset=utf-8"]],
  ["/assets/studio.js", ["assets/studio.js", "text/javascript; charset=utf-8"]],
  ["/assets/studio.css", ["assets/studio.css", "text/css; charset=utf-8"]],
].map(([route, [path, type]]) => [
  route,
  { type, body: readFileSync(new URL(path, import.meta.url)) },
] as const));

if (browserExport) {
  const page = files.get("/studio")!;
  files.set("/studio", { ...page, body: Buffer.from(page.body.toString().replace('<html lang="en">', '<html lang="en" data-browser-export>')) });
}

function sendJson(response: ServerResponse, status: number, body: object, head: boolean) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(head ? undefined : JSON.stringify(body));
}

const homeTemplate = readFileSync(new URL("home.html", import.meta.url), "utf8");
const publicHome = {
  type: "text/html; charset=utf-8",
  body: Buffer.from(homeTemplate.replace(/<!--signed-in-only-->[\s\S]*?<!--\/signed-in-only-->/g, "")),
};
const signedInHome = {
  ...publicHome,
  body: Buffer.from(homeTemplate
    .replace(/<!--signed-out-only-->[\s\S]*?<!--\/signed-out-only-->/g, "")
    .replaceAll('href="/sign-in">Sign in', 'href="/studio">My Videos')
    .replace(/href="\/sign-up">\s*Create an explainer\s*<\/a>/, 'href="/studio">My Videos</a>')),
};
const signIn = readFileSync(new URL("sign-in.html", import.meta.url), "utf8");
const signUp = readFileSync(new URL("sign-up.html", import.meta.url), "utf8");
const unavailableProject = {
  type: "text/html; charset=utf-8",
  body: readFileSync(new URL("project-unavailable.html", import.meta.url)),
};
let handleAccounts: ReturnType<typeof accountApi> | undefined;
let workspace: ReturnType<typeof openProjects> | Awaited<ReturnType<typeof openAtlasWorkspace>> | undefined;
let handleProjects: ReturnType<typeof projectApi> | undefined;
let handleVideos: ReturnType<typeof videoApi> | undefined;
let handleInstagram: ReturnType<typeof instagramApi> | undefined;

async function handleRequest(request: IncomingMessage, response: ServerResponse) {
  const requestId = randomUUID();
  const head = request.method === "HEAD";
  response.setHeader("X-Request-Id", requestId);
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");

  function reject(status: number, code: string, message: string) {
    sendJson(response, status, { error: { code, message, retryable: false, requestId } }, head);
  }

  const host = request.headers.host?.toLowerCase() ?? "";
  if (!hosts.has(host)) {
    return reject(403, "LOCAL_ORIGIN_REQUIRED", "Open TeachScene AI at its configured address.");
  }

  const target = request.url ?? "";
  const origin = publicUrl?.origin ?? "http://" + host;
  const url = target.startsWith("/") && !target.startsWith("//") ? URL.parse(target, origin) : null;
  if (!url || url.origin !== origin) return reject(400, "INVALID_PATH", "Use a path on this site.");
  const path = url.pathname;
  if (isInstagramRoute(path)) {
    if (!handleInstagram) return reject(503, "STUDIO_STARTING", "TeachScene AI is starting.");
    void handleInstagram(request, response, url);
    return;
  }
  if (path === "/sign-in" || path === "/sign-up" || path === "/sign-out") {
    if (!handleAccounts) return reject(503, "STUDIO_STARTING", "TeachScene AI is starting.");
    void handleAccounts(request, response, url).catch(() => {
      if (response.destroyed) return;
      if (response.headersSent) response.destroy();
      else reject(500, "ACCOUNT_REQUEST_FAILED", "The account request could not be completed.");
    });
    return;
  }

  const projectPage = /^\/projects\/([^/]+)\/?$/.exec(path);
  const projectId = projectPage?.[1] ?? "";
  const validProjectId = projectIdPattern.test(projectId);
  const videoRequest = path.startsWith("/api/v1/videos/") || /^\/api\/v1\/projects\/[^/]+\/videos$/.test(path);
  const studioPage = path === "/studio" || path === "/studio/templates" || path === "/studio/settings";
  const projectRequest = path === "/api/v1/narration-voices" || path.startsWith("/api/v1/narration-voices/") ||
    path === "/api/v1/template-settings" || path === "/api/v1/explainer-formats" || path === "/api/v1/projects" || path.startsWith("/api/v1/projects/") ||
    path.startsWith("/api/v1/jobs/") || path.startsWith("/api/v1/storyboards/");
  let projectUnavailable = Boolean(projectPage && !validProjectId);
  if (validProjectId || studioPage || videoRequest || projectRequest) {
    if (!workspace || !handleProjects) return reject(503, "STUDIO_STARTING", "TeachScene AI is starting.");
    const accountId = await workspace.accounts.userId(request.headers.cookie);
    if (!accountId) {
      request.resume();
      if (videoRequest || projectRequest) return reject(401, "SIGN_IN_REQUIRED", "Sign in to access the studio.");
      const returnTo = validProjectId ? `?next=${encodeURIComponent(`/projects/${projectId}`)}` : "";
      return redirect(response, `/sign-in${returnTo}`);
    }
    if (videoRequest) {
      if (!handleVideos) return reject(503, "STUDIO_STARTING", "TeachScene AI is starting.");
      void handleVideos(request, response, url, accountId);
      return;
    }
    if (projectRequest) {
      void handleProjects(request, response, url, accountId);
      return;
    }
    projectUnavailable = validProjectId && !await workspace.owns(projectId, accountId);
  }
  let asset = projectUnavailable ? unavailableProject : files.get(projectPage || studioPage ? "/studio" : path);
  if (path === "/") {
    response.setHeader("Vary", "Cookie");
    asset = await workspace?.accounts.userId(request.headers.cookie) ? signedInHome : publicHome;
  }
  const live = path === "/api/v1/live";
  const health = path === "/api/v1/health" || path === "/api/v1/ready";

  if (!asset && !health && !live) return reject(404, "NOT_FOUND", "This route does not exist.");
  if (request.method !== "GET" && !head) {
    response.setHeader("Allow", "GET, HEAD");
    return reject(405, "METHOD_NOT_ALLOWED", "Use GET or HEAD for this route.");
  }

  if (live) return sendJson(response, 200, { status: "ok" }, head);
  if (health) {
    if (!workspace || !handleProjects || !server.listening) {
      return sendJson(response, 503, { status: "starting" }, head);
    }
    if (workspace.storage === "atlas") await workspace.ping();
    return sendJson(response, 200, { status: "ok" }, head);
  }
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
    response.writeHead(projectUnavailable ? 404 : 200, { "Content-Type": asset.type, "Content-Length": asset.body.length });
    response.end(head ? undefined : asset.body);
  }
}

const server = createServer((request, response) => {
  void handleRequest(request, response).catch(() => {
    if (response.destroyed) return;
    if (response.headersSent) return response.destroy();
    sendJson(response, 503, { error: { code: "STUDIO_UNAVAILABLE", message: "TeachScene AI is temporarily unavailable.",
      retryable: true, requestId: response.getHeader("X-Request-Id") } }, request.method === "HEAD");
  });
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

async function initialize() {
  const settings = instagramConfig();
  const instagram = settings && instagramProvider(settings);
  if (storage === "atlas") {
    const projects = await openAtlasWorkspace();
    if (!server.listening) {
      await projects.close();
      return;
    }
    workspace = projects;
    handleAccounts = accountApi(projects.accounts, signIn, signUp, projects.owns);
    handleProjects = projectApi(projects);
    handleVideos = videoApi(projects);
    handleInstagram = instagramApi(projects, settings, instagram);
    const stopStoryboardWorker = projects.storyboards.start();
    const stopPlanningWorker = projects.planning.start();
    const stopRenderWorker = projects.renders.start();
    const stopInstagramWorker = settings && instagram ? startInstagramWorker(projects, settings, instagram) : undefined;
    server.once("close", () => {
      void Promise.allSettled([stopStoryboardWorker(), stopPlanningWorker(), stopRenderWorker(), stopInstagramWorker?.()]).then(projects.close)
        .catch(() => console.error("Could not close the Atlas workspace cleanly."));
    });
  } else {
    const projects = openProjects();
    const stopStoryboardWorker = projects.storyboards.start();
    const stopPlanningWorker = projects.planning.start();
    const stopRenderWorker = projects.renders.start();
    workspace = projects;
    handleAccounts = accountApi(projects.accounts, signIn, signUp, projects.owns);
    handleProjects = projectApi(projects);
    handleVideos = videoApi(projects);
    handleInstagram = instagramApi(projects, settings, instagram);
    const stopInstagramWorker = settings && instagram ? startInstagramWorker(projects, settings, instagram) : undefined;
    server.once("close", async () => {
      stopStoryboardWorker();
      stopPlanningWorker();
      stopRenderWorker();
      await stopInstagramWorker?.();
      projects.close();
    });
  }
  console.log(`TeachScene AI is running at ${publicUrl?.origin ?? "http://127.0.0.1:" + port} (${storage}).`);
}

server.listen(port, bindAddress, () => {
  void initialize().catch(error => {
    if (error instanceof S3ReadinessError) console.error(error.message);
    console.error(`TeachScene AI could not open the ${storage} workspace.`);
    process.exitCode = 1;
    server.close();
  });
});
