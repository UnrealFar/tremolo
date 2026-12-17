import { useEffect, useState } from 'react';
import { getReading, MAX_TARGET, MIN_TARGET, noteFrequency, noteLabel, noteParts, TUNINGS } from './music';
import type { Mode, Tuning } from './music';
import { useTunerAudio } from './useTunerAudio';
import { AccountMenu } from '../auth/AccountMenu';

const SETTINGS_KEY = 'tremolo.tuner.settings';
const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: 'auto', label: 'Auto', hint: 'Matches the nearest string in your tuning.' },
  { id: 'manual', label: 'Manual', hint: 'Choose a string to tune to its target note.' },
  { id: 'chromatic', label: 'Chromatic', hint: 'Matches the nearest note across all pitches.' },
];
const CUSTOM_NOTES = Array.from({ length: MAX_TARGET - MIN_TARGET + 1 }, (_, i) => i + MIN_TARGET);
const METER_TICKS = Array.from({ length: 21 }, (_, i) => i);

function readSettings(): { tuning: Tuning; custom: number[] } {
  const defaults = { tuning: 'standard' as const, custom: [...TUNINGS.standard.notes] };
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
    if (!saved) return defaults;
    const tuning = saved.tuning === 'custom' || Object.hasOwn(TUNINGS, saved.tuning) ? saved.tuning : defaults.tuning;
    const custom = saved.custom;
    return {
      tuning,
      custom: Array.isArray(custom) && custom.length === 6 && custom.every((note) => Number.isInteger(note) && note >= MIN_TARGET && note <= MAX_TARGET)
        ? custom : defaults.custom,
    };
  } catch {
    return defaults;
  }
}

