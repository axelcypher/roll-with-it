/** The painted scene behind everything and the die in front of it. One clock drives both. */
import { useEffect, useRef } from 'preact/hooks';
import type { Art, Result } from '../shared/types.ts';
import { paintDie } from './paint/die.js';
import { FLAKES, type Anchors, paintLife, paintScene } from './paint/scenes.js';

const ARTS: Art[] = ['village', 'campfire', 'door', 'clockwork', 'belfry'];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
export const isStill = () => reduced.matches;

type Tick = (t: number) => void;
const ticks = new Set<Tick>();
let old = 0;
function loop(t: number) {
  if (!ticks.size) return;
  requestAnimationFrame(loop);
  if (t - old < 32) return;
  old = t;
  for (const tick of [...ticks]) tick(reduced.matches ? 4000 : t);
}
function onTick(tick: Tick) {
  ticks.add(tick);
  if (ticks.size === 1) requestAnimationFrame(loop);
  return () => void ticks.delete(tick);
}
const canvas = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });

/** `far` blurs the picture so that text and die stand out. */
export function Stage({ art, light, far }: { art: Art; light: boolean; far: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const now = useRef({ art, light, far });
  now.current = { art, light, far };
  useEffect(() => {
    const c = ref.current!;
    const memory: { key: string; sharp?: HTMLCanvasElement; soft?: HTMLCanvasElement; anchors?: Anchors; fade: number; done: string } = {
      key: '',
      fade: far ? 1 : 0,
      done: '',
    };
    let visible = true;
    const watch = new IntersectionObserver((q) => (visible = q.at(-1)!.isIntersecting));
    watch.observe(c);
    const stop = onTick((t) => {
      if (!visible || !c.clientWidth || document.hidden) return;
      const { art, light, far } = now.current;
      const scene = ARTS.indexOf(art);
      const q = Math.min(1.5, devicePixelRatio || 1);
      const w = Math.round(c.clientWidth * q);
      const h = Math.round(c.clientHeight * q);
      const key = [w, h, scene, light].join();
      if (memory.key !== key) {
        memory.key = key;
        memory.sharp = canvas(w, h);
        memory.anchors = paintScene(memory.sharp, w, h, scene, light);
        const small = canvas(Math.ceil(w / 4), Math.ceil(h / 4));
        const y = small.getContext('2d')!;
        y.drawImage(memory.sharp, 0, 0, small.width, small.height);
        y.scale(0.25, 0.25);
        paintLife(y, w, h, scene, light, memory.anchors, 4000, []);
        memory.soft = canvas(w, h);
        const x = memory.soft.getContext('2d')!;
        x.filter = `blur(${Math.max(3, h / 190)}px)`;
        x.drawImage(small, 0, 0, w, h);
      }
      const goal = far ? 1 : 0;
      memory.fade += (goal - memory.fade) * (reduced.matches ? 1 : 0.14);
      if (Math.abs(goal - memory.fade) < 0.01) memory.fade = goal;
      if (reduced.matches) {
        const done = key + memory.fade;
        if (memory.done === done) return;
        memory.done = done;
      }
      if (c.width !== w || c.height !== h) Object.assign(c, { width: w, height: h });
      const x = c.getContext('2d')!;
      x.globalAlpha = 1;
      if (memory.fade < 1) {
        x.drawImage(memory.sharp!, 0, 0);
        paintLife(x, w, h, scene, light, memory.anchors!, t, []);
      }
      if (memory.fade > 0) {
        x.globalAlpha = memory.fade;
        x.drawImage(memory.soft!, 0, 0);
        x.globalAlpha = 1;
      }
      paintLife(x, w, h, scene, light, { gears: [] }, t, art === 'clockwork' ? FLAKES.slice(0, 24) : FLAKES);
    });
    return () => {
      stop();
      watch.disconnect();
    };
  }, []);
  return <canvas class="bild" ref={ref} aria-hidden="true" />;
}

const COLORS: Record<Result | 'rest', string[]> = {
  rest: ['#2a0f2c', '#a83a5c', '#ffd9a0'],
  k: ['#06302c', '#24a386', '#c9ffe9'],
  h: ['#3d2205', '#cf8a1e', '#fff0c4'],
  s: ['#38090f', '#d0453f', '#ffd9cf'],
};

export interface Rolling {
  n: number;
  from: number;
  ms: number;
}
/** `n` null = nobody has rolled yet, the die floats. */
export function Die({ n, rolling, result, light }: { n: number | null; rolling: Rolling | null; result: Result | null; light: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const now = useRef({ n, rolling, result, light });
  now.current = { n, rolling, result, light };
  useEffect(() => {
    const c = ref.current!;
    let done = '';
    return onTick((t) => {
      if (!c.clientWidth || document.hidden) return;
      const { n, rolling, result, light } = now.current;
      const size = Math.round(c.clientWidth * Math.min(2, (devicePixelRatio || 1) * 1.2));
      const shown = rolling?.n ?? n;
      const calm = shown != null || reduced.matches;
      const key = [size, shown, result, light, !!rolling, document.fonts.status].join();
      if (calm && !rolling && done === key) return;
      done = key;
      if (c.width !== size || c.height !== size) c.width = c.height = size;
      let spin = 0;
      let y = 0;
      if (rolling) {
        const p = Math.min(1, (performance.now() - rolling.from) / rolling.ms);
        spin = (1 - p) ** 3 * (rolling.ms > 700 ? 17 : 8);
        y = -Math.abs(Math.sin(p * Math.PI * 2.5)) * (1 - p) * 0.05;
      }
      const sway = calm ? 0 : 1;
      paintDie(
        c.getContext('2d')!,
        size,
        shown ?? 20,
        {
          spin,
          ruht: shown == null,
          wy: sway * Math.sin(t / 1500) * 0.22,
          wx: sway * Math.sin(t / 1900) * 0.14,
          y: y + sway * Math.sin(t / 1300) * 0.006,
          s: 1,
        },
        COLORS[rolling || !result ? 'rest' : result],
        light,
      );
    });
  }, []);
  return <canvas ref={ref} />;
}
