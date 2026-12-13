import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {words} from './timeline.mjs';

export const kokoroVoices = [
  'af_heart', 'am_michael', 'af_bella', 'am_adam', 'af_sky', 'am_eric',
  'bf_emma', 'bm_george', 'bf_isabella', 'bm_daniel',
];

export function kokoroEnabled() {
  return process.env.TEACHSCENE_LOCAL_KOKORO === 'true' &&
    !process.env.TEACHSCENE_PUBLIC_ORIGIN && (process.env.TEACHSCENE_STORAGE ?? 'sqlite') === 'sqlite';
}

let engine;
async function loadEngine() {
  const moduleUrl = path => pathToFileURL(resolve('artifacts/kokoro/node_modules', path)).href;
  const {env} = await import(moduleUrl('@huggingface/transformers/dist/transformers.node.mjs'));
  env.allowRemoteModels = false;
  env.localModelPath = env.cacheDir;
  const {KokoroTTS} = await import(moduleUrl('kokoro-js/dist/kokoro.js'));
  return KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {dtype: 'q8', device: 'cpu'});
}

// Keep sentences under the phoneme context limit, splitting long ones at word boundaries.
export function speechChunks(text) {
  const chunks = [];
  for (const {segment} of new Intl.Segmenter('en', {granularity: 'sentence'}).segment(text)) {
    let rest = segment.trim();
    while (rest.length > 220) {
      const at = rest.slice(0, 221).search(/\s+\S*$/);
      if (at <= 0) throw new Error('Narration contains an excessively long word.');
      chunks.push(rest.slice(0, at));
      rest = rest.slice(at).trim();
    }
    if (rest) chunks.push(rest);
  }
  return chunks.filter(chunk => words(chunk).length);
}

// Kokoro JS provides samples, not word offsets. Reset estimates at each audio boundary.
export function estimateMarks(text, offsetMs, durationMs) {
  const tokens = words(text);
  const weights = tokens.map(token => 2 + token.text.length);
  const total = weights.reduce((sum, n) => sum + n, 0);
  let elapsed = 0;
  return tokens.map((token, index) => {
    const startMs = offsetMs + durationMs * elapsed / total;
    elapsed += weights[index];
    return {...token, startMs};
  });
}

export async function synthesizeKokoro(voice, text, signal) {
  if (!kokoroEnabled() || !kokoroVoices.includes(voice)) throw new Error('Local Kokoro voice unavailable.');
  signal?.throwIfAborted();
  engine ??= loadEngine().catch(error => { engine = undefined; throw error; });
  const tts = await engine;
  const buffers = [];
  const marks = [];
  let samples = 0;
  for (const chunk of speechChunks(text)) {
    signal?.throwIfAborted();
    const {audio, sampling_rate} = await tts.generate(chunk, {voice});
    signal?.throwIfAborted();
    if (sampling_rate !== 24000 || !audio.length || !audio.every(Number.isFinite)) throw new Error('Invalid Kokoro audio.');
    const pcm = Buffer.alloc(audio.length * 2);
    for (let i = 0; i < audio.length; i++) pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, audio[i])) * 32767), i * 2);
    buffers.push(pcm);
    marks.push(...estimateMarks(chunk, samples / 24, audio.length / 24));
    samples += audio.length;
  }
  if (!samples) throw new Error('No speech generated.');
  return {pcm: Buffer.concat(buffers), marks};
}
