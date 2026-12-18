import { useEffect, useRef, useState } from 'react';
import { createPluckedWave, schedulePluck } from '../pluckedTone';
import { chordDefinition, chordFrets, chordNotes, midi, tabPlucks, techniqueLegend, transpose } from './tabScore';
import type { Block, Score } from './tabScore';

type Note = { pitch: number; moves?: { semitones: number; time: number }[]; duration?: number };
type Hit = { offset: number; notes: Note[]; block: string; duration: number };

function arrange(score: Score, steps: number, only?: number) {
  const hits: Hit[] = [];
  let offset = 0;
  const globalLegend = techniqueLegend(score.sections.flatMap(section => section.blocks));
  score.sections.forEach((section, si) => {
    if (only !== undefined && only !== si) return;
    const beat = 60 / section.bpm;
    const pattern = [...section.pattern].filter(symbol => symbol !== ' ' && symbol !== '-');
    const legend = techniqueLegend(section.blocks, globalLegend);
    section.blocks.forEach((block, bi) => {
      const id = si + ':' + bi;
      if (block.kind === 'tab') {
        const lines = block.text.split('\n').slice(0, 6);
        const strings = lines.map(line => line.slice(line.indexOf('|') + 1));
        const width = Math.max(1, ...strings.map(line => line.replace(/\|/g, '').length));
        const columnTime = beat * block.beats / width;
        const columns = new Map<number, Note[]>();
        strings.forEach((line, row) => {
          const plucks = tabPlucks(line.replace(/\|/g, ''), legend);
          for (const [index, pluck] of plucks.entries()) {
            const notes = columns.get(pluck.column) ?? [];
            const next = plucks[index + 1]?.column ?? width;
            let elapsed = 0;
            let previousPitch = 0;
            const moves = pluck.moves.map((semitones, step) => {
              const beats = (semitones < previousPitch ? block.down_move_beats : null) ?? block.move_beats;
              elapsed = beats == null ? Math.max(elapsed + 0.07, pluck.moveColumns[step] * columnTime) : elapsed + beats * beat;
              previousPitch = semitones;
              return { semitones, time: elapsed };
            });
            const sustain = block.sustain_beats == null ? Math.max(beat / 2, (next - pluck.column) * columnTime) : block.sustain_beats * beat;
            notes.push({ pitch: midi(score.tuning[5 - row]) + pluck.fret + score.capo, moves,
              duration: Math.max(0.08, Math.min(4, sustain), (moves.at(-1)?.time ?? 0) + 0.12) });
            columns.set(pluck.column, notes);
          }
        });
        const ordered = [...columns.entries()].sort(([a], [b]) => a - b);
        ordered.forEach(([column, notes]) => hits.push({ offset: offset + column * columnTime,
          duration: Math.min(beat, 0.65), block: id, notes }));
      } else if (block.kind === 'chord' || block.kind === 'lyric') {
        const notes = chordNotes(score, block.chord, steps);
        const strikes = pattern.length ? pattern : ['D'];
        const subdivision = beat / strikes.length;
        for (let step = 0; step < block.beats * strikes.length; step++) {
          const symbol = strikes[step % strikes.length];
          const sounding = symbol === 'x' ? [] : /[1-6]/.test(symbol) ? [notes[6 - Number(symbol)]]
            : symbol === 'U' ? [...notes].reverse() : notes;
          hits.push({ offset: offset + step * subdivision, duration: Math.max(0.04, Math.min(0.9, subdivision * 1.8)),
            block: id, notes: sounding.filter((note): note is number => typeof note === 'number').map(pitch => ({ pitch })) });
        }
      } else return;
      offset += beat * block.beats;
    });
  });
  return { hits, duration: offset };
}

