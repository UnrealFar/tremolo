import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useToolAccess } from '../auth/useToolAccess';
import { startBeatClock } from '../beatClock';
import { clickBeat } from '../metronome/click';
import { SiteHeader } from '../SiteHeader';
import { timingDifference, timingLabel } from './feedback';

import '../style.css';
import '../metronome/metronome.css';

type Run = { context: AudioContext; stream?: MediaStream; cancel?: () => void; detector?: AudioWorkletNode };

function release(run: Run) {
  run.cancel?.();
  run.detector?.port.close();
  run.stream?.getTracks().forEach((track) => track.stop());
  void run.context.close().catch(() => undefined);
}

function TimingPractice() {
  const [tempo, setTempo] = useState('100');
  const [offset, setOffset] = useState('0');
  const [status, setStatus] = useState<'idle' | 'opening' | 'running'>('idle');
  const [reading, setReading] = useState<number | null>(null);
  const [error, setError] = useState('');
  const run = useRef<Run | null>(null);
  const bpm = Number(tempo);
  const correction = Number(offset);
  const valid = Number.isInteger(bpm) && bpm >= 30 && bpm <= 300 && Math.abs(correction) <= 250;
  useEffect(() => () => {
    if (run.current) release(run.current);
    run.current = null;
  }, []);

  function stop() {
    const active = run.current;
    run.current = null;
    if (active) release(active);
    setStatus('idle');
  }

  async function start() {
    if (!valid || run.current) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.AudioWorkletNode) {
      setError('Microphone timing needs a supported browser on HTTPS or localhost.');
      return;
    }
    let active: Run | undefined;
    try {
      const context = new AudioContext();
      active = { context };
      run.current = active;
      setStatus('opening');
      setError('');
      setReading(null);
      const resumed = context.resume();
      void resumed.catch(() => undefined);
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      if (run.current !== active) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      active.stream = stream;
      await resumed;
      await context.audioWorklet.addModule('/timing-pick.worklet.js');
      if (run.current !== active) return;
      const detector = new AudioWorkletNode(context, 'pick-detector', { outputChannelCount: [1] });
      active.detector = detector;
      const input = context.createMediaStreamSource(stream);
      const silent = context.createGain();
      silent.gain.value = 0;
      input.connect(detector).connect(silent).connect(context.destination);
      const interval = 60 / bpm;
      const startTime = context.currentTime + 0.22;
      detector.port.onmessage = ({ data }: MessageEvent<number>) => {
        if (run.current !== active || data < startTime - interval / 2) return;
        const difference = timingDifference(data, startTime, interval, correction);
        if (difference !== null) setReading(difference);
      };
      active.cancel = startBeatClock(context, startTime, interval, (index, time) => clickBeat(context, time, index % 4 === 0 ? 'downbeat' : 'pulse'));
      stream.getAudioTracks()[0]?.addEventListener('ended', () => {
        if (run.current !== active) return;
        stop();
        setError('The microphone disconnected. Reconnect it and try again.');
      });
      setStatus('running');
    } catch (cause) {
      if (active && run.current !== active) return;
      stop();
      setError(cause instanceof DOMException && cause.name === 'NotAllowedError'
        ? 'Allow microphone access in your browser, then try again.' : 'Could not start microphone timing.');
    }
  }

  return <section className="panel metronome" aria-label="Timing practice">
    <div className="metronome-settings">
      <div className="field"><label htmlFor="timing-bpm">BPM</label><input id="timing-bpm" type="number" min="30" max="300" value={tempo} disabled={status !== 'idle'} onChange={(event) => setTempo(event.target.value)} /></div>
      <div className="field"><label htmlFor="timing-offset">Latency correction (ms)</label><input id="timing-offset" type="number" min="-250" max="250" value={offset} disabled={status !== 'idle'} onChange={(event) => setOffset(event.target.value)} /></div>
    </div>
    <div className="beat-display" aria-label="Last pick">
      <strong>{reading === null ? 'Waiting for a pick' : timingLabel(reading)}</strong>
      {reading !== null && <output>{reading > 0 ? '+' : ''}{reading} ms</output>}
    </div>
    <button className="listen-button" type="button" disabled={status === 'idle' && !valid} onClick={() => status === 'idle' ? void start() : stop()}>{status === 'idle' ? 'Start timing' : status === 'opening' ? 'Cancel' : 'Stop timing'}</button>
    <p className="metronome-hint">Use headphones so the microphone hears your guitar instead of the click. If readings are consistently late or early, use latency correction to subtract that offset.</p>
    {error && <p className="input-error" role="alert">{error}</p>}
  </section>;
}

function TimingPage() {
  const { access, retry } = useToolAccess();
  return <>
    <SiteHeader tool="timing" />
    <main className="site-width">
      <div className="intro"><h1>Timing feedback<span>.</span></h1><p>Pick along with a 4/4 click. Your microphone audio stays in this browser.</p></div>
      {access === 'allowed' ? <TimingPractice /> : <section className="panel metronome" aria-label="Timing access">
        {access === 'checking' && <p role="status">Checking sign-in…</p>}
        {access === 'guest' && <p>Use <strong>Sign in</strong> in the header. Timing feedback is free with an account.</p>}
        {access === 'unavailable' && <><p role="status">Could not check your account.</p><button type="button" onClick={retry}>Try again</button></>}
      </section>}
    </main>
  </>;
}

createRoot(document.getElementById('root')!).render(<TimingPage />);
