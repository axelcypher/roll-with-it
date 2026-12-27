/** Turns speech into text on this server. The sound is never stored and never leaves the house. */
import { type ChildProcess, fork, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const SAMPLE_RATE = 16_000;
export const MAX_SECONDS = 60;
const MODEL = 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8';
const MODEL_URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${MODEL}.tar.bz2`;
const MODEL_SHA = '45894326b0394a80b928be7f80dad937e94275acd0ebbd8de356c95f4d539f9d';
const IDLE_MS = 30 * 60_000;
const ANSWER_MS = 30_000;

type Waiting = { done: (text: string) => void; fail: (e: Error) => void; timer: NodeJS.Timeout };

export class Ears {
  state: 'off' | 'loading' | 'ready' | 'broken' = 'off';
  private child: ChildProcess | null = null;
  private started: Promise<void> | null = null;
  private waiting = new Map<number, Waiting>();
  private count = 0;
  private idle: NodeJS.Timeout | undefined;
  private root: string;
  private threads: number;
  private changed: () => void;

  constructor(root: string, threads: number, changed: () => void) {
    this.root = root;
    this.threads = threads;
    this.changed = changed;
  }
  private get dir() {
    return join(this.root, MODEL);
  }
  private set(state: Ears['state']) {
    this.state = state;
    this.changed();
  }

  /** Fetches the model once (about 490 MB); later starts find it on disk. */
  async prepare() {
    if (!this.root) return;
    if (existsSync(join(this.dir, 'tokens.txt'))) return this.set('ready');
    this.set('loading');
    const tmp = join(this.root, 'download');
    try {
      await rm(tmp, { recursive: true, force: true });
      await mkdir(tmp, { recursive: true });
      const file = join(tmp, 'model.tar.bz2');
      const res = await fetch(MODEL_URL);
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const hash = createHash('sha256');
      const tap = new Transform({
        transform(chunk, _, next) {
          hash.update(chunk);
          next(null, chunk);
        },
      });
      await pipeline(Readable.fromWeb(res.body as never), tap, createWriteStream(file));
      if (hash.digest('hex') !== MODEL_SHA) throw new Error('Prüfsumme stimmt nicht');
      await new Promise<void>((done, fail) => {
        const p = spawn('tar', ['xjf', file, '-C', tmp, '--exclude=*/test_wavs*'], { stdio: 'inherit' });
        p.on('error', fail);
        p.on('exit', (c) => (c === 0 ? done() : fail(new Error(`tar endet mit ${c}`))));
      });
      await rm(this.dir, { recursive: true, force: true });
      await rename(join(tmp, MODEL), this.dir);
      this.set('ready');
      console.log('speech model ready');
    } catch (e) {
      console.error('speech model:', e instanceof Error ? e.message : e);
      this.set('broken');
      setTimeout(() => this.prepare(), 10 * 60_000).unref();
    } finally {
      await rm(tmp, { recursive: true, force: true }).catch(() => {});
    }
  }

  /** Starts the process, so that the first sentence does not have to wait for it. */
  warm(): Promise<void> {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.stop(), IDLE_MS);
    this.idle.unref();
    if (this.state !== 'ready') return Promise.reject(new Error('Die Spracherkennung ist nicht bereit.'));
    this.started ??= new Promise<void>((done, fail) => {
      const child = fork(new URL('./ears-worker.ts', import.meta.url), [this.dir, String(this.threads)], { serialization: 'advanced' });
      this.child = child;
      child.on('message', (m: { ready?: boolean; id?: number; text?: string; error?: string }) => {
        if (m.ready) return done();
        const w = this.waiting.get(m.id!);
        if (!w) return;
        clearTimeout(w.timer);
        this.waiting.delete(m.id!);
        if (m.error) w.fail(new Error(m.error));
        else w.done(m.text ?? '');
      });
      const end = () => {
        if (this.child !== child) return;
        this.child = null;
        this.started = null;
        const e = new Error('Die Spracherkennung ist ausgefallen.');
        fail(e);
        for (const w of this.waiting.values()) {
          clearTimeout(w.timer);
          w.fail(e);
        }
        this.waiting.clear();
      };
      child.on('error', end);
      child.on('exit', end);
    });
    return this.started;
  }

  async hear(pcm: Buffer): Promise<string> {
    await this.warm();
    const id = ++this.count;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => {
        this.stop(); // a stuck process never comes back on its own
        fail(new Error('Die Spracherkennung antwortet nicht.'));
      }, ANSWER_MS);
      this.waiting.set(id, { done, fail, timer });
      this.child!.send({ id, pcm });
    });
  }
  stop() {
    clearTimeout(this.idle);
    this.child?.kill();
  }
}
