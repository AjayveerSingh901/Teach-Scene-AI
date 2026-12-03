import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdir, rename, stat, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {browserPath, renderCaptionVideo, renderVideo, verifyVideo} from './media.mjs';
import {narrateScene} from './providers.mjs';
import {applyCaptionEdits, captionPatches, readCaptionSource} from './caption-edit.mjs';
import {buildTimeline, NarrationDurationError, validateStoryboard} from './timeline.mjs';

let finished = false;
process.on('disconnect', () => { if (!finished) process.exit(1); });

process.once('message', async ({storyboard, caption, directory}) => {
  const report = (message) => process.send(message);
  let stage = caption ? 'timing' : 'narrating';
  const progress = (value = null) => report({stage, progressPercent: value});
  try {
    const audio = join(directory, 'audio');
    await mkdir(audio, {recursive: true});
    let timeline;
    let baseVideo;
    let patches;
    progress();
    if (caption) {
      const source = await readCaptionSource(caption.mediaRoot, caption.fileKey);
      if (source.hash !== caption.timelineHash) throw new Error('The approved caption timeline has changed.');
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(source.videoPath)) hash.update(chunk);
      if (hash.digest('hex') !== caption.sha256) throw new Error('The original video has changed.');
      timeline = applyCaptionEdits(source.timeline, caption.edits);
      patches = captionPatches(source.timeline, timeline);
      baseVideo = source.videoPath;
    } else {
      validateStoryboard(storyboard);
      const inputs = join(directory, 'inputs');
      await mkdir(inputs, {recursive: true});
      const tracks = [];
      for (const scene of storyboard.scenes) {
        tracks.push(await narrateScene(scene, scene.id, audio, inputs, null));
      }
      stage = 'timing';
      progress();
      timeline = buildTimeline(storyboard, tracks);
    }
    await writeFile(join(directory, 'timeline.json'), JSON.stringify(timeline));

    stage = 'rendering';
    progress(0);
    const staged = join(directory, 'rendering.mp4');
    let lastPercent = 0;
    const renderOptions = {
      browserExecutable: browserPath(),
      onProgress: ({progress: fraction}) => {
        const percent = Math.min(99, Math.floor(fraction * 100));
        if (percent > lastPercent) {
          lastPercent = percent;
          progress(percent);
        }
      },
    };
    if (baseVideo) await renderCaptionVideo(baseVideo, timeline, patches, staged, audio, renderOptions);
    else await renderVideo(timeline, staged, audio, renderOptions);

    stage = 'verifying';
    progress();
    const media = await verifyVideo(staged, timeline, directory);
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(staged)) hash.update(chunk);
    const {size} = await stat(staged);
    await rename(staged, join(directory, 'video.mp4'));
    report({ready: {
      durationMs: Math.round(media.durationSeconds * 1000), width: media.width, height: media.height,
      fps: media.fps, bytes: size, sha256: hash.digest('hex'),
    }});
  } catch (error) {
    process.stderr.write((error instanceof Error ? error.message : String(error)) + '\n');
    report({failed: true, durationOutsideRange: error instanceof NarrationDurationError});
    process.exitCode = 1;
  } finally {
    finished = true;
    if (process.connected) process.disconnect();
  }
});
