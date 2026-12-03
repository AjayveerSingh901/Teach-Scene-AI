import {createHash} from 'node:crypto';
import {readFile, realpath} from 'node:fs/promises';
import {dirname, join, relative, resolve, sep} from 'node:path';
import {FPS} from './timeline.mjs';

export async function readCaptionSource(mediaRoot, fileKey) {
  if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/video\.mp4$/.test(fileKey)) throw new Error('Invalid caption source.');
  const root = await realpath(mediaRoot);
  const videoPath = await realpath(resolve(root, fileKey));
  const directory = dirname(videoPath);
  const withinRoot = relative(root, directory);
  if (!withinRoot.startsWith(fileKey.split('/')[0] + sep) || withinRoot.split(sep).length !== 2) {
    throw new Error('Caption source is outside its render directory.');
  }
  const timelinePath = join(directory, 'timeline.json');
  if (await realpath(timelinePath) !== timelinePath) throw new Error('Caption timeline was redirected.');
  const bytes = await readFile(timelinePath);
  const timeline = JSON.parse(bytes.toString('utf8'));
  if (!Array.isArray(timeline.scenes) || !Number.isSafeInteger(timeline.durationInFrames) ||
      timeline.durationInFrames < 60 * FPS || timeline.durationInFrames > 120 * FPS) throw new Error('Invalid caption timeline.');
  let previous = 0;
  for (const scene of timeline.scenes) {
    if (!Array.isArray(scene.captions)) throw new Error('Invalid caption timeline.');
    for (const segment of scene.captions) {
      if (!Number.isSafeInteger(segment.startFrame) || !Number.isSafeInteger(segment.endFrame) ||
          segment.startFrame < previous || segment.endFrame <= segment.startFrame || segment.endFrame > timeline.durationInFrames ||
          typeof segment.text !== 'string' || !segment.text.trim()) throw new Error('Invalid caption timing.');
      previous = segment.endFrame;
    }
  }
  if (!previous) throw new Error('This video has no saved captions.');
  return {timeline, videoPath, hash: createHash('sha256').update(bytes).digest('hex')};
}

function segmentId(sceneIndex, captionIndex) {
  return 'cap_' + (sceneIndex + 1) + '_' + (captionIndex + 1);
}

export function captionSegments(timeline) {
  return timeline.scenes.flatMap((scene, sceneIndex) => scene.captions.map((caption, captionIndex) => ({
    id: segmentId(sceneIndex, captionIndex), text: caption.text, sceneTitle: scene.title,
    startMs: Math.round(caption.startFrame * 1000 / FPS), endMs: Math.round(caption.endFrame * 1000 / FPS),
  })));
}

export function captionPatches(timeline, revised) {
  return revised.scenes.flatMap((scene, sceneIndex) => scene.captions.filter((caption, captionIndex) =>
    caption.text !== timeline.scenes[sceneIndex].captions[captionIndex].text,
  ));
}

export function applyCaptionEdits(timeline, edits) {
  const replacements = new Map(edits.map(edit => [edit.segmentId, edit.text]));
  return { ...timeline, scenes: timeline.scenes.map((scene, sceneIndex) => ({
    ...scene, captions: scene.captions.map((caption, captionIndex) => {
      const text = replacements.get(segmentId(sceneIndex, captionIndex));
      return text === undefined || text === caption.text ? caption : {...caption, text, layoutText: caption.layoutText ?? caption.text};
    }),
  })) };
}
