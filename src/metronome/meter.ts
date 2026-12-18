export function clickInterval(bpm: number, denominator: number) {
  return (60 / bpm) * (4 / denominator);
}

export function clickKind(beat: number, denominator: number) {
  if (beat === 0) return 'downbeat';
  return (beat * 4) % denominator === 0 ? 'pulse' : 'subdivision';
}
