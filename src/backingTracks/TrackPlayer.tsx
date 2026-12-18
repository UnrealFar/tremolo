import { useEffect, useRef, useState } from 'react';

const SPEEDS = [0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
const MIN_LOOP = 0.1;
type LocalTrack = { name: string; url: string };
type AudioWithPitch = HTMLAudioElement & { webkitPreservesPitch?: boolean };

function displayTime(seconds: number) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function enforceLoop(element: HTMLAudioElement, start: number, end: number) {
  if (!element.paused && !element.seeking && (element.currentTime >= end || element.currentTime < start)) {
    element.currentTime = start;
  }
}

export function TrackPlayer() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [track, setTrack] = useState<LocalTrack | null>(null);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [pitchSupported, setPitchSupported] = useState(true);
  const [startInput, setStartInput] = useState('0');
  const [endInput, setEndInput] = useState('');
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [error, setError] = useState('');
  const loopStart = Number(startInput);
  const loopEnd = Number(endInput);
  const loopValid = startInput !== '' && endInput !== '' && loopStart >= 0 && loopEnd <= duration && loopEnd - loopStart >= MIN_LOOP - 0.000001;
  const looping = loopEnabled && loopValid;

  useEffect(() => {
    const element = audio.current;
    return () => {
      element?.pause();
      if (track) URL.revokeObjectURL(track.url);
    };
  }, [track]);

  useEffect(() => {
    if (!track || !playing) return;
    const element = audio.current;
    if (!element) return;
    let frame = 0;
    let lastShown = -1;
    function update() {
      if (!element || element.paused) return;
      if (looping) enforceLoop(element, loopStart, loopEnd);
      const tenth = Math.floor(element.currentTime * 10);
      if (tenth !== lastShown) {
        lastShown = tenth;
        setPosition(element.currentTime);
      }
      frame = requestAnimationFrame(update);
    }
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [track, playing, looping, loopStart, loopEnd]);

  function chooseFile(file: File) {
    if (!/\.(mp3|wav)$/i.test(file.name) || file.size === 0) {
      setError('Choose a non-empty MP3 or WAV file.');
      return;
    }
    audio.current?.pause();
    setError('');
    setDuration(0);
    setPosition(0);
    setPlaying(false);
    setLoopEnabled(false);
    setStartInput('0');
    setEndInput('');
    setTrack({ name: file.name, url: URL.createObjectURL(file) });
  }

  function setRate(element: AudioWithPitch, value: number) {
    if ('preservesPitch' in HTMLMediaElement.prototype) element.preservesPitch = true;
    else if ('webkitPreservesPitch' in element) element.webkitPreservesPitch = true;
    else value = 1;
    element.defaultPlaybackRate = value;
    element.playbackRate = value;
  }

  function loadMetadata(element: AudioWithPitch) {
    if (!Number.isFinite(element.duration) || element.duration <= 0) {
      setError('Could not read the length of this file.');
      return;
    }
    setDuration(element.duration);
    setEndInput(String(Math.floor(element.duration * 100) / 100));
    setPitchSupported('preservesPitch' in HTMLMediaElement.prototype || 'webkitPreservesPitch' in element);
    setRate(element, speed);
  }

  function seek(seconds: number) {
    const element = audio.current;
    if (!element || !duration) return;
    const target = Math.min(duration, Math.max(0, seconds));
    element.currentTime = target;
    setPosition(target);
  }

  async function play() {
    const element = audio.current;
    if (!element || !duration) return;
    if (looping && (element.currentTime < loopStart || element.currentTime >= loopEnd)) seek(loopStart);
    try {
      setError('');
      await element.play();
    } catch {
      if (audio.current === element) setError('Could not play this file. Try another MP3 or WAV.');
    }
  }

  return (
    <section className="panel track-player" aria-label="Backing track player">
      <div className="field track-file">
        <label htmlFor="track-file">Load MP3 or WAV</label>
        <input id="track-file" type="file" accept=".mp3,.wav,audio/mpeg,audio/wav,audio/x-wav" onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) chooseFile(file);
          event.target.value = '';
        }} />
        <p>Your file stays on this device.</p>
      </div>
      {track && <>
        <h2 className="track-name">{track.name}</h2>
        <audio key={track.url} ref={audio} src={track.url} preload="metadata"
          onLoadedMetadata={(event) => loadMetadata(event.currentTarget)}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
          onTimeUpdate={(event) => { if (looping) enforceLoop(event.currentTarget, loopStart, loopEnd); }}
          onSeeked={(event) => setPosition(event.currentTarget.currentTime)}
          onEnded={() => { setPlaying(false); if (looping) void play(); else setPosition(duration); }}
          onError={() => { setPlaying(false); setDuration(0); setError('This audio file could not be decoded. Try another MP3 or WAV.'); }} />
        {!!duration && <>
          <div className="track-transport">
            <button className="listen-button" type="button" onClick={() => playing ? audio.current?.pause() : void play()}>{playing ? 'Pause' : 'Play track'}</button>
            <div className="track-seek">
              <label className="visually-hidden" htmlFor="track-position">Playback position</label>
              <input id="track-position" type="range" min={0} max={duration} step="any" value={position} onChange={(event) => seek(Number(event.target.value))} />
              <span>{displayTime(position)} / {displayTime(duration)}</span>
            </div>
            <div className="field">
              <label htmlFor="track-speed">Speed</label>
              <select id="track-speed" value={pitchSupported ? speed : 1} disabled={!pitchSupported} onChange={(event) => {
                const value = Number(event.target.value);
                setSpeed(value);
                if (audio.current) setRate(audio.current, value);
              }}>
                {SPEEDS.map((value) => <option key={value} value={value}>{value}×</option>)}
              </select>
            </div>
          </div>
          {!pitchSupported && <p className="track-hint">This browser does not support changing speed while preserving pitch.</p>}
          <fieldset className="track-loop">
            <legend>Loop section</legend>
            <div className="field">
              <label htmlFor="loop-start">Start (seconds)</label>
              <input id="loop-start" type="number" min={0} max={duration} step="any" value={startInput} onChange={(event) => setStartInput(event.target.value)} />
              <button type="button" onClick={() => setStartInput(String(Math.floor((audio.current?.currentTime ?? 0) * 100) / 100))}>Set start here</button>
            </div>
            <div className="field">
              <label htmlFor="loop-end">End (seconds)</label>
              <input id="loop-end" type="number" min={0} max={duration} step="any" value={endInput} onChange={(event) => setEndInput(event.target.value)} />
              <button type="button" onClick={() => setEndInput(String(Math.floor((audio.current?.currentTime ?? 0) * 100) / 100))}>Set end here</button>
            </div>
            <label className="track-loop-toggle"><input type="checkbox" checked={loopEnabled} onChange={(event) => setLoopEnabled(event.target.checked)} /> Loop this section</label>
            {!loopValid && <p className="track-hint" role="status">Choose start and end points within the track, at least 0.1 seconds apart.</p>}
          </fieldset>
        </>}
      </>}
      {error && <p className="input-error" role="alert">{error}</p>}
    </section>
  );
}
