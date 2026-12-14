export const browserMode = typeof document !== "undefined" && document.documentElement?.hasAttribute("data-browser-export");

type Report = (message: string, percent: number) => void;
const encoderPath = "/assets/browser-encoder.js";

export async function runBrowserExport(id: string, attempt: number, signal: AbortSignal, report: Report) {
  const base = "/api/v1/jobs/" + id + "/export/" + attempt + "/";
  async function run() {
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
    const blob: Blob = await encoder.encode(timeline, signal, ({progress}: {progress: number}) =>
      report("Rendering on this device…", Math.min(98, Math.floor(progress * 100))));
    signal.throwIfAborted();
    report("Sending video for verification…", 99);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
    const checksum = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
    const upload = await fetch(base + "video.mp4", {
      method: "POST", body: blob, signal,
      headers: {"Content-Type":"video/mp4", "X-Content-SHA256": checksum},
    });
    if (!upload.ok) throw Error("Video transfer failed");
  }
  // Other tabs continue polling. A blocked tab takes over if the encoder tab closes.
  if (!navigator.locks) return run();
  report("Waiting for the other tab…", 0);
  await navigator.locks.request(base, {signal}, run);
}
