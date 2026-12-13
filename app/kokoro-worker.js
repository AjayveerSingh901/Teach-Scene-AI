import { KokoroTTS } from "./kokoro.web.js";

let engine;
self.onmessage = async ({data: {text, voice}}) => {
  try {
    engine ??= await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
      dtype: "q8", device: "wasm",
      progress_callback: p => {
        if (p.status === "progress" && p.file?.endsWith(".onnx")) {
          self.postMessage({progress: Math.min(100, Math.floor(100 * p.loaded / (p.total || 92361116)))});
        }
      },
    });
    self.postMessage({ready: true});
    const {audio, sampling_rate} = await engine.generate(text, {voice});
    if (sampling_rate !== 24000 || !audio.length || !audio.every(Number.isFinite)) throw Error();
    const pcm = Int16Array.from(audio, v => Math.round(Math.max(-1, Math.min(1, v)) * 32767));
    self.postMessage({pcm: pcm.buffer}, [pcm.buffer]);
  } catch {
    self.postMessage({error: true});
  }
};
