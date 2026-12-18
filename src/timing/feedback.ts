export function timingDifference(time: number, start: number, interval: number, correctionMs: number) {
  const elapsed = time - start - correctionMs / 1000;
  const beat = Math.round(elapsed / interval);
  if (beat < 0) return null;
  return Math.round((elapsed - beat * interval) * 1000);
}

export function timingLabel(difference: number) {
  return Math.abs(difference) <= 25 ? 'On beat' : difference < 0 ? 'Early' : 'Late';
}
