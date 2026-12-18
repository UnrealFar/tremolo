import { StrictMode, useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { SiteHeader } from '../SiteHeader';
import { noteFrequency, noteLabel, noteParts, TUNINGS } from '../tuner/music';
import type { Tuning } from '../tuner/music';
import { useTuningSettings } from '../tuningSettings';
import { useReferenceTone } from '../useReferenceTone';
import { CAGED, CHORDS, cagedRanges, inCagedPosition, pitchClass, ROOTS, SCALES, scalePitches, scaleRoute, spelledNote, supportsCaged, tonesFor } from './harmony';
import type { Shape } from './harmony';
import '../style.css';
import './fretboard.css';

type Position = { string: number; fret: number };
type View = 'Notes' | 'Chords' | 'Scales';
const VIEWS: View[] = ['Notes', 'Chords', 'Scales'];
const STRING_COUNT = 6;
const MARKED_FRETS = new Set([3, 5, 7, 9, 15, 17, 19, 21]);
const ARROW_STEPS: Record<string, [number, number]> = {
  ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0],
};

function fretId(position: Position) {
  return `fret-${position.string}-${position.fret}`;
}

function Fretboard() {
  const [settings, setSettings] = useTuningSettings();
  const [lastFret, setLastFret] = useState(12);
  const [showMatches, setShowMatches] = useState(true);
  const [view, setView] = useState<View>('Notes');
  const [root, setRoot] = useState(0);
  const [chord, setChord] = useState(0);
  const [scale, setScale] = useState(0);
  const [shape, setShape] = useState<Shape | 'all'>('all');
  const [rangeStart, setRangeStart] = useState<number | null>(null);
  const [tempo, setTempo] = useState('100');
  const [loop, setLoop] = useState(false);
  const [selected, setSelected] = useState<Position>({ string: STRING_COUNT, fret: 0 });
  const [picked, setPicked] = useState(false);
  const [focused, setFocused] = useState(selected);
  const { playingFrequency, playingSequence, sequenceFrequency, playTone, playSequence, stop, toneError } = useReferenceTone();
  const openNotes = settings.tuning === 'custom' ? settings.custom : TUNINGS[settings.tuning].notes;
  const selectedNote = openNotes[STRING_COUNT - selected.string] + selected.fret;
  const selectedName = noteParts(selectedNote).name;
  const frequency = noteFrequency(selectedNote);
  const canUseCaged = supportsCaged(openNotes);
  const positionFilter = canUseCaged ? shape : 'all';
  const exploring = view !== 'Notes';
  const isChord = view === 'Chords';
  const isScale = view === 'Scales';
  const patterns = isChord ? CHORDS : SCALES;
  const [patternName, formula] = patterns[isChord ? chord : scale];
  const tones = exploring ? tonesFor(root, formula) : [];
  const tonesByPitch = new Map(tones.map((tone) => [tone.pitch, tone]));
  const selectedTone = tonesByPitch.get(pitchClass(selectedNote));
  const selectedLabel = selectedTone ? spelledNote(selectedNote, selectedTone) : noteLabel(selectedNote);
  const frets = Array.from({ length: lastFret + 1 }, (_, fret) => fret);
  const ranges = isScale && positionFilter !== 'all' ? cagedRanges(lastFret, root, positionFilter, openNotes) : [];
  const activeRange = ranges.find(({ start }) => start === rangeStart)
    ?? ranges.find(({ start, end }) => end - start === 4) ?? ranges[0];
  const pitches = isScale ? scalePitches(openNotes, tones.map(({ pitch }) => pitch), activeRange ? [activeRange] : [{ start: 0, end: lastFret }]) : [];
  const bpm = Number(tempo);
  const validTempo = Number.isInteger(bpm) && bpm >= 30 && bpm <= 300;
  const playingMidi = sequenceFrequency === null ? null : Math.round(69 + 12 * Math.log2(sequenceFrequency / 440));
  const playingString = playingMidi === null ? -1 : openNotes.findIndex((open) => {
    const fret = playingMidi - open;
    return fret >= (activeRange?.start ?? 0) && fret <= (activeRange?.end ?? lastFret);
  });
  const selectedIsPlaying = picked && playingMidi === selectedNote && (!activeRange ||
    (selected.fret >= activeRange.start && selected.fret <= activeRange.end));
  const highlighted = playingMidi === null || playingString < 0 || selectedIsPlaying ? selected : {
    string: STRING_COUNT - playingString, fret: playingMidi - openNotes[playingString],
  };
  const playbackFretId = playingMidi === null ? null : fretId(highlighted);

  useEffect(() => {
    if (!playbackFretId) return;
    const cell = document.getElementById(playbackFretId);
    const scroller = cell?.closest<HTMLElement>('.fretboard-scroll');
    if (!cell || !scroller) return;
    const { left, right } = cell.getBoundingClientRect();
    const viewport = scroller.getBoundingClientRect();
    const stickyEdge = scroller.querySelector('thead th')?.getBoundingClientRect().right ?? viewport.left;
    if (left < stickyEdge) scroller.scrollLeft -= stickyEdge - left;
    else if (right > viewport.right) scroller.scrollLeft += right - viewport.right;
  }, [playbackFretId]);

  function resetScalePosition() {
    if (playingSequence) stop();
    setRangeStart(null);
  }

  function changeRange(value: number) {
    resetScalePosition();
    if (selected.fret > value) setPicked(false);
    setLastFret(value);
    setSelected((current) => ({ ...current, fret: Math.min(current.fret, value) }));
    setFocused((current) => ({ ...current, fret: Math.min(current.fret, value) }));
  }

  function startScale(position?: Position, seek = false) {
    let notes = pitches;
    let index = -1;
    if (position) {
      const midi = openNotes[STRING_COUNT - position.string] + position.fret;
      const span = ranges.find(({ start, end }) => position.fret >= start && position.fret <= end);
      if (tonesByPitch.has(pitchClass(midi)) && (positionFilter === 'all' || span)) {
        if (span) {
          setRangeStart(span.start);
          notes = scalePitches(openNotes, tones.map(({ pitch }) => pitch), [span]);
        }
        index = notes.indexOf(midi);
      } else if (seek) return;
    }
    if (validTempo) void playSequence(scaleRoute(notes, root, positionFilter !== 'all', index, loop).map(noteFrequency), bpm, loop);
  }

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, position: Position) {
    const step = ARROW_STEPS[event.key];
    if (!step || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const next = {
      string: Math.max(1, Math.min(STRING_COUNT, position.string + step[0])),
      fret: Math.max(0, Math.min(lastFret, position.fret + step[1])),
    };
    document.getElementById(fretId(next))?.focus();
  }

  return (
    <>
      <SiteHeader tool="fretboard" />
      <main className="site-width">
        <div className="intro">
          <h1>Fretboard<span>.</span></h1>
          <p>Explore individual notes, chords, and scales on the same neck.</p>
        </div>

        <section className="panel fretboard-controls" aria-label="Fretboard settings">
          <div className="field">
            <label htmlFor="fretboard-tuning">Tuning</label>
            <select id="fretboard-tuning" value={settings.tuning} onChange={(event) => { resetScalePosition(); setSettings({ ...settings, tuning: event.target.value as Tuning }); }}>
              {Object.entries(TUNINGS).map(([value, tuning]) => <option key={value} value={value}>{tuning.label}</option>)}
              <option value="custom">Custom</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="fret-range">Fret range</label>
            <select id="fret-range" value={lastFret} onChange={(event) => changeRange(Number(event.target.value))}>
              <option value={12}>12 frets</option>
              <option value={24}>24 frets</option>
            </select>
          </div>
          {view === 'Notes' && <label className="match-toggle"><input type="checkbox" checked={showMatches} onChange={(event) => setShowMatches(event.target.checked)} /> Highlight matching notes</label>}
          {settings.tuning === 'custom' && <a className="custom-tuning-link" href="/tuner">Edit custom tuning in the tuner</a>}
        </section>

        <section className="panel explorer" aria-label="Chord and scale explorer">
          <fieldset className="explorer-mode">
            <legend className="visually-hidden">Fretboard view</legend>
            <div className="segments">
              {VIEWS.map((option) => <label key={option}>
                <input type="radio" name="fretboard-view" checked={view === option} onChange={() => { if (playingSequence) stop(); setView(option); }} />
                <span>{option}</span>
              </label>)}
            </div>
          </fieldset>
          {exploring && <>
            <div className="explorer-fields">
              <label className="field" htmlFor="explorer-root">Root
                <select id="explorer-root" value={root} onChange={(event) => { resetScalePosition(); setRoot(Number(event.target.value)); }}>
                  {ROOTS.map((name, pitch) => <option value={pitch} key={name}>{name}</option>)}
                </select>
              </label>
              <label className="field" htmlFor="explorer-pattern">{isChord ? 'Chord' : 'Scale'}
                <select id="explorer-pattern" value={isChord ? chord : scale} onChange={(event) => { if (playingSequence) stop(); (isChord ? setChord : setScale)(Number(event.target.value)); }}>
                  {patterns.map(([name], index) => <option value={index} key={name}>{name}</option>)}
                </select>
              </label>
              <label className="field explorer-position" htmlFor="explorer-position">CAGED position
                <select id="explorer-position" value={positionFilter} disabled={!canUseCaged} onChange={(event) => { resetScalePosition(); setShape(event.target.value as Shape | 'all'); }}>
                  <option value="all">All positions</option>
                  {Object.keys(CAGED).map((name) => <option value={name} key={name}>{name} shape</option>)}
                </select>
              </label>
            </div>
            {!canUseCaged && <p className="explorer-hint">CAGED positions use standard string intervals.</p>}
            <ul className="tone-list" aria-label={`${ROOTS[root]} ${patternName} notes`}>
              {tones.map((tone) => <li key={tone.pitch} data-root={tone.pitch === root || undefined}>
                {tone.name} <small>{tone.degree}</small>
              </li>)}
            </ul>
            {isScale && <div className="scale-playback">
              {activeRange && <div className="field">
                <label htmlFor="scale-frets">Playback span</label>
                <select id="scale-frets" value={activeRange.start} onChange={(event) => { if (playingSequence) stop(); setRangeStart(Number(event.target.value)); }}>
                  {ranges.map(({ start, end }) => <option key={start} value={start}>{start}–{end}</option>)}
                </select>
              </div>}
              <div className="field">
                <label htmlFor="scale-bpm">BPM</label>
                <input id="scale-bpm" type="number" min={30} max={300} step={1} value={tempo} disabled={playingSequence}
                  aria-invalid={!validTempo} aria-describedby="scale-playback-hint" onChange={(event) => setTempo(event.target.value)} />
              </div>
              <button type="button" className="scale-play-button" disabled={!playingSequence && (!validTempo || !pitches.length)}
                onClick={() => playingSequence ? stop() : startScale(picked ? selected : undefined)}>
                {playingSequence ? 'Stop scale' : 'Play scale'}
              </button>
              <label className="match-toggle"><input type="checkbox" checked={loop} disabled={playingSequence} onChange={(event) => setLoop(event.target.checked)} /> Loop</label>
              <p id="scale-playback-hint" className="explorer-hint">{validTempo ? 'Starts on the lowest root or the fret you select. One note per beat.' : 'Enter a tempo from 30 to 300 BPM.'}</p>
            </div>}
          </>}
        </section>

        <section className="fretboard-display" aria-labelledby="selected-heading">
          <div className="fretboard-readout">
            <div>
              <h2 id="selected-heading">Selected note</h2>
              <div className="fretboard-selection" role="status">
                <strong>{selectedLabel}</strong>
                <span>String {selected.string} · {selected.fret === 0 ? 'Open' : `Fret ${selected.fret}`}</span>
                <span>{frequency.toFixed(2)} Hz</span>
              </div>
            </div>
            <button className="fretboard-play" type="button" disabled={playingFrequency === frequency} onClick={() => void playTone(frequency)}>
              <span aria-hidden="true">♪</span> {playingFrequency === frequency ? `Playing ${selectedLabel}` : `Play ${selectedLabel}`}
            </button>
            {toneError && <p className="fretboard-feedback" role="status">{toneError}</p>}
            {exploring ? <p className="match-legend">{ROOTS[root]} {patternName} · {positionFilter === 'all' ? 'All positions' : `${positionFilter} shape`} · Outlined notes are roots.</p>
              : showMatches && <p className="match-legend">Highlighted positions play {selectedName} in any octave.</p>}
          </div>

          <p id="fretboard-keys" className="visually-hidden">Use the arrow keys to move between positions. Press Enter or Space to select a note.</p>
          <div className="fretboard-scroll">
            <table className="fretboard-neck" aria-label="Six-string guitar fretboard" aria-describedby="fretboard-keys">
              <thead><tr>
                <th scope="col">String</th>
                {frets.map((fret) => <th scope="col" key={fret} className={fret === 0 ? 'fret-nut' : ''}>
                  {fret === 0 ? 'Open' : fret}
                  <span className="fret-inlay" aria-hidden="true">{fret > 0 && fret % 12 === 0 ? '••' : MARKED_FRETS.has(fret) ? '•' : ''}</span>
                </th>)}
              </tr></thead>
              <tbody>
                {[...openNotes].reverse().map((openNote, index) => {
                  const string = index + 1;
                  return <tr key={string}>
                    <th scope="row"><small>{string}</small> {noteLabel(openNote)}</th>
                    {frets.map((fret) => {
                      const position = { string, fret };
                      const midi = openNote + fret;
                      const tone = tonesByPitch.get(pitchClass(midi));
                      const name = tone?.name ?? noteParts(midi).name;
                      const active = string === highlighted.string && fret === highlighted.fret;
                      const inPosition = positionFilter === 'all' || inCagedPosition(fret, root, positionFilter, openNotes);
                      const match = exploring ? Boolean(tone && inPosition)
                        : showMatches && name === selectedName;
                      const isRoot = match && tone?.pitch === root;
                      return <td key={fret} className={fret === 0 ? 'fret-nut' : ''}>
                        <button id={fretId(position)} type="button" data-match={match || undefined} data-root={isRoot || undefined}
                          aria-label={`String ${string}, ${fret === 0 ? 'open' : `fret ${fret}`}, ${tone ? spelledNote(midi, tone) : noteLabel(midi)}${match && tone ? `, ${isRoot ? 'root' : `degree ${tone.degree}`}` : ''}`}
                          aria-pressed={active} tabIndex={string === focused.string && fret === focused.fret ? 0 : -1}
                          onFocus={() => setFocused(position)} onKeyDown={(event) => moveFocus(event, position)}
                          onClick={() => {
                            setFocused(position);
                            setSelected(position);
                            setPicked(true);
                            if (playingSequence) startScale(position, true);
                          }}>
                          <span>{name}</span>
                        </button>
                      </td>;
                    })}
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        </section>
        <footer><span>Uses A4 = 440Hz as reference</span><nav aria-label="Legal"><a href="/tos">Terms of Service</a><a href="/privacy-policy">Privacy Policy</a></nav></footer>
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Fretboard /></StrictMode>);
