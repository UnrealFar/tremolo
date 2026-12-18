import assert from 'node:assert/strict';
import test from 'node:test';
import { chordFrets, chordNotes, parseScore, tabPlucks, techniqueLegend, transpose } from '../src/community/tabScore.ts';

test('imports song setup, custom voicings, lyric chords and a late technique legend', () => {
  const score = parseScore('Key: Eb minor\nCapo: 2\nE* x-x-x-13-0-0\n[Intro]\nBPM: 92\nStrumming: DUxU\n[E*]Lyric\ne|--5z7r6--9s5--|\n| z Bend\n| s Slide either direction');
  const intro = score.sections[1];
  assert.equal(score.key, 'Eb minor');
  assert.equal(score.capo, 2);
  assert.deepEqual(score.voicings['E*'], [null, null, null, 13, 0, 0]);
  assert.equal(intro.bpm, 92);
  assert.equal(intro.pattern, 'DUxU');
  assert.equal(intro.blocks.find(block => block.kind === 'lyric')?.chord, 'E*');
  const tab = intro.blocks.find(block => block.kind === 'tab');
  assert.equal(tab?.text, 'e|--5z7r6--9s5--|');
  const plucks = tabPlucks('--5z7r6--9s5--', techniqueLegend(intro.blocks));
  assert.deepEqual(plucks.map(note => [note.fret, note.moves]), [[5, [2, 1]], [9, [-4]]]);
});

test('transposes chord and slash bass labels and keeps custom voicings at original pitches', () => {
  const score = parseScore('E* x-x-x-13-0-0');
  assert.equal(transpose('Emaj7/G#*', 2), 'F#maj7/A#*');
  assert.equal(transpose('Eb minor', 2), 'F minor');
  assert.deepEqual(chordNotes(score, 'E*', 4), chordNotes(score, 'E*', 0));
  assert.ok(chordFrets(score, 'Am'));
  assert.ok(chordFrets(score, 'G/B'));
  assert.notDeepEqual(chordNotes(score, 'Am', 2), chordNotes(score, 'Am', 0));
});

test('recovers flattened pasted rows and inline headings without swallowing B strings or barlines', () => {
  const first = ['eb|--0--|--3--|', 'Bb|-----|-----|', 'Gb|8/9--|-----|', 'Db|-----|-----|', 'Ab|-----|-----|', 'Eb|-----|-----|'];
  const next = ['eb|-----|', 'Bb|--2--|', 'Gb|-----|', 'Db|-----|', 'Ab|-----|', 'Eb|-----|'];
  const text = 'Tuning: [Eb Ab Db Gb Bb Eb](https://example.com/tuner)Capo: No capo\n' +
    first.join(' ') + ' Another phrase [Guitar Solo 1] ' + next.join(' ') + ' ' + first.join(' ');
  const score = parseScore(text);
  assert.deepEqual(score.tuning, ['Eb2', 'Ab2', 'Db3', 'Gb3', 'Bb3', 'Eb4']);
  assert.equal(score.capo, 0);
  assert.deepEqual(score.sections.map(section => section.name), ['Intro', 'Guitar Solo 1']);
  assert.deepEqual(score.sections.flatMap(section => section.blocks.filter(block => block.kind === 'tab').map(block => block.text)),
    [first.join('\n'), next.join('\n'), first.join('\n')]);
});

test('keeps adjacent multiline systems separate, including silent strings', () => {
  const rows = ['e|--0--|', 'B|-----|', 'G|8/9--|', 'D|-----|', 'A|-----|', 'E|-----|'];
  const score = parseScore('[Intro]\n' + rows.join('\n') + '\n\n' + rows.join('\n'));
  assert.deepEqual(score.sections[0].blocks.map(block => block.text), [rows.join('\n'), rows.join('\n')]);
});
