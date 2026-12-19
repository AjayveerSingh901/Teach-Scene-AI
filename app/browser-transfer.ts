import { byteRange } from "./byte-range.js";
import type { ChildProcess } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { open, readFile, rename, rm, truncate } from "node:fs/promises";
import { join } from "node:path";
import type { RenderJob } from "./render-types.js";

// A single Studio instance owns the temporary files until verification.
const hosted = Boolean(process.env.TEACHSCENE_PUBLIC_ORIGIN?.trim());
export const browserExport = hosted
  ? process.env.TEACHSCENE_STORAGE === "atlas" && Boolean(process.env.TEACHSCENE_S3_BUCKET?.trim()) &&
    process.env.TEACHSCENE_BROWSER_EXPORT !== "false"
  : process.env.TEACHSCENE_BROWSER_EXPORT === "true";

interface Pending {
  attempt: number;
  directory: string;
  connected: () => boolean;
  complete: () => void | Promise<boolean>;
  uploading: boolean;
  offset?: number;
  total?: number;
  checksum?: string;
}
const pending = new Map<string, Pending>();

export function awaitingExport(job: RenderJob) {
  return job.status === "running" && job.stage === "rendering" && pending.get(job.id)?.attempt === job.attempt;
}

// Atlas keeps only staged files and an upload callback while the browser encodes.
export function registerUpload(directory: string, id: string, attempt: number, complete: () => Promise<boolean>) {
  const task = { directory, attempt, uploading: false, connected: () => true, complete };
  pending.set(id, task);
  return () => { if (pending.get(id) === task) pending.delete(id); };
}

export function attachBrowser(child: ChildProcess, directory: string, id: string, attempt: number) {
  if (!browserExport) return false;
  const task = { directory, attempt, uploading: false, connected: () => child.connected,
    complete: () => { child.send({ browserComplete: true }, error => { if (error) child.kill(); }); } };
  child.once("disconnect", () => {
    if (pending.get(id) === task) {
      pending.delete(id);
      void rm(join(directory, "browser.partial"), {force:true}).catch(() => {});
    }
  });
  child.on("message", message => {
    if ((message as {awaitBrowser?: boolean})?.awaitBrowser) pending.set(id, task);
  });
  return true;
}

export async function browserTransfer(req: IncomingMessage, res: ServerResponse, url: URL,
    job: RenderJob, attempt: number, asset: string, stillActive: () => Promise<boolean>) {
  const task = pending.get(job.id);
  const reject = (status: number) => { req.resume(); res.writeHead(status).end(); };
  if (!task || task.attempt !== attempt || job.attempt !== attempt || job.status !== "running") return reject(409);
  const { directory } = task;
  if (req.method === "GET" && asset === "video.mp4") {
    if (task.uploading) return reject(409);
    res.writeHead(200, {"Cache-Control": "no-store", "Content-Type": "application/json"});
    return res.end(JSON.stringify({offset: task.offset ?? 0, total: task.total, checksum: task.checksum}));
  }
  if (req.method === "GET") {
    const timeline = asset === "timeline.json";
    const data = await readFile(timeline ? join(directory, asset) : join(directory, "audio", asset));
    if (!timeline) {
      res.setHeader("Accept-Ranges", "bytes");
      const range = byteRange(req.headers.range, data.length);
      if (range === "unsatisfiable") {
        res.setHeader("Content-Range", "bytes */" + data.length);
        return reject(416);
      }
      if (range) {
        const body = data.subarray(range.start, range.end + 1);
        res.writeHead(206, {"Content-Type": "audio/wav", "Content-Length": body.length,
          "Content-Range": "bytes " + range.start + "-" + range.end + "/" + data.length});
        return res.end(body);
      }
    }
    res.writeHead(200, {"Content-Type": timeline ? "application/json" : "audio/wav", "Content-Length": data.length});
    return res.end(data);
  }
  if (req.method !== "POST" || req.headers.origin !== url.origin || asset !== "video.mp4" ||
      req.headers["content-type"] !== "video/mp4") return reject(403);
  if (task.uploading) return reject(409);
  const length = Number(req.headers["content-length"]);
  const total = Number(req.headers["x-video-size"] ?? length);
  const offset = Number(req.headers["x-video-offset"] ?? 0);
  const checksum = req.headers["x-content-sha256"];
  const limit = 2 * 1024 * 1024;
  if (!Number.isSafeInteger(total) || total < 32 || total > 128 * 1024 * 1024 ||
      !Number.isSafeInteger(length) || length <= 0 || length > limit) return reject(413);
  if (typeof checksum !== "string" || !/^[a-f0-9]{64}$/.test(checksum)) return reject(422);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset % limit !== 0 ||
      length !== Math.min(limit, total - offset)) return reject(409);
  if (offset && (task.offset !== offset || task.total !== total || task.checksum !== checksum)) return reject(409);
  const path = join(directory, "browser.partial");
  task.uploading = true;
  let keep = false;
  let rollback = offset;
  try {
    // Each worker has a unique directory. A fresh encoder may restart at byte zero.
    const file = await open(path, offset ? "a" : "w");
    let bytes = 0;
    try {
      if ((await file.stat()).size !== offset) { rollback = 0; return reject(409); }
      for await (const part of req.iterator({destroyOnReturn:false})) {
        bytes += part.length;
        if (bytes > length || pending.get(job.id) !== task) return reject(409);
        await file.writeFile(part);
      }
    } finally { await file.close(); }
    if (bytes !== length || pending.get(job.id) !== task || !task.connected()) return reject(409);
    if (offset + length < total) {
      Object.assign(task, {offset: offset + length, total, checksum});
      keep = true;
      res.writeHead(204).end();
      return;
    }
    const hash = createHash("sha256");
    for await (const part of createReadStream(path)) hash.update(part);
    if (hash.digest("hex") !== checksum) { rollback = 0; return reject(422); }
    if (!await stillActive() || pending.get(job.id) !== task || !task.connected()) return reject(409);
    await rename(path, join(directory, "rendering.mp4"));
    if (pending.get(job.id) !== task || !task.connected()) return reject(409);
    if (await task.complete() === false) return reject(409);
    pending.delete(job.id);
    res.writeHead(202).end();
  } finally {
    if (!keep) {
      // A broken request may have appended part of a chunk. Retain only acknowledged bytes.
      if (rollback && pending.get(job.id) === task) {
        await truncate(path, rollback).catch(() => { task.offset = undefined; });
      } else {
        task.offset = undefined;
        await rm(path, {force:true}).catch(() => {});
      }
    }
    task.uploading = false;
  }
}
