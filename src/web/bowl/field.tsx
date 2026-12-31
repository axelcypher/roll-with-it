/** The pitch from above, with the figures and whatever can be tapped. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import {
  type At,
  type Bowl,
  type Man,
  type Prompt,
  type Way,
  beside,
  blitzWay,
  manOf,
  onField,
  pitchOf,
  power,
  spot,
  nameOf,
} from '../../shared/bowl.ts';
import { BALL, paintPitch } from '../paint/bowl.js';
import { type Look, marksOf, token } from './parts.tsx';

/** What the pitch shows of a plan: where one may go, whom one may hit, and the way that is picked. */
export interface Hints {
  man?: Man;
  go: { x: number; y: number; risky: boolean }[];
  ring: At[];
  hit: Man[];
  way?: Way | null;
  target?: At;
}
const useSize = (box: { current: HTMLElement | null }) => {
  const [size, set] = useState([0, 0]);
  useLayoutEffect(() => {
    const read = () => set([box.current!.clientWidth, box.current!.clientHeight]);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return size as [number, number];
};

export function Field({
  b,
  look,
  zoom,
  ask,
  hints,
  tap,
}: {
  b: Bowl;
  look: Look;
  zoom: boolean;
  ask: Prompt | null;
  hints: Hints;
  tap?: (o: At) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [fw, fh] = useSize(box);
  const pitch = pitchOf(b);
  const tall = look === 'hoch';
  const [cols, rows] = tall ? [pitch.h, pitch.w] : [pitch.w, pitch.h];
  let q = Math.min(fw / (cols + 0.95), fh / (rows + 0.95));
  if (tall) q = zoom ? Math.max(b.size === 'sevens' ? 0 : 34, fw / (cols + 0.95)) : q;
  else if (zoom && look === 'quer') q = Math.max(34, q * 1.5);
  q = Math.max(8, Math.floor(q * 4) / 4);
  const width = Math.max(fw, Math.ceil(cols * q + q * 0.9));
  // room below the last row, so that the round buttons cover nothing there
  const height = Math.max(fh, Math.ceil(rows * q + (tall && zoom && tap ? 156 : q * 0.9)));
  const edge: [number, number] = [(width - cols * q) / 2, (height - rows * q) / 2];
  const pos = (x: number, y: number): [number, number] =>
    tall ? [edge[0] + y * q, edge[1] + (pitch.w - 1 - x) * q] : [edge[0] + x * q, edge[1] + y * q];

  useEffect(() => {
    if (!fw) return;
    let gone = false;
    const paint = () => !gone && canvas.current && paintPitch(canvas.current, width, height, q, edge, pitch, b.stone, tall);
    paint();
    // the letters in the end zones need their font
    void Promise.all(['20px "Alfa Slab One"', '700 12px "Barlow Semi Condensed"'].map((f) => document.fonts.load(f))).then(paint, () => {});
    return () => void (gone = true);
  }, [!fw, width, height, q, b.size, b.stone, tall]);

  // keep what matters in sight
  const ball = b.ball && 'by' in b.ball ? manOf(b, b.ball.by) : b.ball;
  const trail = b.trail[0];
  const asked = ask?.squares?.length
    ? { x: ask.squares.reduce((n, o) => n + o.x, 0) / ask.squares.length, y: ask.squares.reduce((n, o) => n + o.y, 0) / ask.squares.length }
    : ask?.who
      ? manOf(b, ask.who)
      : undefined;
  const half = b.phase === 'setup' && b.setup && !ask ? { x: b.setup === 'b' ? 3 : pitch.w - 4, y: (pitch.h - 1) / 2 } : undefined;
  const focus = asked ?? half ?? (hints.man && onField(hints.man) ? hints.man : trail ? { x: trail[2], y: trail[3] } : ball);
  const point = focus ? `${focus.x},${focus.y}` : '';
  useLayoutEffect(() => {
    const f = box.current!;
    if (!focus) return;
    const [x, y] = pos(focus.x, focus.y);
    const near = f.clientHeight * 0.2;
    if (y < f.scrollTop + near || y > f.scrollTop + f.clientHeight - near) f.scrollTop = y - f.clientHeight / 2;
    if (x < f.scrollLeft + q || x > f.scrollLeft + f.clientWidth - 2 * q) f.scrollLeft = x - f.clientWidth / 2;
  }, [point, q, width, height]);

  const square = (o: At, more: object) => {
    const [x, y] = pos(o.x, o.y);
    return <rect key={o.x + ',' + o.y} x={x + 1.5} y={y + 1.5} width={q - 3} height={q - 3} rx={3} {...more} />;
  };
  const middle = (o: At) => pos(o.x, o.y).map((v) => v + q / 2) as [number, number];
  const line = hints.man && hints.way?.path.length ? [hints.man, ...hints.way.path].map(middle) : [];
  const { man } = hints;
  const last = line.at(-1);
  const holder = b.ball && 'by' in b.ball;
  const bp = ball && !(holder && !onField(ball as Man)) ? pos(ball.x, ball.y) : null;
  const click = (e: MouseEvent) => {
    if (!tap) return;
    // counted on the picture itself, also when the page is turned
    const [i, j] = [Math.floor((e.offsetX - edge[0]) / q), Math.floor((e.offsetY - edge[1]) / q)];
    const o = tall ? { x: pitch.w - 1 - j, y: i } : { x: i, y: j };
    if (o.x >= 0 && o.y >= 0 && o.x < pitch.w && o.y < pitch.h) tap(o);
  };
  return (
    <div id="feld" ref={box}>
      <div style={{ width, height }}>
        <canvas ref={canvas} style={{ width, height }} />
        <svg width={width} height={height} role="group" aria-label="Spielfeld">
          {ask?.squares?.map((o) => square(o, { class: ask.squares!.length > 30 ? 'frei' : 'ziel' }))}
          {hints.go.map((o) => square(o, { class: o.risky ? 'wurf' : 'frei' }))}
          {hints.go
            .filter((o) => o.risky)
            .map((o) => {
              const [x, y] = middle(o);
              return <circle key={o.x + '.' + o.y} cx={x} cy={y} r={q * 0.1} fill="#ffb03a" opacity={0.9} />;
            })}
          {
            man && onField(man) && (() => { const [x, y] = pos(man.x, man.y); return <rect x={x} y={y} width={q} height={q} rx={4} fill="#ffd447" />; })() /* prettier-ignore */
          }
          {b.men.filter(onField).map((m) => {
            const [x, y] = pos(m.x, m.y);
            const unsure = b.unsure.includes(m.id);
            return (
              <g
                key={m.id}
                class="tok"
                opacity={m.done && m.side === b.on ? 0.6 : 1}
                style={{ transform: `translate(${x + q * 0.03}px, ${y + q * 0.03}px) scale(${(q * 0.94) / 100})` }}
              >
                <title>{`${nameOf(m)}, ${spot(m)}${marksOf(m).length ? ', ' + marksOf(m).join(', ') : ''}`}</title>
                <g dangerouslySetInnerHTML={{ __html: token(m, true, unsure) }} />
              </g>
            );
          })}
          {hints.ring.map((o) => square(o, { class: 'ring' }))}
          {line.length > 0 && (
            <>
              <polyline points={line.join(' ')} class="weg schatten" stroke-width={q * 0.24} />
              <polyline points={line.join(' ')} class="weg" stroke-width={q * 0.13} />
              <circle cx={last![0]} cy={last![1]} r={q * 0.24} fill="#ffd447" stroke="#14100c" stroke-width={2} />
            </>
          )}
          {hints.hit.map((v) => {
            const [x, y] = pos(v.x, v.y);
            const k = power(b, man!, v, beside(man!, v) ? man! : (blitzWay(b, man!, v)?.path.at(-1) ?? man!));
            const mine = k.who === man!.side;
            return (
              <g key={v.id}>
                <rect x={x} y={y} width={q} height={q} rx={4} fill="none" stroke={mine ? '#ffd447' : '#ff8a6b'} stroke-width={3} />
                <g transform={`translate(${x + q / 2} ${y - q * 0.12}) scale(${q / 30})`}>
                  <rect x={-13} y={-8} width={26} height={16} rx={4} fill={mine ? '#ffd447' : '#ff8a6b'} />
                  <text y={5.5} text-anchor="middle" class="dw">
                    {(mine ? '' : '−') + k.n + 'W'}
                  </text>
                </g>
              </g>
            );
          })}
          {hints.target && square(hints.target, { class: 'ring stark' })}
          {bp && (
            <svg
              class="ball"
              x={bp[0] + (holder ? -0.2 : 0.07) * q}
              y={bp[1] + (holder ? -0.2 : 0.07) * q}
              width={(holder ? 0.62 : 0.86) * q}
              height={(holder ? 0.62 : 0.86) * q}
              viewBox="0 8 100 90"
              dangerouslySetInnerHTML={{ __html: BALL }}
            />
          )}
          {b.trail.map(([x1, y1, x2, y2], i) => {
            const [a, z] = [middle({ x: x1, y: y1 }), middle({ x: x2, y: y2 })];
            return (
              <g key={i} class="spurz">
                <circle cx={a[0]} cy={a[1]} r={q * 0.36} />
                <line x1={a[0]} y1={a[1]} x2={z[0]} y2={z[1]} stroke-width={q * 0.12} />
                <rect x={z[0] - q / 2} y={z[1] - q / 2} width={q} height={q} rx={4} />
              </g>
            );
          })}
          <rect class="fang" width={width} height={height} fill="transparent" onClick={click} />
        </svg>
      </div>
    </div>
  );
}
