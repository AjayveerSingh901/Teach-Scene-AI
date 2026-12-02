import assert from 'node:assert/strict';
import test from 'node:test';
import {original, reviseSample} from './fixtures.mjs';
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
