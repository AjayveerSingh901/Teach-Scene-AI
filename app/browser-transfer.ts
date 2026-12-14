import { byteRange } from "./byte-range.js";
import type { ChildProcess } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { open, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type { RenderJob } from "./render-types.js";

// Only a loopback Studio with one worker can use this in-process handoff.
export const browserExport = process.env.TEACHSCENE_BROWSER_EXPORT === "true" &&
  !process.env.TEACHSCENE_PUBLIC_ORIGIN?.trim();

interface Pending {
  attempt: number;
  directory: string;
  child: ChildProcess;
  uploading: boolean;
}
const pending = new Map<string, Pending>();

export function awaitingExport(job: RenderJob) {
  return job.status === "running" && job.stage === "rendering" && pending.get(job.id)?.attempt === job.attempt;
}

export function attachBrowser(child: ChildProcess, directory: string, id: string, attempt: number) {
  if (!browserExport) return false;
  const task = { child, directory, attempt, uploading: false };
  child.once("disconnect", () => {
    if (pending.get(id) === task) pending.delete(id);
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
  const { directory, child } = task;
  if (req.method === "GET" && asset !== "video.mp4") {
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
  if (!Number.isSafeInteger(length) || length < 32 || length > 128 * 1024 * 1024) return reject(413);
  const path = join(directory, randomUUID() + ".partial");
  task.uploading = true;
  try {
    const file = await open(path, "wx");
    const hash = createHash("sha256");
    let bytes = 0;
    try {
      for await (const part of req.iterator({destroyOnReturn:false})) {
        bytes += part.length;
        if (bytes > length || pending.get(job.id) !== task) return reject(409);
        hash.update(part);
        await file.writeFile(part);
      }
    } finally { await file.close(); }
    if (bytes !== length || hash.digest("hex") !== req.headers["x-content-sha256"]) return reject(422);
    if (!await stillActive() || pending.get(job.id) !== task || !child.connected) return reject(409);
    await rename(path, join(directory, "rendering.mp4"));
    if (pending.get(job.id) !== task || !child.connected) return reject(409);
    pending.delete(job.id);
    child.send({ browserComplete: true }, error => { if (error) child.kill(); });
    res.writeHead(202).end();
  } finally {
    task.uploading = false;
    await rm(path, {force:true});
  }
}
