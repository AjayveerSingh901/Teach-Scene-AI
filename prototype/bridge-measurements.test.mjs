import assert from 'node:assert/strict';
import test from 'node:test';
import {hasNarratedBridgeMeasurements, labelsMatchBridgeMeasurements, narratedBridgeMeasurementsMatch} from '../app/bridge-measurements.ts';
import {bridgeVisualLabels, readBridgeMeasurements} from '../app/bridge-measurement-data.mjs';

test('bridge labels retain spoken counts and measured values with their units', () => {
  const narration = 'Put two coins on each bridge. The flat deck bends one point five centimetres.';
  assert.ok(labelsMatchBridgeMeasurements(narration, ['2 coins per bridge', 'Flat deck: 1.5 cm']));
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['Flat bridge', 'Folded bridge']));
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['2 coins per bridge', 'Flat deck: 1.5 mm']));
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['2 coins per bridge', 'Flat deck: 15 cm']));
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['2 coins per bridge', 'Flat deck: 1.5 cm', 'Folded: 4 coins']));
});

test('label validation handles grouped digits, spoken weights and fractional measurements', () => {
  assert.ok(labelsMatchBridgeMeasurements('The folded bridge holds twenty five coins.', ['Folded: 25 coins']));
  assert.ok(labelsMatchBridgeMeasurements('The folded bridge holds twenty-five coins.', ['Folded: 25 coins']));
  assert.ok(labelsMatchBridgeMeasurements('The folded deck holds one hundred and twenty grams.', ['Folded: 120 g', 'Load test']));
  assert.ok(labelsMatchBridgeMeasurements('The load reaches 1,200 grams and the bridge bends 1/2 inch.', ['Load: 1200 g', 'Bend: .5 in.']));
  assert.ok(labelsMatchBridgeMeasurements('Put a book at each end before testing.', ['Supports', 'Paper deck']));
});

test('bridge labels keep each load attached to the bridge it describes', () => {
  const narration = 'The flat bridge holds two coins, while the folded bridge holds four coins.';
  assert.ok(labelsMatchBridgeMeasurements(narration, ['Accordion: 4 coins', 'Flat: 2 coins']));
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['Flat bridge: 4 coins', 'Folded bridge: 2 coins']));
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['2 coins', '4 coins']));
  assert.ok(labelsMatchBridgeMeasurements('Put two coins on Bridge A and four coins on Bridge B.', ['Bridge A: 2 coins', 'Bridge B: 4 coins']));
  assert.ok(labelsMatchBridgeMeasurements('Put two coins on each bridge.', ['Flat: 2 coins', 'Folded: 2 coins']));
});

test('bridge labels preserve both bounds and the units of a range', () => {
  const narration = 'The folded bridge holds between two and four coins.';
  assert.ok(labelsMatchBridgeMeasurements(narration, ['Folded bridge: 2–4 coins', 'Load test']));
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['Folded bridge: 4 coins', 'Load test']));
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['Folded bridge: 3–4 coins', 'Load test']));
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['Folded bridge: 2 coins, 4 coins', 'Load test']));
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['Flat bridge: 2–4 coins', 'Folded bridge']));
  assert.ok(labelsMatchBridgeMeasurements('The flat bridge bends from one centimeter to two centimeters.', ['Flat: 1–2 cm', 'Deflection test']));
});

