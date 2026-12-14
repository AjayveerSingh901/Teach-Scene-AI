export const browserMode = typeof document !== "undefined" && document.documentElement?.hasAttribute("data-browser-export");

type Report = (message: string, percent: number) => void;
const encoderPath = "/assets/browser-encoder.js";

const cacheName = "teachscene-pending-mp4-v1";

export async function discardBrowserExport(id: string, attempt: number) {
  if (typeof caches === "undefined") return;
  await caches.open(cacheName).then(cache =>
    cache.delete("/api/v1/jobs/" + id + "/export/" + attempt + "/video.mp4")
  ).catch(() => undefined);
}

async function temporaryVideos() {
  const cache = await caches.open(cacheName);
  for (const key of await cache.keys()) {
    const entry = await cache.match(key);
    if (!(Number(entry?.headers.get("X-Expires")) > Date.now())) await cache.delete(key);
  }
  return cache;
}

export async function runBrowserExport(id: string, attempt: number, signal: AbortSignal, report: Report) {
  const base = "/api/v1/jobs/" + id + "/export/" + attempt + "/";
  async function run() {
    const key = base + "video.mp4";
    const status = await fetch(key, {signal, cache: "no-store"});
    if (!status.ok) throw Error("Upload session unavailable");
    const resume = await status.json();
    const cache = await temporaryVideos().catch(() => undefined);
    const cached = await cache?.match(key).catch(() => undefined);
    const saved = await cached?.blob().catch(() => undefined);
    const blob = saved ?? await encode();
    if (!blob) return;
    if (!saved && cache) {
      await cache.put(key, new Response(blob, {headers: {"X-Expires": String(Date.now() + 1800000)}}))
        .catch(() => undefined); // Storage quota must never prevent a live upload.
    }
    signal.throwIfAborted();
    report("Sending video for verification…", 99);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
    const checksum = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
    const size = 2 * 1024 * 1024;
    const acknowledged = resume.checksum === checksum && resume.total === blob.size &&
      Number.isSafeInteger(resume.offset) && resume.offset > 0 && resume.offset < blob.size &&
      resume.offset % size === 0 ? resume.offset : 0;
    for (let offset = acknowledged; offset < blob.size; offset += size) {
      const end = Math.min(blob.size, offset + size);
      report("Uploading video · " + Math.floor(offset * 100 / blob.size) + "%", 99);
      const upload = await fetch(base + "video.mp4", {
        method: "POST", body: blob.slice(offset, end), signal: AbortSignal.any([signal, AbortSignal.timeout(90000)]),
        headers: {"Content-Type":"video/mp4", "X-Content-SHA256": checksum,
          "X-Video-Size": String(blob.size), "X-Video-Offset": String(offset)},
      });
      if (upload.status !== (end === blob.size ? 202 : 204)) throw Error("Video transfer failed");
    }
    await cache?.delete(key).catch(() => undefined);
  }
  async function encode(): Promise<Blob | undefined> {
    report("Checking this device…", 0);
    const encoder = await import(encoderPath);
    const response = await fetch(base + "timeline.json", {signal});
    if (!response.ok) throw Error("Timeline unavailable");
    const timeline = await response.json();
    for (const scene of timeline.scenes) scene.asset = base.slice(1) + scene.asset;
    if (!window.VideoEncoder || !window.VideoFrame) {
      report("Video encoding is unavailable. Reopen in desktop Chrome or cancel this render.", 0);
      return;
    }
    return await encoder.encode(timeline, signal, ({progress}: {progress: number}) =>
      report("Rendering on this device…", Math.min(98, Math.floor(progress * 100))));
  }
  // Other tabs continue polling. A blocked tab takes over if the encoder tab closes.
  if (!navigator.locks) return run();
  report("Waiting for the other tab…", 0);
  await navigator.locks.request(base, {signal}, run);
}
