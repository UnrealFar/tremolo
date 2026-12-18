import { useEffect, useRef, useState } from 'react';
import { createPluckedWave, schedulePluck } from './pluckedTone';
import { startBeatClock } from './beatClock';

export function useReferenceTone(onPlaybackChange?: (playing: boolean) => void) {
  const [playing, setPlaying] = useState<number | 'sequence' | null>(null);
  const [toneError, setToneError] = useState('');
  const [sequenceFrequency, setSequenceFrequency] = useState<number | null>(null);
  const active = useRef<AudioContext | null>(null);
  const frame = useRef(0);
  const cancelClock = useRef<(() => void) | null>(null);

  useEffect(() => () => {
    cancelAnimationFrame(frame.current);
    cancelClock.current?.();
    const context = active.current;
    active.current = null;
    if (context) void context.close().catch(() => undefined);
  }, []);

  function stop() {
    cancelAnimationFrame(frame.current);
    cancelClock.current?.();
    cancelClock.current = null;
    setSequenceFrequency(null);
    const context = active.current;
    active.current = null;
    if (context) void context.close().catch(() => undefined);
    setPlaying(null);
    onPlaybackChange?.(false);
  }

  async function play(frequencies: readonly number[], beat?: number, loop = false) {
    if (!frequencies.length) return;
    if (!window.AudioContext) {
      setToneError('This browser does not support note playback.');
      return;
    }
    const previous = active.current;
    cancelAnimationFrame(frame.current);
    cancelClock.current?.();
    cancelClock.current = null;
    setSequenceFrequency(null);
    active.current = null;
    if (previous) void previous.close().catch(() => undefined);
    setToneError('');
    let context: AudioContext | undefined;

    function finish() {
      if (context && active.current !== context) return;
      stop();
    }

    try {
      context = new AudioContext();
      active.current = context;
      setPlaying(beat === undefined ? frequencies[0] : 'sequence');
      onPlaybackChange?.(true);
      await context.resume();
      if (active.current !== context) return;
      const wave = createPluckedWave(context);
      const start = context.currentTime + 0.02;
      const duration = beat === undefined ? 1.1 : Math.min(0.8, beat * 0.9);
      if (loop && beat !== undefined) {
        const audio = context;
        cancelClock.current = startBeatClock(audio, start, beat, (index, time) => {
          schedulePluck(audio, wave, frequencies[index % frequencies.length], time, duration);
        });
      } else {
        for (const [index, frequency] of frequencies.entries()) {
          const oscillator = schedulePluck(context, wave, frequency, start + index * (beat ?? 0), duration);
          if (index === frequencies.length - 1) oscillator.onended = finish;
        }
      }
      if (beat !== undefined) {
        const audio = context;
        let shown = -1;
        const highlight = () => {
          if (active.current !== audio) return;
          const step = Math.floor((audio.currentTime - start) / beat);
          const index = loop && step >= 0 ? step % frequencies.length : step;
          if (index >= 0 && index < frequencies.length && index !== shown) {
            shown = index;
            setSequenceFrequency(frequencies[index]);
          }
          frame.current = requestAnimationFrame(highlight);
        };
        frame.current = requestAnimationFrame(highlight);
      }
    } catch {
      if (context && active.current !== context) return;
      setToneError('Could not play the note. Try again.');
      finish();
    }
  }

  return {
    playingFrequency: typeof playing === 'number' ? playing : null,
    playingSequence: playing === 'sequence',
    sequenceFrequency,
    playTone: (frequency: number) => play([frequency]),
    playSequence: (frequencies: readonly number[], bpm: number, loop = false) => play(frequencies, 60 / bpm, loop),
    stop, toneError,
  };
}
