import assert from 'node:assert/strict';
import { test } from 'node:test';
import { timingDifference, timingLabel } from '../src/timing/feedback.ts';

test('classifies picks around the nearest beat and compensates for latency', () => {
  assert.equal(timingLabel(timingDifference(10.95, 10, 0.5, 0)!), 'Early');
  assert.equal(timingLabel(timingDifference(11.06, 10, 0.5, 0)!), 'Late');
  assert.equal(timingDifference(11.06, 10, 0.5, 60), 0);
  assert.equal(timingLabel(25), 'On beat');
  assert.equal(timingDifference(9.1, 10, 0.5, 0), null);
});
