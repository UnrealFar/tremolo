import { useEffect, useRef, useState } from 'react';
import { createPitchDetector, pitchFrameSize } from './pitch';
import { createPitchTracker, EMPTY_PITCH } from './pitchTracking';
import { useReferenceTone } from '../useReferenceTone';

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
  const [pitch, setPitch] = useState(EMPTY_PITCH);
  const captureRef = useRef<Capture | null>(null);
  const ignoreUntil = useRef(0);
  const { playingFrequency, playTone } = useReferenceTone((playing) => {
    ignoreUntil.current = playing ? Infinity : performance.now() + 250;
  });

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
    };
  }, []);

  function stop() {
    const capture = captureRef.current;
    captureRef.current = null;
    if (capture) release(capture);
    setPitch(EMPTY_PITCH);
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
      const tracker = createPitchTracker();
      const count = track.getSettings().channelCount ?? 1;
      const splitter = count > 1 ? context.createChannelSplitter(count) : null;
      if (splitter) source.connect(splitter);
      let lastAnalysis = -Infinity;
      let lastAudioTime = -1;
      active.setChannel = (next) => {
        source.disconnect();
        splitter?.disconnect();
        if (splitter && next > 0) {
          source.connect(splitter);
          splitter.connect(analyser, next - 1);
        } else {
          source.connect(analyser);
        }
        tracker.reset();
        setPitch(EMPTY_PITCH);
      };
      setChannelCount(count);
      setChannel(0);
      active.setChannel(0);

      function analyse(now: number) {
        if (captureRef.current !== active) return;
        if (now - lastAnalysis >= 50) {
          lastAnalysis = now;
          let detected = null;
          let level = 0;
          if (now >= ignoreUntil.current && context.state === 'running' && !track.muted && context.currentTime > lastAudioTime) {
            lastAudioTime = context.currentTime;
            analyser.getFloatTimeDomainData(samples);
            detected = detect(samples);
            const tail = Math.min(samples.length, Math.round(context.sampleRate * 0.025));
            let sum = 0;
            let squares = 0;
            for (let i = samples.length - tail; i < samples.length; i++) {
              sum += samples[i];
              squares += samples[i] ** 2;
            }
            level = Math.sqrt(Math.max(0, squares / tail - (sum / tail) ** 2));
          }
          setPitch(tracker.update(detected, now, level));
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

  return { status, error, ...pitch, playing: playingFrequency !== null, devices, deviceId, channel, channelCount, start, stop, selectDevice, selectChannel, playTone };
}
