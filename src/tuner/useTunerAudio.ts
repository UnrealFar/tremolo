import { useEffect, useRef, useState } from 'react';
import { createPitchDetector, pitchFrameSize } from './pitch';

type InputState = 'idle' | 'requesting' | 'listening' | 'error';
type Capture = {
  context: AudioContext;
  stream?: MediaStream;
  frame?: number;
  setChannel?: (channel: number) => void;
};

function release(capture: Capture) {
  if (capture.frame !== undefined) cancelAnimationFrame(capture.frame);
  capture.stream?.getTracks().forEach((track) => track.stop());
  void capture.context.close().catch(() => undefined);
}

function inputError(error: unknown) {
  const name = error instanceof DOMException ? error.name : '';
  switch (name) {
    case 'NotAllowedError': return 'Allow microphone access in your browser, then try again.';
    case 'NotFoundError':
    case 'OverconstrainedError': return 'Input unavailable. Connect an input or choose Default input, then try again.';
    case 'NotReadableError': return 'Could not open the input. Check the device connection or try another input.';
    default: return 'Could not start audio input. Try reconnecting your device and starting again.';
  }
}

export function useTunerAudio() {
  const [status, setStatus] = useState<InputState>('idle');
  const [error, setError] = useState('');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [channelCount, setChannelCount] = useState(1);
  const [channel, setChannel] = useState(0);
  const [frequency, setFrequency] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const captureRef = useRef<Capture | null>(null);
  const toneRef = useRef<AudioContext | null>(null);
  const ignoreUntil = useRef(0);

  useEffect(() => {
    let mounted = true;
    const media = navigator.mediaDevices;
    const updateDevices = () => {
      void media?.enumerateDevices().then((list) => {
        if (mounted) setDevices(list.filter((device) => device.kind === 'audioinput' && device.deviceId && device.deviceId !== 'default'));
      }).catch(() => undefined);
    };
    updateDevices();
    media?.addEventListener('devicechange', updateDevices);
    return () => {
      mounted = false;
      media?.removeEventListener('devicechange', updateDevices);
      if (captureRef.current) release(captureRef.current);
      captureRef.current = null;
      if (toneRef.current) void toneRef.current.close().catch(() => undefined);
      toneRef.current = null;
    };
  }, []);

  function stop() {
    const capture = captureRef.current;
    captureRef.current = null;
    if (capture) release(capture);
    setFrequency(null);
    setStatus('idle');
  }

  async function start(inputId = deviceId) {
    stop();
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) {
      setError('Audio input requires a supported browser and a page served over HTTPS or localhost.');
      setStatus('error');
      return;
    }

    let capture: Capture | undefined;
    try {
      const context = new AudioContext();
      capture = { context };
      const active = capture;
      captureRef.current = active;
      setStatus('requesting');
      const resumed = context.resume();
      // Resume can reject while the microphone permission prompt is still open.
      void resumed.catch(() => undefined);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: {
        ...(inputId ? { deviceId: { exact: inputId } } : {}),
        echoCancellation: false,
        autoGainControl: false,
        noiseSuppression: false,
        channelCount: { ideal: 2 },
      } });
      if (captureRef.current !== active) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      active.stream = stream;
      await resumed;
      if (captureRef.current !== active) return;

      const track = stream.getAudioTracks()[0];
      if (track.readyState === 'ended') throw new DOMException('Input ended', 'NotReadableError');
      track.addEventListener('ended', () => {
        if (captureRef.current !== active) return;
        stop();
        setStatus('error');
        setError('Audio input disconnected. Choose an available input and start again.');
      }, { once: true });

      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = pitchFrameSize(context.sampleRate);
      const samples = new Float32Array(analyser.fftSize);
      const detect = createPitchDetector(context.sampleRate, samples.length);
      const count = track.getSettings().channelCount ?? 1;
      const splitter = count > 1 ? context.createChannelSplitter(count) : null;
      if (splitter) source.connect(splitter);
      let lastPitch: number | null = null;
      let lastValid = 0;
      let lastAnalysis = -Infinity;
      active.setChannel = (next) => {
        source.disconnect();
        splitter?.disconnect();
        if (splitter && next > 0) {
          source.connect(splitter);
          splitter.connect(analyser, next - 1);
        } else {
          source.connect(analyser);
        }
        lastPitch = null;
        setFrequency(null);
      };
      setChannelCount(count);
      setChannel(0);
      active.setChannel(0);

      function analyse(now: number) {
        if (captureRef.current !== active) return;
        if (now >= ignoreUntil.current && now - lastAnalysis >= 50) {
          lastAnalysis = now;
          analyser.getFloatTimeDomainData(samples);
          const pitch = detect(samples);
          if (pitch !== null) {
            lastPitch = lastPitch !== null && Math.abs(Math.log2(pitch / lastPitch)) < 0.05
              ? lastPitch * 0.6 + pitch * 0.4 : pitch;
            lastValid = now;
            setFrequency(lastPitch);
          } else if (lastPitch !== null && now - lastValid > 250) {
            lastPitch = null;
            setFrequency(null);
          }
        }
        active.frame = requestAnimationFrame(analyse);
      }

      active.frame = requestAnimationFrame(analyse);
      setStatus('listening');
      void navigator.mediaDevices.enumerateDevices().then((list) => {
        if (captureRef.current === active) setDevices(list.filter((device) => device.kind === 'audioinput' && device.deviceId && device.deviceId !== 'default'));
      }).catch(() => undefined);
    } catch (cause) {
      if (capture && captureRef.current !== capture) return;
      stop();
      setStatus('error');
      setError(inputError(cause));
    }
  }

  function selectDevice(id: string) {
    setDeviceId(id);
    if (captureRef.current) void start(id);
  }

  function selectChannel(value: number) {
    captureRef.current?.setChannel?.(value);
    setChannel(value);
  }

  async function playTone(hz: number) {
    if (!window.AudioContext) return;
    if (toneRef.current) void toneRef.current.close().catch(() => undefined);
    let context: AudioContext | undefined;
    try {
      context = new AudioContext();
      toneRef.current = context;
      ignoreUntil.current = Infinity;
      setFrequency(null);
      setPlaying(true);
      await context.resume();
      if (toneRef.current !== context) return;
      const now = context.currentTime;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'triangle';
      oscillator.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.18, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
      oscillator.connect(gain).connect(context.destination);
      oscillator.onended = finishTone;
      oscillator.start(now);
      oscillator.stop(now + 1.1);
    } catch {
      if (!context || toneRef.current === context) finishTone();
    }

    function finishTone() {
      if (context && toneRef.current !== context) return;
      if (context) void context.close().catch(() => undefined);
      toneRef.current = null;
      ignoreUntil.current = performance.now() + 250;
      setPlaying(false);
    }
  }

  return { status, error, frequency, playing, devices, deviceId, channel, channelCount, start, stop, selectDevice, selectChannel, playTone };
}
