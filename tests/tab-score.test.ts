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
