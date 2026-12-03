import assert from 'node:assert/strict';
import test from 'node:test';
import {original, reviseSample} from './fixtures.mjs';
import {applyCaptionEdits, captionPatches, captionSegments} from './caption-edit.mjs';
import {approvedMotion, highlightTargets} from './approved-motion.mjs';
import {buildTimeline, FPS, validateStoryboard, words} from './timeline.mjs';

function sceneAudio(storyboard, firstDuration = 17_000) {
  return storyboard.scenes.map((scene, index) => ({
    asset: scene.id + '.wav',
    durationMs: index === 0 ? firstDuration : 17_000,
    alignment: words(scene.narration).map((word, position) => ({...word, startMs: 12 + 173 * position})),
  }));
}

test('animation and captions share the spoken cue and frame clock', () => {
  const timeline = buildTimeline(original, sceneAudio(original));
  for (const scene of timeline.scenes) {
    assert.ok(scene.timingErrorMs >= 0 && scene.timingErrorMs <= 1_000 / FPS);
    assert.ok(scene.captions.some((item) => item.startFrame <= scene.cueFrame && scene.cueFrame < item.endFrame));
  }
  assert.ok(timeline.durationInFrames >= 60 * FPS && timeline.durationInFrames <= 120 * FPS);
});

test('a longer opening moves downstream scenes and captions without changing local offsets', () => {
  const first = buildTimeline(original, sceneAudio(original));
  const revised = reviseSample(original);
  const second = buildTimeline(revised, sceneAudio(revised, 18_200));
  assert.notEqual(revised.scenes[0].narration, original.scenes[0].narration);
  for (let index = 1; index < second.scenes.length; index++) {
    assert.deepEqual(revised.scenes[index], original.scenes[index]);
    assert.equal(second.scenes[index].asset, first.scenes[index].asset);
    assert.equal(second.scenes[index].cueFrame - first.scenes[index].cueFrame, 36);
    assert.equal(second.scenes[index].captions[0].startFrame - first.scenes[index].captions[0].startFrame, 36);
  }
});

test('ambiguous cues, missing audio cue words and underlength narration fail clearly', () => {
  const ambiguous = structuredClone(original);
  ambiguous.scenes[0].narration += ' An open circuit has a gap.';
  assert.throws(() => validateStoryboard(ambiguous), /unambiguous narration cue/);
  const tracks = sceneAudio(original);
  tracks[0].alignment = tracks[0].alignment.filter((word) => word.key !== 'circuit');
  assert.throws(() => buildTimeline(original, tracks), /could not resolve the cue/);
  assert.throws(() => buildTimeline(original, sceneAudio(original).map(
    (track) => ({...track, durationMs: 11_000}),
  )), /Revise for 60–120 seconds/);
});

test('custom diagrams share caption timing with explicit cues and first-word starts', () => {
  const storyboard = {
    title: 'A teaching process',
    kind: 'custom',
    scenes: original.scenes.slice(0, 4).map(({title, narration, cue}, index) => ({
      id: 'scene_' + (index + 1), title, narration,
      visualType: index === 0 ? 'diagram' : 'process',
      cue: index === 1 ? undefined : cue,
      labels: index === 0 ? ['Switch', 'Bulb'] : undefined,
    })),
  };
  const tracks = sceneAudio(storyboard);
  const timeline = buildTimeline(storyboard, tracks);
  assert.equal(timeline.kind, 'custom');
  assert.deepEqual(timeline.scenes[0].labels, ['Switch', 'Bulb']);
  assert.equal(timeline.scenes[1].cueFrame, timeline.scenes[1].captions[0].startFrame);
  assert.ok(timeline.scenes[0].cueFrame > timeline.scenes[0].captions[0].startFrame);
  assert.ok(timeline.scenes.every(scene => scene.captions.some(
    caption => caption.startFrame <= scene.cueFrame && scene.cueFrame < caption.endFrame,
  )));
  const invalid = structuredClone(storyboard);
  invalid.scenes[0].visualType = 'chart';
  assert.throws(() => validateStoryboard(invalid), /invalid visual or narration/);
  invalid.scenes[0].visualType = 'diagram';
  invalid.scenes[0].labels = ['a'.repeat(35), 'Bulb'];
  assert.throws(() => validateStoryboard(invalid), /invalid visual or narration/);
});

