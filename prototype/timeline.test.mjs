import {stageStaticIllustration, fitGeneratedIllustration, illustrationFrame, illustrationPose, isIllustration} from './illustrated-motion.mjs';
import {eclipseFrame} from './eclipse-motion.mjs';
import {brakingFrame, brakingLanes} from './braking-motion.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {original, reviseSample} from './fixtures.mjs';
import {applyCaptionEdits, captionPatches, captionSegments} from './caption-edit.mjs';
import {approvedMotion, highlightTargets} from './approved-motion.mjs';
import {buildTimeline, estimateMotionFrames, FPS, validateStoryboard, words} from './timeline.mjs';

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

test('slides respect the available diagram space from before the cue through the final frame', () => {
  const limits = {horizontal: 52, vertical: 30};
  const slide = (direction, frame) => approvedMotion({motion: 'Slide in from the ' + direction + '.'}, frame, limits).style.transform;
  assert.equal(slide('left', -30), 'translate(-52px, 0px)');
  assert.equal(slide('right', 0), 'translate(52px, 0px)');
  assert.equal(slide('top', 0), 'translate(0px, -30px)');
  assert.equal(slide('bottom', 0), 'translate(0px, 30px)');
  assert.equal(slide('left', 9), 'translate(-13px, 0px)');
  assert.equal(slide('left', 18), 'translate(0px, 0px)');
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


test('braking distance graphics follow the shared narration cue and one physical scale', () => {
  const [slow, fast] = brakingLanes;
  const position = (phase, time, lane, seconds = 20) => brakingFrame(phase, time, seconds, lane.speed);
  assert.equal(position('approach', -1, slow).front, position('approach', -1, fast).front);
  assert.ok(position('approach', 1, slow).front < position('approach', 1, fast).front);
  assert.equal(position('reaction', -0.01, fast).showReaction, false);
  assert.equal(position('reaction', 0, fast).showReaction, true);

  const reaction = lane => position('reaction', 10, lane).front - position('reaction', 10, lane).origin;
  const braking = lane => position('braking', 10, lane).front - position('braking', 10, lane).reactionEnd;
  assert.ok(Math.abs(reaction(fast) / reaction(slow) - 2) < 1e-9);
  assert.ok(Math.abs(braking(fast) / braking(slow) - 4) < 1e-9);
  assert.equal(position('braking', 0, fast).braking, true);
  assert.equal(position('braking', 3, slow).stopped, true);
  assert.equal(position('braking', 3, fast).stopped, false);
  assert.ok(Math.abs(position('braking', 1, fast, 1).front - position('braking', 10, fast).front) < 1e-9);
  assert.equal(position('compare', -0.01, slow).showTotal, false);
  assert.equal(position('compare', 0, slow).showTotal, true);
  assert.equal(position('compare', 0, fast).front, position('compare', -1, fast).front);
});

test('braking phases survive cue alignment and an unsupported phase is rejected', () => {
  const narration = 'Watch both cars approach. Compare their stopping distance when both cars reach a full stop.';
  const phases = ['approach', 'reaction', 'braking', 'compare'];
  const storyboard = {title: 'Stopping distance', kind: 'custom', scenes: phases.map((brakingPhase, index) => ({
    id: 'scene_' + (index + 1), title: brakingPhase, narration, visualType: 'braking-distance', brakingPhase,
    cue: 'stopping distance',
  }))};
  const tracks = phases.map((phase) => ({
    asset: phase + '.wav', durationMs: 16000, alignment: words(narration).map((word, index) => ({...word, startMs: 200 + index * 240})),
  }));
  const timeline = buildTimeline(storyboard, tracks);
  assert.deepEqual(timeline.scenes.map(scene => scene.brakingPhase), phases);
  for (const scene of timeline.scenes) {
    assert.equal(scene.cueFrame - scene.startFrame, Math.ceil((200 + 6 * 240) * 30 / 1000));
    assert.ok(scene.captions.some(caption => caption.startFrame <= scene.cueFrame && scene.cueFrame < caption.endFrame));
  }
  storyboard.scenes[0].brakingPhase = 'unsupported';
  assert.throws(() => buildTimeline(storyboard, tracks), /invalid visual or narration data/);
});

test('eclipse motion follows the cue and the shadow crosses only partway through alignment', () => {
  const frame = (phase, elapsed) => eclipseFrame(phase, elapsed, 10);
  assert.deepEqual(frame('alignment', -1), frame('alignment', 0));
  assert.equal(frame('approach', 3).reachesEarth, false);
  assert.equal(frame('alignment', 0).reachesEarth, false);
  assert.equal(frame('alignment', 3).reachesEarth, true);
  assert.equal(frame('footprint', -1).showFootprint, false);
  assert.equal(frame('footprint', 0).showFootprint, true);
  assert.equal(frame('footprint', 3).reachesEarth, true);
  assert.equal(frame('departure', 0).reachesEarth, true);
  assert.equal(frame('departure', 3).reachesEarth, false);
  const phases = ['approach', 'alignment', 'footprint', 'departure'];
  for (let i = 1; i < phases.length; i++) {
    assert.deepEqual(frame(phases[i - 1], 3).moon, frame(phases[i], 0).moon);
  }
  assert.deepEqual(eclipseFrame('alignment', 1, 1), frame('alignment', 3));
});

test('the approved eclipse phases and spoken cue reach the export timeline', () => {
  const narration = 'Look at the moving Moon as we follow the shadow across this diagram.';
  const phases = ['approach', 'alignment', 'footprint', 'departure'];
  const storyboard = {title: 'How a solar eclipse works', kind: 'custom', scenes: phases.map((eclipsePhase, index) => ({
    id: 'scene_' + (index + 1), title: eclipsePhase, narration, visualType: 'solar-eclipse', eclipsePhase,
    cue: 'moving Moon',
  }))};
  const timeline = buildTimeline(storyboard, sceneAudio(storyboard));
  assert.deepEqual(timeline.scenes.map(scene => scene.eclipsePhase), phases);
  for (const scene of timeline.scenes) {
    assert.equal(scene.cueFrame - scene.startFrame, Math.ceil((12 + 3 * 173) * FPS / 1000));
    assert.ok(scene.captions.some(caption => caption.startFrame <= scene.cueFrame && scene.cueFrame < caption.endFrame));
  }
  delete storyboard.scenes[0].eclipsePhase;
  assert.throws(() => buildTimeline(storyboard, sceneAudio(storyboard)), /invalid visual or narration data/);
});

test('paper-bridge timelines retain explicit bridge phases and generic scenes', () => {
  const narration = 'Now add a coin and watch how the paper supports the load between the two books.';
  const storyboard = {title: 'Build a paper bridge', kind: 'custom', scenes: [
    {id: 'scene_1', title: 'Materials', narration, visualType: 'diagram', motion: 'Hold still', labels: ['Paper', 'Books', 'Coins']},
    {id: 'scene_2', title: 'Test the load', narration, visualType: 'paper-bridge', paperBridgePhase: 'flat', cue: 'add a coin'},
    {id: 'scene_3', title: 'Fold the paper', narration, visualType: 'paper-bridge', paperBridgePhase: 'fold', cue: 'add a coin'},
    {id: 'scene_4', title: 'Compare the results', narration, visualType: 'paper-bridge', paperBridgePhase: 'compare', cue: 'add a coin'},
  ]};
  const [materials, flat, fold, compare] = buildTimeline(storyboard, sceneAudio(storyboard)).scenes;
  assert.equal(materials.visualType, 'diagram');
  assert.equal(materials.motion, 'Hold still');
  assert.deepEqual(materials.labels, ['Paper', 'Books', 'Coins']);
  assert.equal(flat.paperBridgePhase, 'flat');
  assert.equal(fold.paperBridgePhase, 'fold');
  assert.equal(compare.paperBridgePhase, 'compare');
  assert.ok(flat.captions.some(caption => caption.startFrame <= flat.cueFrame && flat.cueFrame < caption.endFrame));
  delete storyboard.scenes[1].paperBridgePhase;
  assert.throws(() => buildTimeline(storyboard, sceneAudio(storyboard)), /invalid visual or narration data/);
});

test('generated illustrations keep their object geometry and animate from the spoken cue', () => {
  const scanner = {shape: 'rectangle', color: 'blue', x: 75, y: 50, width: 24, height: 42, action: 'still'};
  const parcel = {shape: 'polygon', color: 'amber', x: 24, y: 58, width: 20, height: 18, action: 'move',
    dx: 38, points: [0, 25, 50, 0, 100, 25, 100, 80, 50, 100, 0, 80]};
  const illustration = {style: 'blueprint', objects: [scanner, parcel]};
  const storyboard = {
    title: 'A parcel scanner', kind: 'custom',
    scenes: original.scenes.slice(0, 4).map(({title, narration, cue}, index) => ({
      id: 'scene_' + (index + 1), title, narration, cue, visualType: 'illustrated', illustration,
    })),
  };
  const scene = buildTimeline(storyboard, sceneAudio(storyboard)).scenes[0];
  assert.deepEqual(scene.illustration, illustration);
  assert.ok(scene.captions.some(caption => caption.startFrame <= scene.cueFrame && scene.cueFrame < caption.endFrame));
  assert.equal(illustrationPose(parcel, -1, 180).x, 24);
  assert.equal(illustrationPose(parcel, 180, 180).x, 62);
  assert.equal(illustrationPose(scanner, 180, 180).x, 75);
  const fitted = fitGeneratedIllustration({...illustration, objects: [scanner, {...parcel, x: 12, dx: 82}]});
  assert.equal(fitted.objects[1].x, 12);
  assert.equal(fitted.objects[1].dx, 76);
  assert.equal(illustrationPose(fitted.objects[1], 180, 180).x, 88);


  for (const invalid of [
    {...illustration, objects: [scanner, {...parcel, dx: 85}]},
    {...illustration, objects: [scanner, {...parcel, points: [0, 10, 20, 30, 40, 50, 60]}]},
    {...illustration, objects: [scanner, {...parcel, action: 'still'}]},
    {...illustration, objects: [scanner, {...parcel, shape: '<svg>'}]},
  ]) {
    assert.throws(() => validateStoryboard({...storyboard, scenes: [{...storyboard.scenes[0], illustration: invalid},
      ...storyboard.scenes.slice(1)]}), /invalid visual/);
  }
});

test('fitting a shared move preserves the offsets between connected parts', () => {
  const car = {shape: 'rectangle', color: 'blue', action: 'move', x: 50, y: 45, width: 30, height: 40, dy: -35};
  const window = {...car, color: 'cyan', y: 43, width: 10, height: 10, delay: 0};
  const counterweight = {...window, x: 80, y: 65, delay: 25};
  const fitted = fitGeneratedIllustration({style: 'studio', objects: [car, window, counterweight]});
  assert.ok(isIllustration(fitted));
  assert.deepEqual(fitted.objects.map(object => object.dy), [-23, -23, -35]);
  for (const frame of [0, 7, 20, 28]) {
    const [body, glass] = fitted.objects.map(object => illustrationPose(object, frame, 100));
    assert.ok(Math.abs(glass.y - body.y + 2) < 1e-9);
  }

  const fromEdge = fitGeneratedIllustration({style: 'studio', objects: [
    {...car, y: 15, dy: 50}, {...window, y: 13, dy: 50},
  ]});
  assert.ok(isIllustration(fromEdge));
  assert.deepEqual(fromEdge.objects.map(object => [object.y, object.dy]), [[22, 43], [20, 43]]);
});

test('motion preview timing leaves only the estimated frames after the spoken cue', () => {
  const narration = 'Watch the glass cabin after the guide says rise.';
  const durationMs = words(narration).length * 400;
  assert.equal(estimateMotionFrames(narration, undefined, durationMs, false), 107);
  assert.equal(estimateMotionFrames(narration, 'cabin', durationMs, false), 71);
  const late = estimateMotionFrames(narration, 'rise', durationMs, false);
  assert.equal(late, 11);
  assert.ok(late < FPS);
  assert.equal(estimateMotionFrames(narration, 'rise', durationMs, true), 18);
  assert.equal(estimateMotionFrames(narration, 'rise', 10, false), 0);
});

test('a full turn fits wide and off-center saved illustrations inside the frame', () => {
  const {width, height, lineStroke} = illustrationFrame;
  const wide = {shape: 'rectangle', color: 'amber', action: 'turn', x: 50, y: 50, width: 92, height: 20};
  const line = {...wide, shape: 'line', x: 12, y: 20, width: 20, height: 28, points: [0, 0, 100, 100]};
  const illustration = {style: 'studio', objects: [wide, line]};
  assert.ok(isIllustration(illustration));
  for (const [object, vertices, stroke] of [
    [wide, [[0, 0], [0, 100], [100, 0], [100, 100]], 0],
    [line, [[0, 0], [100, 100]], lineStroke / 2],
  ]) {
    const originalScale = illustrationPose(object, 0, 100).scale;
    assert.ok(originalScale > 0 && originalScale < 1);
    for (let frame = 0; frame <= 28; frame++) {
      const {x, y, angle, scale} = illustrationPose(object, frame, 100);
      assert.equal(scale, originalScale);
      const radians = angle * Math.PI / 180;
      for (const [pointX, pointY] of vertices) {
        const dx = (pointX / 100 - .5) * object.width * width / 100;
        const dy = (pointY / 100 - .5) * object.height * height / 100;
        const px = x * width / 100 + scale * (dx * Math.cos(radians) - dy * Math.sin(radians));
        const py = y * height / 100 + scale * (dx * Math.sin(radians) + dy * Math.cos(radians));
        assert.ok(px >= stroke * scale && px <= width - stroke * scale);
        assert.ok(py >= stroke * scale && py <= height - stroke * scale);
      }
    }
    assert.equal(illustrationPose(object, 28, 100).angle, 360);
  }
  assert.equal(illustrationPose({...wide, width: 20}, 7, 100).scale, 1);
});

test('an upward lift at the top edge keeps its full travel and attached parts', () => {
  const platform = {shape: 'rectangle', color: 'amber', x: 80, y: 5, width: 30, height: 15, action: 'move', dy: -10};
  const piston = {...platform, y: 20, width: 16, height: 10};
  const pipe = {...platform, y: 70, action: 'still', dy: 0};
  const plan = {style: 'studio', objects: [platform, piston, pipe]};
  const fitted = fitGeneratedIllustration(plan);
  assert.ok(isIllustration(fitted));
  assert.deepEqual(fitted.objects.map(o => o.y), [20, 35, 85]);
  assert.deepEqual(fitted.objects.map(o => illustrationPose(o, 180, 180).y), [10, 25, 85]);
  assert.equal(platform.y, 5);
});

test('static drawings can reveal in layer order without weakening saved plan validation', () => {
  const part = {shape: 'rectangle', color: 'gray', x: 20, y: 60, width: 15, height: 30, action: 'still'};
  const plan = {style: 'daylight', objects: [part, {...part, color: 'blue', width: 10}, {...part, y: 45}]};
  const staged = stageStaticIllustration(plan);
  assert.ok(isIllustration(staged));
  assert.deepEqual(staged.objects.map(o => illustrationPose(o, 60, 180).opacity), [1, 0, 0]);
  assert.deepEqual(staged.objects.map(o => illustrationPose(o, 180, 180).opacity), [1, 1, 1]);
  assert.equal(isIllustration(plan), false);
  assert.equal(stageStaticIllustration({...plan, objects: [part, {...part, shape: 'polygon'}]}), null);
  assert.equal(stageStaticIllustration({...plan, objects: [part, {...part, action: 'move'}]}), null);
});