export function Tuner() {
  const [settings, setSettings] = useState(readSettings);
  const [mode, setMode] = useState<Mode>('auto');
  const [selected, setSelected] = useState(0);
  const audio = useTunerAudio();
  const { tuning, custom } = settings;
  const notes = tuning === 'custom' ? custom : TUNINGS[tuning].notes;
  const reading = audio.frequency === null ? null : getReading(audio.frequency, mode, notes, selected);
  const detected = reading ? noteParts(reading.detected) : null;
  const stringIndex = reading?.stringIndex ?? (mode === 'manual' ? selected : undefined);
  const target = reading?.target ?? (mode === 'manual' ? notes[selected] : undefined);
  const inTune = reading !== null && Math.abs(reading.cents) <= 3;
  const cents = reading ? Math.round(reading.cents) : null;
  const centsText = cents === null ? '—' : `${cents > 0 ? '+' : cents < 0 ? '−' : ''}${Math.abs(cents)}`;
  const isListening = audio.status === 'listening';
  const isRequesting = audio.status === 'requesting';
  const noteStatus = audio.held ? 'Last note held' : inTune ? 'In tune' : reading && reading.cents < 0 ? 'Flat' : 'Sharp';
  const status = audio.playing ? 'Playing reference' : reading ? noteStatus
    : isListening ? 'Waiting for a note' : isRequesting ? 'Waiting for permission' : 'Input off';
  const modeHint = MODES.find((option) => option.id === mode)?.hint;
  const knownDevice = audio.devices.some((device) => device.deviceId === audio.deviceId);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Private browsing and storage policies can disable persistence.
    }
  }, [settings]);

  return (
    <>
      <header className="site-header">
        <div className="site-width header-content">
          <div className="brand"><span className="brand-mark" aria-hidden="true"><i/><i/><i/><i/><i/></span>Tremolo</div>
          {window.location.protocol !== 'file:' && <AccountMenu />}
        </div>
      </header>

      <main className="site-width">
        <div className="intro">
          <h1>Guitar tuner<span>.</span></h1>
          <p>Start listening, then play one string at a time.</p>
        </div>

        <div className="workspace">
          <section className="panel tuner-controls" aria-label="Tuner controls">
            <button className="listen-button" onClick={() => isListening || isRequesting ? audio.stop() : void audio.start()}>
              <span aria-hidden="true" className={isListening || isRequesting ? 'stop-icon' : 'mic-icon'} />
              {isListening ? 'Stop listening' : isRequesting ? 'Cancel' : 'Start listening'}
            </button>

            <div className="field">
              <label htmlFor="tuning">Tuning</label>
              <select id="tuning" value={tuning} onChange={(event) => setSettings({ ...settings, tuning: event.target.value as Tuning })}>
                {Object.entries(TUNINGS).map(([id, option]) => <option key={id} value={id}>{option.label}</option>)}
                <option value="custom">Custom</option>
              </select>
            </div>

            <fieldset className="mode-field">
              <legend>Mode</legend>
              <div className="segments" aria-describedby="mode-hint">
                {MODES.map((option) => <label key={option.id}><input type="radio" name="mode" value={option.id} checked={mode === option.id} onChange={() => setMode(option.id)} /><span>{option.label}</span></label>)}
              </div>
              <p id="mode-hint" className="visually-hidden">{modeHint}</p>
            </fieldset>
            {audio.error && <p className="input-error" role="alert">{audio.error}</p>}
          </section>

          <section className={`tuner-panel${inTune ? ' in-tune' : ''}${audio.held ? ' is-held' : ''}`} aria-label="Pitch display">
            <div className="display-top">
              <span>Pitch monitor</span>
              <span className={`signal${isListening ? ' signal-live' : ''}`} role={reading && !audio.held ? undefined : 'status'}><i aria-hidden="true" />{status}</span>
            </div>

            <div className="note-display" aria-label={reading ? `Detected note ${noteLabel(reading.detected)}` : 'No note detected'}>
              {detected ? <>{detected.name}<sub>{detected.octave}</sub></> : <span className="note-placeholder">—</span>}
            </div>

            <div className="meter" aria-hidden="true">
              <div className="ticks">
                {METER_TICKS.map((tick) => <i key={tick} className={tick === 10 ? 'zero-tick' : tick % 5 === 0 ? 'major-tick' : ''} />)}
                {reading && <span className="needle" style={{ left: `${50 + Math.max(-50, Math.min(50, reading.cents))}%` }} />}
              </div>
              <div className="meter-labels"><span>−50</span><span>−25</span><span>0</span><span>+25</span><span>+50</span></div>
            </div>

            <dl className="readouts">
              <div><dt>Frequency</dt><dd>{audio.frequency?.toFixed(2) ?? '—'} <small>Hz</small></dd></div>
              <div><dt>Offset</dt><dd className={reading ? 'offset' : ''}>{centsText} <small>cents</small></dd></div>
              <div><dt>Target</dt><dd>{target === undefined ? '—' : noteLabel(target)}</dd></div>
            </dl>
          </section>

          <section className="panel strings-panel" aria-labelledby="strings-heading">
            <div className="strings-heading">
              <div><h2 id="strings-heading">Guitar strings</h2><p>{mode === 'manual' ? 'Select a string to change your target.' : 'Select a string for manual tuning.'}</p></div>
              <button className="reference-button" disabled={audio.playing || (!reading && mode === 'chromatic')} onClick={() => void audio.playTone(noteFrequency(target ?? notes[selected]))}>
                <span aria-hidden="true">♪</span> {audio.playing ? 'Playing reference' : target === undefined && mode === 'chromatic' ? 'Play reference' : `Play ${noteLabel(target ?? notes[selected])}`}
              </button>
            </div>
            <div className="string-grid">
              {notes.map((note, i) => <div className="string-cell" key={i}>
                <button className="string-button" aria-label={`String ${6 - i}, ${noteLabel(note)}`} aria-pressed={stringIndex === i} onClick={() => { setSelected(i); setMode('manual'); }}>
                  <span className="string-number"><span className="string-prefix">String </span>{6 - i}</span>
                  <span className="string-note">{noteLabel(note)}</span>
                  <span className="string-hz">{noteFrequency(note).toFixed(2)} Hz</span>
                </button>
                {tuning === 'custom' && <select aria-label={`Target note for string ${6 - i}`} value={note} onChange={(event) => {
                  const next = [...custom];
                  next[i] = Number(event.target.value);
                  setSettings({ tuning, custom: next });
                }}>
                  {CUSTOM_NOTES.map((option) => <option key={option} value={option}>{noteLabel(option)}</option>)}
                </select>}
              </div>)}
            </div>
          </section>

          <details className="panel input-panel">
            <summary>Audio input <span>{audio.devices.find((device) => device.deviceId === audio.deviceId)?.label || (audio.deviceId ? 'Selected input' : 'Default input')}</span></summary>
            <div className="input-fields">
              <div className="field">
                <label htmlFor="audio-input">Input device</label>
                <select id="audio-input" value={audio.deviceId} onChange={(event) => audio.selectDevice(event.target.value)}>
                  <option value="">Default input</option>
                  {audio.deviceId && !knownDevice && <option value={audio.deviceId}>Unavailable input</option>}
                  {audio.devices.map((device, i) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Audio input ${i + 1}`}</option>)}
                </select>
              </div>

              {isListening && audio.channelCount > 1 && <div className="field">
                <label htmlFor="input-channel">Input channel</label>
                <select id="input-channel" value={audio.channel} onChange={(event) => audio.selectChannel(Number(event.target.value))}>
                  <option value={0}>Mix all channels</option>
                  {Array.from({ length: audio.channelCount }, (_, i) => <option key={i} value={i + 1}>Channel {i + 1}</option>)}
                </select>
              </div>}
            </div>
          </details>
        </div>

        <footer>
          <span>Uses A4 = 440Hz as reference</span>
          <nav aria-label="Legal">
            <a href={`${window.location.protocol === 'file:' ? 'https://ttremolo.vercel.app' : ''}/tos`}>Terms of Service</a>
            <a href={`${window.location.protocol === 'file:' ? 'https://ttremolo.vercel.app' : ''}/privacy-policy`}>Privacy Policy</a>
          </nav>
        </footer>
      </main>
    </>
  );
}
