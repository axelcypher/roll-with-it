import { BH, BW, DOORS, type Disc, gap, hyp, PADR, type Point, type Reach } from '../../shared/kill/geo.ts';
import { type Deed, type Fig, type Game, type Goal, fig, foesNear, inches, lame, mayAct, shots } from '../../shared/kill/game.ts';
import { paintBoard } from '../paint/tomb.js';

/** What only this screen knows: what somebody is about to do and which part of the board is shown. */
export interface Look {
  mode: Deed | null;
  reach: Reach | null;
  jump: Point | null; // the other teleport pad
  ghost: Goal | null; // where the figure would end
  held: string | null; // the figure that is being put right by hand
  zoom: { k: number; x: number; y: number } | null;
}
export const NOTHING: Look = { mode: null, reach: null, jump: null, ghost: null, held: null, zoom: null };

/** Whom the figure that is acting could shoot at or fight with. */
export function targets(s: Game, mode: Deed | null): { e: Fig; d: number; dark: boolean; cover: boolean }[] {
  if (!s.act) return [];
  const f = fig(s, s.act.id);
  if (mode === 'shoot') return shots(s, f).map(({ e, v }) => ({ e, d: v.d, dark: v.dark, cover: v.cover }));
  return mode === 'fight' ? foesNear(s, f).map((e) => ({ e, d: gap(f, e), dark: false, cover: false })) : [];
}

const SMALL = 12.5; // a figure is never smaller than this many pixels
const label = (x: number, y: number, t: string, u: number, L: number, c = '#fff') =>
  `<text x="${Math.max(L * u * 2, Math.min(BW - L * u * 2, x))}" y="${Math.max(L * u, y)}" font-size="${L * u}" stroke-width="${4 * u}" fill="${c}">${t}</text>`;
const way = (p: Point[]) => `M${p.map((q) => q.join(' ')).join('L')}`;

/** Doors, ways and markers. `u`: how many inches a pixel is, `L`: the size of the letters. */
function under(s: Game, look: Look, outline: string, u: number) {
  let o = '';
  for (const d of DOORS) {
    const open = !!s.open[d.id];
    const flat = d.d === 'h';
    const at = (x: number, y: number, w: number, h: number, fill: string, more = '') =>
      `<rect x="${d.x + (flat ? x : y)}" y="${d.y + (flat ? y : x)}" width="${flat ? w : h}" height="${flat ? h : w}" fill="${fill}" ${more}/>`;
    const post = 'stroke="#17140c" stroke-width=".05"';
    if (d.k === 'schott') {
      const wing = 'stroke="#a8602e" stroke-width=".04"';
      o += open
        ? at(-1.05, -0.32, 2.1, 0.64, '#9dff3c', 'opacity=".13"') + at(-1.05, -0.05, 2.1, 0.1, '#c8ff5e', 'opacity=".75"')
        : at(-1.08, -0.32, 2.16, 0.64, '#5c2c13', 'stroke="#d08a4e" stroke-width=".07"') +
          at(-0.9, -0.17, 0.55, 0.34, '#2c1206', wing) +
          at(0.35, -0.17, 0.55, 0.34, '#2c1206', wing) +
          `<circle cx="${d.x}" cy="${d.y}" r=".24" fill="#2c1206"/><circle cx="${d.x}" cy="${d.y}" r=".16" fill="#ffc94a"/>`;
    } else {
      const cracks = flat
        ? `M${d.x - 0.9} ${d.y - 0.24}l.35.2-.2.28m.65-.48l.3.3-.12.18m.62-.48l-.2.25.32.23`
        : `M${d.x - 0.24} ${d.y - 0.9}l.2.35.28-.2m-.48.65l.3.3.18-.12m-.48.62l.25-.2.23.32`;
      o += open
        ? at(-0.95, -0.25, 0.3, 0.3, '#7d714e') + at(-0.35, 0.1, 0.35, 0.22, '#5a5036') + at(0.5, -0.2, 0.3, 0.32, '#8d8059')
        : at(-1.08, -0.26, 2.16, 0.52, '#6f6443', post) + `<path d="${cracks}" fill="none" stroke="#120e06" stroke-width=".09"/>`;
    }
    o += at(-1.28, -0.34, 0.24, 0.68, '#a8986c', post) + at(1.04, -0.34, 0.24, 0.68, '#a8986c', post);
  }
  if (look.reach)
    o += `<path d="${outline}" fill="#b9d8ea" fill-opacity=".2" fill-rule="evenodd" stroke="#e9f8ff" stroke-width="${1.5 * u}" stroke-dasharray="${5 * u} ${3 * u}"/>`;
  if (look.jump)
    o += `<circle class="puls" cx="${look.jump[0]}" cy="${look.jump[1]}" r="${PADR + 0.15}" fill="#b9d8ea" fill-opacity=".25" stroke="#e9f8ff" stroke-width="${2.5 * u}"/>`;
  const busy = s.npo?.id ?? s.act?.id;
  const f = busy && !look.reach ? fig(s, busy) : null;
  if (f?.trail)
    o +=
      `<path d="${way(f.trail)}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="${2 * u}" stroke-dasharray="${2 * u} ${5 * u}" stroke-linecap="round"/>` +
      `<circle cx="${f.trail[0]![0]}" cy="${f.trail[0]![1]}" r="${f.r}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="${1.5 * u}"/>`;
  for (const m of s.marks)
    if (!m.gone && !m.by)
      o +=
        `<g transform="translate(${m.x} ${m.y}) scale(${Math.max(0.8, 11 * u) / 10})"><path d="M-5-11H5L11-5V5L5 11H-5L-11 5V-5z" fill="#050808" stroke="#000" stroke-width="2"/>` +
        '<path d="M-4.5-10H4.5L10-4.5V4.5L4.5 10H-4.5L-10 4.5V-4.5z" fill="#241006" stroke="#d98f55" stroke-width="1.8"/>' +
        '<path d="M0-6.5L4.8 0 0 6.5-4.8 0z" fill="#ffc94a" stroke="#5c2c13"/><path d="M0-6.5L4.8 0H0z" fill="#fff0b8"/>' +
        '<path d="M-10 0h3.5M6.500 0H10M0-10v2M0 8v2" stroke="#d98f55" stroke-width="1.5"/></g>';
  return o;
}
const portrait = (f: Fig, R: number) =>
  `<circle r="${R}" fill="url(#g${f.side})"/><g clip-path="circle(${R}px)"><use href="#f-${f.kind}" x="${-R}" y="${-R}" width="${2 * R}" height="${2 * R}"/></g>`;
