import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAGED, CHORDS, cagedRanges, inCagedPosition, pitchClass, ROOTS, SCALES, scalePitches, spelledNote, supportsCaged, tonesFor } from '../src/fretboard/harmony.ts';
import type { Shape } from '../src/fretboard/harmony.ts';
import { TUNINGS } from '../src/tuner/music.ts';
import { scaleRoute } from '../src/fretboard/harmony.ts';

test('scale playback starts at the lowest root and covers the notes below it in a shape', () => {
  const pitches = [47, 48, 50, 52];
  assert.deepEqual(scaleRoute(pitches, 0, true), [48, 50, 52, 50, 48, 47, 48]);
  assert.deepEqual(scaleRoute(pitches, 0, false), [48, 50, 52, 50, 48]);
  assert.deepEqual(scaleRoute(pitches, 0, true, 2), [50, 52, 50, 48, 47, 48, 50]);
  assert.deepEqual(scaleRoute([47], 0, true), [47]);
  assert.deepEqual(scaleRoute(pitches, 0, true, -1, true), [48, 50, 52, 50, 48, 47]);
  assert.deepEqual(scaleRoute([47], 0, true, -1, true), [47]);
});

test('every chord and scale transposes to each of the 12 roots', () => {
  for (const [name, formula] of [...CHORDS, ...SCALES]) {
    const baseline = tonesFor(0, formula).map(({ pitch }) => pitch);
    for (const [root, label] of ROOTS.entries()) {
      const tones = tonesFor(root, formula);
      assert.equal(tones[0].name, label, name);
      assert.equal(new Set(tones.map(({ pitch }) => pitch)).size, tones.length, name);
      assert.deepEqual(tones.map(({ pitch }) => pitch), baseline.map((pitch) => pitchClass(pitch + root)), name);
    }
  }
});

test('scale playback uses only available pitches in the chosen CAGED occurrence', () => {
  const standard = TUNINGS.standard.notes;
  const ranges = cagedRanges(24, 0, 'E', standard);
  assert.deepEqual(ranges, [{ start: 7, end: 11 }, { start: 19, end: 23 }]);
  const notes = tonesFor(0, SCALES[0][1]).map(({ pitch }) => pitch);
  const lower = scalePitches(standard, notes, [ranges[0]]);
  assert.deepEqual(lower, [47, 48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72, 74]);
  assert.deepEqual(scalePitches(standard, notes, [ranges[1]]), lower.map((note) => note + 12));
});

test('uses chord and scale degrees and spells pitches across octave boundaries', () => {
  assert.deepEqual(tonesFor(5, SCALES[0][1]).map(({ name }) => name), ['F', 'G', 'A', 'B♭', 'C', 'D', 'E']);
  assert.deepEqual(tonesFor(9, SCALES[4][1]).map(({ pitch }) => pitch), [9, 0, 2, 3, 4, 7]);
  assert.deepEqual(tonesFor(2, CHORDS[10][1]).map(({ name }) => name), ['D', 'F♯', 'A', 'C♯']);
  assert.deepEqual(tonesFor(0, CHORDS[14][1]).map(({ pitch }) => pitch), [0, 3, 6, 9]);
  assert.equal(spelledNote(65, tonesFor(6, SCALES[0][1])[6]), 'E♯4');
  assert.equal(spelledNote(59, tonesFor(1, '1 b7')[1]), 'C♭4');
});

test('CAGED positions follow all five root anchors and repeat at the octave', () => {
  const standard = TUNINGS.standard.notes;
  assert.ok(supportsCaged(standard));
  assert.ok(supportsCaged(TUNINGS.halfDown.notes));
  assert.ok(!supportsCaged(TUNINGS.dropD.notes));
  const starts = { C: 0, A: 2, G: 5, E: 7, D: 9 };
  for (const shape of Object.keys(CAGED) as Shape[]) {
    const start = starts[shape];
    assert.ok(!inCagedPosition(start - 1, 0, shape, standard), shape);
    for (let i = 0; i <= 4; i++) {
      assert.ok(inCagedPosition(start + i, 0, shape, standard), shape);
      assert.ok(inCagedPosition(start + i + 12, 0, shape, standard), shape);
      assert.ok(inCagedPosition(start + i + 2, 2, shape, standard), shape);
    }
    assert.ok(!inCagedPosition(start + 5, 0, shape, standard), shape);
  }
});