export function ScoreView({ score }: { score: Score }) {
  const [steps, setSteps] = useState(0);
  const [active, setActive] = useState('');
  const [playing, setPlaying] = useState(false);
  const [notice, setNotice] = useState('');
  const audio = useRef<AudioContext | null>(null);
  const clock = useRef(0);
  const reader = useRef<HTMLDivElement>(null);
  function dispose() {
    window.clearInterval(clock.current);
    const old = audio.current;
    audio.current = null;
    if (old) void old.close().catch(() => undefined);
  }
  function stop() { dispose(); setPlaying(false); setActive(''); }
  useEffect(() => {
    setPlaying(false);
    setActive('');
    return () => {
      window.clearInterval(clock.current);
      if (audio.current) void audio.current.close().catch(() => undefined);
      audio.current = null;
    };
  }, [score]);
  async function play(section?: number) {
    stop();
    setNotice('');
    const { hits, duration } = arrange(score, steps, section);
    if (!hits.some(hit => hit.notes.length)) { setNotice('No playable notes in this selection.'); return; }
    let context: AudioContext | undefined;
    try {
      context = new AudioContext();
      const ctx = context;
      audio.current = ctx;
      await ctx.resume();
      if (audio.current !== ctx) return;
      setPlaying(true);
      const wave = createPluckedWave(ctx);
      const start = ctx.currentTime + 0.06;
      let scheduled = 0;
      let shown = 0;
      let opened = '';
      let tail = duration;
      clock.current = window.setInterval(() => {
        const elapsed = ctx.currentTime - start;
        while (scheduled < hits.length && hits[scheduled].offset < elapsed + 0.1) {
          const hit = hits[scheduled++];
          hit.notes.forEach((note, index) => {
            const delay = index * 0.018;
            const at = start + hit.offset + delay;
            const hold = note.duration ?? hit.duration;
            tail = Math.max(tail, hit.offset + delay + hold);
            const oscillator = schedulePluck(ctx, wave, 440 * 2 ** ((note.pitch - 69) / 12), at, hold,
              0.75 / Math.sqrt(hit.notes.length));
            oscillator.detune.setValueAtTime(0, at);
            for (const move of note.moves ?? []) oscillator.detune.linearRampToValueAtTime(move.semitones * 100, at + move.time);
          });
        }
        while (shown < hits.length && hits[shown].offset <= elapsed) {
          const block = hits[shown++].block;
          const section = block.split(':', 1)[0];
          if (section !== opened) {
            const panel = reader.current?.querySelector<HTMLDetailsElement>(`[data-score-section="${section}"]`);
            if (panel) panel.open = true;
            opened = section;
          }
          setActive(block);
        }
        if (elapsed >= tail + 0.08) stop();
      }, 25);
    } catch {
      if (context && audio.current !== context) return;
      stop();
      setNotice('Could not start playback.');
    }
  }

  function readBlock(block: Block) {
    if (block.kind === 'tab') return <pre className="tab-text">{block.text}</pre>;
    if (!block.chord) return <div className="score-text">{block.text}</div>;
    return <div><strong>{transpose(block.chord, steps)}</strong>
      {block.text && <div className="score-text">{block.text}</div>}</div>;
  }

  const chordLabels = [...new Set([
    ...Object.keys(score.voicings),
    ...score.sections.flatMap(section => section.blocks.map(block => block.chord).filter(Boolean)),
  ])];
  const definitionNotes = new Map<string, string[]>();
  for (const section of score.sections) {
    for (const block of section.blocks) {
      if (block.kind !== 'instruction') continue;
      const definition = chordDefinition(block.text);
      if (definition?.note) {
        definitionNotes.set(definition.label, [...new Set([...(definitionNotes.get(definition.label) ?? []), definition.note])]);
      }
    }
  }
  function sectionLines(blocks: Block[]) {
    const lines: { block: Block; index: number }[][] = [];
    for (const [index, block] of blocks.entries()) {
      if (block.kind === 'pattern') continue;
      const definition = block.kind === 'instruction' ? chordDefinition(block.text) : undefined;
      if (definition && Object.hasOwn(score.voicings, definition.label)) continue;
      const last = lines.at(-1);
      if (block.chord && last?.[0].block.chord) last.push({ block, index });
      else lines.push([{ block, index }]);
    }
    return lines;
  }

  return <div className="score-view community-stack">
    <div className="community-actions">
      <span>{score.tuning.join(' · ')} · {score.capo ? 'Capo ' + score.capo : 'No capo'}{score.key && ' · Key ' + transpose(score.key, steps)}</span>
      <label>Transpose <select value={steps} onChange={event => { stop(); setSteps(Number(event.target.value)); }}>
        {Array.from({ length: 25 }, (_, i) => i - 12).map(value => <option key={value} value={value}>{value > 0 ? '+' : ''}{value}</option>)}
      </select></label>
      <button type="button" onClick={() => playing ? stop() : void play()}>{playing ? 'Stop' : 'Play arrangement'}</button>
    </div>
    {steps !== 0 && <p>Fingered tabs and custom voicings are displayed and played in their original pitches.</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="score-reader-layout">
      <div className="community-stack score-reader-main" ref={reader}>
        {score.sections.map((section, si) => <details className="score-section" key={si} data-score-section={si} open={si === 0 || undefined}>
          <summary>{section.name} · {section.bpm} BPM</summary>
          <button type="button" onClick={() => void play(si)}>Play section</button>
          {sectionLines(section.blocks).map(line => <div className={line[0].block.chord ? 'score-chord-line' : undefined} key={line[0].index}>
            {line.map(({ block, index }) => <div key={index} className={'score-block' + (active === si + ':' + index ? ' score-active' : '')}>
              {readBlock(block)}
            </div>)}
          </div>)}
        </details>)}
      </div>
      <aside className="community-stack score-reader-reference" aria-label="Arrangement reference">
        {score.sections.some(section => section.pattern !== 'D' || section.blocks.some(block => block.kind === 'pattern')) &&
          <details open className="score-section"><summary>Section patterns</summary>
            {score.sections.map((section, si) => {
              const markings = section.blocks.filter(block => block.kind === 'pattern');
              if (!markings.length && section.pattern === 'D') return null;
              return <div className="score-block" key={si}><strong>{section.name}</strong>
                {section.pattern !== 'D' && <div>{section.pattern}</div>}
                {markings.map((block, i) => <div className="score-text" key={i}>{block.text}</div>)}
              </div>;
            })}
          </details>}
        {chordLabels.length > 0 && <details open className="score-section"><summary>Chord voicings</summary>
          <dl>{chordLabels.map(label => {
            const custom = Object.hasOwn(score.voicings, label);
            const name = transpose(label, steps);
            const frets = chordFrets(score, custom ? label : name);
            return <div className="score-voicing" key={label}><dt>{name}</dt>
              <dd>{frets ? frets.map(fret => fret ?? 'x').join('-') : 'No guitar shape available'}
                {custom && steps !== 0 && <small> · original {label}</small>}
                {definitionNotes.get(label)?.map(note => <div key={note}><small className="score-text">{note}</small></div>)}
              </dd></div>;
          })}</dl>
        </details>}
      </aside>
    </div>
  </div>;
}
