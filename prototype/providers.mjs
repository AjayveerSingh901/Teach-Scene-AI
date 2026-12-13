import {kokoroEnabled, kokoroVoices, synthesizeKokoro, speechChunks, estimateMarks} from './kokoro.mjs';
import {gemini, request} from './gemini.mjs';
import {execFile} from 'node:child_process';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {azureConfig, azureCredentials, speakAzure, synthesizeAzure} from './azure-speech.mjs';
import {MODES, validateStoryboard, words} from './timeline.mjs';

const exec = promisify(execFile);
const localSpeech = fileURLToPath(new URL('./local-speech.ps1', import.meta.url));
const speechRate = 24_000;
const sceneSchema = {
  type: 'object',
  properties: Object.fromEntries(['id', 'mode', 'title', 'narration', 'cue'].map((key) => [key, {type: 'string'}])),
  required: ['id', 'mode', 'title', 'narration', 'cue'],
};

export function liveConfig() {
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  const model = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';
  if (!geminiKey) throw new Error('Live mode requires GEMINI_API_KEY in .env or the environment.');

  const speechProvider = process.env.TEACHSCENE_SPEECH_PROVIDER?.trim() || 'azure';
  if (speechProvider === 'azure') return {geminiKey, model, ...azureConfig()};
  if (speechProvider !== 'elevenlabs') {
    throw new Error('TEACHSCENE_SPEECH_PROVIDER must be azure or elevenlabs.');
  }
  const elevenKey = process.env.ELEVENLABS_API_KEY;
  const voiceId = process.env.ELEVENLABS_VOICE_ID;
  const voiceModel = process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2';
  if (!elevenKey || !voiceId) {
    throw new Error('ElevenLabs requires ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID in .env or the environment.');
  }
  return {geminiKey, model, speechProvider, elevenKey, voiceId, voiceModel};
}

export async function buildLiveStoryboard(config) {
  const draft = await gemini(config, [
    'Create a short, accurate English educational circuit explainer for a phone video.',
    'Target 215 to 240 spoken words total. The topic is a battery, switch, and bulb in a single loop.',
    'Use exactly five scenes with id and mode in this order: ' + MODES.join(', ') + '.',
    'Explain the open circuit, then close the switch, explain voltage, trace conventional current from positive to negative, then open the switch again.',
    'For each scene provide a short title, narration, and a cue 2 to 5 words long that occurs exactly once in that narration.',
    'For the close scene the cue occurs when the switch closes. For recap the cue occurs when the switch opens again.',
  ].join(' '), {
    type: 'object',
    properties: {title: {type: 'string'}, scenes: {type: 'array', items: sceneSchema}},
    required: ['title', 'scenes'],
  });
  validateStoryboard(draft);
  return draft;
}

export async function reviseLiveStoryboard(config, storyboard) {
  const [first, ...remaining] = storyboard.scenes;
  const opening = await gemini(config, [
    'Write one replacement opening sentence of 20 to 25 words for an English educational video.',
    'Use a familiar flashlight example. Do not use this exact phrase: ' + first.cue + '.',
    'Current scene: ' + first.narration,
  ].join(' '), {
    type: 'object',
    properties: {sentence: {type: 'string'}},
    required: ['sentence'],
  });
  const leadingSentence = first.narration.match(/^.*?[.!?](?=\s|$)/u)?.[0];
  if (!leadingSentence || typeof opening.sentence !== 'string' || !opening.sentence.trim() ||
      opening.sentence.trim() === leadingSentence) {
    throw new Error('Could not apply a distinct opening-line revision.');
  }
  const revised = {...storyboard, scenes: [
    {...first, narration: first.narration.replace(leadingSentence, () => opening.sentence.trim())}, ...remaining,
  ]};
  validateStoryboard(revised);
  return revised;
}

