import {existsSync} from 'node:fs';
import {mkdir, mkdtemp, readFile, rename, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {azureConfig} from './azure-speech.mjs';
import {original, reviseSample} from './fixtures.mjs';
import {buildLiveStoryboard, reviseLiveStoryboard, liveConfig, narrateScene} from './providers.mjs';
import {buildTimeline, FPS, validateStoryboard} from './timeline.mjs';
import {browserPath, renderVideo, verifyVideo} from './media.mjs';

const repository = fileURLToPath(new URL('..', import.meta.url));

async function saveJson(path, document) {
  await writeFile(path, JSON.stringify(document, null, 2) + '\n');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--check-speech') {
    const config = azureConfig();
    const artifacts = join(repository, 'artifacts');
    await mkdir(artifacts, {recursive: true});
    const output = await mkdtemp(join(artifacts, 'azure-speech-'));
    const track = await narrateScene(
      {narration: 'When the switch closes, the bulb lights up.'},
      'sample', output, output, config,
    );
    if (track.alignment.some(({startMs}, index) => startMs < 0 || startMs >= track.durationMs ||
        (index > 0 && startMs < track.alignment[index - 1].startMs))) {
      throw new Error('Azure Speech word timing does not match the WAV duration.');
    }
    process.stdout.write(JSON.stringify({voice: config.voiceModel, audio: join(output, track.asset),
      durationMs: track.durationMs, words: track.alignment}, null, 2) + '\n');
    return;
  }
  const resume = args[0] === '--resume' && args.length === 2 && /^fixture-[a-z0-9]+$/i.test(args[1]);
  const live = args.length === 1 && args[0] === '--live';
  if (args.length && !resume && !live) {
    throw new Error('Usage: npm run prototype [-- --live | -- --check-speech | -- --resume fixture-<id>]');
  }
  const config = live ? liveConfig() : null;
  const kind = config ? 'live' : 'fixture';
  const artifacts = join(repository, 'artifacts');
  await mkdir(artifacts, {recursive: true});
  const runDir = resume ? join(artifacts, args[1]) : await mkdtemp(join(artifacts, kind + '-'));
  const assetsDir = join(runDir, 'audio');
  const inputsDir = join(runDir, 'inputs');
  process.stdout.write('Artifacts: ' + runDir + '\n');

  const jobs = [];
  if (resume) {
    for (const name of ['original', 'revised']) {
      const output = join(runDir, name);
      const timeline = JSON.parse(await readFile(join(output, 'timeline.json'), 'utf8'));
      jobs.push({name, output, timeline});
    }
  } else {
    await mkdir(assetsDir);
    await mkdir(inputsDir);
    const first = config ? await buildLiveStoryboard(config) : original;
    const revised = config ? await reviseLiveStoryboard(config, first) : reviseSample(first);
    const trackCache = new Map();
    for (const [name, storyboard] of [['original', first], ['revised', revised]]) {
      validateStoryboard(storyboard);
      const output = join(runDir, name);
      await mkdir(output);
      await saveJson(join(output, 'storyboard.json'), storyboard);
      const tracks = [];
      for (const scene of storyboard.scenes) {
        let track = trackCache.get(scene.narration);
        if (!track) {
          process.stdout.write('Narrating ' + name + '/' + scene.id + '\n');
          track = await narrateScene(scene, name + '-' + scene.id, assetsDir, inputsDir, config);
          trackCache.set(scene.narration, track);
        }
        tracks.push(track);
      }
      const timeline = buildTimeline(storyboard, tracks);
      await saveJson(join(output, 'timeline.json'), timeline);
      jobs.push({name, output, timeline});
    }
  }

  let serveUrl;
  const browserExecutable = browserPath();
  const reports = [];
  for (const {name, output, timeline} of jobs) {
    const file = join(output, 'circuit.mp4');
    let renderSeconds = null;
    if (resume && existsSync(file)) {
      process.stdout.write('Verifying existing ' + name + ' MP4\n');
    } else {
      let lastProgress = -1;
      process.stdout.write('Rendering ' + name + ' (' + (timeline.durationInFrames / FPS).toFixed(2) + ' seconds)\n');
      const started = performance.now();
      const stagedVideo = join(output, 'rendering.mp4');
      serveUrl = await renderVideo(timeline, stagedVideo, assetsDir, {
        serveUrl, browserExecutable,
        onProgress: ({progress}) => {
          const step = Math.floor(progress * 4);
          if (step !== lastProgress) {
            process.stdout.write(name + ': ' + (step * 25) + '%\n');
            lastProgress = step;
          }
        },
      });
      await rename(stagedVideo, file);
      renderSeconds = (performance.now() - started) / 1_000;
    }
    const media = await verifyVideo(file, timeline, output);
    const cues = timeline.scenes.map(({id, asset, cue, cueFrame, cueMs, timingErrorMs}) => (
      {id, asset, phrase: cue, cueFrame, cueMs, timingErrorMs}
    ));
    reports.push({name, file, renderSeconds, ...media, cues});
  }
  const [before, after] = reports;
  const reusedTracks = after.cues.filter((item, index) => item.asset === before.cues[index].asset).length;
  const downstreamCueShiftMs = after.cues[1].cueMs - before.cues[1].cueMs;
  if (reusedTracks !== 4 || downstreamCueShiftMs === 0) {
    throw new Error('The single-line revision did not reuse four tracks and shift the downstream timing.');
  }
  const report = {mode: kind, storyboardProvider: config?.model ?? 'approved fixture', speechProvider: config ? config.speechProvider + ' ' + config.voiceModel : 'Windows System.Speech',
    videos: reports, revision: {reusedTracks, downstreamCueShiftMs}};
  await saveJson(join(runDir, 'report.json'), report);
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}

main().catch((error) => {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
});
