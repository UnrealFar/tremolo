import { useEffect, useRef, useState } from 'react';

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
      const start = context.currentTime;
      const end = start + 1.1;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'triangle';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      oscillator.connect(gain).connect(context.destination);
      oscillator.onended = finish;
      oscillator.start(start);
      oscillator.stop(end);
    } catch {
      if (context && active.current !== context) return;
      setToneError('Could not play the note. Try again.');
      finish();
    }
  }

  return { playingFrequency, playTone, toneError };
}
