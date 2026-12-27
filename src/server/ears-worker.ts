/** Speech to text in a process of its own: it needs about 1 GB and goes away when nobody speaks. */
import { join } from 'node:path';
import { createRequire } from 'node:module';

interface Stream {
  acceptWaveform(o: { sampleRate: number; samples: Float32Array }): void;
}
interface Recognizer {
  createStream(): Stream;
  decode(s: Stream): void;
  getResult(s: Stream): { text: string };
}
const sherpa = createRequire(import.meta.url)('sherpa-onnx-node') as {
  OfflineRecognizer: new (config: object) => Recognizer;
};
const dir = process.argv[2]!;
const recognizer = new sherpa.OfflineRecognizer({
  featConfig: { sampleRate: 16000, featureDim: 80 },
  modelConfig: {
    transducer: {
      encoder: join(dir, 'encoder.int8.onnx'),
      decoder: join(dir, 'decoder.int8.onnx'),
      joiner: join(dir, 'joiner.int8.onnx'),
    },
    tokens: join(dir, 'tokens.txt'),
    modelType: 'nemo_transducer',
    numThreads: Number(process.argv[3]) || 4,
  },
});
process.send!({ ready: true });
process.on('message', (m: { id: number; pcm: Uint8Array }) => {
  try {
    const bytes = Buffer.from(m.pcm);
    const samples = new Float32Array(bytes.length >> 1);
    for (let i = 0; i < samples.length; i++) samples[i] = bytes.readInt16LE(i * 2) / 32768;
    const stream = recognizer.createStream();
    stream.acceptWaveform({ sampleRate: 16000, samples });
    recognizer.decode(stream);
    process.send!({ id: m.id, text: recognizer.getResult(stream).text.trim() });
  } catch (e) {
    process.send!({ id: m.id, error: e instanceof Error ? e.message : 'Fehler' });
  }
});