test('approved directions change the animation at the cue and retain a stable fallback', () => {
  const scene = {motion: 'Fade in the labels.', cueAction: 'Slide in from the right.'};
  const before = approvedMotion(scene, -1);
  const during = approvedMotion(scene, 9);
  assert.equal(before.style.transform, 'translate(94px, 0px)');
  assert.equal(during.style.transform, 'translate(23.5px, 0px)');
  assert.equal(approvedMotion({...scene, cueAction: 'Sunlight cue'}, 9).style.opacity, 0.5);
  assert.equal(approvedMotion({motion: 'Fade out the labels.'}, -1).style.opacity, 1);
  assert.equal(approvedMotion({motion: 'Fade out the labels.'}, 18).style.opacity, 0);
  assert.equal(approvedMotion({motion: 'Pulse the labels.'}, 9).style.transform, 'scale(1.08)');
  assert.equal(approvedMotion({motion: 'Trace the connection.'}, 9).style.clipPath, 'inset(0 25% 0 0)');
  assert.deepEqual(approvedMotion({motion: 'Hold still.'}, -1), approvedMotion({motion: 'Hold still.'}, 18));
  assert.equal(approvedMotion({}, 9).effect, 'highlight');
});

test('approved highlights select the named visible target', () => {
  const aliases = [['Water', 'first label'], ['Water vapor', 'second label'], ['Cloud', 'third label']];
  const select = (scene) => [...highlightTargets(approvedMotion(scene, 3).targetText, aliases)];
  assert.deepEqual(select({motion: 'Highlight water vapor when the narrator says Cloud.'}), [1]);
  assert.deepEqual(select({motion: 'Highlight Water.', cueAction: 'Highlight Cloud instead of Water.'}), [2]);
  assert.deepEqual(select({motion: 'Highlight the first label.'}), [0]);
  assert.deepEqual(select({motion: 'Highlight Water vapor and Cloud.'}), [1, 2]);
  assert.deepEqual(select({motion: 'Pulse the cloud.'}), []);
  assert.deepEqual(select({motion: 'Highlight the graphic.'}), []);
});

test('caption corrections retain the saved timing, motion, and original timeline', () => {
  const base = buildTimeline(original, sceneAudio(original));
  const snapshot = structuredClone(base);
  const segments = captionSegments(base);
  const edit = {segmentId: segments[1].id, text: 'Corrected caption.'};
  const revised = applyCaptionEdits(base, [edit]);
  assert.deepEqual(base, snapshot);
  assert.deepEqual(captionSegments(revised), segments.map(segment =>
    segment.id === edit.segmentId ? {...segment, text: edit.text} : segment,
  ));
  const fieldsWithoutCaptions = (timeline) => ({
    ...timeline, scenes: timeline.scenes.map(({captions, ...scene}) => scene),
  });
  assert.deepEqual(fieldsWithoutCaptions(revised), fieldsWithoutCaptions(base));
  assert.equal(revised.scenes[0].captions[1].startFrame, base.scenes[0].captions[1].startFrame);
  assert.equal(revised.scenes[0].captions[1].endFrame, base.scenes[0].captions[1].endFrame);
});

test('caption patches cover only edited frames and keep the original card on further revisions', () => {
  const base = buildTimeline(original, sceneAudio(original));
  const [segment] = captionSegments(base);
  const first = applyCaptionEdits(base, [{segmentId: segment.id, text: 'The first correction.'}]);
  const second = applyCaptionEdits(first, [{segmentId: segment.id, text: 'Another correction.'}]);
  const originalCaption = base.scenes[0].captions[0];
  assert.deepEqual(captionPatches(base, first), [{
    ...originalCaption, text: 'The first correction.', layoutText: originalCaption.text,
  }]);
  assert.deepEqual(captionPatches(first, second), [{
    ...originalCaption, text: 'Another correction.', layoutText: originalCaption.text,
  }]);
  assert.deepEqual(captionPatches(second, applyCaptionEdits(second, [
    {segmentId: segment.id, text: 'Another correction.'},
  ])), []);
});
