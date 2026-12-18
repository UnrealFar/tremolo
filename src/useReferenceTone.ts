import { useEffect, useRef, useState } from 'react';
import { createPluckedWave, schedulePluck } from './pluckedTone';

export function useReferenceTone(onPlaybackChange?: (playing: boolean) => void) {
  const [playing, setPlaying] = useState<number | 'sequence' | null>(null);
  const [toneError, setToneError] = useState('');
  const active = useRef<AudioContext | null>(null);

  useEffect(() => () => {
    const context = active.current;
    active.current = null;
    if (context) void context.close().catch(() => undefined);
  }, []);

  function stop() {
    const context = active.current;
    active.current = null;
    if (context) void context.close().catch(() => undefined);
    setPlaying(null);
    onPlaybackChange?.(false);
  }

  async function play(frequencies: readonly number[], beat?: number) {
    if (!frequencies.length) return;
    if (!window.AudioContext) {
      setToneError('This browser does not support note playback.');
      return;
    }
    const previous = active.current;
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
      frequencies.forEach((frequency, index) => {
        const oscillator = schedulePluck(context!, wave, frequency, start + index * (beat ?? 0), duration);
        if (index === frequencies.length - 1) oscillator.onended = finish;
      });
    } catch {
      if (context && active.current !== context) return;
      setToneError('Could not play the note. Try again.');
      finish();
    }
  }

  return {
    playingFrequency: typeof playing === 'number' ? playing : null,
    playingSequence: playing === 'sequence',
    playTone: (frequency: number) => play([frequency]),
    playSequence: (frequencies: readonly number[], bpm: number) => play(frequencies, 60 / bpm),
    stop, toneError,
  };
}
