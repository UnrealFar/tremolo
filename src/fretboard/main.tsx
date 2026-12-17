import { StrictMode, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { SiteHeader } from '../SiteHeader';
import { noteFrequency, noteLabel, noteParts, TUNINGS } from '../tuner/music';
import type { Tuning } from '../tuner/music';
import { useTuningSettings } from '../tuningSettings';
import '../style.css';
import './fretboard.css';

type Position = { string: number; fret: number };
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
  const [selected, setSelected] = useState<Position>({ string: STRING_COUNT, fret: 0 });
  const [focused, setFocused] = useState(selected);
  const openNotes = settings.tuning === 'custom' ? settings.custom : TUNINGS[settings.tuning].notes;
  const selectedNote = openNotes[STRING_COUNT - selected.string] + selected.fret;
  const selectedName = noteParts(selectedNote).name;
  const frets = Array.from({ length: lastFret + 1 }, (_, fret) => fret);

  function changeRange(value: number) {
    setLastFret(value);
    setSelected((current) => ({ ...current, fret: Math.min(current.fret, value) }));
    setFocused((current) => ({ ...current, fret: Math.min(current.fret, value) }));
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
          <p>Pick a string and fret to see its note and find it across the neck.</p>
        </div>

        <section className="panel fretboard-controls" aria-label="Fretboard settings">
          <div className="field">
            <label htmlFor="fretboard-tuning">Tuning</label>
            <select id="fretboard-tuning" value={settings.tuning} onChange={(event) => setSettings({ ...settings, tuning: event.target.value as Tuning })}>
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
          <label className="match-toggle"><input type="checkbox" checked={showMatches} onChange={(event) => setShowMatches(event.target.checked)} /> Highlight matching notes</label>
          {settings.tuning === 'custom' && <a className="custom-tuning-link" href="/">Edit custom tuning in the tuner</a>}
        </section>

        <section className="fretboard-display" aria-labelledby="selected-heading">
          <div className="fretboard-readout">
            <div>
              <h2 id="selected-heading">Selected note</h2>
              <div className="fretboard-selection" role="status">
                <strong>{noteLabel(selectedNote)}</strong>
                <span>String {selected.string} · {selected.fret === 0 ? 'Open' : `Fret ${selected.fret}`}</span>
                <span>{noteFrequency(selectedNote).toFixed(2)} Hz</span>
              </div>
            </div>
            {showMatches && <p className="match-legend">Highlighted positions play {selectedName} in any octave.</p>}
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
                      const name = noteParts(midi).name;
                      const active = string === selected.string && fret === selected.fret;
                      const match = showMatches && name === selectedName;
                      return <td key={fret} className={fret === 0 ? 'fret-nut' : ''}>
                        <button id={fretId(position)} type="button" data-match={match || undefined}
                          aria-label={`String ${string}, ${fret === 0 ? 'open' : `fret ${fret}`}, ${noteLabel(midi)}`}
                          aria-pressed={active} tabIndex={string === focused.string && fret === focused.fret ? 0 : -1}
                          onFocus={() => setFocused(position)} onKeyDown={(event) => moveFocus(event, position)}
                          onClick={() => { setFocused(position); setSelected(position); }}>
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
