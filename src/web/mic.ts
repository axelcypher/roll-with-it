/** Records only while the button is on, turns the sound into 16 kHz mono and lets the server write it down. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { ApiError, api, sayError } from './common.ts';

const RATE = 16_000;
const MAX_MS = 60_000;
export type MicState = 'off' | 'on' | 'busy';

async function toPcm(blob: Blob): Promise<ArrayBuffer> {
  const context = new OfflineAudioContext(1, 1, RATE);
  const sound = await context.decodeAudioData(await blob.arrayBuffer());
  const out = new Int16Array(sound.length);
  const channels = Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i));
  for (let i = 0; i < out.length; i++) {
    const v = channels.reduce((sum, c) => sum + c[i]!, 0) / channels.length;
    out[i] = Math.max(-1, Math.min(1, v)) * 32767;
  }
  return out.buffer;
}

export function useMic(onText: (text: string) => void) {
  const [state, setState] = useState<MicState>('off');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const alive = useRef(true);
  const drop = useRef(false);
  const text = useRef(onText);
  text.current = onText;

  useEffect(() => {
    if (state !== 'on') return;
    const from = Date.now();
    const timer = setInterval(() => {
      setSeconds(Math.floor((Date.now() - from) / 1000));
      if (Date.now() - from > MAX_MS) recorder.current?.stop();
    }, 250);
    return () => clearInterval(timer);
  }, [state]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (recorder.current?.state === 'recording') recorder.current.stop();
    };
  }, []);

  async function start() {
    drop.current = false;
    setError('');
    setSeconds(0);
    if (!navigator.mediaDevices?.getUserMedia) return setError('Dieser Browser gibt das Mikrofon hier nicht frei.');
    setState('busy');
    api('/api/lead/hear-soon', {}).catch(() => {});
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (e) {
      setState('off');
      const missing = e instanceof DOMException && e.name === 'NotFoundError';
      return setError(missing ? 'Kein Mikrofon gefunden.' : 'Der Browser hat das Mikrofon nicht freigegeben.');
    }
    if (!alive.current || drop.current) {
      setState('off');
      return stream.getTracks().forEach((t) => t.stop());
    }
    const parts: Blob[] = [];
    let r: MediaRecorder;
    try {
      r = new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      setState('off');
      return setError('Dieser Browser kann nicht aufnehmen. Tipp es bitte ein.');
    }
    recorder.current = r;
    r.ondataavailable = (e) => parts.push(e.data);
    r.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      if (!alive.current) return;
      if (drop.current) return setState('off');
      setState('busy');
      try {
        const pcm = await toPcm(new Blob(parts, { type: r.mimeType }));
        const answer = await api<{ text: string }>('/api/lead/hear', undefined, {
          method: 'POST',
          headers: { 'content-type': 'application/octet-stream' },
          body: pcm,
          signal: AbortSignal.timeout(40_000),
        });
        if (drop.current) return setState('off');
        if (answer.text) text.current(answer.text);
        else setError('Ich habe nichts verstanden. Noch einmal, näher am Mikrofon?');
      } catch (e) {
        setError(e instanceof ApiError ? e.message : sayError(e) && 'Das hat nicht geklappt. Tipp es bitte ein.');
      }
      setState('off');
    };
    r.start();
    setState('on');
  }

  return {
    state,
    seconds,
    error,
    clear: () => setError(''),
    /** Stops and forgets what was said. */
    cancel: () => {
      drop.current = true;
      setError('');
      if (recorder.current?.state === 'recording') recorder.current.stop();
    },
    toggle: () => (state === 'on' ? recorder.current?.stop() : state === 'off' && start()),
  };
}
