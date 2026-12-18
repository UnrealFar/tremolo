export const ROOTS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'] as const;

export const SCALES = [
  ['Major (Ionian)', '1 2 3 4 5 6 7'],
  ['Natural minor (Aeolian)', '1 2 b3 4 5 b6 b7'],
  ['Major pentatonic', '1 2 3 5 6'],
  ['Minor pentatonic', '1 b3 4 5 b7'],
  ['Minor blues', '1 b3 4 b5 5 b7'],
  ['Major blues', '1 2 b3 3 5 6'],
  ['Harmonic minor', '1 2 b3 4 5 b6 7'],
  ['Melodic minor (ascending)', '1 2 b3 4 5 6 7'],
  ['Dorian', '1 2 b3 4 5 6 b7'],
  ['Phrygian', '1 b2 b3 4 5 b6 b7'],
  ['Lydian', '1 2 3 #4 5 6 7'],
  ['Mixolydian', '1 2 3 4 5 6 b7'],
  ['Locrian', '1 b2 b3 4 b5 b6 b7'],
  ['Harmonic major', '1 2 3 4 5 b6 7'],
  ['Double harmonic major', '1 b2 3 4 5 b6 7'],
  ['Hungarian minor', '1 2 b3 #4 5 b6 7'],
  ['Neapolitan minor', '1 b2 b3 4 5 b6 7'],
  ['Neapolitan major', '1 b2 b3 4 5 6 7'],
  ['Phrygian dominant', '1 b2 3 4 5 b6 b7'],
  ['Lydian dominant', '1 2 3 #4 5 6 b7'],
  ['Dorian ♭2', '1 b2 b3 4 5 6 b7'],
  ['Locrian ♮2', '1 2 b3 4 b5 b6 b7'],
  ['Altered', '1 b2 #2 3 b5 #5 b7'],
  ['Whole tone', '1 2 3 #4 #5 b7'],
  ['Diminished (half–whole)', '1 b2 b3 3 #4 5 6 b7'],
  ['Diminished (whole–half)', '1 2 b3 4 b5 b6 6 7'],
  ['Bebop major', '1 2 3 4 5 b6 6 7'],
  ['Bebop dominant', '1 2 3 4 5 6 b7 7'],
  ['Bebop Dorian', '1 2 b3 3 4 5 6 b7'],
  ['In Sen', '1 b2 4 5 b7'],
  ['Hirajoshi', '1 2 b3 5 b6'],
  ['Egyptian pentatonic', '1 2 4 5 b7'],
  ['Chromatic', '1 b2 2 b3 3 4 b5 5 b6 6 b7 7'],
] as const;

export const CHORDS = [
  ['Major', '1 3 5'], ['Minor', '1 b3 5'], ['Power (5)', '1 5'],
  ['Diminished', '1 b3 b5'], ['Augmented', '1 3 #5'],
  ['Suspended 2', '1 2 5'], ['Suspended 4', '1 4 5'],
  ['Major sixth', '1 3 5 6'], ['Minor sixth', '1 b3 5 6'],
  ['Dominant seventh', '1 3 5 b7'], ['Major seventh', '1 3 5 7'],
  ['Minor seventh', '1 b3 5 b7'], ['Minor major seventh', '1 b3 5 7'],
  ['Half-diminished seventh', '1 b3 b5 b7'], ['Diminished seventh', '1 b3 b5 bb7'],
  ['Add ninth', '1 3 5 9'], ['Dominant ninth', '1 3 5 b7 9'],
  ['Major ninth', '1 3 5 7 9'], ['Minor ninth', '1 b3 5 b7 9'],
  ['Minor eleventh', '1 b3 5 b7 9 11'], ['Dominant thirteenth', '1 3 5 b7 9 13'],
] as const;

const LETTERS = 'CDEFGAB';
const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];
const STANDARD_INTERVALS = [0, 5, 10, 15, 19, 24];

export type Tone = { pitch: number; name: string; degree: string; spelledOffset: number };

export function pitchClass(value: number) {
  return ((value % 12) + 12) % 12;
}

export function tonesFor(root: number, formula: string): Tone[] {
  const rootLetter = LETTERS.indexOf(ROOTS[root][0]);
  return formula.split(' ').map((degree) => {
    const step = Number(degree.replace(/^[b#]+/, '')) - 1;
    const accidental = degree.startsWith('b') ? -(degree.length - String(step + 1).length)
      : degree.startsWith('#') ? degree.length - String(step + 1).length : 0;
    const pitch = pitchClass(root + MAJOR_STEPS[step % 7] + accidental);
    const letter = (rootLetter + step) % 7;
    const naturalPitch = MAJOR_STEPS[letter];
    const difference = pitchClass(pitch - naturalPitch + 6) - 6;
    const name = LETTERS[letter] + (difference < 0 ? '♭'.repeat(-difference) : '♯'.repeat(difference));
    return { pitch, name, degree: degree.replaceAll('b', '♭').replaceAll('#', '♯'), spelledOffset: naturalPitch + difference };
  });
}

export function spelledNote(midi: number, tone: Tone) {
  return `${tone.name}${Math.floor((midi - tone.spelledOffset) / 12) - 1}`;
}

// Each position is anchored to the root of its transposed open chord form.
// The offsets describe a five-fret area around that form, repeated by octave.
export const CAGED = {
  C: { rootString: 1, start: -3 },
  A: { rootString: 1, start: -1 },
  G: { rootString: 0, start: -3 },
  E: { rootString: 0, start: -1 },
  D: { rootString: 2, start: -1 },
} as const;

export type Shape = keyof typeof CAGED;

export function supportsCaged(openNotes: readonly number[]) {
  return STANDARD_INTERVALS.every((interval, index) => openNotes[index] - openNotes[0] === interval);
}

export function inCagedPosition(fret: number, root: number, shape: Shape, openNotes: readonly number[]) {
  const { rootString, start } = CAGED[shape];
  const anchor = root - openNotes[rootString];
  return pitchClass(fret - anchor - start) <= 4;
}

export type FretRange = { start: number; end: number };

export function cagedRanges(lastFret: number, root: number, shape: Shape, openNotes: readonly number[]): FretRange[] {
  const ranges: FretRange[] = [];
  for (let fret = 0; fret <= lastFret; fret++) {
    if (!inCagedPosition(fret, root, shape, openNotes)) continue;
    const last = ranges.at(-1);
    if (last && last.end === fret - 1) last.end = fret;
    else ranges.push({ start: fret, end: fret });
  }
  return ranges;
}

export function scalePitches(openNotes: readonly number[], pitchClasses: readonly number[], ranges: readonly FretRange[]) {
  const pitches = new Set<number>();
  for (const { start, end } of ranges) {
    for (const open of openNotes) {
      for (let fret = start; fret <= end; fret++) {
        const midi = open + fret;
        if (pitchClasses.includes(pitchClass(midi))) pitches.add(midi);
      }
    }
  }
  return [...pitches].sort((a, b) => a - b);
}

export function scaleRoute(pitches: readonly number[], root: number, useFullSpan: boolean, pickedIndex = -1, loop = false) {
  if (!pitches.length) return [];
  const start = pickedIndex >= 0 ? pickedIndex : Math.max(0, pitches.findIndex((midi) => pitchClass(midi) === root));
  const bottom = useFullSpan ? 0 : start;
  const route = [...pitches.slice(start), ...pitches.slice(bottom, -1).reverse(), ...pitches.slice(bottom + 1, start + 1)];
  if (loop && route.length > 1 && route[0] === route.at(-1)) route.pop();
  return route;
}
