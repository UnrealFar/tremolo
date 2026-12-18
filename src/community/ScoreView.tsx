import { useEffect, useRef, useState } from 'react';
import { createPluckedWave, schedulePluck } from '../pluckedTone';
import { chordFrets, chordNotes, midi, tabPlucks, techniqueLegend, transpose } from './tabScore';
import type { Block, Score } from './tabScore';

type Note = { pitch: number; moves?: number[] };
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
        const columns = new Map<number, Note[]>();
        lines.forEach((line, row) => {
          const frets = line.slice(line.indexOf('|') + 1);
          for (const pluck of tabPlucks(frets, legend)) {
            const notes = columns.get(pluck.column) ?? [];
            notes.push({ pitch: midi(score.tuning[5 - row]) + pluck.fret + score.capo, moves: pluck.moves });
            columns.set(pluck.column, notes);
          }
        });
        const ordered = [...columns.entries()].sort(([a], [b]) => a - b);
        const width = Math.max(1, ordered.at(-1)?.[0] ?? 0) + 1;
        ordered.forEach(([column, notes]) => hits.push({ offset: offset + column / width * beat * block.beats,
          duration: Math.min(beat, 0.65), block: id, notes }));
      } else if (block.kind === 'chord' || block.kind === 'lyric') {
        const notes = chordNotes(score, block.chord, steps);
        const strikes = pattern.length ? pattern : ['D'];
        const subdivision = beat / strikes.length;
        for (let step = 0; step < block.beats * strikes.length; step++) {
          const symbol = strikes[step % strikes.length];
          const sounding = symbol === 'x' ? [] : /[1-6]/.test(symbol) ? [notes[6 - Number(symbol)]]
            : symbol === 'U' ? [...notes].reverse() : notes;
          hits.push({ offset: offset + step * subdivision, duration: Math.min(0.9, subdivision * 1.8),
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
      clock.current = window.setInterval(() => {
        const elapsed = ctx.currentTime - start;
        while (scheduled < hits.length && hits[scheduled].offset < elapsed + 0.1) {
          const hit = hits[scheduled++];
          hit.notes.forEach((note, index) => {
            const at = start + hit.offset + index * 0.013;
            const oscillator = schedulePluck(ctx, wave, 440 * 2 ** ((note.pitch - 69) / 12), at, hit.duration);
            note.moves?.forEach((move, step, moves) => {
              oscillator.detune.linearRampToValueAtTime(move * 100, at + hit.duration * (step + 1) / (moves.length + 1));
            });
          });
        }
        while (shown < hits.length && hits[shown].offset <= elapsed) setActive(hits[shown++].block);
        if (elapsed >= duration + 0.25) stop();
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
    const custom = Object.hasOwn(score.voicings, block.chord);
    const name = transpose(block.chord, steps);
    const frets = chordFrets(score, custom ? block.chord : name);
    return <div><strong>{name}</strong>{frets && <small> · {frets.map(fret => fret ?? 'x').join('-')}
      {custom && steps !== 0 ? ' (original ' + block.chord + ' voicing)' : ''}</small>}
      {block.text && <div className="score-text">{block.text}</div>}</div>;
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
    {score.sections.map((section, si) => <section className="score-section" key={si}>
      <div className="community-actions"><h3>{section.name}</h3><span>{section.bpm} BPM · {section.pattern || 'D'}</span>
        <button type="button" onClick={() => void play(si)}>Play section</button></div>
      {section.blocks.map((block, bi) => <div key={bi} className={'score-block' + (active === si + ':' + bi ? ' score-active' : '')}>{readBlock(block)}</div>)}
    </section>)}
  </div>;
}
