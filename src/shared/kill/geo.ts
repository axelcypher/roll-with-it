/**
 * Geometry of the tomb, everything in inches. The walls stand like on map 3 of the mission pack.
 * How thick a wall and how wide a door is, is an estimate.
 */
export type Point = [number, number];
export type Seg = [number, number, number, number];
export interface Disc {
  x: number;
  y: number;
  r: number;
}
export interface Door {
  id: string;
  k: 'schott' | 'bruch'; // a hatch opens and closes, a breach point can only be blown open
  d: 'h' | 'v';
  a: number;
  at: number;
  x: number;
  y: number;
}
export type Open = Record<string, number>;
export const BW = 27.68; // 703 x 606 mm, 7 x 6 tiles
export const BH = 23.86;
export const G = 3.81;
const M = 0.505;
export const gx = (i: number) => M + G * i;
export const HALF = 0.2; // of a wall
export const OPEN = 1.05; // half of a gap
/** On the grid: across [x1, x2, y], down [x, y1, y2]. */
export const WALLS: ['h' | 'v', number, number, number][] = [
  ['h', 0, 1, 1],
  ['h', 2, 3, 1],
  ['h', 4, 6, 1],
  ['v', 2, 2, 3],
  ['v', 2, 4, 5],
  ['h', 0, 1, 4],
  ['v', 5, 1, 3],
  ['v', 5, 4, 5],
  ['h', 5, 6, 3],
  ['h', 2, 4, 5],
  ['h', 5, 6, 5],
];
const door = (id: string, k: Door['k'], d: Door['d'], a: number, at: number): Door => {
  const [m, l] = [gx(a) + G / 2, gx(at)];
  return { id, k, d, a, at, x: d === 'h' ? m : l, y: d === 'h' ? l : m };
};
export const DOORS: Door[] = [
  door('P1', 'schott', 'h', 3, 1),
  door('P2', 'schott', 'h', 6, 1),
  door('P3', 'schott', 'v', 1, 2),
  door('P4', 'schott', 'h', 1, 4),
  door('P5', 'schott', 'h', 6, 3),
  door('P6', 'schott', 'h', 4, 5),
  door('D1', 'bruch', 'h', 1, 1),
  door('D2', 'bruch', 'v', 3, 2),
  door('D3', 'bruch', 'v', 3, 5),
  door('D4', 'bruch', 'h', 6, 5),
];
/** Light terrain, as circles. */
export const LIGHT: (Disc & { k: 'sarg' | 'schutt' })[] = [
  { k: 'sarg', x: gx(3.55), y: gx(3), r: 1.75 },
  { k: 'schutt', x: gx(3), y: gx(2), r: 0.95 },
  { k: 'schutt', x: gx(1), y: gx(3), r: 0.85 },
  { k: 'schutt', x: gx(6.5), y: gx(2), r: 0.8 },
  { k: 'schutt', x: gx(4), y: gx(4.2), r: 0.75 },
];
export const PADS: Point[] = [
  [gx(5.5), gx(1.5)],
  [gx(5.5), gx(4.5)],
];
export const PADR = 1.2;

const segOf = (d: 'h' | 'v', a: number, b: number, at: number): Seg =>
  d === 'h' ? [gx(a), gx(at), gx(b), gx(at)] : [gx(at), gx(a), gx(at), gx(b)];
export const FIXED: Seg[] = WALLS.map(([d, p, q, r]) => (d === 'h' ? segOf('h', p, q, r) : segOf('v', q, r, p)));
for (const o of DOORS) {
  const s = segOf(o.d, o.a, o.a + 1, o.at);
  FIXED.push(
    o.d === 'h' ? [s[0], s[1], o.x - OPEN, o.y] : [s[0], s[1], o.x, o.y - OPEN],
    o.d === 'h' ? [o.x + OPEN, o.y, s[2], s[3]] : [o.x, o.y + OPEN, s[2], s[3]],
  );
}
export const doorSeg = (o: Door): Seg => (o.d === 'h' ? [o.x - OPEN, o.y, o.x + OPEN, o.y] : [o.x, o.y - OPEN, o.x, o.y + OPEN]);
export const solids = (open: Open): Seg[] => FIXED.concat(DOORS.filter((o) => !open[o.id]).map(doorSeg));

