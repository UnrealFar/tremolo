export function clickInterval(bpm: number, denominator: number) {
  return (60 / bpm) * (4 / denominator);
}

export function clickKind(beat: number, denominator: number, numerator = 4) {
  if (beat === 0) return 'downbeat';
  const compound = denominator >= 8 && numerator >= 6 && numerator % 3 === 0;
  const group = compound ? 3 : Math.max(1, denominator / 4);
  return beat % group === 0 ? 'pulse' : 'subdivision';
}
