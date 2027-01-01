/** The board under a finger: tap, drag figures and things with a lens above them, push and zoom it. What a gesture means is up to whoever uses it. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { type Box, stretch } from '../shared/quest-lay.ts';
import { type Fig, H, type Item, type Move, type QuestView, W, nameOf, rankOf, stacked } from '../shared/quest.ts';
import { paintBoard } from './paint/board.js';
import { PingMarks } from './quest-ping.tsx';
import { RUBBLE, dark, drawing, faceOf, hurt, kopf, mid, ownFace, spotOf } from './quest-parts.tsx';
import { Gilt, MapIcon } from './quest-trim.tsx';

export type Sq = [number, number];
export type Hit = { fig?: Fig; at: Sq; x: number; y: number };
interface View {
  s: number; // pixels of a square
  x: number; // the square at the top left
  y: number;
}

const Ring = ({ at: [x, y], color }: { at: Sq; color: string }) => (
  <g fill="none">
    <circle cx={x + 0.5} cy={y + 0.5} r="0.7" stroke="#15110f" stroke-width="0.26" />
    <circle cx={x + 0.5} cy={y + 0.5} r="0.7" stroke={color} stroke-width="0.15" />
  </g>
);

const CLOSE = 24; // pixels of a square that a finger still hits

export function QuestMap({
  q,
  picked,
  square,
  aim,
  moves,
  now,
  whole,
  setWhole,
  refit,
  tap,
  drop,
  sized,
  resize,
  point,
  corner,
  children,
}: {
  q: QuestView;
  picked: string; // id of a figure
  square: { x: number; y: number; w: number; h: number } | null; // what else is picked
  aim: boolean; // the next tap is for a square, not for what stands around it
  moves: Move[];
  now?: Move;
  whole: boolean;
  setWhole: (w: boolean) => void;
  refit: string; // another value: come close to the figures again
  tap: (h: Hit) => void;
  drop: (id: string, at: Sq, there?: Fig) => void;
  sized?: Item; // has corners to pull at
  resize: (i: Item, b: Box) => void;
  point?: (at: Sq) => void; // the next tap only points at a square, and nothing can be dragged
  corner?: preact.ComponentChildren; // beside the button at the top right
  children?: preact.ComponentChildren;
}) {
  const box = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLCanvasElement>(null);
  const glass = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<[number, number]>([390, 250]);
  const [view, setView] = useState<View>({ s: 15, x: 0, y: 0 });
  const [held, setHeld] = useState<{ id: string; off?: Sq; out?: boolean; at: Sq; x: number; y: number } | null>(null); // under the finger
  const [grow, setGrow] = useState<Box | null>(null); // while somebody pulls at a corner
  const fingers = useRef(new Map<number, [number, number]>());
  const start = useRef<{
    x: number;
    y: number;
    fig?: Fig;
    item?: Item;
    off: Sq;
    view: View;
    gap: number;
    corner?: [boolean, boolean];
    what: '' | 'pull' | 'drag' | 'push' | 'zoom';
    timer: number;
  } | null>(null);
  const EDGE = 8; // pixels under the frame
  const all = Math.min((size[0] - 2 * EDGE) / W, (size[1] - 2 * EDGE) / H);
  // whoever pushes by hand can also get at the squares under the button at the top right
  const clamp = (v: View, free = false): View => {
    const s = Math.max(all, Math.min(64, v.s));
    const within = (at: number, seen: number, long: number, before: number, after: number) => {
      const [lo, hi] = [-before / s, long - seen / s + after / s];
      return lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, at));
    };
    return {
      s,
      x: within(v.x, size[0], W, EDGE, free ? 215 : EDGE),
      y: within(v.y, size[1], H, free ? 64 : EDGE, EDGE),
    };
  };
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize([e!.contentRect.width, e!.contentRect.height]));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  useEffect(() => paintBoard(ground.current!, q.board, 56), [q.board]);
  // as close as it goes with every figure in sight
  useLayoutEffect(() => {
    const on = q.figs.filter((f) => f.at && f.hp > 0 && !f.hid).map((f) => f.at!);
    if (whole || !on.length) return setView(clamp({ s: all, x: 0, y: 0 }));
    const [bw, bh] = [size[0] < 600 && innerWidth < 600 ? 120 : 225, 62]; // the buttons at the top right
    const around = (list: Sq[], room: number, least = 0): View => {
      const [x0, x1] = [Math.min(...list.map((a) => a[0])) - 1.3, Math.max(...list.map((a) => a[0])) + 2.4];
      const [y0, y1] = [Math.min(...list.map((a) => a[1])) - 0.8, Math.max(...list.map((a) => a[1])) + 1.8];
      const s = Math.max(least, Math.min(room / (x1 - x0), size[1] / (y1 - y0), 60));
      return clamp({ s, x: (x0 + x1) / 2 - room / s / 2, y: (y0 + y1) / 2 - size[1] / s / 2 }, room < size[0]);
    };
    const under = (v: View) => on.some(([x, y]) => (x + 1 - v.x) * v.s > size[0] - bw && (x - v.x) * v.s < size[0] && (y - v.y) * v.s < bh);
    const every = around(on, size[0]);
    if (every.s >= CLOSE) return setView(under(every) ? around(on, size[0] - bw) : every);
    // somebody is far away: rather squares a finger can hit, around whoever acts or the heroes
    const acts = q.figs.find((f) => f.id === (now?.id ?? q.turn))?.at;
    const heroes = q.figs.filter((f) => f.side === 'held' && f.at && f.hp > 0).map((f) => f.at!);
    setView(around(acts ? [acts] : heroes.length ? heroes : on, size[0], CLOSE));
  }, [whole, refit, q.board, size[0], size[1], now?.id]);
  // picked in the overview, but not in sight
  useLayoutEffect(() => {
    const at = q.figs.find((f) => f.id === picked)?.at;
    if (!at) return;
    const [x, y] = [(at[0] + 0.5 - view.x) * view.s, (at[1] + 0.5 - view.y) * view.s];
    if (x < 16 || y < 16 || x > size[0] - 16 || y > size[1] - 16)
      setView(clamp({ s: view.s, x: at[0] + 0.5 - size[0] / view.s / 2, y: at[1] + 0.5 - size[1] / view.s / 2 }));
  }, [picked]);

  const place = (cx: number, cy: number) => {
    const r = box.current!.getBoundingClientRect();
    return [view.x + (cx - r.left) / view.s, view.y + (cy - r.top) / view.s] as const;
  };
  const squareAt = (cx: number, cy: number): Sq => {
    const [x, y] = place(cx, cy);
    return [Math.max(0, Math.min(W - 1, Math.floor(x))), Math.max(0, Math.min(H - 1, Math.floor(y)))];
  };
  const outside = (cx: number, cy: number) => {
    const r = box.current!.getBoundingClientRect();
    return cx < r.left || cx > r.right || cy < r.top || cy > r.bottom;
  };
  const figAt = (cx: number, cy: number, tight: boolean) => {
    const [x, y] = place(cx, cy);
    const reach = Math.max(0.6, tight ? 0.6 : 22 / view.s);
    return q.figs
      .filter((f) => f.at && f.hp > 0)
      .map((f) => ({ f, far: Math.hypot(f.at![0] + 0.5 - x, f.at![1] + 0.5 - y) }))
      .filter((o) => o.far <= reach)
      .sort((a, b) => a.far - b.far)[0]?.f;
  };
  // the four corners of the picked thing, a little outside of it
  const corners = (b: Box) =>
    [false, true].flatMap((south) =>
      [false, true].map((east) => ({
        east,
        south,
        // never under the frame
        x: Math.max(view.x + 17 / view.s, Math.min(view.x + (size[0] - 17) / view.s, b.at[0] + (east ? b.w + 7 / view.s : -7 / view.s))),
        y: Math.max(view.y + 17 / view.s, Math.min(view.y + (size[1] - 17) / view.s, b.at[1] + (south ? b.h + 7 / view.s : -7 / view.s))),
      })),
    );
  const cornerAt = (cx: number, cy: number) => {
    if (!sized) return;
    const [x, y] = place(cx, cy);
    const c = corners(sized)
      .map((o) => ({ ...o, far: Math.hypot(o.x - x, o.y - y) }))
      .sort((a, b) => a.far - b.far)[0]!;
    return c.far * view.s <= 24 && c.far < Math.hypot(sized.at[0] + sized.w / 2 - x, sized.at[1] + sized.h / 2 - y) ? c : undefined;
  };
  const down = (e: PointerEvent) => {
    if ((e.target as Element).closest('button')) return;
    box.current!.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, [e.clientX, e.clientY]);
    const f = [...fingers.current.values()];
    clearTimeout(start.current?.timer);
    if (f.length === 2) {
      setHeld(null);
      setGrow(null);
      const m = place((f[0]![0] + f[1]![0]) / 2, (f[0]![1] + f[1]![1]) / 2);
      start.current = {
        x: m[0],
        y: m[1],
        view,
        gap: Math.hypot(f[0]![0] - f[1]![0], f[0]![1] - f[1]![1]),
        what: 'zoom',
        timer: 0,
        off: [0, 0],
      };
      return;
    }
    const [x, y] = [e.clientX, e.clientY];
    if (point) return void (start.current = { x, y, off: [0, 0], view, gap: 0, what: '', timer: 0 });
    const c = cornerAt(x, y);
    if (c && sized) {
      const [px, py] = place(x, y);
      start.current = {
        x,
        y,
        item: sized,
        corner: [c.east, c.south],
        off: [px - sized.at[0] - (c.east ? sized.w : 0), py - sized.at[1] - (c.south ? sized.h : 0)],
        view,
        gap: 0,
        what: 'pull',
        timer: 0,
      };
      return setGrow({ at: sized.at, w: sized.w, h: sized.h });
    }
    // with a picked figure: holding still shows the lens
    const timer =
      aim && picked
        ? window.setTimeout(
            () =>
              start.current &&
              !start.current.what &&
              !start.current.fig &&
              ((start.current.what = 'drag'), setHeld({ id: picked, at: squareAt(x, y), x, y })),
            260,
          )
        : 0;
    const fig = figAt(x, y, aim);
    const [sx, sy] = squareAt(x, y);
    const item =
      fig || aim
        ? undefined
        : stacked(q.items)
            .reverse()
            .find((i) => !i.edge && sx >= i.at[0] && sx < i.at[0] + i.w && sy >= i.at[1] && sy < i.at[1] + i.h);
    start.current = { x, y, fig, item, off: item ? [sx - item.at[0], sy - item.at[1]] : [0, 0], view, gap: 0, what: '', timer };
  };
  const move = (e: PointerEvent) => {
    const s = start.current;
    if (!s || !fingers.current.has(e.pointerId)) return;
    fingers.current.set(e.pointerId, [e.clientX, e.clientY]);
    const f = [...fingers.current.values()];
    if (s.what === 'zoom') {
      if (f.length < 2) return;
      const r = box.current!.getBoundingClientRect();
      const to = s.view.s * (Math.hypot(f[0]![0] - f[1]![0], f[0]![1] - f[1]![1]) / s.gap);
      const k = Math.max(all, Math.min(64, to));
      return setView(
        clamp({ s: k, x: s.x - ((f[0]![0] + f[1]![0]) / 2 - r.left) / k, y: s.y - ((f[0]![1] + f[1]![1]) / 2 - r.top) / k }, true),
      );
    }
    if (s.what === 'pull') {
      const [px, py] = place(e.clientX, e.clientY);
      return setGrow(stretch(q, s.item!, ...s.corner!, [px - s.off[0], py - s.off[1]]));
    }
    const [dx, dy] = [e.clientX - s.x, e.clientY - s.y];
    if (!s.what && Math.hypot(dx, dy) > 9) {
      clearTimeout(s.timer);
      s.what = s.fig || s.item ? 'drag' : 'push';
    }
    if (s.what === 'drag')
      setHeld({
        id: s.fig?.id ?? s.item?.id ?? picked,
        off: s.off,
        out: outside(e.clientX, e.clientY),
        at: squareAt(e.clientX, e.clientY),
        x: e.clientX,
        y: e.clientY,
      });
    if (s.what === 'push') setView(clamp({ s: s.view.s, x: s.view.x - dx / s.view.s, y: s.view.y - dy / s.view.s }, true));
  };
  const up = (e: PointerEvent) => {
    const s = start.current;
    if (!fingers.current.delete(e.pointerId) || !s) return;
    clearTimeout(s.timer);
    if (s.what === 'zoom') return void (fingers.current.size || (start.current = null));
    start.current = null;
    if (s.what === 'pull') {
      setGrow(null);
      if (e.type !== 'pointercancel' && grow && (grow.w !== s.item!.w || grow.h !== s.item!.h)) resize(s.item!, grow);
      return;
    }
    if (e.type === 'pointercancel') return setHeld(null);
    if (s.what === 'drag' && held) {
      if (held.out) return setHeld(null);
      if (s.item) return (setHeld(null), drop(held.id, [held.at[0] - s.off[0], held.at[1] - s.off[1]]));
      const there = q.figs.find((f) => f.id !== held.id && f.hp > 0 && f.at?.join() === held.at.join());
      setHeld(null);
      return drop(held.id, held.at, there);
    }
    if (!s.what) {
      const [x, y] = place(e.clientX, e.clientY);
      if (x >= 0 && y >= 0 && x < W && y < H)
        point ? point(squareAt(e.clientX, e.clientY)) : tap({ fig: s.fig, at: squareAt(e.clientX, e.clientY), x, y });
    }
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const r = box.current!.getBoundingClientRect();
    const [x, y] = place(e.clientX, e.clientY);
    const s = Math.max(all, Math.min(64, view.s * Math.exp(-e.deltaY / 500)));
    setView(clamp({ s, x: x - (e.clientX - r.left) / s, y: y - (e.clientY - r.top) / s }, true));
  };
  const lifted = held && q.figs.find((f) => f.id === held.id);
  const thing = held && q.items.find((i) => i.id === held.id);
  const under = held && !thing && q.figs.find((f) => f.id !== held.id && f.hp > 0 && f.at?.join() === held.at.join());
  const strike = !!(lifted && under && under.side !== lifted.side);
  useEffect(() => {
    if (!held || !glass.current) return;
    const c = glass.current.getContext('2d')!;
    const k = ground.current!.width / W;
    c.fillStyle = '#15110f';
    c.fillRect(0, 0, 280, 280);
    c.drawImage(ground.current!, (held.at[0] - 1) * k, (held.at[1] - 1) * k, 3 * k, 3 * k, 0, 0, 280, 280);
  }, [held?.at.join(), q.board]);

  const standing = q.figs.filter((f): f is Fig & { at: Sq } => !!f.at && f.hp > 0).sort((a, b) => a.at[1] - b.at[1]);
  const maybe = q.unsure.includes(picked) ? q.maybe?.[picked] : undefined;
  const mark = q.figs.find((f) => f.id === picked)?.at;
  const grown = Math.max(1, Math.min(1.5, 24 / view.s));
  const inner = {
    width: `${W * view.s}px`,
    height: `${H * view.s}px`,
    transform: `translate(${-view.x * view.s}px, ${-view.y * view.s}px)`,
  };
  return (
    <div
      class={'brett neu' + (point ? ' zeigt' : '')}
      ref={box}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onWheel={wheel}
      role="application"
      aria-label="Spielbrett. Alle Figuren stehen auch in der Liste."
    >
      <div class="innen" style={inner}>
        <canvas ref={ground} />
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          <defs>
            <marker id="spitze" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto">
              <path d="M0 0 10 5 0 10z" fill="#f6e9d2" />
            </marker>
          </defs>
          <g id="lage">
            {q.blocks.map((k) => (
              <path key={k} class="schutt" transform={`translate(${k.replace(',', ' ')})`} d={RUBBLE} />
            ))}
            {stacked(q.items).map((o) => {
              const i = grow && o.id === sized?.id ? { ...o, ...grow } : o;
              if (i.edge && q.doors.includes(i.edge)) return null;
              if (i.edge) {
                const [x, y] = mid(i.edge);
                return (
                  <g
                    key={i.id}
                    class={i.kind + (/eisen/i.test(i.name) ? ' eisen' : '')}
                    opacity={i.hid ? 0.55 : 1}
                    transform={`translate(${x} ${y})${i.edge[0] === 'v' ? ' rotate(90)' : ''}`}
                  >
                    <rect x="-0.5" y="-0.2" width="1" height="0.4" rx="0.05" />
                    <path d="M-0.25 -0.2V0.2M0 -0.2V0.2M0.25 -0.2V0.2" />
                  </g>
                );
              }
              return (
                <g key={i.id} class="ding" opacity={i.hid ? 0.55 : 1} transform={`translate(${i.at[0]} ${i.at[1]})`}>
                  <g dangerouslySetInnerHTML={{ __html: drawing(i) }} />
                </g>
              );
            })}
            {q.fog && <path class="nebel" d={dark(q.open)} opacity="0.62" />}
            {q.doors.map((k) => {
              const [x, y] = mid(k);
              return (
                <g key={k} class="offen" transform={`translate(${x} ${y})${k[0] === 'v' ? ' rotate(90)' : ''}`}>
                  <rect x="-0.36" y="-0.2" width="0.72" height="0.4" />
                  <path d="M-0.42 -0.26V0.26M0.42 -0.26V0.26" />
                </g>
              );
            })}
            {moves.map((m) => {
              const target = q.figs.find((f) => f.id === m.target)?.at;
              const from = q.figs.find((f) => f.id === m.id)?.at ?? m.from;
              const stand = m.first === 'ziehen' ? m.to : from;
              return (
                <g key={m.id} fill="none" opacity={m === now ? 1 : 0.4}>
                  {from.join() !== m.to.join() && (
                    <path
                      d={`M${from[0] + 0.5} ${from[1] + 0.5}L${m.to[0] + 0.5} ${m.to[1] + 0.5}`}
                      stroke="#f6e9d2"
                      stroke-width="0.12"
                      marker-end="url(#spitze)"
                    />
                  )}
                  {target && (
                    <path
                      d={`M${stand[0] + 0.5} ${stand[1] + 0.5}L${target[0] + 0.5} ${target[1] + 0.5}`}
                      stroke="#ff7a5c"
                      stroke-width="0.16"
                      stroke-dasharray="0.18 0.12"
                    />
                  )}
                </g>
              );
            })}
            {standing.map((f) => (
              <g key={f.id} opacity={f.hid ? 0.6 : held?.id === f.id ? 0.35 : 1}>
                <ellipse cx={f.at[0] + 0.64} cy={f.at[1] + 0.78} rx="0.55" ry="0.46" fill="#000" opacity="0.55" />
                <use href={kopf(faceOf(f))} x={f.at[0] - 0.04} y={f.at[1] - 0.04} width="1.08" height="1.08" />
                {rankOf(q, f) && <Gilt at={f.at} boss={rankOf(q, f) === 'boss'} />}
                {!ownFace(f) && (
                  <g class="kuerzel">
                    <circle cx={f.at[0] + 0.5} cy={f.at[1] + 0.92} r="0.25" />
                    <text x={f.at[0] + 0.5} y={f.at[1] + 1.02}>
                      {f.short.replace(/\d+$/, '')}
                    </text>
                  </g>
                )}
              </g>
            ))}
            {maybe && <rect class="vielleicht" x={maybe[0] + 0.1} y={maybe[1] + 0.1} width="0.8" height="0.8" rx="0.1" />}
            {now?.target && q.figs.find((f) => f.id === now.target)?.at && (
              <Ring at={q.figs.find((f) => f.id === now.target)!.at!} color="#ff7a5c" />
            )}
            {now && q.figs.find((f) => f.id === now.id)?.at && <Ring at={q.figs.find((f) => f.id === now.id)!.at!} color="#f6e9d2" />}
            {mark && <Ring at={mark} color="#ffb74a" />}
            {square && !grow && <rect class="hier" x={square.x} y={square.y} width={square.w} height={square.h} rx="0.12" />}
            {grow && <rect class="hier" x={grow.at[0]} y={grow.at[1]} width={grow.w} height={grow.h} rx="0.12" />}
            {standing.map((f) => {
              const n = standing.some((o) => o !== f && o.side === 'monster' && o.kind === f.kind) ? /\d+$/.exec(f.short)?.[0] : '';
              return (
                <g key={f.id} class="marken">
                  {n && (
                    <g transform={`translate(${f.at[0] + 0.08} ${f.at[1] + 0.9}) scale(${grown})`}>
                      <circle r="0.24" />
                      <text y="0.14" text-anchor="middle" font-size="0.4">
                        {n}
                      </text>
                    </g>
                  )}
                  {hurt(f) && (
                    <g class="blut" transform={`translate(${f.at[0] + 0.94} ${f.at[1] + 0.9}) scale(${grown})`}>
                      <use href="#herz" x="-0.31" y="-0.28" width="0.62" height="0.57" />
                      <text y="0.13" text-anchor="middle" font-size="0.38">
                        {f.hp}
                      </text>
                    </g>
                  )}
                  {q.unsure.includes(f.id) && (
                    <g class="siegel" transform={`translate(${f.at[0] + 0.94} ${f.at[1] + 0.08}) scale(${grown})`}>
                      <circle r="0.27" />
                      <text y="0.16" text-anchor="middle" font-size="0.46">
                        ?
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
            {q.unsure.map((id) => {
              const b = spotOf(q, id)?.box;
              return (
                b && (
                  <g key={id} class="marken">
                    <g class="siegel" transform={`translate(${b[0] + b[2] - 0.06} ${b[1] + 0.08}) scale(${grown})`}>
                      <circle r="0.27" />
                      <text y="0.16" text-anchor="middle" font-size="0.46">
                        ?
                      </text>
                    </g>
                  </g>
                )
              );
            })}
          </g>
          <PingMarks grown={grown} />
          {sized &&
            corners(grow ?? sized).map((c) => (
              <circle key={`${c.east}${c.south}`} class="ecke" cx={c.x} cy={c.y} r={7 / view.s} stroke-width={3 / view.s} />
            ))}
          {grow && (
            <g class="mass" transform={`translate(${grow.at[0] + grow.w / 2} ${grow.at[1] + grow.h / 2}) scale(${1 / view.s})`}>
              <rect x="-31" y="-15" width="62" height="30" rx="15" />
              <text y="6.5" text-anchor="middle" font-size="19">
                {grow.w} × {grow.h}
              </text>
            </g>
          )}
        </svg>
      </div>
      <div class="obenrechts">
        {corner}
        <button class="naeher" aria-label={whole ? 'Zum Kampf' : 'Ganzes Brett'} aria-pressed={!whole} onClick={() => setWhole(!whole)}>
          <MapIcon />
          {!whole && <span>Ganzes Brett</span>}
        </button>
      </div>
      {children}
      {held && (
        <div
          class={'glas' + (strike && !held.out ? ' hieb' : '')}
          style={{
            left: `${Math.max(76, Math.min(innerWidth - 76, held.x))}px`,
            top: held.y > 190 ? `${held.y - 118}px` : `${held.y + 118}px`,
          }}
        >
          <canvas ref={glass} width="280" height="280" />
          <svg viewBox={`${held.at[0] - 1} ${held.at[1] - 1} 3 3`}>
            <use href="#lage" />
            <rect
              x={held.at[0] + 0.04}
              y={held.at[1] + 0.04}
              width="0.92"
              height="0.92"
              rx="0.1"
              fill="none"
              stroke={strike ? '#ff7a5c' : '#ffb74a'}
              stroke-width="0.09"
            />
            {thing && (
              <rect
                x={held.at[0] - held.off![0]}
                y={held.at[1] - held.off![1]}
                width={thing.w}
                height={thing.h}
                rx="0.1"
                fill="#ffb74a55"
                stroke="#ffb74a"
                stroke-width="0.09"
              />
            )}
            {lifted && !under && <use href={kopf(faceOf(lifted))} x={held.at[0] - 0.04} y={held.at[1] - 0.04} width="1.08" height="1.08" />}
          </svg>
          <b>{held.out ? 'Abbrechen' : strike ? 'Angriff' : under ? 'besetzt' : nameOf(held.at)}</b>
        </div>
      )}
    </div>
  );
}
