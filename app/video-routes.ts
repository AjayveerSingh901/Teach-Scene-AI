import { createHash } from "node:crypto";
import { open, realpath, type FileHandle } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { pipeline } from "node:stream/promises";
import type { openProjects } from "./projects.js";
import { projectIdPattern } from "./project-types.js";
import { isRecord, readJson, RequestError } from "./project-routes.js";
import { CAPTION_TEXT_LIMIT, type CaptionEdit, type CaptionSegment } from "./render-types.js";
import { POST_CAPTION_LIMIT, type PostCaptionSuggestion } from "./post-draft-types.js";
import { suggestPostCaption } from "./post-drafts.js";
import { StoryboardError } from "./storyboard-generator.js";
import { captionSegments, readCaptionSource } from "../prototype/caption-edit.mjs";

function captionEdits(value: unknown): CaptionEdit[] {
  const error = () => new RequestError(422, "INVALID_CAPTION_EDIT",
    "Provide unique caption segments with text of up to " + CAPTION_TEXT_LIMIT + " characters each.");
  if (!isRecord(value) || Object.keys(value).length !== 1 || !Array.isArray(value.edits) ||
      !value.edits.length || value.edits.length > 500) throw error();
  const seen = new Set<string>();
  return value.edits.map(edit => {
    if (!isRecord(edit) || Object.keys(edit).length !== 2 || typeof edit.segmentId !== "string" ||
        !/^cap_[1-9]\d*_[1-9]\d*$/.test(edit.segmentId) || edit.segmentId.length > 24 || seen.has(edit.segmentId) ||
        typeof edit.text !== "string") throw error();
    const text = edit.text.trim().replace(/\s+/gu, " ");
    if (!text || [...text].length > CAPTION_TEXT_LIMIT || /[\u0000-\u001f\u007f]/u.test(text)) throw error();
    seen.add(edit.segmentId);
    return { segmentId: edit.segmentId, text };
  }).sort((a, b) => a.segmentId.localeCompare(b.segmentId));
}

type ByteRange = { start: number; end: number };

export function byteRange(header: string | undefined, size: number): ByteRange | "unsatisfiable" | undefined {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header?.trim() ?? "");
  if (!match || (!match[1] && !match[2])) return;
  const length = BigInt(size);
  if (!match[1]) {
    const suffix = BigInt(match[2]);
    if (!suffix) return "unsatisfiable";
    return { start: suffix < length ? Number(length - suffix) : 0, end: size - 1 };
  }

  const start = BigInt(match[1]);
  const end = match[2] ? BigInt(match[2]) : length - 1n;
  if (start >= length || end < start) return "unsatisfiable";
  return { start: Number(start), end: end >= length ? size - 1 : Number(end) };
}

