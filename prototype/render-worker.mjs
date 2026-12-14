import {makeCancelSignal} from '@remotion/renderer';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdir, rename, stat, writeFile, readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {browserPath, renderCaptionVideo, renderVideo, verifyVideo} from './media.mjs';
import {AzureSpeechError} from './azure-speech.mjs';
import {ProviderHttpError} from './gemini.mjs';
import {narrateScene, studioSpeechConfig} from './providers.mjs';
import {applyCaptionEdits, captionPatches, readCaptionSource} from './caption-edit.mjs';
import {buildTimeline, NarrationDurationError, validateStoryboard} from './timeline.mjs';

function narrationIssue(error) {
  if (error instanceof AzureSpeechError) {
    if (error.reason === 'AuthenticationFailure') return 'credentials';
    if (error.reason === 'TooManyRequests') return 'rate';
    if (error.reason === 'Forbidden') return 'access';
  }
  if (error instanceof ProviderHttpError) {
    if (error.providerCode === 'quota_exceeded') return 'quota';
    if (error.providerCode === 'voice_not_found') return 'voice';
    if (error.providerCode === 'missing_permissions' || error.status === 402 || error.status === 403) return 'access';
    if (error.providerCode === 'invalid_api_key' || error.status === 401) return 'credentials';
    if (error.status === 429) return 'rate';
  }
}

let finished = false;
const controller = new AbortController();
const {signal} = controller;
const {cancel, cancelSignal} = makeCancelSignal();
signal.addEventListener('abort', cancel, {once: true});
process.on('message', message => {
  if (message.cancel) controller.abort();
});
process.on('disconnect', () => { if (!finished) process.exit(1); });

process.once('message', async ({storyboard, caption, directory, narration, browserTracks, browserExport, prepareOnly, verifyOnly}) => {
  const report = (message) => process.send(message);
  let stage = verifyOnly ? 'verifying' : caption ? 'timing' : 'narrating';
  let narrating = false;
  const progress = (value = null) => report({stage, progressPercent: value});
  try {
    signal.throwIfAborted();
    const audio = join(directory, 'audio');
    await mkdir(audio, {recursive: true});
    let timeline;
    let baseVideo;
    let patches;
    progress();
    if (verifyOnly) {
      timeline = JSON.parse(await readFile(join(directory, 'timeline.json'), {encoding: 'utf8', signal}));
    } else if (caption) {
      const source = await readCaptionSource(caption.mediaRoot, caption.fileKey);
      if (source.hash !== caption.timelineHash) throw new Error('The approved caption timeline has changed.');
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(source.videoPath, {signal})) hash.update(chunk);
      if (hash.digest('hex') !== caption.sha256) throw new Error('The original video has changed.');
      timeline = applyCaptionEdits(source.timeline, caption.edits);
      patches = captionPatches(source.timeline, timeline);
      baseVideo = source.videoPath;
    } else if (narration?.speechProvider === 'browser') {
      stage = 'timing';
      progress();
      timeline = buildTimeline(storyboard, browserTracks);
    } else {
      validateStoryboard(storyboard);
      const inputs = join(directory, 'inputs');
      await mkdir(inputs, {recursive: true});
      narrating = true;
      const speech = narration ? studioSpeechConfig(narration) : null;
      if (narration && !speech) throw new ProviderHttpError('The approved narration provider', 401);
      const tracks = [];
      for (const scene of storyboard.scenes) {
        tracks.push(await narrateScene(scene, scene.id, audio, inputs, speech, signal));
      }
      narrating = false;
      stage = 'timing';
      progress();
      timeline = buildTimeline(storyboard, tracks);
    }
    if (!verifyOnly) await writeFile(join(directory, 'timeline.json'), JSON.stringify(timeline), {signal});
    if (prepareOnly) {
      report({prepared: true});
      return;
    }

    if (!verifyOnly) { stage = 'rendering'; progress(0); }
    const staged = join(directory, 'rendering.mp4');
    let lastPercent = 0;
    const renderOptions = {
      onPhase: phase => report({phase}),
      browserExecutable: browserExport || verifyOnly ? undefined : browserPath(), signal, cancelSignal,
      onProgress: ({progress: fraction}) => {
        const percent = Math.min(99, Math.floor(fraction * 100));
        if (percent > lastPercent) {
          lastPercent = percent;
          progress(percent);
        }
      },
    };
    if (baseVideo) await renderCaptionVideo(baseVideo, timeline, patches, staged, audio, renderOptions);
    else if (browserExport) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Browser export timed out.')), 30 * 60 * 1000);
        const finish = () => { clearTimeout(timer); resolve(); };
        signal.addEventListener('abort', finish, {once:true});
        process.on('message', message => { if (message.browserComplete) finish(); });
        report({awaitBrowser: true});
      });
      signal.throwIfAborted();
    }
    else if (!verifyOnly) await renderVideo(timeline, staged, audio, renderOptions);

    stage = 'verifying';
    progress();
    const media = await verifyVideo(staged, timeline, directory, signal);
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(staged, {signal})) hash.update(chunk);
    const {size} = await stat(staged);
    signal.throwIfAborted();
    await rename(staged, join(directory, 'video.mp4'));
    report({ready: {
      durationMs: Math.round(media.durationSeconds * 1000), width: media.width, height: media.height,
      fps: media.fps, bytes: size, sha256: hash.digest('hex'),
    }});
  } catch (error) {
    if (signal.aborted) return;
    process.stderr.write((error instanceof Error ? error.message : String(error)) + '\n');
    report({failed: true, durationOutsideRange: error instanceof NarrationDurationError, narrationFailed: narrating,
      narrationIssue: narrating ? narrationIssue(error) : undefined});
    process.exitCode = 1;
  } finally {
    finished = true;
    if (process.connected) process.disconnect();
  }
});
