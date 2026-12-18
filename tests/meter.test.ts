import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clickInterval, clickKind } from '../src/metronome/meter.ts';

test('the denominator changes click spacing at a fixed quarter-note tempo', () => {
  assert.deepEqual([2, 4, 8, 16].map((denominator) => clickInterval(120, denominator)), [1, 0.5, 0.25, 0.125]);
  assert.deepEqual(Array.from({ length: 5 }, (_, beat) => clickKind(beat, 16)),
    ['downbeat', 'subdivision', 'subdivision', 'subdivision', 'pulse']);
  assert.deepEqual(Array.from({ length: 6 }, (_, beat) => clickKind(beat, 8, 6)),
    ['downbeat', 'subdivision', 'subdivision', 'pulse', 'subdivision', 'subdivision']);
});
