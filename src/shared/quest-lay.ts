/** Furniture without a form: the size comes from what it is, the way it lies from the walls around it. */
import { FURNITURE, H, ITEMS, type Item, type Quest, W, isWall, roomAt, squares } from './quest.ts';
import { THINGS_DRAWN } from './quest-objects.ts';

type Square = [number, number];
export interface Piece {
  name: string;
  kind: string; // as in ITEMS, or `geroell`
  w: number;
  h: number;
  brief?: string;
}
const small = (name: string, kind: string): Piece => ({ name, kind, w: 1, h: 1 });
/** What a tap on a square offers, the usual things first. The sizes are estimated; pulling at a corner changes them. */
export const LAID: Piece[] = [
  small('Truhe', 'truhe'),
  { name: 'Tisch', kind: 'moebel', w: 3, h: 2 },
  { name: 'Schrank', kind: 'moebel', w: 3, h: 1 },
  { name: 'Bücherregal', kind: 'moebel', w: 3, h: 1, brief: 'Bücher' },
  { name: 'Kamin', kind: 'moebel', w: 3, h: 1 },
  small('Falle', 'falle'),
  { ...small('Fallgrube', 'falle'), brief: 'Grube' },
  small('Geröll', 'geroell'),
  { name: 'Treppe', kind: 'treppe', w: 2, h: 2 },
  small('Schatz', 'schatz'),
  { ...small('Speerfalle', 'falle'), brief: 'Speere' },
  { ...small('Steinschlag', 'falle'), brief: 'Steine' },
  small('Thron', 'moebel'),
  { name: 'Grab', kind: 'moebel', w: 3, h: 2 },
  { name: 'Waffenregal', kind: 'moebel', w: 3, h: 1, brief: 'Waffen' },
  { name: 'Folterbank', kind: 'moebel', w: 3, h: 2, brief: 'Folter' },
  { name: 'Alchemistentisch', kind: 'moebel', w: 3, h: 2, brief: 'Alchemie' },
  { name: 'Zaubertisch', kind: 'moebel', w: 3, h: 2, brief: 'Zauber' },
  { ...small('Möbel', 'moebel'), brief: 'Anderes' },
  small('Notiz', 'notiz'),
];
/** Things of single adventures. */
export const MORE_LAID: Piece[] = THINGS_DRAWN.map(({ name, kind, w, h }) => ({ name, kind, w, h }));
/** The name a piece carries on the board: none if it says no more than its kind. */
export const ownName = (p: Piece) => (FURNITURE.includes(p.name) || MORE_LAID.includes(p) ? p.name : '');
export const labelOf = (i: Pick<Item, 'kind' | 'name'>) => i.name || ITEMS[i.kind]![1];
/** Whether pulling at a corner makes it larger. */
export const grows = (i: Item) => !i.edge && ['moebel', 'unbekannt', 'treppe', 'ding'].includes(i.kind);

