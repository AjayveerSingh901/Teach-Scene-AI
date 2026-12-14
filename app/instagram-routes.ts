import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { pipeline } from "node:stream/promises";
import { redirect } from "./account-routes.js";
import { instagramCallback, instagramMedia, type instagramConfig, type instagramProvider } from "./instagram-provider.js";
import type { InstagramSharing } from "./instagram-types.js";
import { POST_CAPTION_LIMIT } from "./post-draft-types.js";
import { isRecord, readJson, RequestError } from "./project-routes.js";
import { projectIdPattern } from "./project-types.js";
import type { openProjects } from "./projects.js";
import type { openAtlasWorkspace } from "./atlas-workspace.js";
import { byteRange } from "./video-routes.js";
import { videoVerifier } from "./verified-media.js";

export const instagramLocalReturn = "/instagram/return";
export const instagramFinish = "/api/v1/instagram/finish";
const statePattern = /^[a-f0-9]{64}$/;
const videoRoute = /^\/api\/v1\/videos\/([^/]+)\/instagram(?:\/(connect|disconnect|publish|check|remove-history))?$/;
export const isInstagramRoute = (path: string) => path === instagramCallback || path === instagramLocalReturn ||
  path === instagramFinish || path.startsWith(instagramMedia) || videoRoute.test(path);

