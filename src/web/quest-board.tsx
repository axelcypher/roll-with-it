/** The board as the players and the big screen see it. */
import { useEffect, useRef } from 'preact/hooks';
import { thingOf } from '../shared/quest-objects.ts';
import { type Fig, H, ITEMS, type QuestView, W, isWall, shownRank, stacked } from '../shared/quest.ts';
import { paintBoard } from './paint/board.js';
import { FACES } from './paint/faces.js';
import { useNew } from './quest-goods.tsx';
import { type Act, RUBBLE, THINGS, dark, drawing, faceOf, hurt, kopf, mid, spotOf } from './quest-parts.tsx';
import { PingMarks } from './quest-ping.tsx';
import { Gilt } from './quest-trim.tsx';

export type Tool = 'wahl' | 'figur' | 'door' | 'block' | 'monster';
const PLANKS = (w: number, h: number) =>
  w >= h
    ? Array.from({ length: h * 3 - 1 }, (_, i) => `M0.14 ${(i + 1) / 3}H${w - 0.14}`).join('')
    : Array.from({ length: w * 3 - 1 }, (_, i) => `M${(i + 1) / 3} 0.14V${h - 0.14}`).join('');
const Ring = ({ at: [x, y], color }: { at: [number, number]; color: string }) => (
  <g fill="none">
    <circle cx={x + 0.5} cy={y + 0.5} r="0.74" stroke="#15110f" stroke-width="0.32" />
    <circle cx={x + 0.5} cy={y + 0.5} r="0.74" stroke={color} stroke-width="0.19" />
  </g>
);

