import { useEffect, useRef, useState } from 'react';
import { createPluckedWave, schedulePluck } from './pluckedTone';

export function useReferenceTone(onPlaybackChange?: (playing: boolean) => void) {
  const [playingFrequency, setPlayingFrequency] = useState<number | null>(null);
  const [toneError, setToneError] = useState('');
  const active = useRef<AudioContext | null>(null);

  useEffect(() => () => {
    const context = active.current;
    active.current = null;
    if (context) void context.close().catch(() => undefined);
  }, []);

  async function playTone(frequency: number) {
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
      active.current = null;
      if (context) void context.close().catch(() => undefined);
      setPlayingFrequency(null);
      onPlaybackChange?.(false);
    }

    try {
      context = new AudioContext();
      active.current = context;
      setPlayingFrequency(frequency);
      onPlaybackChange?.(true);
      await context.resume();
      if (active.current !== context) return;
      const oscillator = schedulePluck(context, createPluckedWave(context), frequency, context.currentTime, 1.1);
      oscillator.onended = finish;
    } catch {
      if (context && active.current !== context) return;
      setToneError('Could not play the note. Try again.');
      finish();
    }
  }

  return { playingFrequency, playTone, toneError };
}