// Math.hypot is many times slower, and the ways ask for this all the time
export const hyp = (x: number, y: number) => Math.sqrt(x * x + y * y);
export function segDist(px: number, py: number, [x1, y1, x2, y2]: Seg) {
  const dx = x2 - x1,
    dy = y2 - y1,
    l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l)) : 0;
  return hyp(px - x1 - t * dx, py - y1 - t * dy);
}
/** Where two lines meet, or null. */
export function cross(ax: number, ay: number, bx: number, by: number, [cx, cy, dx, dy]: Seg): Point | null {
  const rx = bx - ax,
    ry = by - ay,
    sx = dx - cx,
    sy = dy - cy,
    q = rx * sy - ry * sx;
  if (Math.abs(q) < 1e-9) return null;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / q,
    u = ((cx - ax) * ry - (cy - ay) * rx) / q;
  return t > 1e-6 && t < 1 - 1e-6 && u >= -0.02 && u <= 1.02 ? [ax + t * rx, ay + t * ry] : null;
}
export const gap = (a: Disc, b: Disc) => Math.max(0, hyp(a.x - b.x, a.y - b.y) - a.r - b.r);

/** Whether a sees b, and if b is in cover or obscured; five lines stand for all of them. */
export function look(a: Disc, b: Disc, open: Open) {
  const S = solids(open),
    dx = b.x - a.x,
    dy = b.y - a.y,
    l = hyp(dx, dy) || 1,
    nx = -dy / l,
    ny = dx / l;
  let free = 0,
    cover = false,
    dark = false;
  for (const k of [0, 0.5, -0.5, 0.92, -0.92]) {
    const tx = b.x + nx * b.r * k,
      ty = b.y + ny * b.r * k;
    let hit = false;
    for (const s of S) {
      const p = cross(a.x, a.y, tx, ty, s);
      if (!p) continue;
      hit = true;
      const db = hyp(p[0] - b.x, p[1] - b.y) - b.r,
        da = hyp(p[0] - a.x, p[1] - a.y) - a.r;
      if (db <= 1) cover = true;
      else if (da > 1) dark = true;
    }
    if (!hit) free++;
    for (const t of LIGHT)
      if (segDist(t.x, t.y, [a.x, a.y, tx, ty]) < t.r && hyp(t.x - b.x, t.y - b.y) - t.r - b.r <= 1 && hyp(t.x - a.x, t.y - a.y) > t.r)
        cover = true;
  }
  const d = gap(a, b);
  return { see: free > 0, cover: cover && d > 2, dark, d };
}
/** Within control range: one inch, and no wall between. */
export const near = (a: Disc, b: Disc, open: Open) => gap(a, b) <= 1 && !solids(open).some((s) => cross(a.x, a.y, b.x, b.y, s));

/* Ways on a fine grid. Every straight part counts rounded up to the next inch. */
const ST = 0.25,
  NX = Math.floor(BW / ST) + 1,
  NY = Math.floor(BH / ST) + 1;