const returnPage = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Connect Instagram | TeachScene AI</title><link rel="stylesheet" href="/assets/studio.css">
<main class="workspace"><section class="panel"><h1>Connect Instagram</h1>
<p id="result" role="status">Finishing the connection…</p><a href="/studio">Back to My videos</a></section></main>
<script>
const parameters = new URLSearchParams(location.hash.slice(1));
history.replaceState(null, "", location.pathname);
fetch("${instagramFinish}", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({
  state:parameters.get("state"), code:parameters.get("code")
})}).then(async response => {
  const data = await response.json();
  if (response.ok) location.replace(data.returnTo);
  else document.getElementById("result").textContent = data.error.message;
}).catch(() => { document.getElementById("result").textContent = "Could not finish connecting. Return to your video and try again."; });
</script></html>`;

export function instagramApi(workspace: ReturnType<typeof openProjects> | Awaited<ReturnType<typeof openAtlasWorkspace>>,
  config: ReturnType<typeof instagramConfig>, provider: ReturnType<typeof instagramProvider> | null) {
  const store = workspace.instagram;
  const renders = workspace.renders;
  const openVideo = videoVerifier(renders.mediaRoot);

  return async function handleInstagram(request: IncomingMessage, response: ServerResponse, url: URL) {
    const send = (status: number, body: object) => {
      if (response.destroyed) return;
      response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify(body));
    };
    const reject = (status: number, code: string, message: string) => send(status, { error: {
      code, message, retryable: false, requestId: response.getHeader("X-Request-Id"),
    } });
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("X-Frame-Options", "DENY");
    const path = url.pathname;
    const method = request.method;
    const route = videoRoute.exec(path);
    const action = route?.[2];
    const write = Boolean(action) || path === instagramFinish;
    const transfer = path.startsWith(instagramMedia);
    if (write ? method !== "POST" : method !== "GET" && !(transfer && method === "HEAD")) {
      request.resume();
      return reject(405, "METHOD_NOT_ALLOWED", "This method is unavailable here.");
    }
    if (write && request.headers.origin !== url.origin) {
      request.resume();
      return reject(403, "LOCAL_ORIGIN_REQUIRED", "Make this request from the local studio.");
    }

    try {
      if (path === instagramLocalReturn) {
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "default-src 'none'; style-src 'self'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'" });
        return response.end(returnPage);
      }
      if (path === instagramCallback) {
        const state = url.searchParams.get("state") ?? "";
        const pending = config && statePattern.test(state) ? await store.oauthReturn(state) : undefined;
        if (!pending) return reject(400, "INSTAGRAM_STATE_INVALID", "This connection request expired. Start again from TeachScene AI.");
        const code = url.searchParams.get("code") ?? "";
        const fragment = new URLSearchParams({ state, code: code.length <= 2048 ? code : "" });
        return redirect(response, pending.return_origin + instagramLocalReturn + "#" + fragment);
      }

      if (transfer) {
        const [id, signature, extra] = path.slice(instagramMedia.length).split("/");
        const row = provider && !extra && projectIdPattern.test(id) && statePattern.test(signature ?? "") ? await store.getPost(id) : undefined;
        if (!row || !provider || row.media_until_ms <= Date.now() || !["preparing", "processing"].includes(row.status) ||
            !timingSafeEqual(Buffer.from(signature), Buffer.from(provider.mediaSignature(id, row.media_until_ms)))) {
          return reject(404, "MEDIA_NOT_FOUND", "This transfer link is unavailable.");
        }
        const entry = await renders.getVideo(row.video_id);
        if (!entry || ("storage" in entry && entry.storage === "s3") || !await workspace.owns(entry.video.projectId, row.owner_id)) {
          return reject(404, "MEDIA_NOT_FOUND", "This transfer link is unavailable.");
        }
        const file = await openVideo(row.video_id, entry.fileKey, entry.video.bytes, entry.sha256);
        try {
          const size = entry.video.bytes;
          const range = method === "HEAD" ? undefined : byteRange(request.headers.range, size);
          response.setHeader("Accept-Ranges", "bytes");
          if (range === "unsatisfiable") {
            response.setHeader("Content-Range", `bytes */${size}`);
            return reject(416, "RANGE_NOT_SATISFIABLE", "The requested position is outside this video.");
          }
          if (range) response.setHeader("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
          response.writeHead(range ? 206 : 200, { "Content-Type": "video/mp4", "Content-Length": range ? range.end - range.start + 1 : size });
          if (method === "HEAD") response.end();
          else await pipeline(file.createReadStream({ start: range?.start ?? 0, end: range?.end ?? size - 1, autoClose: false }), response);
          return;
        } finally { await file.close(); }
      }

      const owner = await workspace.accounts.userId(request.headers.cookie);
      if (!owner) {
        request.resume();
        return reject(401, "SIGN_IN_REQUIRED", "Sign in to TeachScene AI in this browser, then try connecting again.");
      }

      if (path === instagramFinish) {
        if (!provider) return reject(503, "INSTAGRAM_UNAVAILABLE", "Instagram publishing is unavailable.");
        const data = await readJson(request);
        if (!isRecord(data) || typeof data.state !== "string" || !statePattern.test(data.state) ||
            typeof data.code !== "string" || data.code.length > 2048) {
          return reject(422, "INSTAGRAM_STATE_INVALID", "Open your video and start a new Instagram connection.");
        }
        const pending = await store.oauthReturn(data.state);
        const entry = pending && await renders.getVideo(pending.video_id);
        if (!entry || !pending || pending.owner_id !== owner || pending.return_origin !== url.origin ||
            !await workspace.owns(entry.video.projectId, owner)) {
          return reject(400, "INSTAGRAM_STATE_INVALID", "This connection request is unavailable. Open your video and try again.");
        }
        const returnTo = (status: string) => `/projects/${entry.video.projectId}?share=${entry.video.id}&instagram=${status}`;
        if (!data.code) {
          await store.consumeOAuth(data.state, owner, url.origin);
          return send(200, { returnTo: returnTo("canceled") });
        }
        let account;
        try {
          account = await provider.exchange(data.code);
        } catch {
          await store.consumeOAuth(data.state, owner, url.origin);
          return send(200, { returnTo: returnTo("failed") });
        }
        if (!await workspace.owns(entry.video.projectId, owner) || await workspace.accounts.userId(request.headers.cookie) !== owner ||
            !await store.finishOAuth(data.state, owner, url.origin, { destination_id: account.id, username: account.username,
              token_cipher: provider.encrypt(account.token, owner, account.id), expires_at_ms: account.expiresAt })) {
          return reject(400, "INSTAGRAM_STATE_INVALID", "This connection request changed. Open your video and try again.");
        }
        return send(200, { returnTo: returnTo("connected") });
      }

      const id = route?.[1] ?? "";
      const entry = projectIdPattern.test(id) ? await renders.getVideo(id) : undefined;
      if (!entry || !await workspace.owns(entry.video.projectId, owner)) {
        request.resume();
        return reject(404, "VERSION_NOT_FOUND", "This video version could not be found.");
      }
      if (!action) {
        const connection = await store.getConnection(owner);
        const body: InstagramSharing = { configured: Boolean(provider), connection: connection ? {
          id: connection.destination_id, username: connection.username,
          reconnect: connection.expires_at_ms <= Date.now() || Boolean(provider && !provider.acceptsConnection(connection.token_cipher)),
        } : null, posts: await store.posts(owner, id),
          latestPublishedId: connection ? await store.latestPublished(owner, id, connection.destination_id) ?? null : null };
        return send(200, body);
      }
      if (action === "remove-history") {
        const data = await readJson(request);
        if (!isRecord(data) || typeof data.postId !== "string" || !await store.removeHistory(data.postId, owner, id)) {
          return reject(409, "HISTORY_UNAVAILABLE", "Only completed or failed posts can be removed from history.");
        }
        return send(200, {});
      }
      if (!provider) {
        request.resume();
        return reject(503, "INSTAGRAM_UNAVAILABLE", "Instagram publishing is unavailable. You can still share the MP4 manually.");
      }
      if (action === "connect") {
        request.resume();
        return send(200, { authorizationUrl: provider.authorizationUrl(await store.beginOAuth(owner, id, url.origin)) });
      }
      if (action === "disconnect") {
        request.resume();
        await store.disconnect(owner);
        return send(200, {});
      }
      const data = await readJson(request);
      if (!isRecord(data) || !await workspace.owns(entry.video.projectId, owner)) {
        return reject(422, "INVALID_INSTAGRAM_REQUEST", "Review the video and try again.");
      }
      if (action === "check") {
        const post = typeof data.postId === "string" ? await store.getPost(data.postId) : undefined;
        if (!post || post.owner_id !== owner || post.video_id !== id) return reject(404, "POST_NOT_FOUND", "This post could not be found.");
        await store.requestCheck(post.id, owner, id);
        return send(200, {});
      }
      const key = request.headers["idempotency-key"];
      if (typeof key !== "string" || !/^[!-~]{1,128}$/.test(key)) return reject(400, "IDEMPOTENCY_KEY_REQUIRED", "Provide a valid idempotency key.");
      if (typeof data.destinationId !== "string" || !/^\d{1,32}$/.test(data.destinationId) ||
          typeof data.caption !== "string" || [...data.caption].length > POST_CAPTION_LIMIT ||
          /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(data.caption)) {
        return reject(422, "INVALID_INSTAGRAM_REQUEST", "Review the destination and enter a caption of up to 2,200 characters.");
      }

      const repostOf = data.repostOf ?? null;
      if (repostOf !== null && (typeof repostOf !== "string" || !projectIdPattern.test(repostOf))) {
        return reject(422, "INVALID_REPOST", "Review the latest post before publishing again.");
      }
      const prior = await store.replay(owner, id, data.destinationId, data.caption, key, repostOf);
      if (prior?.kind === "key") return reject(409, "IDEMPOTENCY_KEY_REUSED", "Review the current post before confirming.");
      if (prior) return send(202, prior.post);
      try {
        if ("storage" in entry && entry.storage === "s3" && "media" in renders) {
          await renders.media.verifyRemote(entry.fileKey, entry.video.bytes, entry.sha256, AbortSignal.timeout(8000), entry.versionId);
        } else {
          const file = await openVideo(id, entry.fileKey, entry.video.bytes, entry.sha256);
          await file.close();
        }
      } catch {
        return reject(409, "ARTIFACT_UNAVAILABLE", "The verified MP4 is missing or no longer matches the saved video.");
      }
      if (await workspace.accounts.userId(request.headers.cookie) !== owner || !await workspace.owns(entry.video.projectId, owner)) {
        return reject(404, "VERSION_NOT_FOUND", "This video version could not be found.");
      }
      const result = await store.enqueue(owner, id, data.destinationId, data.caption, key, repostOf);
      if (result.kind === "key") return reject(409, "IDEMPOTENCY_KEY_REUSED", "Review the current post before confirming.");
      if (result.kind === "connection") return reject(409, "INSTAGRAM_CONNECTION_CHANGED", "Connect the Instagram account you want to publish to, then review the post again.");
      if (result.kind === "exists") return reject(409, "INSTAGRAM_POST_EXISTS", "Sharing status changed. Check the latest post and review again.");
      return send(202, result.post);
    } catch (error) {
      if (response.destroyed) return;
      if (response.headersSent) response.destroy();
      else if (error instanceof RequestError) reject(error.status, error.code, error.message);
      else reject(500, "INSTAGRAM_REQUEST_FAILED", "TeachScene AI could not complete the Instagram request.");
    }
  };
}