/** What a page marks on the board beside the figures: where somebody may go, the way there, whom they may attack. */
export interface Marks {
  go: string[]; // "x,y"
  way: [number, number][];
  foes: string[]; // ids
}
export function Board({
  q,
  picked,
  tool,
  kind,
  near,
  setNear,
  act,
  pick,
  placed,
  point,
  marks,
}: {
  q: QuestView;
  picked: string;
  tool: Tool;
  kind: string; // of the monster that a tap puts down
  near: boolean;
  setNear: (near: boolean) => void;
  act: Act;
  pick: (id: string) => void;
  placed: () => void;
  point?: (at: [number, number]) => void; // the next tap only points at a square
  marks?: Marks;
}) {
  const box = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLCanvasElement>(null);
  const goal = useRef<[number, number] | null>(null);
  // painted once, large enough for the closer view as well
  useEffect(() => {
    const el = ground.current;
    if (el)
      paintBoard(el, q.board, Math.min(64, Math.max(34, Math.ceil((Math.max(el.clientWidth, 900) * Math.min(devicePixelRatio, 2)) / W))));
  }, [q.board]);
  const mark = q.figs.find((f) => f.id === picked)?.at;
  const here = spotOf(q, picked);
  const eye = mark ? [mark[0] + 0.5, mark[1] + 0.5] : here && [here.box[0] + here.box[2] / 2, here.box[1] + here.box[3] / 2];
  useEffect(() => {
    const el = box.current;
    if (!el || !near) return;
    // where the finger was, else the picked figure, else the middle of everybody
    const all = q.figs.filter((f) => f.at && f.hp > 0).map((f) => f.at!);
    const mid = (k: 0 | 1) => (all.length ? all.reduce((sum, a) => sum + a[k] + 0.5, 0) / all.length : k ? H / 2 : W / 2);
    const [x, y] = goal.current ?? (eye ? [eye[0]! / W, eye[1]! / H] : [mid(0) / W, mid(1) / H]);
    goal.current = null;
    el.scrollTo(x * el.scrollWidth - el.clientWidth / 2, y * el.scrollHeight - el.clientHeight / 2);
  }, [near]);
  useEffect(() => {
    const el = box.current;
    if (el && near && eye && tool === 'wahl')
      el.scrollTo((eye[0]! / W) * el.scrollWidth - el.clientWidth / 2, (eye[1]! / H) * el.scrollHeight - el.clientHeight / 2);
  }, [picked]);
  const tap = (e: MouseEvent & { currentTarget: SVGSVGElement }) => {
    const svg = e.currentTarget;
    const m = svg.getScreenCTM();
    if (!m) return;
    const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const [px, py] = [at.x / W, at.y / H];
    if (px < 0 || py < 0 || px >= 1 || py >= 1) return;
    const width = m.a * W;
    if (tool === 'wahl' && !point) {
      const reach = Math.max(0.75, 22 / m.a); // a finger is wider than a square
      const hit = q.figs
        .filter((f) => f.at && f.hp > 0)
        .map((f) => ({ id: f.id, far: Math.hypot(f.at![0] + 0.5 - px * W, f.at![1] + 0.5 - py * H) }))
        .filter((f) => f.far <= reach)
        .sort((a, b) => a.far - b.far)[0];
      if (hit) return pick(hit.id);
      const thing = q.items.find((i) => {
        const [x, y] = i.edge ? mid(i.edge) : [i.at[0] + i.w / 2, i.at[1] + i.h / 2];
        return Math.abs(x - px * W) <= Math.max(reach, i.w / 2) && Math.abs(y - py * H) <= Math.max(reach, i.h / 2);
      });
      if (thing?.foto) return pick(thing.id);
    }
    // on a phone the squares are too small to hit: the first tap only comes closer
    if (!near && width < 700) {
      goal.current = [px, py];
      return setNear(true);
    }
    const [fx, fy] = [px * W, py * H];
    const [x, y] = [Math.min(W - 1, Math.floor(fx)), Math.min(H - 1, Math.floor(fy))];
    if (point) return point([x, y]);
    if (tool === 'block') return act({ type: 'block', key: `${x},${y}` });
    if (tool === 'monster') return act({ type: 'add', side: 'monster', kind, at: [x, y] });
    if (tool === 'door') {
      const [dx, dy] = [fx - x, fy - y];
      const edges: [number, string, [number, number]][] = [
        [dx, `v:${x - 1},${y}`, [x - 1, y]],
        [1 - dx, `v:${x},${y}`, [x + 1, y]],
        [dy, `h:${x},${y - 1}`, [x, y - 1]],
        [1 - dy, `h:${x},${y}`, [x, y + 1]],
      ];
      const hit = edges
        .filter(([, , n]) => n[0] >= 0 && n[0] < W && n[1] >= 0 && n[1] < H && isWall(q.board, [x, y], n))
        .sort((a, b) => a[0] - b[0])[0];
      if (hit) act({ type: 'door', key: hit[1] });
      return;
    }
    if (tool !== 'figur' || !picked) return;
    if (q.items.some((i) => i.id === picked)) act({ type: 'itemset', id: picked, to: { at: [x, y] } });
    else act({ type: 'set', id: picked, to: { at: [x, y] } });
    placed();
  };
  const fresh = useNew([...q.items.map((i) => i.id + !!i.used), ...q.figs.filter((f) => f.at).map((f) => f.id)]);
  const moves = q.plan?.moves.filter((m) => !m.done) ?? [];
  // on a phone the whole board leaves a square 15 pixels, so the marks grow
  const grown = !near && !matchMedia('(min-width: 900px)').matches ? 'scale(1.45)' : '';
  const standing = q.figs.filter((f): f is Fig & { at: [number, number] } => !!f.at && f.hp > 0).sort((a, b) => a.at[1] - b.at[1]);
  const lights = standing.filter((f) => f.side === 'held').map((f) => f.at);
  const maybe = q.unsure.includes(picked) ? q.maybe?.[picked] : undefined;
  return (
    <div class={'brett' + (near ? ' nah' : '') + (point ? ' zeigt' : '')} ref={box}>
      <canvas ref={ground} />
      <svg viewBox={`0 0 ${W} ${H}`} onClick={tap} role="img" aria-label="Das Spielbrett mit allen Figuren">
        <defs>
          <marker id="spitze" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto">
            <path d="M0 0 10 5 0 10z" fill="#f6e9d2" />
          </marker>
        </defs>
        {q.blocks.map((k) => {
          const [x, y] = k.split(',').map(Number) as [number, number];
          return <path key={k} class="schutt" transform={`translate(${x} ${y})`} d={RUBBLE} />;
        })}
        {stacked(q.items).map((i) => {
          const label = ITEMS[i.kind]![1];
          const look = { opacity: i.hid ? 0.55 : 1 };
          const own = i.used || i.kind === 'ding' || (i.kind === 'moebel' && !!thingOf(i.name));
          if (i.edge) {
            if (q.doors.includes(i.edge)) return null;
            const [x, y] = mid(i.edge);
            return (
              <g
                key={i.id}
                class={i.kind + (/eisen/i.test(i.name) ? ' eisen' : '')}
                transform={`translate(${x} ${y})${i.edge[0] === 'v' ? ' rotate(90)' : ''}`}
                {...look}
              >
                <rect x="-0.5" y="-0.2" width="1" height="0.4" rx="0.05" />
                <path d="M-0.25 -0.2V0.2M0 -0.2V0.2M0.25 -0.2V0.2" />
              </g>
            );
          }
          return (
            <g key={i.id} {...look}>
              <g class={'ding' + (own ? '' : ' ' + i.kind)} transform={`translate(${i.at[0]} ${i.at[1]})`}>
                {own ? (
                  <g key={String(!!i.used)} class={fresh(i.id + !!i.used).trim()} dangerouslySetInnerHTML={{ __html: drawing(i) }} />
                ) : i.kind === 'moebel' && i.name === 'Kamin' ? (
                  <g transform={`scale(${i.w} ${i.h})`} dangerouslySetInnerHTML={{ __html: THINGS.kamin! }} />
                ) : i.kind === 'moebel' ? (
                  <>
                    <rect x="0.1" y="0.1" width={i.w - 0.2} height={i.h - 0.2} rx="0.08" />
                    <path d={PLANKS(i.w, i.h)} />
                  </>
                ) : (
                  <g transform={`scale(${i.w} ${i.h})`} dangerouslySetInnerHTML={{ __html: THINGS[i.kind] ?? '' }} />
                )}
              </g>
              {i.kind === 'moebel' && i.w * i.h > 1 && i.name && i.name !== 'Kamin' && !own && (
                <text
                  class="schild"
                  text-anchor="middle"
                  font-size={Math.min(0.5, (Math.max(i.w, i.h) * 1.75) / i.name.length)}
                  transform={`translate(${i.at[0] + i.w / 2} ${i.at[1] + i.h / 2})${i.h > i.w ? ' rotate(-90)' : ''}`}
                  y="0.16"
                >
                  {i.name}
                </text>
              )}
              <title>{i.name || label}</title>
            </g>
          );
        })}
        {lights.length > 0 && (
          <>
            <mask id="nacht">
              <rect width={W} height={H} fill="#fff" />
              {lights.map(([x, y], i) => (
                <circle key={i} cx={x + 0.5} cy={y + 0.5} r="5.6" fill="url(#schein)" />
              ))}
            </mask>
            <rect class="nacht" width={W} height={H} mask="url(#nacht)" />
            {lights.map(([x, y], i) => (
              <circle key={i} class="glut" cx={x + 0.5} cy={y + 0.5} r="4.2" fill="url(#glut)" />
            ))}
          </>
        )}
        {q.fog && <path class="nebel" d={dark(q.open)} opacity="0.8" />}
        {q.doors.map((k) => {
          const [x, y] = mid(k);
          return (
            <g key={k} class="offen" transform={`translate(${x} ${y})${k[0] === 'v' ? ' rotate(90)' : ''}`}>
              <rect x="-0.36" y="-0.2" width="0.72" height="0.4" />
              <path d="M-0.42 -0.26V0.26M0.42 -0.26V0.26" />
            </g>
          );
        })}
        {marks?.go.map((k) => {
          const [x, y] = k.split(',').map(Number) as [number, number];
          return <rect key={k} class="gehbar" x={x + 0.06} y={y + 0.06} width="0.88" height="0.88" rx="0.12" />;
        })}
        {marks && marks.way.length > 1 && (
          <path
            d={'M' + marks.way.map(([x, y]) => `${x + 0.5} ${y + 0.5}`).join('L')}
            fill="none"
            stroke="#f6e9d2"
            stroke-width="0.14"
            stroke-linejoin="round"
            marker-end="url(#spitze)"
          />
        )}
        {maybe && <rect class="vielleicht" x={maybe[0] + 0.1} y={maybe[1] + 0.1} width="0.8" height="0.8" rx="0.1" />}
        {moves.map((m) => {
          const target = q.figs.find((f) => f.id === m.target)?.at;
          const stand = m.first === 'ziehen' ? m.to : m.from;
          return (
            <g key={m.id} fill="none">
              {m.from.join() !== m.to.join() && (
                <path
                  d={`M${m.from[0] + 0.5} ${m.from[1] + 0.5}L${m.to[0] + 0.5} ${m.to[1] + 0.5}`}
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
          <g key={f.id} opacity={f.hid ? 0.75 : 1}>
            <ellipse cx={f.at[0] + 0.64} cy={f.at[1] + 0.78} rx="0.58" ry="0.5" fill="#000" opacity="0.55" />
            <use class={fresh(f.id).trim()} href={kopf(faceOf(f))} x={f.at[0] - 0.09} y={f.at[1] - 0.09} width="1.18" height="1.18" />
            {shownRank(q, f) && <Gilt at={f.at} boss={shownRank(q, f) === 'boss'} r={0.6} />}
            {f.kind && !FACES[f.kind] && (
              <g class="kuerzel">
                <circle cx={f.at[0] + 0.12} cy={f.at[1] + 0.86} r="0.27" />
                <text x={f.at[0] + 0.12} y={f.at[1] + 0.96}>
                  {f.short.replace(/\d+$/, '')}
                </text>
              </g>
            )}
          </g>
        ))}
        {/* above every figure, so that no neighbour hides them */}
        {moves.map((m) => {
          const at = q.figs.find((f) => f.id === m.target)?.at;
          return at && <Ring key={m.id} at={at} color="#ff7a5c" />;
        })}
        {marks?.foes.map((id) => {
          const at = q.figs.find((f) => f.id === id)?.at;
          return at && <Ring key={id} at={at} color="#ff7a5c" />;
        })}
        {mark && <Ring at={mark} color="#ffb74a" />}
        {here && (
          <rect
            class="hier"
            x={here.box[0] - 0.06}
            y={here.box[1] - 0.06}
            width={here.box[2] + 0.12}
            height={here.box[3] + 0.12}
            rx="0.18"
          />
        )}
        {q.unsure.map((id) => {
          const box = spotOf(q, id)?.box;
          return (
            box && (
              <g key={id} class="marken">
                <g class="siegel" transform={`translate(${box[0] + box[2]} ${box[1] + 0.02}) ${grown}`}>
                  <circle r="0.29" />
                  <text y="0.16" text-anchor="middle" font-size="0.48">
                    ?
                  </text>
                </g>
              </g>
            )
          );
        })}
        {standing.map((f) => {
          const n = standing.some((o) => o !== f && o.side === 'monster' && o.kind === f.kind) ? /\d+$/.exec(f.short)?.[0] : '';
          return (
            <g key={f.id} class="marken">
              {n && (
                <g transform={`translate(${f.at[0] + 0.04} ${f.at[1] + 0.92}) ${grown}`}>
                  <circle r="0.25" />
                  <text y="0.15" text-anchor="middle" font-size="0.42">
                    {n}
                  </text>
                </g>
              )}
              {hurt(f) && f.side === 'held' && (
                <g class="blut" transform={`translate(${f.at[0] + 0.98} ${f.at[1] + 0.92}) ${grown}`}>
                  <use href="#herz" x="-0.33" y="-0.3" width="0.66" height="0.6" />
                  <text y="0.13" text-anchor="middle" font-size="0.4">
                    {f.hp}
                  </text>
                </g>
              )}
              {q.unsure.includes(f.id) && (
                <g class="siegel" transform={`translate(${f.at[0] + 1} ${f.at[1] + 0.02}) ${grown}`}>
                  <circle r="0.29" />
                  <text y="0.16" text-anchor="middle" font-size="0.48">
                    ?
                  </text>
                </g>
              )}
            </g>
          );
        })}
        <PingMarks grown={grown ? 1.45 : 1} />
      </svg>
    </div>
  );
}