/** Lines to whoever is aimed at, and the way that is planned. */
function above(s: Game, look: Look, u: number, L: number) {
  let o = '';
  const line = (a: Disc, b: Disc, d: number, many = false) => {
    const r = Math.max(b.r, SMALL * u);
    o +=
      `<path d="M${a.x} ${a.y}L${b.x} ${b.y}" stroke="#ff7a4a" stroke-width="${2.5 * u}" stroke-dasharray="${8 * u} ${4 * u}"/>` +
      `<circle class="puls" cx="${b.x}" cy="${b.y}" r="${r + 5 * u}" fill="none" stroke="#ff7a4a" stroke-width="${3 * u}"/>`;
    const [x, y] = many ? [b.x, b.y - r - 14 * u] : [(a.x + b.x) / 2, (a.y + b.y) / 2];
    if (d > 1.5) o += label(x, y, inches(d), u, L, '#ffd2bf');
  };
  const T = targets(s, look.mode);
  if (s.dice) line(fig(s, s.dice.a), fig(s, s.dice.b), s.dice.d);
  else if (s.npo?.end) {
    const [a, b] = [fig(s, s.npo.id), fig(s, s.npo.end.e)];
    line(a, b, gap(a, b));
  } else for (const { e, d } of T) line(fig(s, s.act!.id), e, d, T.length > 1);
  const g = look.ghost;
  if (g && s.act) {
    const f = fig(s, s.act.id);
    const R = Math.max(f.r, SMALL * u);
    o +=
      `<path d="${way(g.pts)}" fill="none" stroke="#fff" stroke-width="${3 * u}" stroke-linejoin="round"/>` +
      `<g transform="translate(${g.x} ${g.y})" opacity=".92">${portrait(f, R)}<circle r="${R}" fill="none" stroke="#fff" stroke-width="${2.5 * u}"/></g>`;
    if (g.legs.length) o += label(g.x, g.y - R - 10 * u, inches(g.len), u, L + 2);
  }
  return o;
}
/** One figure with its signs: hidden order, guard, wounded, transponder. */
function token(s: Game, look: Look, f: Fig, R: number, u: number) {
  const on = s.act?.id === f.id || s.npo?.id === f.id || look.held === f.id;
  const c = R * 0.76;
  let o = on ? `<circle r="${R * 1.9}" fill="url(#schein${f.side})"/>` : '';
  o +=
    `<circle cx="${1.5 * u}" cy="${3 * u}" r="${R + 1.5 * u}" fill="#000" opacity=".6"/><g class="bild">${portrait(f, R)}` +
    `<circle r="${R}" fill="none" stroke="#050707" stroke-width="${3.5 * u}"/><circle r="${R}" fill="none" stroke="${f.side === 'dw' ? '#b9d8ea' : '#8fdc2e'}" stroke-width="${1.6 * u}"/></g>`;
  if (mayAct(s, f) && !look.held && !on)
    o += `<circle class="puls" r="${R + 3.5 * u}" fill="none" stroke="#fff" stroke-width="${1.5 * u}"/>`;
  if (on) o += `<circle r="${R + 3 * u}" fill="none" stroke="#fff" stroke-width="${2 * u}"/>`;
  if (f.order === 'D')
    o += `<g transform="translate(${c} ${-c}) scale(${5.5 * u})"><path d="M-1-1h2v1q0 1.100-1 1.500Q-1 1.100-1 0z" fill="#0b1714" stroke="#d9cfae" stroke-width=".35"/></g>`;
  if (f.guard)
    o += `<g transform="translate(${-c} ${-c}) scale(${6 * u})"><circle r="1" fill="#d9cfae"/><path d="M-.6 0Q0-.6.6 0 0 .6-.6 0z" fill="#0b1714"/></g>`;
  if (lame(f))
    o += `<path d="M0-${5 * u}q${6 * u} ${7 * u} 0 ${8 * u}q-${6 * u}-${u} 0-${8 * u}" transform="translate(${c} ${c})" fill="#ff7a4a" stroke="#1a0702" stroke-width="${u}"/>`;
  if (s.marks.some((m) => m.by === f.id))
    o += `<path d="M0-7L5 0 0 7-5 0z" transform="translate(${-c} ${c}) scale(${u})" fill="#ffc94a" stroke="#2c1206" stroke-width="1.5"/>`;
  return o;
}