test('bridge comparisons carry an omitted unit without swapping bridge assignments', () => {
  const labels = ['Flat: 2 coins', 'Folded: 4 coins'];
  for (const narration of [
    'The flat bridge holds two coins and the folded bridge holds four.',
    'The flat bridge holds two coins; the folded bridge holds four.',
    'The flat bridge holds two, while the folded bridge holds four coins.',
    'Two coins go on the flat bridge and four on the folded bridge.',
  ]) {
    assert.ok(labelsMatchBridgeMeasurements(narration, labels), narration);
    assert.ok(!labelsMatchBridgeMeasurements(narration, ['Flat: 2 coins', 'Folded bridge']), narration);
    assert.ok(!labelsMatchBridgeMeasurements(narration, ['Flat: 4 coins', 'Folded: 2 coins']), narration);
    assert.ok(!labelsMatchBridgeMeasurements(narration, ['Flat: 2 coins', 'Folded: 4 grams']), narration);
  }
  assert.ok(labelsMatchBridgeMeasurements('Put 2 coins on Bridge 1 and 4 on Bridge 2.', ['Bridge 1: 2 coins', 'Bridge 2: 4 coins']));
  assert.ok(labelsMatchBridgeMeasurements('The flat bridge bends from 1 to 2 cm, but the folded bridge bends from 3 to 4.', ['Flat: 1–2 cm', 'Folded: 3–4 cm']));
  assert.ok(labelsMatchBridgeMeasurements('The flat bridge holds two coins and the folded bridge has four layers.', ['Flat: 2 coins', 'Folded bridge']));
});

test('spoken and written bridge numbers have the same identity', () => {
  const narration = 'Bridge One holds two coins and Bridge Twenty-Three holds four.';
  assert.ok(labelsMatchBridgeMeasurements(narration, ['Bridge 1: 2 coins', 'Bridge 23: 4 coins']));
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['Bridge 1: 4 coins', 'Bridge 23: 2 coins']));
  assert.ok(labelsMatchBridgeMeasurements('Bridge 1 holds two coins and Bridge 23 holds four coins.', ['Bridge One: 2 coins', 'Bridge Twenty-three: 4 coins']));
  assert.ok(labelsMatchBridgeMeasurements('Make the bridge two centimeters longer.', ['Extend by 2 cm', 'Keep the same supports']));
  assert.ok(labelsMatchBridgeMeasurements('Make the bridge twenty-three centimeters longer.', ['Extend by 23 cm', 'Keep the same supports']));
});

test('an omitted unit comes from the matching measurement clause', () => {
  const narration = 'The flat bridge holds two coins and bends one centimeter, while the folded bridge holds four.';
  assert.ok(labelsMatchBridgeMeasurements(narration, ['Flat load: 2 coins', 'Flat bend: 1 cm', 'Folded: 4 coins']));
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['Flat load: 2 coins', 'Flat bend: 1 cm', 'Folded bridge']));
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['Flat load: 2 coins', 'Flat bend: 1 cm', 'Folded: 4 cm']));
  assert.ok(labelsMatchBridgeMeasurements(
    'The flat bridge supports two coins and bends one centimeter, while the folded bridge carries four.',
    ['Flat load: 2 coins', 'Flat bend: 1 cm', 'Folded: 4 coins'],
  ));
});

test('figure and diagram references do not inherit a comparison unit', () => {
  for (const narration of [
    'The flat bridge holds two coins and the folded bridge is shown in figure four.',
    'The flat bridge holds two coins and the folded bridge is shown in diagram 4.',
    'The flat bridge holds two coins, and see figure number four on the folded bridge.',
  ]) {
    assert.ok(labelsMatchBridgeMeasurements(narration, ['Flat: 2 coins', 'Folded bridge']), narration);
    assert.ok(!labelsMatchBridgeMeasurements(narration, ['Flat: 2 coins', 'Folded: 4 coins']), narration);
  }
});

