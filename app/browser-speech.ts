import {readApi} from "./studio-api.js";
import type {RenderJob} from "./render-types.js";

type Report = (message: string) => void;

function synthesizer(signal: AbortSignal, report: Report) {
  const worker = new Worker("/assets/kokoro-worker.js", {type: "module"});
  signal.addEventListener("abort", () => worker.terminate(), {once: true});
  // One outstanding sentence per worker. Release model memory on exit.
  return {
    stop: () => worker.terminate(),
    speak: (voice: string, text: string, message = "Generating sample…") => new Promise<ArrayBuffer>((resolve, reject) => {
      signal.throwIfAborted();
      const abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, {once: true});
      const finish = () => signal.removeEventListener("abort", abort);
      worker.onerror = () => { finish(); reject(new Error("Voice engine unavailable")); };
      worker.onmessage = ({data}) => {
        if (data.ready) return report(message);
        if (typeof data.progress === "number") return report(data.progress >= 100 ? "Starting voice engine…" : "Downloading voice model · " + data.progress + "%");
        finish();
        if (data.pcm instanceof ArrayBuffer) resolve(data.pcm);
        else reject(new Error("Voice synthesis failed"));
      };
      worker.postMessage({voice, text});
    }),
  };
}

export async function browserSample(voice: string, signal: AbortSignal, report: Report) {
  const engine = synthesizer(signal, report);
  try {
    const pcm = await engine.speak(voice, "Let us see how this works, one step at a time.");
    const header = new DataView(new ArrayBuffer(44));
    for (const [offset, tag] of [[0, "RIFF"], [8, "WAVEfmt "], [36, "data"]] as const) {
      new Uint8Array(header.buffer).set(new TextEncoder().encode(tag), offset);
    }
    header.setUint32(4, pcm.byteLength + 36, true);
    header.setUint32(16, 16, true);
    header.setUint16(20, 1, true);
    header.setUint16(22, 1, true);
    header.setUint32(24, 24000, true);
    header.setUint32(28, 48000, true);
    header.setUint16(32, 2, true);
    header.setUint16(34, 16, true);
    header.setUint32(40, pcm.byteLength, true);
    return new Blob([header.buffer, pcm], {type: "audio/wav"});
  } finally { engine.stop(); }
}

export async function narrateInBrowser(job: RenderJob, signal: AbortSignal, report: Report) {
  const url = "/api/v1/jobs/" + job.id + "/speech/" + job.attempt;
  type Plan = {voice: string; chunks: string[]; next: number};
  const plan = await readApi<Plan>(url, {signal: AbortSignal.any([signal, AbortSignal.timeout(30000)])});
  signal.throwIfAborted();
  const engine = synthesizer(signal, report);
  try {
    for (let i = plan.next; i < plan.chunks.length; i++) {
      const message = "Generating narration · " + (i + 1) + " of " + plan.chunks.length;
      report(message);
      const body = await engine.speak(plan.voice, plan.chunks[i], message);
      await readApi(url + "/" + i, {
        method: "POST", headers: {"Content-Type": "application/octet-stream"}, body,
        signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
      });
    }
    report("Audio uploaded. Waiting for the renderer…");
  } finally { engine.stop(); }
}