export type Box = Pick<Item, 'at' | 'w' | 'h'>;
const within = ({ at: [x, y], w, h }: Box) => x >= 0 && y >= 0 && x + w <= W && y + h <= H;
/** Below 0: it does not go there. More for every square of a side that stands at a wall. */
function score(q: Quest, b: Box, kind: string, self?: string): number {
  if (!within(b)) return -1;
  const mine = squares(b as Item);
  const room = roomAt(q.board, ...mine[0]!);
  if (mine.some((s) => roomAt(q.board, ...s) !== room)) return -1;
  // small things may lie on furniture
  const over = kind === 'ding';
  const taken = new Set([
    ...q.items
      .filter((i) => !over && !i.edge && !['notiz', 'ding'].includes(i.kind) && i.id !== self)
      .flatMap((i) => squares(i).map(String)),
    ...q.blocks,
    ...(over ? [] : q.figs).filter((f) => f.hp > 0 && f.at).map((f) => f.at!.join()),
  ]);
  if (mine.some((s) => taken.has(String(s)))) return -1;
  const wall = (s: Square, n: Square) => n[0] < 0 || n[1] < 0 || n[0] >= W || n[1] >= H || isWall(q.board, s, n);
  const [x, y] = b.at;
  const along = (dx: number, dy: number, side: (s: Square) => boolean) =>
    mine.filter((s) => side(s) && wall(s, [s[0] + dx, s[1] + dy])).length;
  const most = Math.max(
    along(0, -1, (s) => s[1] === y),
    along(0, 1, (s) => s[1] === y + b.h - 1),
    along(-1, 0, (s) => s[0] === x),
    along(1, 0, (s) => s[0] === x + b.w - 1),
  );
  return 10 + most * 2;
}
/** The best free place at a square or right beside it; null: there is none. */
export function lay(q: Quest, a: Pick<Piece, 'w' | 'h'> & { kind?: string }, [x, y]: Square): Box | null {
  const ways = a.w === a.h ? [[a.w, a.h] as const] : [[a.w, a.h] as const, [a.h, a.w] as const];
  let best: Box | null = null;
  let top = 0;
  for (const [w, h] of ways)
    for (let dy = -2; dy <= h + 1; dy++)
      for (let dx = -2; dx <= w + 1; dx++) {
        const b: Box = { at: [x - dx, y - dy], w, h };
        if (roomAt(q.board, ...b.at) !== roomAt(q.board, x, y)) continue;
        const on = dx >= 0 && dy >= 0 && dx < w && dy < h;
        const n = score(q, b, a.kind ?? 'moebel') - Math.hypot(dx - (w - 1) / 2, dy - (h - 1) / 2) * 0.4 - (on ? 0 : 6);
        if (n > top) [best, top] = [b, n];
      }
  return best;
}
/** Moved or turned: as close as it goes, but inside a room. */
export function fit(q: Quest, i: Item, want: Box): Box | null {
  let best: Box | null = null;
  let near = Infinity;
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const b: Box = { ...want, at: [want.at[0] + dx, want.at[1] + dy] };
      const d = Math.hypot(dx, dy);
      if (d < near && score(q, b, i.kind, i.id) >= 0) [best, near] = [b, d];
    }
  return best;
}
/** Pulled at a corner towards a point: the corner across stays, and it only grows as far as there is room. */
export function stretch(q: Quest, i: Item, east: boolean, south: boolean, [px, py]: Square): Box {
  const [x0, y0, x1, y1] = [i.at[0], i.at[1], i.at[0] + i.w, i.at[1] + i.h];
  const [ww, hh] = [east ? px - x0 : x1 - px, south ? py - y0 : y1 - py];
  let best: Box = { at: i.at, w: i.w, h: i.h };
  let near = Infinity;
  for (let h = 1; h <= Math.max(1, Math.min(6, Math.round(hh))); h++)
    for (let w = 1; w <= Math.max(1, Math.min(6, Math.round(ww))); w++) {
      const b: Box = { at: [east ? x0 : x1 - w, south ? y0 : y1 - h], w, h };
      const d = Math.hypot(w - ww, h - hh);
      if (d < near && score(q, b, i.kind, i.id) >= 0) [best, near] = [b, d];
    }
  return best;
}
/** The walls around a point on the board, the nearest first; `d` in squares. */
export function wallsAt(q: Quest, x: number, y: number): { key: string; d: number }[] {
  const at: Square = [Math.floor(x), Math.floor(y)];
  const [dx, dy] = [x - at[0], y - at[1]];
  const all: [number, string, Square][] = [
    [dx, `v:${at[0] - 1},${at[1]}`, [at[0] - 1, at[1]]],
    [1 - dx, `v:${at[0]},${at[1]}`, [at[0] + 1, at[1]]],
    [dy, `h:${at[0]},${at[1] - 1}`, [at[0], at[1] - 1]],
    [1 - dy, `h:${at[0]},${at[1]}`, [at[0], at[1] + 1]],
  ];
  return all
    .filter(([, , n]) => n[0] >= 0 && n[1] >= 0 && n[0] < W && n[1] < H && isWall(q.board, at, n))
    .map(([d, key]) => ({ key, d }))
    .sort((a, b) => a.d - b.d);
}
