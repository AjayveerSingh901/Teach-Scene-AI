import {CompoundAmountError, isSimulation, needsCustomAmounts} from './lesson-motion.mjs';
import {isEclipsePhase} from './eclipse-motion.mjs';
import {isBrakingPhase} from './braking-motion.mjs';
import {isIllustration} from './illustrated-motion.mjs';
import {isPaperBridgePhase} from './paper-bridge-motion.mjs';
export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;
export const CUE_TOLERANCE_MS = 150;
export const MODES = ['open', 'close', 'battery', 'flow', 'recap'];
export const customVisualTypes = /** @type {const} */ (['diagram', 'process', 'braking-distance', 'solar-eclipse', 'paper-bridge', 'illustrated']);

/** @param {unknown} value @returns {value is typeof customVisualTypes[number]} */
export function isCustomVisualType(value) {
  return customVisualTypes.some(type => type === value);
}
const PAUSE_MS = 220;
const MAX_CAPTION_CHARS = 46;

export const words = (text) => [...text.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)].map(
  (match) => ({text: match[0], index: match.index, key: match[0].toLowerCase().replaceAll('’', "'")}),
);

export function occurrences(timingWords, phrase) {
  const keys = words(phrase).map((word) => word.key);
  if (keys.length === 0) return [];
  return timingWords.flatMap((_, index) => keys.every(
    (key, offset) => timingWords[index + offset]?.key === key,
  ) ? [index] : []);
}

export function validateStoryboard(storyboard) {
  if (storyboard?.kind === 'custom') {
    if (typeof storyboard.title !== 'string' || !storyboard.title.trim() ||
        !Array.isArray(storyboard.scenes) || storyboard.scenes.length < 3 || storyboard.scenes.length > 8) {
      throw new Error('Provide a title and three to eight custom scenes.');
    }
    const quantitative = needsCustomAmounts(storyboard.title, storyboard.scenes);
    for (const [index, scene] of storyboard.scenes.entries()) {
      if (scene.visualType === 'illustrated' && isSimulation(scene.illustration) &&
          scene.illustration.lesson === 'compound' && quantitative) {
        throw new CompoundAmountError();
      }
      if (scene.id !== 'scene_' + (index + 1) || !isCustomVisualType(scene.visualType) ||
          (scene.visualType === 'solar-eclipse' && !isEclipsePhase(scene.eclipsePhase)) ||
          (scene.visualType === 'braking-distance' && !isBrakingPhase(scene.brakingPhase)) ||
          (scene.visualType === 'paper-bridge' && !isPaperBridgePhase(scene.paperBridgePhase)) ||
          (scene.visualType === 'illustrated' && !isIllustration(scene.illustration)) ||
          typeof scene.title !== 'string' || !scene.title.trim() || typeof scene.narration !== 'string' || !words(scene.narration).length ||
          (scene.cue !== undefined && (typeof scene.cue !== 'string' || occurrences(words(scene.narration), scene.cue).length !== 1)) ||
          (scene.labels !== undefined && (!Array.isArray(scene.labels) || scene.labels.length < 1 || scene.labels.length > 4 ||
            scene.labels.some(label => typeof label !== 'string' || !label.trim() || label.length > 34)))) {
        throw new Error('Custom scene ' + (index + 1) + ' has invalid visual or narration data.');
      }
    }
    return;
  }
  if (typeof storyboard?.title !== 'string' || !storyboard.title.trim() ||
      !Array.isArray(storyboard.scenes) || storyboard.scenes.length !== MODES.length) {
    throw new Error('Provide a title and five circuit scenes.');
  }
  for (const [index, scene] of storyboard.scenes.entries()) {
    if (scene?.id !== MODES[index] || scene.mode !== MODES[index] ||
        !['title', 'cue', 'narration'].every((key) => typeof scene[key] === 'string' && scene[key].trim()) ||
        occurrences(words(scene.narration), scene.cue).length !== 1) {
      throw new Error('Scene ' + (index + 1) + ' requires the expected visual and one unambiguous narration cue.');
    }
  }
}

