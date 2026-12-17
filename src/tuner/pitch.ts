function peakOffset(left: number, center: number, right: number) {
  const curvature = left - 2 * center + right;
  if (curvature <= 0) return 0;
  return Math.max(-0.5, Math.min(0.5, (left - right) / (2 * curvature)));
}

export function pitchFrameSize(sampleRate: number) {
  return Math.min(32768, 2 ** Math.ceil(Math.log2(Math.max(8192, sampleRate / 8))));
}

/** A reusable YIN-style detector. Create one per input sample rate. */
export function createPitchDetector(inputRate: number, frameSize: number) {
  // Average adjacent samples before decimating to keep the lag search small.
  const stride = Math.max(1, Math.floor(inputRate / 12000));
  const rate = inputRate / stride;
  const frame = new Float32Array(Math.floor(frameSize / stride));
  const minLag = Math.max(2, Math.floor(rate / 1600));
  const maxLag = Math.ceil(rate / 35);
  const window = Math.min(maxLag * 2, frame.length - maxLag - 1);
  const frameStart = frame.length - window - maxLag - 1;
  const difference = new Float32Array(maxLag + 2);

  return (samples: Float32Array): number | null => {
    if (window < maxLag || samples.length < frameSize) return null;

    let mean = 0;
    let power = 0;
    for (let i = 0; i < frame.length; i++) {
      let sum = 0;
      for (let j = 0; j < stride; j++) sum += samples[i * stride + j];
      const sample = sum / stride;
      frame[i] = sample;
      mean += sample;
      power += sample * sample;
    }
    const variance = power / frame.length - (mean / frame.length) ** 2;
    if (variance < 0.0008 ** 2) return null;

    difference[0] = 1;
    let runningSum = 0;
    for (let lag = 1; lag <= maxLag + 1; lag++) {
      let sum = 0;
      for (let i = 0; i < window; i++) {
        const sample = frameStart + i;
        const delta = frame[sample] - frame[sample + lag];
        sum += delta * delta;
      }
      runningSum += sum;
      difference[lag] = runningSum ? sum * lag / runningSum : 1;
    }

    for (let lag = minLag; lag <= maxLag; lag++) {
      if (difference[lag] >= 0.15) continue;
      while (lag < maxLag && difference[lag + 1] < difference[lag]) lag++;

      // A strong overtone can yield an early minimum. Prefer a longer period
      // only when an integer multiple repeats the waveform appreciably better.
      const score = difference[lag];
      if (lag >= 24 && score >= 0.012) {
        const period = lag + peakOffset(difference[lag - 1], score, difference[lag + 1]);
        for (let multiple = 2; multiple <= 5; multiple++) {
          const expected = period * multiple;
          const radius = Math.max(2, expected * 0.025);
          let bestLag = 0;
          let bestScore = Math.min(0.10, score * 0.62);
          for (let candidate = Math.ceil(expected - radius); candidate <= Math.min(maxLag, expected + radius); candidate++) {
            const value = difference[candidate];
            if (value < bestScore && value <= difference[candidate - 1] && value <= difference[candidate + 1]) {
              bestLag = candidate;
              bestScore = value;
            }
          }
          if (bestLag) {
            lag = bestLag;
            break;
          }
        }
      }

      // Refine at the original sample rate to resolve high notes accurately.
      const first = Math.max(1, (lag - 1) * stride);
      const last = Math.min((maxLag + 1) * stride - 1, (lag + 1) * stride);
      let best = first;
      const errorAt = (sampleLag: number) => {
        let sum = 0;
        for (let i = frameStart * stride; i < (frameStart + window) * stride; i += stride) {
          const delta = samples[i] - samples[i + sampleLag];
          sum += delta * delta;
        }
        return sum;
      };
      let center = errorAt(first);
      for (let candidate = first + 1; candidate <= last; candidate++) {
        const error = errorAt(candidate);
        if (error < center) {
          center = error;
          best = candidate;
        }
      }
      const left = errorAt(best - 1);
      const right = errorAt(best + 1);
      const offset = peakOffset(left, center, right);
      const frequency = inputRate / (best + offset);
      return frequency >= 35 && frequency <= 1600 ? frequency : null;
    }
    return null;
  };
}
