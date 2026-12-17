const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

export const MIN_TARGET = 28; // E1
export const MAX_TARGET = 88; // E6

export const TUNINGS = {
  standard: { label: 'Standard', notes: [40, 45, 50, 55, 59, 64] },
  dropD: { label: 'Drop D', notes: [38, 45, 50, 55, 59, 64] },
  halfDown: { label: 'Half step down', notes: [39, 44, 49, 54, 58, 63] },
  dropC: { label: 'Drop C', notes: [36, 43, 48, 53, 57, 62] },
  dadgad: { label: 'DADGAD', notes: [38, 45, 50, 55, 57, 62] },
  openD: { label: 'Open D', notes: [38, 45, 50, 54, 57, 62] },
  openG: { label: 'Open G', notes: [38, 43, 50, 55, 59, 62] },
};

export type Tuning = keyof typeof TUNINGS | 'custom';
export type Mode = 'auto' | 'manual' | 'chromatic';

export function noteParts(midi: number) {
  return { name: NOTE_NAMES[(midi % 12 + 12) % 12], octave: Math.floor(midi / 12) - 1 };
}

export function noteLabel(midi: number) {
  const { name, octave } = noteParts(midi);
  return `${name}${octave}`;
}

export function noteFrequency(midi: number) {
  return 440 * 2 ** ((midi - 69) / 12);
}

export function getReading(frequency: number, mode: Mode, tuning: readonly number[], selected: number) {
  const position = 69 + 12 * Math.log2(frequency / 440);
  const detected = Math.round(position);
  let stringIndex: number | undefined;
  if (mode === 'manual') stringIndex = selected;
  if (mode === 'auto') {
    stringIndex = tuning.reduce((best, note, index) => (
      Math.abs(note - position) < Math.abs(tuning[best] - position) ? index : best
    ), 0);
  }
  const target = stringIndex === undefined ? detected : tuning[stringIndex];
  return { detected, target, stringIndex, cents: 100 * (position - target) };
}