test('respectively pairs named bridges and measurements in the stated order', () => {
  for (const narration of [
    'The flat and folded bridges held two and four coins, respectively.',
    'We put two and four coins on the flat and folded bridges, respectively.',
    'Two and four coins were placed on the flat and folded bridges, respectively.',
    'The folded and flat bridges held four coins and two coins, respectively.',
  ]) {
    assert.ok(labelsMatchBridgeMeasurements(narration, ['Flat: 2 coins', 'Folded: 4 coins']), narration);
    assert.ok(!labelsMatchBridgeMeasurements(narration, ['Flat: 4 coins', 'Folded: 2 coins']), narration);
    assert.ok(!labelsMatchBridgeMeasurements(narration, ['Flat bridge', 'Folded: 4 coins']), narration);
  }
  assert.ok(labelsMatchBridgeMeasurements(
    'Bridge One, Bridge Two, and Bridge Three held two, four, and six coins, respectively.',
    ['Bridge 1: 2 coins', 'Bridge 2: 4 coins', 'Bridge 3: 6 coins'],
  ));
  assert.ok(labelsMatchBridgeMeasurements(
    'The flat and folded bridges bent 1–2 mm and 3–4 mm, respectively.',
    ['Flat: 1–2 mm', 'Folded: 3–4 mm'],
  ));
  assert.ok(labelsMatchBridgeMeasurements(
    'The flat and folded bridges bent 1 in. and 2 in., respectively.',
    ['Flat: 1 inch', 'Folded: 2 inches'],
  ));
});

test('numbered bridge labels accept dash separators without consuming the load', () => {
  const narration = 'Bridge One holds two coins and Bridge Two holds four coins.';
  for (const [left, right] of [
    ['Bridge 1 – 2 coins', 'Bridge 2 — 4 coins'],
    ['Bridge One - 2 coins', 'Bridge Two—4 coins'],
    ['Bridge 1-2 coins', 'Bridge 2-4 coins'],
  ]) {
    assert.ok(labelsMatchBridgeMeasurements(narration, [left, right]), left);
  }
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['Bridge 1 – 4 coins', 'Bridge 2 – 2 coins']));
});

test('spoken and written measurement signs are preserved', () => {
  const narration = 'The flat deck bends minus two millimeters and the folded deck rises positive one millimeter.';
  assert.ok(labelsMatchBridgeMeasurements(narration, ['Flat: −2 mm', 'Folded: +1 mm']));
  assert.ok(labelsMatchBridgeMeasurements(narration, ['Flat: -2 mm', 'Folded: 1 mm']));
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['Flat: +2 mm', 'Folded: 1 mm']));
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['Flat: −2 mm', 'Folded: -1 mm']));
  assert.ok(labelsMatchBridgeMeasurements('Bridge One bends minus two millimeters.', ['Bridge 1 — -2 mm', 'Deflection']));
  assert.ok(labelsMatchBridgeMeasurements('Bridge One bends minus two millimeters.', ['Bridge 1 -2 mm', 'Deflection']));
  assert.ok(labelsMatchBridgeMeasurements('The flat bridge bends from minus two to minus one millimeters.', ['Flat: -2–-1 mm', 'Deflection']));
});

test('shared plural bridge names resolve ordered facts and legacy labels', () => {
  const narration = 'Bridges One and Two held two and four coins, respectively.';
  const facts = [{bridgeId: '1', unit: 'coin', value: 2}, {bridgeId: '2', unit: 'coin', value: 4}];
  assert.ok(labelsMatchBridgeMeasurements(narration, ['Bridge 1: 2 coins', 'Bridge 2: 4 coins']));
  assert.ok(!labelsMatchBridgeMeasurements(narration, ['Bridge 1', 'Bridge 2: 4 coins']));
  assert.ok(narratedBridgeMeasurementsMatch(narration, facts));
  assert.ok(!narratedBridgeMeasurementsMatch(narration, [{...facts[0], value: 4}, {...facts[1], value: 2}]));
});

test('legacy unnumbered labels distinguish a spaced separator from a signed amount', () => {
  const narration = 'The flat bridge holds two coins and the folded bridge holds four coins.';
  assert.ok(labelsMatchBridgeMeasurements(narration, ['Flat - 2 coins', 'Folded - 4 coins']));
  assert.ok(labelsMatchBridgeMeasurements('The flat bridge bends minus two millimeters.', ['Flat: -2 mm', 'Deflection']));
  assert.ok(!labelsMatchBridgeMeasurements('The flat bridge bends minus two millimeters.', ['Flat - 2 mm', 'Deflection']));
});

