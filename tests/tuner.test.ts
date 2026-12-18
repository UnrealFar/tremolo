import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getReading, noteFrequency, TUNINGS } from '../src/tuner/music.ts';
import { createPitchDetector, pitchFrameSize } from '../src/tuner/pitch.ts';
import { createPitchTracker, EMPTY_PITCH } from '../src/tuner/pitchTracking.ts';

const FRAME_SIZE = 8192;

test('keeps a pluck through its fading overtone and accepts a quiet new attack', () => {
  const tracker = createPitchTracker();
  for (const now of [0, 50, 100]) tracker.update(82.4, now, 0.12);
  for (let now = 150; now <= 3000; now += 50) {
    assert.equal(tracker.update(164.8, now, 0.008).frequency, 82.4);
  }
  for (const now of [3050, 3100, 3150]) tracker.update(164.8, now, 0.025);
  assert.equal(tracker.update(164.8, 3200, 0.025).frequency, 164.8);
});

for (const rate of [44100, 48000, 96000, 192000]) {
  test(`finds guitar fundamentals and alternate string targets at ${rate} Hz`, () => {
    const frameSize = pitchFrameSize(rate);
    const pitch = createPitchDetector(rate, frameSize);
    const targets = new Set([...Object.values(TUNINGS).flatMap(({ notes }) => notes), 28, 88]);
    for (const note of targets) {
      const expected = noteFrequency(note) * 2 ** (13 / 1200);
      const waveform = Float32Array.from({ length: frameSize }, (_, index) => {
        const phase = 2 * Math.PI * expected * index / rate;
        return 0.12 * Math.sin(phase) + 0.23 * Math.sin(phase * 2) + 0.09 * Math.sin(phase * 3);
      });
      const actual = pitch(waveform);
      assert.ok(actual !== null, `No reading for MIDI note ${note}`);
      assert.ok(Math.abs(1200 * Math.log2(actual / expected)) < 2, `${expected} Hz measured as ${actual} Hz`);
    }
  });
}

test('rejects silence, DC offset and seeded broadband noise', () => {
  const pitch = createPitchDetector(48000, FRAME_SIZE);
  const frame = new Float32Array(FRAME_SIZE);
  assert.equal(pitch(frame), null);
  assert.equal(pitch(frame.fill(0.1)), null);
  let seed = 42;
  for (let i = 0; i < frame.length; i++) {
    seed = (1664525 * seed + 1013904223) >>> 0;
    frame[i] = (seed / 2 ** 32 - 0.5) * 0.2;
  }
  assert.equal(pitch(frame), null);
});

test('separates weak E2 and A2 fundamentals from louder guitar overtones', () => {
  const rate = 48000;
  const pitch = createPitchDetector(rate, FRAME_SIZE);
  for (const [note, harmonic] of [[40, 3], [45, 2]]) {
    const expected = noteFrequency(note);
    const frame = Float32Array.from({ length: FRAME_SIZE }, (_, index) => {
      const phase = 2 * Math.PI * expected * index / rate;
      return (0.024 * Math.sin(phase) + 0.21 * Math.sin(harmonic * phase)) * Math.exp(-index / 32000);
    });
    const actual = pitch(frame);
    assert.ok(actual !== null && Math.abs(1200 * Math.log2(actual / expected)) < 3, `${expected} Hz measured as ${actual} Hz`);
  }
});

test('continuously measures an isolated overtone and a quiet input at their actual pitch', () => {
  const rate = 48000;
  const pitch = createPitchDetector(rate, FRAME_SIZE);
  const expected = noteFrequency(59);
  const frame = Float32Array.from({ length: FRAME_SIZE }, (_, index) => 0.0014 * Math.sin(2 * Math.PI * expected * index / rate));
  const actual = pitch(frame);
  assert.ok(actual !== null && Math.abs(1200 * Math.log2(actual / expected)) < 3);
});

test('ignores brief false notes, holds the last pitch during silence and replaces it after confirmation', () => {
  const tracker = createPitchTracker();
  const e2 = noteFrequency(40);
  const a2 = noteFrequency(45);
  const g3 = noteFrequency(55);
  const b3 = noteFrequency(59);
  assert.deepEqual(tracker.update(b3, 0), EMPTY_PITCH);
  assert.deepEqual(tracker.update(b3, 50), EMPTY_PITCH);
  assert.deepEqual(tracker.update(e2, 100), EMPTY_PITCH);
  assert.deepEqual(tracker.update(e2, 150), EMPTY_PITCH);
  assert.deepEqual(tracker.update(e2, 200), { frequency: e2, held: false });
  assert.deepEqual(tracker.update(null, 450), { frequency: e2, held: true });
  assert.deepEqual(tracker.update(g3, 5000), { frequency: e2, held: true });
  assert.deepEqual(tracker.update(b3, 5050), { frequency: e2, held: true });
  assert.deepEqual(tracker.update(a2, 5100), { frequency: e2, held: true });
  assert.deepEqual(tracker.update(a2, 5150), { frequency: e2, held: true });
  assert.deepEqual(tracker.update(a2, 5200), { frequency: a2, held: false });
  tracker.reset();
  assert.deepEqual(tracker.update(null, 5250), EMPTY_PITCH);
});

test('measures cents against the active tuning, selected string or nearest chromatic note', () => {
  const hz = noteFrequency(38) * 2 ** (-18 / 1200);
  const automatic = getReading(hz, 'auto', TUNINGS.dropD.notes, 5);
  assert.equal(automatic.stringIndex, 0);
  assert.equal(automatic.target, 38);
  assert.equal(Math.round(automatic.cents), -18);

  const manual = getReading(hz, 'manual', TUNINGS.standard.notes, 0);
  assert.equal(manual.detected, 38);
  assert.equal(manual.target, 40);
  assert.equal(Math.round(manual.cents), -218);

  const chromatic = getReading(hz, 'chromatic', TUNINGS.standard.notes, 5);
  assert.equal(chromatic.stringIndex, undefined);
  assert.equal(Math.round(chromatic.cents), -18);
});
