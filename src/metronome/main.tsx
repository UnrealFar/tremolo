import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { startBeatClock } from '../beatClock';
import { SiteHeader } from '../SiteHeader';
import { clickInterval, clickKind } from './meter';
import '../style.css';
import './metronome.css';

type Playback = { context: AudioContext; cancel?: () => void; frame?: number };

function release(playback: Playback) {
  playback.cancel?.();
  if (playback.frame !== undefined) cancelAnimationFrame(playback.frame);
  void playback.context.close().catch(() => undefined);
}

const CLICKS = { downbeat: [1540, 0.32], pulse: [1000, 0.20], subdivision: [760, 0.09] } as const;

function clickBeat(context: AudioContext, time: number, kind: keyof typeof CLICKS) {
  const [frequency, volume] = CLICKS[kind];
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = 'triangle';
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(volume, time + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(time);
  oscillator.stop(time + 0.06);
}

function Metronome() {
  const [tempo, setTempo] = useState('100');
  const [numerator, setNumerator] = useState(4);
  const [denominator, setDenominator] = useState(4);
  const [running, setRunning] = useState(false);
  const [beat, setBeat] = useState<number | null>(null);
  const [error, setError] = useState('');
  const active = useRef<Playback | null>(null);
  const bpm = Number(tempo);
  const validTempo = Number.isInteger(bpm) && bpm >= 30 && bpm <= 300;

  useEffect(() => () => {
    if (active.current) release(active.current);
    active.current = null;
  }, []);

  function stop() {
    const playback = active.current;
    active.current = null;
    if (playback) release(playback);
    setRunning(false);
    setBeat(null);
  }

  async function start() {
    if (!validTempo || active.current) return;
    if (!window.AudioContext) {
      setError('This browser does not support audio playback.');
      return;
    }
    let playback: Playback | undefined;
    setError('');
    try {
      const context = new AudioContext();
      playback = { context };
      active.current = playback;
      setRunning(true);
      await context.resume();
      const session = playback;
      if (active.current !== session) return;
      const startTime = context.currentTime + 0.04;
      const interval = clickInterval(bpm, denominator);
      session.cancel = startBeatClock(context, startTime, interval, (index, time) => clickBeat(context, time, clickKind(index % numerator, denominator, numerator)));
      let shown = -1;
      function display() {
        if (active.current !== session) return;
        const index = Math.floor((context.currentTime - startTime) / interval);
        if (index >= 0 && index !== shown) {
          shown = index;
          setBeat(index % numerator);
        }
        session.frame = requestAnimationFrame(display);
      }
      session.frame = requestAnimationFrame(display);
    } catch {
      if (playback && active.current !== playback) return;
      stop();
      setError('Could not start audio. Try again.');
    }
  }

  return (
    <>
      <SiteHeader tool="metronome" />
      <main className="site-width">
        <div className="intro"><h1>Metronome<span>.</span></h1><p>Set your tempo and time signature. The first beat of each bar is accented.</p></div>
        <section className="panel metronome" aria-label="Metronome controls">
          <div className="metronome-settings">
            <div className="field">
              <label htmlFor="metronome-bpm">BPM (quarter notes)</label>
              <input id="metronome-bpm" type="number" inputMode="numeric" min={30} max={300} value={tempo}
                disabled={running} aria-invalid={!validTempo} onChange={(event) => setTempo(event.target.value)} />
            </div>
            <fieldset className="meter-settings" disabled={running}>
              <legend>Time signature</legend>
              <select aria-label="Beats per bar" value={numerator} onChange={(event) => setNumerator(Number(event.target.value))}>
                {Array.from({ length: 12 }, (_, index) => <option key={index + 1}>{index + 1}</option>)}
              </select>
              <span aria-hidden="true">/</span>
              <select aria-label="Beat note value" value={denominator} onChange={(event) => setDenominator(Number(event.target.value))}>
                {[2, 4, 8, 16].map((value) => <option key={value}>{value}</option>)}
              </select>
            </fieldset>
          </div>
          <div className="beat-display" aria-hidden="true">
            {Array.from({ length: numerator }, (_, index) => <span key={index} data-current={beat === index} data-kind={clickKind(index, denominator, numerator)}>{index + 1}</span>)}
          </div>
          <button type="button" className="listen-button" disabled={!running && !validTempo} onClick={() => running ? stop() : void start()}>
            {running ? 'Stop metronome' : 'Start metronome'}
          </button>
          <p className="metronome-hint">{validTempo ? 'The first click is accented. Subdivisions are lighter, with triplet groups in compound meters such as 6/8.' : 'Enter a tempo from 30 to 300 BPM.'}</p>
          {error && <p className="input-error" role="alert">{error}</p>}
        </section>
        <footer><span>Tremolo</span><nav aria-label="Legal"><a href="/tos">Terms of Service</a><a href="/privacy-policy">Privacy Policy</a></nav></footer>
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Metronome /></StrictMode>);
