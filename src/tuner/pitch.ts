/** A reusable YIN-style detector. Create one per input sample rate. */
export function createPitchDetector(inputRate: number, frameSize: number) {
  // Average adjacent samples before decimating to keep the lag search small.
  const stride = Math.max(1, Math.floor(inputRate / 12000));
  const rate = inputRate / stride;
  const frame = new Float32Array(Math.floor(frameSize / stride));
  const minLag = Math.max(2, Math.floor(rate / 1600));
  const maxLag = Math.ceil(rate / 35);
  const window = Math.min(maxLag * 2, frame.length - maxLag - 1);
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
    if (variance < 0.0015 ** 2) return null;

    difference[0] = 1;
    let runningSum = 0;
    for (let lag = 1; lag <= maxLag + 1; lag++) {
      let sum = 0;
      for (let i = 0; i < window; i++) {
        const delta = frame[i] - frame[i + lag];
        sum += delta * delta;
      }
      runningSum += sum;
      difference[lag] = runningSum ? sum * lag / runningSum : 1;
    }

    for (let lag = minLag; lag <= maxLag; lag++) {
      if (difference[lag] >= 0.15) continue;
      while (lag < maxLag && difference[lag + 1] < difference[lag]) lag++;
      const left = difference[lag - 1];
      const center = difference[lag];
      const right = difference[lag + 1];
      const curvature = left - 2 * center + right;
      const offset = curvature > 0 ? Math.max(-0.5, Math.min(0.5, (left - right) / (2 * curvature))) : 0;
      const frequency = rate / (lag + offset);
      return frequency >= 35 && frequency <= 1600 ? frequency : null;
    }
    return null;
  };
}