export function videoApi(store: ReturnType<typeof openProjects>) {
  const renders = store.renders;
  const verifiedFiles = new Map<string, string>();
  async function openVerifiedVideo(id: string, fileKey: string, bytes: number, sha256: string) {
    const parts = fileKey.split("/");
    if (parts.length !== 3 || !projectIdPattern.test(parts[0]) ||
        !projectIdPattern.test(parts[1]) || parts[2] !== "video.mp4") {
      throw new Error("Invalid media file key.");
    }

    const root = await realpath(renders.mediaRoot);
    const path = await realpath(resolve(root, ...parts));
    const withinRoot = relative(root, path);
    if (!withinRoot || withinRoot === ".." || withinRoot.startsWith(`..${sep}`) || isAbsolute(withinRoot)) {
      throw new Error("Media file is outside the configured directory.");
    }

    const file = await open(path, "r");
    try {
      const identity = async () => {
        const stats = await file.stat({ bigint: true });
        if (!stats.isFile() || stats.size !== BigInt(bytes)) throw new Error("Media file size changed.");
        return `${path}:${stats.dev}:${stats.ino}:${stats.mtimeNs}:${stats.ctimeNs}:${sha256}`;
      };
      const fingerprint = await identity();
      if (verifiedFiles.get(id) !== fingerprint) {
        const hash = createHash("sha256");
        for await (const chunk of file.createReadStream({ start: 0, autoClose: false })) hash.update(chunk);
        if (hash.digest("hex") !== sha256 || fingerprint !== await identity()) throw new Error("Media file verification failed.");
        if (verifiedFiles.size >= 32) verifiedFiles.clear();
        verifiedFiles.set(id, fingerprint);
      }
      return file;
    } catch (error) {
      await file.close();
      throw error;
    }
  }

  return async function handleVideos(request: IncomingMessage, response: ServerResponse, url: URL, accountId: string) {
    const head = request.method === "HEAD";
    const send = (status: number, body: object) => {
      response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      response.end(head ? undefined : JSON.stringify(body));
    };
    const reject = (status: number, code: string, message: string) => send(status, { error: {
      code, message, retryable: false, requestId: response.getHeader("X-Request-Id"),
    } });
    const list = /^\/api\/v1\/projects\/([^/]+)\/videos$/.exec(url.pathname);
    const detail = /^\/api\/v1\/videos\/([^/]+)(?:\/(stream|download|captions|caption-revisions|post-draft|post-caption-suggestion))?$/.exec(url.pathname);
    if (!list && !detail) return reject(404, "NOT_FOUND", "This video route does not exist.");
    const revising = detail?.[2] === "caption-revisions";
    const writingDraft = detail?.[2] === "post-draft" && request.method === "PUT";
    const drafting = detail?.[2] === "post-caption-suggestion";
    const mustPost = revising || drafting;
    if (mustPost ? request.method !== "POST" : request.method !== "GET" && !head && !writingDraft) {
      request.resume();
      response.setHeader("Allow", mustPost ? "POST" : detail?.[2] === "post-draft" ? "GET, HEAD, PUT" : "GET, HEAD");
      return reject(405, "METHOD_NOT_ALLOWED", "This method is not available for this video route.");
    }
    if ((mustPost || writingDraft) && request.headers.origin !== url.origin) {
      request.resume();
      return reject(403, "LOCAL_ORIGIN_REQUIRED", "Make this request from the local studio.");
    }

    let file: FileHandle | undefined;
    try {
      if (list) {
        const [, projectId] = list;
        if (!projectIdPattern.test(projectId) || !store.owns(projectId, accountId)) {
          return reject(404, "PROJECT_NOT_FOUND", "This project could not be found.");
        }
        const rawLimit = url.searchParams.get("limit") ?? "20";
        const limit = Number(rawLimit);
        const cursor = url.searchParams.get("cursor");
        if (!/^\d{1,2}$/.test(rawLimit) || limit < 1 || limit > 50) {
          return reject(400, "INVALID_LIMIT", "Choose a video list limit from 1 to 50.");
        }
        const page = renders.listVideos(projectId, limit, cursor);
        if (!page) return reject(400, "INVALID_CURSOR", "Use the cursor provided by the video list.");
        return send(200, page);
      }

      const [, id, action] = detail!;
      const entry = projectIdPattern.test(id) ? renders.getVideo(id) : undefined;
      if (!entry || !store.owns(entry.video.projectId, accountId)) {
        request.resume();
        return reject(404, "VERSION_NOT_FOUND", "This video version could not be found.");
      }
      if (!action) return send(200, entry.video);
      if (action === "post-draft") {
        if (!writingDraft) return send(200, store.postDrafts.get(id));
        const data = await readJson(request);
        if (!isRecord(data) || Object.keys(data).length !== 2 || typeof data.baseRevision !== "number" ||
            !Number.isSafeInteger(data.baseRevision) || data.baseRevision < 0 || typeof data.caption !== "string" ||
            [...data.caption].length > POST_CAPTION_LIMIT || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(data.caption)) {
          return reject(422, "INVALID_POST_DRAFT", `Enter a post caption of up to ${POST_CAPTION_LIMIT} characters.`);
        }
        if (!store.owns(entry.video.projectId, accountId)) return reject(404, "VERSION_NOT_FOUND", "This video version could not be found.");
        const saved = store.postDrafts.save(id, data.baseRevision, data.caption);
        return saved ? send(200, saved) : reject(409, "POST_DRAFT_CONFLICT", "This caption was saved in another tab.");
      }
      if (drafting) {
        request.resume();
        const key = request.headers["idempotency-key"];
        if (typeof key !== "string" || !/^[!-~]{1,128}$/.test(key)) {
          return reject(400, "IDEMPOTENCY_KEY_REQUIRED", "Provide a valid idempotency key.");
        }
        const drafts = store.postDrafts;
        const claim = drafts.claimSuggestion(accountId, id, key);
        if (claim.kind === "replay") return send(200, claim.suggestion);
        if (claim.kind === "busy") {
          return reject(409, "POST_CAPTION_IN_PROGRESS", "Wait for the current caption suggestion to finish.");
        }
        try {
          let suggestion: PostCaptionSuggestion | undefined;
          if (claim.kind === "waiting") {
            const deadline = Date.now() + 62_000;
            while (!response.destroyed && Date.now() < deadline && drafts.suggestionInProgress(accountId, claim.token)) {
              await wait(250);
            }
            if (response.destroyed) return;
            suggestion = drafts.getSuggestion(id, key);
          } else {
            const board = store.storyboards.getVersion(entry.video.storyboardVersionId);
            if (!board) return reject(409, "POST_CAPTION_SOURCE_UNAVAILABLE", "The approved storyboard could not be found.");
            // Finish and record the result even if the connection that started it closes.
            const generated = await suggestPostCaption(id, board);
            suggestion = drafts.saveSuggestion(accountId, claim.token, key, generated);
          }
          if (response.destroyed) return;
          if (!store.owns(entry.video.projectId, accountId)) return reject(404, "VERSION_NOT_FOUND", "This video version could not be found.");
          if (!suggestion) return reject(409, "POST_CAPTION_RETRY", "Try this caption suggestion again.");
          return send(200, suggestion);
        } catch (error) {
          if (response.destroyed) return;
          if (error instanceof StoryboardError) return reject(error.code === "POST_CAPTION_DRAFT_UNAVAILABLE" ? 503 : 502, error.code, error.message);
          throw error;
        } finally {
          if (claim.kind === "claimed") drafts.releaseSuggestion(accountId, claim.token);
        }
      }
      if (action === "captions" || revising) {
        let edits: CaptionEdit[] | undefined;
        let key: string | undefined;
        if (revising) {
          const header = request.headers["idempotency-key"];
          if (typeof header !== "string" || !/^[!-~]{1,128}$/.test(header)) {
            request.resume();
            return reject(400, "IDEMPOTENCY_KEY_REQUIRED", "Provide a valid idempotency key.");
          }
          key = header;
          edits = captionEdits(await readJson(request));
          const replay = renders.captionReplay(id, edits, key);
          if (replay) {
            response.writeHead(202, { "Content-Type": "application/json; charset=utf-8", Location: replay.location });
            return response.end(replay.json);
          }
        }
        let source;
        try {
          file = await openVerifiedVideo(id, entry.fileKey, entry.video.bytes, entry.sha256);
          source = await readCaptionSource(renders.mediaRoot, entry.fileKey);
        } catch {
          return reject(409, "CAPTION_SOURCE_UNAVAILABLE", "The saved video or its caption timing is unavailable.");
        }
        const segments: CaptionSegment[] = captionSegments(source.timeline);
        if (!edits || !key) return send(200, { segments });
        const original = new Map(segments.map(segment => [segment.id, segment.text]));
        if (edits.some(edit => !original.has(edit.segmentId)) ||
            edits.every(edit => original.get(edit.segmentId) === edit.text)) {
          return reject(422, "INVALID_CAPTION_EDIT", "Change the text of at least one caption from this video.");
        }
        const result = renders.enqueueCaption(id, edits, source.hash, key);
        response.writeHead(202, { "Content-Type": "application/json; charset=utf-8", Location: result.location });
        return response.end(result.json);
      }

      try {
        file = await openVerifiedVideo(id, entry.fileKey, entry.video.bytes, entry.sha256);
      } catch {
        return reject(409, "ARTIFACT_UNAVAILABLE", "The verified MP4 is missing or no longer matches the saved video.");
      }
      if (response.destroyed) return;

      const size = entry.video.bytes;
      const etag = `"${entry.sha256}"`;
      const range = !head && (!request.headers["if-range"] || request.headers["if-range"] === etag)
        ? byteRange(request.headers.range, size) : undefined;
      response.setHeader("Accept-Ranges", "bytes");
      response.setHeader("ETag", etag);
      if (range === "unsatisfiable") {
        response.setHeader("Content-Range", `bytes */${size}`);
        return reject(416, "RANGE_NOT_SATISFIABLE", "The requested position is outside this video.");
      }
      const start = range?.start ?? 0;
      const end = range?.end ?? size - 1;
      if (range) response.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
      const disposition = action === "download" ? "attachment" : "inline";
      response.writeHead(range ? 206 : 200, {
        "Content-Type": "video/mp4",
        "Content-Length": end - start + 1,
        "Content-Disposition": `${disposition}; filename="teachscene-${id}.mp4"`,
      });
      if (head) response.end();
      else await pipeline(file.createReadStream({ start, end, autoClose: false }), response);
    } catch (error) {
      if (response.headersSent || response.destroyed) response.destroy();
      else if (error instanceof RequestError) reject(error.status, error.code, error.message);
      else if (error instanceof StoryboardError) {
        reject(error.code === "VERSION_NOT_FOUND" ? 404 : 409, error.code, error.message);
      } else reject(500, "VIDEO_REQUEST_FAILED", "The studio could not open the video.");
    } finally {
      await file?.close().catch(() => undefined);
    }
  };
}