const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];
interface Around {
  open: Open;
  foes?: Disc[];
  pals?: Disc[];
  charge?: boolean;
}
export type Reach = ReturnType<typeof flood>;
export function flood(f: Disc, max: number, { open, foes = [], pals = [], charge = false }: Around) {
  const S = solids(open),
    holes = DOORS.filter((o) => open[o.id]);
  const N = NX * NY,
    bad = new Uint8Array(N),
    stop = new Uint8Array(N);
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const x = i * ST,
        y = j * ST,
        n = j * NX + i;
      if (hyp(x - f.x, y - f.y) > max + 0.4) {
        bad[n] = 1;
        continue;
      }
      if (x < f.r || y < f.r || x > BW - f.r || y > BH - f.r) {
        bad[n] = 1;
        continue;
      }
      const hole = holes.some((o) =>
        o.d === 'h'
          ? Math.abs(x - o.x) < OPEN - 0.15 && Math.abs(y - o.y) < 1.5
          : Math.abs(y - o.y) < OPEN - 0.15 && Math.abs(x - o.x) < 1.5,
      );
      for (const s of S) {
        const d = segDist(x, y, s);
        if (d < (hole ? 0.12 : f.r + HALF)) {
          bad[n] = 1;
          break;
        }
        if (d < f.r + HALF * 0.5) stop[n] = 1;
      }
      if (bad[n]) continue;
      for (const t of LIGHT) if (t.k === 'sarg' && hyp(x - t.x, y - t.y) < t.r + f.r * 0.6) bad[n] = 1;
      for (const t of LIGHT) if (hyp(x - t.x, y - t.y) < t.r + f.r * 0.7) stop[n] = 1;
      const c = { x, y, r: f.r };
      for (const e of foes) {
        const d = hyp(x - e.x, y - e.y) - e.r - f.r;
        if (d < 0) bad[n] = 1;
        else if (!charge && d <= 1 && near(c, e, open)) bad[n] = 1;
      }
      for (const e of pals) if (hyp(x - e.x, y - e.y) < e.r + f.r) stop[n] = 1;
    }
  const g = new Float32Array(N).fill(1e9),
    len = new Float32Array(N).fill(1e9),
    par = new Int32Array(N).fill(-1);
  const at = (n: number): Point => [(n % NX) * ST, ((n / NX) | 0) * ST];
  const s0 = Math.round(f.y / ST) * NX + Math.round(f.x / ST);
  bad[s0] = 0;
  g[s0] = len[s0] = 0;
  par[s0] = s0;
  const line = (p: number, q: number) => {
    const [x1, y1] = at(p),
      [x2, y2] = at(q),
      l = hyp(x2 - x1, y2 - y1),
      k = Math.ceil(l / 0.2);
    for (let i = 1; i < k; i++)
      if (bad[Math.round((y1 + ((y2 - y1) * i) / k) / ST) * NX + Math.round((x1 + ((x2 - x1) * i) / k) / ST)]) return -1;
    let extra = 0;
    for (const o of holes) if (cross(x1, y1, x2, y2, doorSeg(o))) extra++; // a doorway costs an inch
    return extra;
  };
  const buckets = Array.from({ length: Math.ceil(max * 8) + 40 }, (): number[] => []),
    key = (n: number) => Math.min(buckets.length - 1, Math.round(len[n] * 8));
  buckets[0].push(s0);
  const done = new Uint8Array(N);
  for (let b = 0; b < buckets.length; b++)
    for (let q = 0; q < buckets[b].length; q++) {
      const n = buckets[b][q];
      if (done[n]) continue;
      done[n] = 1;
      const i = n % NX,
        j = (n / NX) | 0;
      for (const [dx, dy] of DIRS) {
        const I = i + dx,
          J = j + dy;
        if (I < 0 || J < 0 || I >= NX || J >= NY) continue;
        const m = J * NX + I;
        if (bad[m] || done[m]) continue;
        for (const p of [par[n], n]) {
          const e = line(p, m);
          if (e < 0) continue;
          const [x1, y1] = at(p),
            [x2, y2] = at(m),
            l = hyp(x2 - x1, y2 - y1);
          const c = g[p] + Math.ceil(l - 0.02) + e;
          if (c <= max && (c < g[m] || (c === g[m] && len[p] + l < len[m] - 1e-4))) {
            g[m] = c;
            len[m] = len[p] + l;
            par[m] = p;
            const k = key(m);
            (k <= b ? buckets[b] : buckets[k]).push(m);
          }
        }
      }
    }
  const okAt = (n: number) => n >= 0 && n < N && g[n] <= max && !stop[n] && n !== s0;
  return {
    g,
    okAt,
    at,
    N,
    idx: (x: number, y: number) => Math.round(y / ST) * NX + Math.round(x / ST),
    /** The corners of the way from here to there. */
    path(n: number): Point[] {
      const o: Point[] = [];
      for (let k = 0; k < 60; k++) {
        o.unshift(at(n));
        if (n === s0) break;
        n = par[n];
      }
      o[0] = [f.x, f.y];
      return o;
    },
    /** The place closest to a tap, or -1. */
    snap(x: number, y: number, far = 1.1) {
      let best = -1,
        bd = far;
      for (let n = 0; n < N; n++)
        if (okAt(n)) {
          const [a, b] = at(n),
            d = hyp(a - x, b - y);
          if (d < bd) ((bd = d), (best = n));
        }
      return best;
    },
    /** The edge of everything in reach, as a path. */
    outline(): string {
      let a = new Float32Array(N);
      for (let n = 0; n < N; n++) a[n] = okAt(n) || n === s0 ? 1 : 0;
      for (let k = 0; k < 2; k++) {
        const b = new Float32Array(N);
        for (let j = 1; j < NY - 1; j++)
          for (let i = 1; i < NX - 1; i++) {
            const n = j * NX + i;
            b[n] =
              (a[n] * 4 +
                (a[n - 1] + a[n + 1] + a[n - NX] + a[n + NX]) * 2 +
                a[n - NX - 1] +
                a[n - NX + 1] +
                a[n + NX - 1] +
                a[n + NX + 1]) /
              16;
          }
        a = b;
      }
      const T = 0.5,
        next = new Map<number, number>(),
        pt = new Map<number, Point>();
      const E = (p: number, q: number) => {
        const k = p < q ? p * 4 + (q - p === 1 ? 0 : 1) : q * 4 + (p - q === 1 ? 0 : 1);
        if (!pt.has(k)) {
          const t = (T - a[p]) / (a[q] - a[p]),
            [x1, y1] = at(p),
            [x2, y2] = at(q);
          pt.set(k, [x1 + t * (x2 - x1), y1 + t * (y2 - y1)]);
        }
        return k;
      };
      for (let j = 0; j < NY - 1; j++)
        for (let i = 0; i < NX - 1; i++) {
          const A = j * NX + i,
            B = A + 1,
            C = B + NX,
            D = A + NX;
          const v = +(a[A] > T) | (+(a[B] > T) << 1) | (+(a[C] > T) << 2) | (+(a[D] > T) << 3);
          if (!v || v === 15) continue;
          const t = () => E(A, B),
            r = () => E(B, C),
            u = () => E(D, C),
            l = () => E(A, D);
          const put = (p: number, q: number) => next.set(p, q);
          const c = (
            {
              1: [l, t],
              2: [t, r],
              3: [l, r],
              4: [r, u],
              5: [l, t, r, u],
              6: [t, u],
              7: [l, u],
              8: [u, l],
              9: [u, t],
              10: [t, r, u, l],
              11: [u, r],
              12: [r, l],
              13: [r, t],
              14: [t, l],
            } as Record<number, (() => number)[]>
          )[v]!;
          for (let k = 0; k < c.length; k += 2) put(c[k](), c[k + 1]());
        }
      let d = '';
      while (next.size) {
        let k = next.keys().next().value!,
          first = true;
        while (next.has(k)) {
          const [x, y] = pt.get(k)!,
            n = next.get(k)!;
          d += (first ? 'M' : 'L') + x.toFixed(2) + ' ' + y.toFixed(2);
          first = false;
          next.delete(k);
          k = n;
        }
        d += 'Z';
      }
      return d;
    },
  };
}
/** Every part of a way, rounded up. */
export const pathLen = (p: Point[]) => p.slice(1).map((q, i) => Math.ceil(hyp(q[0] - p[i][0], q[1] - p[i][1]) - 0.02));
