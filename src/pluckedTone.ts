// Upper partials make the low strings audible on small speakers. A closing
// low-pass filter softens them as the note rings.
export function createPluckedWave(context: AudioContext) {
  return context.createPeriodicWave(new Float32Array(9), Float32Array.of(0, 1, 0.82, 0.6, 0.39, 0.24, 0.15, 0.09, 0.05));
}

export function schedulePluck(context: AudioContext, wave: PeriodicWave, frequency: number, start: number, duration: number, volume = 1) {
  const end = start + duration;
  const attack = 0.009;
  const oscillator = context.createOscillator();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  oscillator.setPeriodicWave(wave);
  oscillator.frequency.value = frequency;
  filter.type = 'lowpass';
  filter.Q.value = 0.2;
  filter.frequency.setValueAtTime(Math.min(10000, frequency * 12), start);
  filter.frequency.exponentialRampToValueAtTime(frequency * 2.8, end);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime((frequency < 160 ? 0.62 : 0.48) * volume, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  oscillator.connect(filter).connect(gain).connect(context.destination);
  oscillator.start(start);
  oscillator.stop(end);
  return oscillator;
}
