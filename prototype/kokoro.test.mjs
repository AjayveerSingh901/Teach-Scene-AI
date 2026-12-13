import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateMarks, speechChunks, kokoroEnabled, kokoroVoices} from './kokoro.mjs';
import {words} from './timeline.mjs';
import {studioSpeechConfig} from './providers.mjs';

test('Kokoro requires explicit local selection and a known model voice', t => {
  const env = {...process.env};
  t.after(() => { process.env = env; });
  process.env = {...env, TEACHSCENE_STORAGE: 'sqlite', TEACHSCENE_PUBLIC_ORIGIN: '', TEACHSCENE_LOCAL_KOKORO: ''};
  const settings = {speechProvider:'kokoro', voiceModel:kokoroVoices[0]};
  assert.equal(studioSpeechConfig(settings), null);
  process.env.TEACHSCENE_LOCAL_KOKORO = 'true';
  assert.deepEqual(studioSpeechConfig(settings), settings);
  assert.equal(studioSpeechConfig({...settings, voiceModel:'unknown'}), null);
  process.env.TEACHSCENE_STORAGE = 'atlas';
  assert.equal(kokoroEnabled(), false);
  process.env.TEACHSCENE_STORAGE = 'sqlite';
  process.env.TEACHSCENE_PUBLIC_ORIGIN = 'https://example.com';
  assert.equal(kokoroEnabled(), false);
});

test('Kokoro preserves caption words and anchors each chunk to its own audio', () => {
  const text = "Why does it rain? " + "Water vapor rises and cools, ".repeat(14) + "then droplets fall.";
  const chunks = speechChunks(text);
  assert.ok(chunks.length >= 3 && chunks.every(s => s.length <= 220));
  const marks = chunks.flatMap((chunk, i) => {
    const start = i * 5000;
    const batch = estimateMarks(chunk, start, 5000);
    assert.equal(batch[0].startMs, start);
    assert.ok(batch.at(-1).startMs < start + 5000);
    return batch;
  });
  assert.deepEqual(marks.map(m => m.key), words(text).map(w => w.key));
  assert.ok(marks.every((m,i) => !i || m.startMs > marks[i-1].startMs));
});

import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {browserTrack} from './providers.mjs';

test('browser PCM is reconstructed with approved words and measured segment offsets', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'teachscene-speech-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const scene = {id:'scene_1', narration:'Water rises. Rain falls!'};
  const parts = [Buffer.alloc(48000, 1), Buffer.alloc(72000, 2), Buffer.alloc(24000)];
  const track = await browserTrack(scene, parts, directory);
  assert.equal(track.durationMs, 2500);
  assert.equal(track.alignment[2].startMs, 1000);
  assert.equal(track.alignment.map(m => m.text).join(' '), scene.narration);
  assert.equal(parts.length, 1);
  const wav = await readFile(join(directory, 'audio', track.asset));
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(24), 24000);
  assert.equal(wav.readUInt32LE(40), 120000);
  assert.equal(wav[48044], 2);
  await assert.rejects(browserTrack(scene, parts, directory), /Missing browser narration/);
  await assert.rejects(browserTrack(scene, [Buffer.alloc(3)], directory), /Missing browser narration/);
});
