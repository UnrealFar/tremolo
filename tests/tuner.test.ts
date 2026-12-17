import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getReading, noteFrequency, TUNINGS } from '../src/tuner/music.ts';
import { createPitchDetector, pitchFrameSize } from '../src/tuner/pitch.ts';

const FRAME_SIZE = 8192;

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