test('structured bridge facts produce labels without using stored label strings', () => {
  const facts = readBridgeMeasurements([
    {bridgeId: '01', unit: 'coin', value: 2},
    {bridgeId: 'folded', unit: 'mm', range: {min: -2, max: -1}},
  ]);
  assert.deepEqual(bridgeVisualLabels({bridgeMeasurements: facts, labels: ['Stale text']}), [
    'Bridge 1: 2 coins', 'Folded bridge: -2–-1 mm',
  ]);
  assert.deepEqual(bridgeVisualLabels({labels: ['Old label', 'Old diagram']}), ['Old label', 'Old diagram']);
  assert.equal(readBridgeMeasurements([{bridgeId: 'flat', unit: 'cup', value: 2}]), undefined);
  assert.equal(readBridgeMeasurements([{bridgeId: 'flat', unit: 'coin', range: {min: 4, max: 2}}]), undefined);
  assert.equal(readBridgeMeasurements([{bridgeId: 'flat', unit: 'coin', value: 2, range: {min: 2, max: 4}}]), undefined);
  const mixed = readBridgeMeasurements([{bridgeId: 'flat', unit: 'mm', range: {min: 15, max: 2, maxUnit: 'cm'}}]);
  assert.deepEqual(bridgeVisualLabels({bridgeMeasurements: mixed}), ['Flat bridge: 15 mm–2 cm']);
  assert.ok(narratedBridgeMeasurementsMatch('The flat bridge bends from 15 mm to 2 cm.', mixed));
  assert.equal(readBridgeMeasurements([{bridgeId: 'flat', unit: 'cm', range: {min: 3, max: 15, maxUnit: 'mm'}}]), undefined);
});

test('book supports alone do not turn a qualitative bridge scene into a measurement diagram', () => {
  assert.ok(!hasNarratedBridgeMeasurements('The flat bridge spans two books.', true));
  assert.ok(!hasNarratedBridgeMeasurements('Place two books under the flat bridge.', true));
  assert.ok(hasNarratedBridgeMeasurements('The flat bridge spans two books and holds two coins.', true));
});

test('measurement kinds distinguish the dimensions of the same bridge', () => {
  const narration = 'The flat bridge spans ten centimeters and bends two centimeters.';
  const facts = readBridgeMeasurements([
    {bridgeId: 'flat', unit: 'cm', kind: 'span', value: 10},
    {bridgeId: 'flat', unit: 'cm', kind: 'deflection', value: 2},
  ]);
  assert.deepEqual(bridgeVisualLabels({bridgeMeasurements: facts}), ['Flat span: 10 cm', 'Flat deflection: 2 cm']);
  assert.ok(narratedBridgeMeasurementsMatch(narration, facts));
  assert.ok(!narratedBridgeMeasurementsMatch(narration, [{...facts[0], value: 2}, {...facts[1], value: 10}]));
  const sameValue = readBridgeMeasurements([facts[1], {...facts[0], value: 2}]);
  assert.ok(narratedBridgeMeasurementsMatch('The flat bridge spans two centimeters and bends two centimeters.', sameValue));
  assert.equal(readBridgeMeasurements([{...facts[0], kind: 'unsupported'}]), undefined);
});

test('unnamed exact bridge loads use a neutral bridge ID and a load label', () => {
  const narration = 'The bridge held four coins before it sagged.';
  const facts = readBridgeMeasurements([{bridgeId: 'single', unit: 'coin', kind: 'load', value: 4}]);
  assert.ok(hasNarratedBridgeMeasurements(narration, true));
  assert.ok(narratedBridgeMeasurementsMatch(narration, facts));
  assert.deepEqual(bridgeVisualLabels({bridgeMeasurements: facts}), ['Bridge load: 4 coins']);
});