function wrapWav(pcm) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(pcm.length + 36, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(speechRate, 24);
  header.writeUInt32LE(speechRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function waveDurationMs(buffer) {
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Expected WAV audio.');
  }
  let bytesPerSecond;
  let dataSize;
  for (let offset = 12; offset + 8 <= buffer.length;) {
    const name = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (start + size > buffer.length) throw new Error('Speech returned a truncated WAV file.');
    if (name === 'fmt ' && size >= 16) bytesPerSecond = buffer.readUInt32LE(start + 8);
    if (name === 'data') dataSize = size;
    offset = start + size + (size % 2);
  }
  if (!bytesPerSecond || !dataSize) throw new Error('Speech returned a WAV file without usable audio.');
  return dataSize * 1_000 / bytesPerSecond;
}

function captionsFromApprovedText(text, timing) {
  const expected = words(text);
  if (expected.length !== timing.length || expected.some((word, index) => word.key !== timing[index].key)) {
    throw new Error('Speech word timings do not match the approved narration.');
  }
  return expected.map((word, index) => ({
    ...timing[index],
    text: text.slice(word.index, expected[index + 1]?.index ?? text.length).trim(),
  }));
}

async function synthesizeElevenLabs(config, narration, signal) {
  const data = await request(
    'https://api.elevenlabs.io/v1/text-to-speech/' + encodeURIComponent(config.voiceId) + '/with-timestamps?output_format=pcm_24000',
    'xi-api-key', config.elevenKey, {text: narration, model_id: config.voiceModel}, signal,
  );
  if (!data.alignment?.characters?.length || !data.audio_base64) {
    throw new Error('ElevenLabs returned incomplete speech alignment.');
  }
  const pcm = Buffer.from(data.audio_base64, 'base64');
  if (!pcm.length || pcm.length % 2 !== 0) throw new Error('Invalid ElevenLabs PCM audio.');
  return {wav: wrapWav(pcm), alignment: data.alignment};
}

/**
 * @param {{speechProvider: 'browser', voiceModel: string} |
 *   {speechProvider: 'kokoro', voiceModel: string} |
 *   {speechProvider: 'azure', voiceModel: string} |
 *   {speechProvider?: 'elevenlabs', voiceId: string, voiceModel: string}} settings
 */
export function studioSpeechConfig(settings) {
  if (settings.speechProvider === 'browser') return null;
  if (settings.speechProvider === 'kokoro') return kokoroEnabled() && kokoroVoices.includes(settings.voiceModel) ? settings : null;
  if (settings.speechProvider === 'azure') {
    const credentials = azureCredentials();
    return credentials ? {...settings, ...credentials} : null;
  }
  const elevenKey = process.env.ELEVENLABS_API_KEY?.trim();
  return elevenKey ? {...settings, speechProvider: /** @type {const} */ ('elevenlabs'), elevenKey} : null;
}

export async function previewNarration(config, narration, signal) {
  if (config.speechProvider === 'kokoro') return wrapWav((await synthesizeKokoro(config.voiceModel, narration, signal)).pcm);
  if (config.speechProvider === 'azure') return (await synthesizeAzure(config, narration, signal)).audio;
  return (await synthesizeElevenLabs(config, narration, signal)).wav;
}

async function speakElevenLabs(config, narration, outputFile, signal) {
  const {wav, alignment} = await synthesizeElevenLabs(config, narration, signal);
  await writeFile(outputFile, wav, {signal});
  const {characters, character_start_times_seconds: starts} = alignment;
  const offsets = [];
  for (const [index, character] of characters.entries()) {
    for (let offset = 0; offset < character.length; offset++) offsets.push(starts?.[index] * 1000);
  }
  return words(characters.join('')).map((word) => ({...word, startMs: offsets[word.index]}));
}

async function speakLocal(narration, outputFile, inputsDir, id, signal) {
  const localInput = join(inputsDir, id + '.json');
  await writeFile(localInput, JSON.stringify({text: narration, audioPath: outputFile}));
  const {stdout} = await exec('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-File', localSpeech, '-InputPath', localInput,
  ], {timeout: 30_000, windowsHide: true, signal});
  return JSON.parse(stdout).flatMap((mark) => words(mark.Text).map(
    (word) => ({...word, startMs: mark.StartMs}),
  ));
}

// Construct WAV headers and timings on the server using only the approved text.
export async function browserTrack(scene, parts, directory, signal) {
  const pcm = [];
  const marks = [];
  let bytes = 0;
  for (const chunk of speechChunks(scene.narration)) {
    const part = parts.shift();
    if (!Buffer.isBuffer(part) || !part.length || part.length % 2) throw new Error('Missing browser narration.');
    marks.push(...estimateMarks(chunk, bytes / 48, part.length / 48));
    pcm.push(part);
    bytes += part.length;
  }
  const asset = scene.id + '.wav';
  const audio = join(directory, 'audio');
  await mkdir(audio, {recursive: true});
  await writeFile(join(audio, asset), wrapWav(Buffer.concat(pcm)), {signal});
  return {asset, durationMs: bytes / 48, alignment: captionsFromApprovedText(scene.narration, marks)};
}

export async function narrateScene(scene, id, assetsDir, inputsDir, config, signal) {
  signal?.throwIfAborted();
  const asset = id + '.wav';
  const outputFile = join(assetsDir, asset);
  let marks;
  if (!config) {
    marks = await speakLocal(scene.narration, outputFile, inputsDir, id, signal);
  } else if (config.speechProvider === 'kokoro') {
    const result = await synthesizeKokoro(config.voiceModel, scene.narration, signal);
    await writeFile(outputFile, wrapWav(result.pcm), {signal});
    marks = result.marks;
  } else if (config.speechProvider === 'azure') {
    marks = await speakAzure(config, scene.narration, outputFile, signal);
  } else {
    marks = await speakElevenLabs(config, scene.narration, outputFile, signal);
  }
  return {
    asset,
    durationMs: waveDurationMs(await readFile(outputFile)),
    alignment: captionsFromApprovedText(scene.narration, marks),
  };
}
