export type BlockKind = 'chord' | 'lyric' | 'tab' | 'instruction' | 'legend' | 'pattern';
export type Block = { kind: BlockKind; text: string; chord: string; beats: number };
export type Section = { name: string; bpm: number; pattern: string; blocks: Block[] };
export type Score = { version: 1; tuning: string[]; capo: number; key: string; voicings: Record<string, (number | null)[]>; sections: Section[] };

export const newSection = (name = 'Intro'): Section => ({ name, bpm: 100, pattern: 'D', blocks: [] });
export const newBlock = (kind: BlockKind, text = '', chord = ''): Block => ({ kind, text, chord, beats: 4 });
const pitchNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const flatNames = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const chordName = /^[A-G][#b]?(?:(?:maj|min|sus|add|dim|aug|omit|no|m|M|°|ø|\+|-|[0-9#b])+)?(?:\/[A-G][#b]?)?\*?$/;
const clean = (text: string) => text.replace(/\*\*/g, '').replace(/\\\*/g, '*');
const tabRow = /^\s*[A-Ga-g]?[#b]?\s*\|(?=.*[-\d])/;
export const mod12 = (value: number) => ((value % 12) + 12) % 12;

function pitch(note: string) {
  const natural = pitchNames.indexOf(note[0]);
  return mod12(natural + (note[1] === '#' ? 1 : note[1] === 'b' ? -1 : 0));
}

export function transpose(label: string, steps: number) {
  return steps ? label.replace(/(^|\/)([A-G][#b]?)/g, (_, slash, note: string) =>
    slash + (note.includes('b') ? flatNames : pitchNames)[mod12(pitch(note) + steps)]) : label;
}

export function readVoicing(text: string): (number | null)[] | undefined {
  const digits = text.trim().includes('-') ? text.trim().split('-') : [...text.trim()];
  if (digits.length !== 6 || digits.some((value) => !/^(?:x|\d{1,2})$/i.test(value) || Number(value) > 36)) return;
  return digits.map(value => value.toLowerCase() === 'x' ? null : Number(value));
}

export function parseScore(raw: string): Score {
  const score: Score = { version: 1, tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
    capo: 0, key: '', voicings: {}, sections: [newSection('Notes')] };
  let section = score.sections[0];
  for (const original of raw.split(/\r?\n/)) {
    const line = clean(original).trim();
    if (!line) continue;
    const heading = /^\[([^\]]{1,40})\]$/.exec(line);
    if (heading) {
      const defaults = score.sections[0];
      section = { ...newSection(heading[1]), bpm: defaults.bpm, pattern: defaults.pattern };
      score.sections.push(section);
      continue;
    }
    const metadata = /^(tuning|capo|key|tempo|bpm|strumming(?: pattern)?|fingerpicking)\s*:\s*(.+)$/i.exec(line);
    if (metadata) {
      const [, key, value] = metadata;
      const notes = value.split(/[\s,]+/);
      if (/^tuning$/i.test(key) && notes.length === 6 && notes.every(note => /^[A-G][#b]?[0-8]$/.test(note))) score.tuning = notes;
      if (/^capo$/i.test(key) && /^\d{1,2}$/.test(value) && Number(value) <= 24) score.capo = Number(value);
      if (/^key$/i.test(key) && /^[A-G][#b]?(?:m| major| minor)?$/.test(value)) score.key = value;
      if (/^(tempo|bpm)$/i.test(key) && Number(value) >= 30 && Number(value) <= 300) section.bpm = Number(value);
      if (/^(strumming|fingerpicking)/i.test(key) && /^[DUx1-6 -]{1,64}$/.test(value)) section.pattern = value;
      section.blocks.push(newBlock(/^(strumming|fingerpicking)/i.test(key) ? 'pattern' : 'instruction', original));
      continue;
    }
    if (tabRow.test(original)) {
      const previous = section.blocks.at(-1);
      if (previous?.kind === 'tab') previous.text += '\n' + original;
      else section.blocks.push(newBlock('tab', original));
      continue;
    }
    if (/^\s*\|?\s*\S{1,8}\s*(?:=|\s)\s*(?:slide|hammer|pull|bend|release|vibrato|tremolo|whammy|downpick|alternate|sweep|tap|mute|harmonic)/i.test(line)) {
      section.blocks.push(newBlock('legend', original)); continue;
    }
    const definition = /^(\S+)\s+(\S+)(?:\s|$)/.exec(line);
    const frets = definition && chordName.test(definition[1]) && readVoicing(definition[2]);
    if (definition && frets) {
      score.voicings[definition[1]] = frets;
      section.blocks.push(newBlock('instruction', original));
      continue;
    }
    const words = line.split(/\s+/);
    const inline = [...line.matchAll(/\[([^\]]+)\]/g)];
    if (inline.length && inline.every(match => chordName.test(match[1]))) {
      if (inline[0].index) section.blocks.push(newBlock('lyric', line.slice(0, inline[0].index)));
      inline.forEach((match, index) => section.blocks.push(newBlock('lyric',
        line.slice(match.index + match[0].length, inline[index + 1]?.index), match[1])));
    } else if (words.every(word => chordName.test(word))) {
      words.forEach(chord => section.blocks.push(newBlock('chord', '', chord)));
    } else {
      section.blocks.push(newBlock('instruction', original));
    }
  }
  if (score.sections.length > 1 && !score.sections[0].blocks.length) score.sections.shift();
  return score;
}

export function midi(note: string) {
  const semitone = pitchNames.indexOf(note[0]) + (note[1] === '#' ? 1 : note[1] === 'b' ? -1 : 0);
  return (Number(note.at(-1)) + 1) * 12 + semitone;
}
function chordTones(label: string) {
  const parts = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(label.replace(/\*$/, ''));
  if (!parts || !chordName.test(label)) return;
  const [, root, suffix, bass] = parts;
  const third = /sus2/.test(suffix) ? 2 : /sus/.test(suffix) ? 5 : /^(?:m(?!aj)|dim|ø|°)/.test(suffix) ? 3 : 4;
  const fifth = /dim|ø|°|b5/.test(suffix) ? 6 : /aug|\+|#5/.test(suffix) ? 8 : 7;
  const intervals = suffix === '5' ? [0, 7] : [0, third, fifth];
  if (/(?:7|9|11|13)/.test(suffix) && !suffix.startsWith('add')) intervals.push(/maj|M/.test(suffix) ? 11 : /dim|°/.test(suffix) ? 9 : 10);
  if (/6/.test(suffix)) intervals.push(9);
  if (/9|11|13/.test(suffix)) intervals.push(/b9/.test(suffix) ? 1 : /#9/.test(suffix) ? 3 : 2);
  if (/11|13/.test(suffix)) intervals.push(/#11/.test(suffix) ? 6 : 5);
  if (/13/.test(suffix)) intervals.push(/b13/.test(suffix) ? 8 : 9);
  const tones = [...new Set(intervals.map(interval => mod12(pitch(root) + interval)))];
  const bassTone = bass ? pitch(bass) : tones[0];
  return { tones: [bassTone, ...tones.filter(tone => tone !== bassTone)], bassTone };
}

export function chordFrets(score: Score, label: string) {
  if (Object.hasOwn(score.voicings, label)) return score.voicings[label];
  const chord = chordTones(label);
  if (!chord) return;
  // Search a five-fret span, with the indicated bass on the lowest sounding string.
  const strings = score.tuning.map(note => midi(note));
  for (let start = 0; start <= 12; start++) {
    for (let bass = 0; bass < 4; bass++) {
      const bassFret = mod12(chord.bassTone - strings[bass]);
      if (bassFret < start || bassFret > start + 4) continue;
      const frets: (number | null)[] = Array(6).fill(null);
      frets[bass] = bassFret;
      function place(index: number): boolean {
        if (index === chord!.tones.length || (index === 6 && chord!.tones.length > 6)) return true;
        for (let string = bass + 1; string < 6; string++) {
          const fret = mod12(chord!.tones[index] - strings[string]);
          if (frets[string] !== null || fret < start || fret > start + 4 || strings[string] + fret < strings[bass] + bassFret) continue;
          frets[string] = fret;
          if (place(index + 1)) return true;
          frets[string] = null;
        }
        return false;
      }
      if (place(1)) return frets;
    }
  }
}

export function chordNotes(score: Score, label: string, steps: number): (number | null)[] {
  const original = Object.hasOwn(score.voicings, label);
  const displayed = original ? label : transpose(label, steps);
  const frets = chordFrets(score, displayed);
  if (frets) return frets.map((fret, index) => fret === null ? null : midi(score.tuning[index]) + fret + score.capo);
  const chord = chordTones(displayed);
  return chord ? chord.tones.slice(0, 6).map(tone => 48 + tone + score.capo) : [];
}

export const techniques: Record<string, string> = {
  '/': 'slide up', '\\': 'slide down', s: 'slide', b: 'bend', br: 'bend release',
  r: 'release', h: 'hammer on', p: 'pull off', '~': 'vibrato', t: 'tap',
  T: 'tap', x: 'mute', PM: 'palm mute', TP: 'tremolo picking', AH: 'artificial harmonic',
};

export function techniqueLegend(blocks: Block[], base = techniques) {
  const legend = { ...base };
  for (const block of blocks) {
    if (block.kind !== 'legend') continue;
    for (const line of block.text.split('\n')) {
      const definition = /^\s*\|?\s*(\S{1,8})\s*(?:=|\s)\s*(.+)$/.exec(line);
      if (definition) legend[definition[1]] = definition[2].trim();
    }
  }
  return legend;
}

export function tabPlucks(line: string, legend = techniques) {
  const plucks: { column: number; fret: number; moves: number[] }[] = [];
  let previous: typeof plucks[number] | undefined;
  let end = 0;
  for (const match of line.matchAll(/\d{1,2}/g)) {
    const fret = Number(match[0]);
    const symbol = line.slice(end, match.index);
    const meaning = Object.hasOwn(legend, symbol) ? legend[symbol] : '';
    if (previous && /bend|release|slide/i.test(meaning)) {
      previous.moves.push(fret - previous.fret);
    } else {
      previous = { column: match.index, fret, moves: [] };
      plucks.push(previous);
    }
    end = match.index + match[0].length;
  }
  return plucks;
}
