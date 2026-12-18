type TrackedPitch = { frequency: number | null; held: boolean };

export const EMPTY_PITCH: TrackedPitch = { frequency: null, held: false };

// Three agreeing 50 ms observations suppress short pluck transients without
// making the monitor wait for the string to finish ringing.
const REQUIRED_FRAMES = 3;
const MAX_FRAME_GAP = 130;
const HOLD_AFTER = 220;

function agrees(first: number, second: number) {
  return Math.abs(1200 * Math.log2(first / second)) <= 35;
}

export function createPitchTracker() {
  let reading = EMPTY_PITCH;
  let confirmedAt = -Infinity;
  let confirmedLevel = 0;
  let previousLevel = 0;
  let attackAt = -Infinity;
  let candidate: { frequency: number; frames: number; lastFrameAt: number } | undefined;

  function update(pitch: number | null, now: number, level = 0): TrackedPitch {
    if (level > Math.max(0.0008, previousLevel * 1.55)) attackAt = now;
    previousLevel = level;
    if (pitch !== null && reading.frequency !== null && agrees(pitch, reading.frequency)) {
      reading = { frequency: reading.held ? pitch : reading.frequency * 0.6 + pitch * 0.4, held: false };
      confirmedAt = now;
      confirmedLevel = Math.max(level, confirmedLevel * 0.96);
      candidate = undefined;
      return reading;
    }

    // A fading pluck can leave a louder overtone or expose a steady room tone.
    // Keep the previous note unless the new pitch has a fresh onset or comparable energy.
    const fading = reading.frequency !== null && level > 0 && level < confirmedLevel * 0.7 && attackAt <= confirmedAt;
    if (pitch === null || fading) {
      candidate = undefined;
    } else {
      if (!candidate || now - candidate.lastFrameAt > MAX_FRAME_GAP || !agrees(pitch, candidate.frequency)) {
        candidate = { frequency: pitch, frames: 0, lastFrameAt: now };
      }
      candidate.frames++;
      candidate.lastFrameAt = now;
      if (candidate.frames >= REQUIRED_FRAMES) {
        reading = { frequency: pitch, held: false };
        confirmedAt = now;
        confirmedLevel = level;
        candidate = undefined;
        return reading;
      }
    }

    if (reading.frequency !== null && !reading.held && now - confirmedAt >= HOLD_AFTER) {
      reading = { ...reading, held: true };
    }
    return reading;
  }

  function reset() {
    reading = EMPTY_PITCH;
    confirmedAt = -Infinity;
    confirmedLevel = previousLevel = 0;
    attackAt = -Infinity;
    candidate = undefined;
  }

  return { update, reset };
}