const toFrame = (ms) => Math.ceil(ms * FPS / 1_000);
const frameTime = (frame) => frame * 1_000 / FPS;

/** @param {string} narration @param {string | undefined} cue @param {number} estimatedMs @param {boolean} hasNextScene */
export function estimateMotionFrames(narration, cue, estimatedMs, hasNextScene) {
  const spoken = words(narration);
  const cueIndex = cue ? occurrences(spoken, cue)[0] ?? 0 : 0;
  const cueMs = estimatedMs * cueIndex / Math.max(1, spoken.length);
  const endMs = estimatedMs + (hasNextScene ? PAUSE_MS : 0);
  return Math.max(0, toFrame(endMs) - toFrame(cueMs) - 1);
}

function buildCaptions(alignment, offset, endFrame) {
  const groups = [];
  let group = [];
  for (const word of alignment) {
    const nextText = [...group, word].map((item) => item.text).join(' ');
    if (group.length && (nextText.length > MAX_CAPTION_CHARS || group.length >= 8)) {
      groups.push(group);
      group = [];
    }
    group.push(word);
  }
  if (group.length) groups.push(group);
  return groups.map((items, index) => ({
    text: items.map((item) => item.text).join(' '),
    startFrame: offset + toFrame(items[0].startMs),
    endFrame: groups[index + 1] ? offset + toFrame(groups[index + 1][0].startMs) : endFrame,
  }));
}

export class NarrationDurationError extends Error {
  constructor(seconds) {
    super('Measured narration is ' + seconds.toFixed(2) + ' seconds. Revise for 60–120 seconds.');
  }
}

export function buildTimeline(storyboard, tracks) {
  validateStoryboard(storyboard);
  if (tracks.length !== storyboard.scenes.length) throw new Error('Missing audio tracks.');
  let totalMs = 0;
  const scenes = storyboard.scenes.map((scene, index) => {
    const {durationMs, alignment, asset} = tracks[index];
    const invalidMark = alignment.some((mark, position) => !mark.key ||
      !Number.isFinite(mark.startMs) || mark.startMs < 0 || mark.startMs >= durationMs ||
      (position > 0 && mark.startMs < alignment[position - 1].startMs));
    if (!asset || !Number.isFinite(durationMs) || durationMs <= 0 || invalidMark) {
      throw new Error('Missing or invalid audio timing for ' + scene.id + '.');
    }
    const cues = storyboard.kind === 'custom' && scene.cue === undefined && alignment.length ? [0] :
      typeof scene.cue === 'string' ? occurrences(alignment, scene.cue) : [];
    if (cues.length !== 1) throw new Error('Speech alignment could not resolve the cue in ' + scene.id + '.');
    const startFrame = toFrame(totalMs);
    const speechEndFrame = startFrame + toFrame(durationMs);
    totalMs += durationMs + (index === tracks.length - 1 ? 0 : PAUSE_MS);
    const endFrame = Math.max(toFrame(totalMs), speechEndFrame);
    const cueMs = frameTime(startFrame) + alignment[cues[0]].startMs;
    const cueFrame = startFrame + toFrame(alignment[cues[0]].startMs);
    const timingErrorMs = Math.abs(frameTime(cueFrame) - cueMs);
    const captions = buildCaptions(alignment, startFrame, speechEndFrame);
    if (timingErrorMs > CUE_TOLERANCE_MS ||
        !captions.some((caption) => caption.startFrame <= cueFrame && cueFrame < caption.endFrame)) {
      throw new Error('Cue or caption timing exceeds the allowed bounds in ' + scene.id + '.');
    }
    return {...scene, asset, startFrame, endFrame, cueMs, cueFrame, timingErrorMs, captions};
  });

  const durationInFrames = scenes.at(-1).endFrame;
  if (durationInFrames < 60 * FPS || durationInFrames > 120 * FPS) {
    throw new NarrationDurationError(durationInFrames / FPS);
  }
  return {title: storyboard.title, ...(storyboard.kind === 'custom' ? {kind: 'custom'} : {}), durationInFrames, scenes};
}
