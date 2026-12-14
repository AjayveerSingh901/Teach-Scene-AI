import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {buildTimeline, validateStoryboard} from '../../prototype/timeline.mjs';
import {narrateScene} from '../../prototype/providers.mjs';

process.env.TEACHSCENE_STORAGE = 'sqlite';
process.env.TEACHSCENE_LOCAL_KOKORO = 'true';
delete process.env.TEACHSCENE_PUBLIC_ORIGIN;
for (const name of ['eclipse', 'lift']) {
  const board = JSON.parse(await readFile(new URL(name + '.json', import.meta.url)));
  validateStoryboard(board);
  const root = join('artifacts/browser-export', name);
  const audio = join(root, 'audio');
  await mkdir(audio, {recursive:true});
  await mkdir(join(root, 'inputs'), {recursive:true});
  const tracks = [];
  for (const scene of board.scenes) {
    console.log(name, scene.title);
    tracks.push(await narrateScene(scene, scene.id, audio, join(root, 'inputs'),
      {speechProvider:'kokoro', voiceModel:'af_heart'}, new AbortController().signal));
  }
  const timeline = buildTimeline(board, tracks);
  await writeFile(join(root, 'timeline.json'), JSON.stringify(timeline, null, 2));
  console.log(name, timeline.durationInFrames, timeline.scenes.map(s=>s.cueFrame));
}
