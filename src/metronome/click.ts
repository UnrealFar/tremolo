const CLICKS = { downbeat: [1540, 0.32], pulse: [1000, 0.20], subdivision: [760, 0.09] } as const;

export function clickBeat(context: AudioContext, time: number, kind: keyof typeof CLICKS) {
  const [frequency, volume] = CLICKS[kind];
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = 'triangle';
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(volume, time + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(time);
  oscillator.stop(time + 0.06);
}