/** The board on a screen. It keeps its elements, so that figures glide from one place to the next. */
export class Board {
  readonly el: HTMLElement;
  private tv: boolean;
  private map = document.createElement('div');
  private canvas = document.createElement('canvas');
  private layers: SVGGElement[];
  private tokens = new Map<string, { g: SVGGElement; html: string; w: number }>();
  private width = 0;
  private outline: { of: Reach | null; path: string } = { of: null, path: '' };
  scale = 1; // pixels for an inch
  private left: Point = [0, 0];

  constructor(el: HTMLElement, tv: boolean) {
    this.el = el;
    this.tv = tv;
    this.map.className = 'karte';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${BW} ${BH}`);
    this.layers = [0, 1, 2].map(() => svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'g')));
    this.layers[2]!.setAttribute('pointer-events', 'none');
    this.map.append(this.canvas, svg);
    el.append(this.map);
  }
  draw(s: Game, look: Look) {
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    if (!w) return;
    const base = w / BW;
    if (this.width !== w) {
      this.width = w;
      paintBoard(this.canvas, Math.min(80, base * Math.min(3, (devicePixelRatio || 1) * (this.tv ? 1 : 1.7))));
    }
    const z = look.zoom;
    const k = z?.k ?? 1;
    this.scale = base * k;
    const [mx, my] = [w / this.scale / 2, h / this.scale / 2];
    const x = z ? Math.max(mx, Math.min(BW - mx, z.x)) : mx;
    const y = z ? Math.max(my, Math.min(BH - my, z.y)) : my;
    this.left = [x - mx, y - my];
    this.map.style.transform = z ? `translate(${w / 2 - x * this.scale}px,${h / 2 - y * this.scale}px) scale(${k})` : '';
    const u = 1 / this.scale;
    const L = this.tv ? w * 0.019 : 14;
    if (this.outline.of !== look.reach) this.outline = { of: look.reach, path: look.reach?.outline() ?? '' };
    this.layers[0]!.innerHTML = under(s, look, this.outline.path, u);
    this.layers[2]!.innerHTML = above(s, look, u, L);
    for (const f of s.figs) {
      let t = this.tokens.get(f.id);
      if (!t) {
        t = { g: document.createElementNS('http://www.w3.org/2000/svg', 'g'), html: '', w: f.w };
        this.tokens.set(f.id, t);
        this.layers[1]!.append(t.g);
      }
      const asleep = s.phase === 'kampf' && (f.side === 'dw' || s.threat > 0) && !f.ready && s.act?.id !== f.id && s.npo?.id !== f.id;
      t.g.setAttribute('class', `fig${f.out ? ' weg' : ''}${asleep ? ' fertig' : ''}`);
      t.g.style.transform = `translate(${f.x}px,${f.y}px)`;
      const html = token(s, look, f, Math.max(f.r, (this.tv ? w * 0.016 : SMALL) * u), u);
      if (t.html !== html) t.g.innerHTML = t.html = html;
      if (f.w < t.w) t.g.animate({ opacity: [1, 0.2, 1, 0.2, 1] }, 900);
      t.w = f.w;
    }
    for (const [id, t] of this.tokens)
      if (!s.figs.some((f) => f.id === id)) {
        t.g.remove();
        this.tokens.delete(id);
      }
  }
  /** Which place on the board is under the finger. */
  at(e: { clientX: number; clientY: number }): Point {
    const b = this.el.getBoundingClientRect();
    return [
      (e.clientX - b.left - this.el.clientLeft) / this.scale + this.left[0],
      (e.clientY - b.top - this.el.clientTop) / this.scale + this.left[1],
    ];
  }
  /** Moves closer to a figure, or so that two of them fit in. */
  focus(f: Disc, e?: Disc): Look['zoom'] {
    const w = this.el.clientWidth / BW;
    if (!w || w >= 20) return null;
    const k = Math.min(2.2, BW / (e ? Math.max(11, hyp(e.x - f.x, e.y - f.y) + 5) : 14.5));
    return k < 1.15 ? null : { k, x: e ? (f.x + e.x) / 2 : f.x, y: e ? (f.y + e.y) / 2 : f.y };
  }
}

/** Tapping, moving with a finger, two fingers and the wheel. */
export function handle(b: Board, zoom: () => Look['zoom'], on: { zoom: (z: Look['zoom']) => void; tap: (at: Point) => void }) {
  const el = b.el;
  const fingers = new Map<number, Point>();
  let moved = false;
  let start = { x: 0, y: 0, d: 0, z: { k: 1, x: BW / 2, y: BH / 2 } };
  const now = () => zoom() ?? { k: 1, x: BW / 2, y: BH / 2 };
  const middle = () => {
    const [p, q] = [...fingers.values()];
    return q ? { x: (p![0] + q[0]) / 2, y: (p![1] + q[1]) / 2, d: hyp(p![0] - q[0], p![1] - q[1]) } : { x: p![0], y: p![1], d: 0 };
  };
  const grab = () => (start = { ...middle(), z: now() });
  el.addEventListener('pointerdown', (e) => {
    if (!fingers.size) moved = false;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // the finger is already gone again
    }
    grab();
  });
  el.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    const m = middle();
    if (hyp(m.x - start.x, m.y - start.y) > 7 || Math.abs(m.d - start.d) > 7) moved = true;
    if (!moved) return;
    const k = Math.max(1, Math.min(3.2, start.d ? (start.z.k * m.d) / start.d : start.z.k));
    const inch = (el.clientWidth / BW) * k;
    el.classList.add('zieht');
    on.zoom(k < 1.05 ? null : { k, x: start.z.x - (m.x - start.x) / inch, y: start.z.y - (m.y - start.y) / inch });
  });
  const up = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    if (fingers.size) return void grab();
    el.classList.remove('zieht');
    if (!moved && e.type === 'pointerup') on.tap(b.at(e));
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const z = now();
      const [x, y] = b.at(e);
      const k = Math.max(1, Math.min(3.2, z.k * (e.deltaY < 0 ? 1.15 : 0.87)));
      on.zoom(k < 1.05 ? null : { k, x: x + ((z.x - x) * z.k) / k, y: y + ((z.y - y) * z.k) / k });
    },
    { passive: false },
  );
}
