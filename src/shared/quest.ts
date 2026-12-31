/** HeroQuest beside the table: the printed board, who stands where, and which moves a monster may make. */

export const W = 26;
export const H = 19;
/** The rooms as they are printed on the front of the board: first and last column and row. Everything else is corridor. */
export const ROOMS: [number, number, number, number][] = [
  [1, 1, 4, 3],
  [5, 1, 8, 3],
  [9, 1, 11, 5],
  [14, 1, 16, 5],
  [17, 1, 20, 4],
  [21, 1, 24, 4],
  [1, 4, 4, 8],
  [5, 4, 8, 8],
  [17, 5, 20, 8],
  [21, 5, 24, 8],
  [10, 7, 15, 11],
  [1, 10, 4, 13],
  [5, 10, 6, 12],
  [7, 10, 8, 12],
  [17, 10, 20, 13],
  [21, 10, 24, 13],
  [1, 14, 4, 17],
  [5, 13, 8, 17],
  [9, 13, 11, 17],
  [14, 13, 17, 17],
  [18, 14, 20, 17],
  [21, 14, 24, 17],
];
/** What the floor of each room looks like, in the order of ROOMS: how a photo from any side is read. */
export const FLOORS = [
  'ziegelrot',
  'rot-grau gewürfelt',
  'petrolblau',
  'leuchtend rot mit Rissen',
  'blaulila',
  'braun-orange gemischt',
  'violett',
  'beigegelb mit Rissen',
  'orangebraune Ziegel',
  'gelbgrün',
  'dunkelgrau, der größte Raum in der Mitte',
  'gelb-braun gestreift',
  'graublau, klein',
  'blassgrün, klein',
  'grau-rötlich gewürfelt',
  'gelborange',
  'hellgrau-violett',
  'hellrot-weiß gewürfelt',
  'goldorange Steine',
  'rot',
  'orange-violett',
  'olivgrün',
];

export interface Fig {
  id: string;
  side: 'held' | 'monster';
  name: string;
  short: string; // on the board
  at: [number, number] | null; // null = not on the board
  hp: number;
  max: number;
  mind: number;
  move: number; // squares; of monsters only
  attack: number;
  defend: number;
}
export interface Move {
  id: string;
  from: [number, number];
  to: [number, number];
  first: 'ziehen' | 'angreifen';
  target: string | null; // id of a hero
  say: string;
}
export type Mind = 'hand' | 'claude' | 'astra';
/** A photo of the real board; the picture itself and how things stood lie in the database. */
export interface Shot {
  id: number;
  round: number;
  when: 'vorher' | 'nachher';
  at: number;
}
/** A game somebody saved, or the page did before it was replaced. */
export interface Save {
  id: number;
  at: number;
  why: 'hand' | 'laden' | 'neu';
  round: number;
  heroes: string;
  monsters: number;
}
/** What the page gets: never the aim of the monsters. */
export type QuestView = Quest & { saves: Save[] };
export interface Quest {
  figs: Fig[];
  doors: string[]; // open ones: "v:x,y" is the wall to the right of a square, "h:x,y" the one below
  blocks: string[]; // "x,y": rubble or furniture nobody walks over
  want: Mind;
  /** `only`: a photo is read, nobody waits for moves. */
  ask: { id: string; at: number; photo: boolean; by: string; only?: boolean } | null;
  seen: string; // what came out of the last photo
  unsure: string[]; // ids of figures to look at again
  plan: { by: string; moves: Move[]; note: string } | null;
  trouble: string;
  run: string; // changes with every new quest
  round: number;
  shots: Shot[]; // of this quest
  log: { runde: number; helden: string; zuege: string[] }[]; // the last turns of the monsters
  aim: string; // what the monsters are up to; for the next answer only, the page never gets it
}

/** Body, mind, movement, attack, defence. Only a start: what is printed on the cards at the table counts. */
export const MONSTERS: Record<string, [short: string, hp: number, mind: number, move: number, attack: number, defend: number]> = {
  Goblin: ['G', 1, 1, 10, 2, 1],
  Ork: ['O', 2, 2, 8, 3, 2],
  Abscheulichkeit: ['A', 2, 3, 6, 3, 3],
  Schreckenskrieger: ['K', 3, 3, 7, 4, 4],
  Skelett: ['S', 1, 0, 6, 2, 2],
  Zombie: ['Z', 1, 0, 5, 2, 3],
  Mumie: ['M', 2, 0, 4, 3, 4],
  Gargoyle: ['Y', 3, 4, 6, 4, 5],
  Drache: ['D', 7, 6, 10, 5, 5],
  'Anderes Monster': ['X', 1, 1, 6, 2, 2],
};
const hero = (id: string, name: string, hp: number, mind: number, attack: number): Fig => ({
  ...{ id, side: 'held', name, short: name.slice(0, 2), at: null, hp, max: hp, mind, move: 0, attack, defend: 2 },
});
/** Joins only when somebody adds him. */
export const RANGER = hero('h5', 'Waldläufer', 5, 3, 2);
export const freshQuest = (): Quest => ({
  figs: [hero('h1', 'Barbar', 8, 2, 3), hero('h2', 'Zwerg', 7, 3, 2), hero('h3', 'Elf', 6, 4, 2), hero('h4', 'Zauberer', 4, 6, 1)],
  doors: [],
  blocks: [],
  want: 'hand',
  ask: null,
  seen: '',
  unsure: [],
  plan: null,
  trouble: '',
  run: Date.now().toString(36),
  round: 1,
  shots: [],
  log: [],
  aim: '',
});

export type QuestOp =
  | { type: 'add'; side: Fig['side']; kind: string }
  | { type: 'set'; id: string; to: Partial<Omit<Fig, 'id' | 'side'>> }
  | { type: 'hp' | 'mind'; id: string; by: number }
  | { type: 'drop'; id: string }
  | { type: 'door' | 'block'; key: string }
  | { type: 'want'; want: Mind }
  | { type: 'round'; by: number }
  | { type: 'save' }
  | { type: 'load'; id: number }
  | { type: 'accept' | 'dismiss' | 'reset' };

export const nameOf = ([x, y]: [number, number]) => String.fromCharCode(65 + x) + (y + 1);
export function squareOf(text: unknown): [number, number] | null {
  const m = /^([A-Z])(\d{1,2})$/.exec(String(text).trim().toUpperCase());
  if (!m) return null;
  const x = m[1]!.charCodeAt(0) - 65;
  const y = Number(m[2]) - 1;
  return y >= 0 && y < H ? [x, y] : null;
}
export const roomAt = (x: number, y: number) => ROOMS.findIndex(([a, b, c, d]) => x >= a && x <= c && y >= b && y <= d);
/** The key of the edge between two squares side by side. */
export const edge = ([ax, ay]: [number, number], [bx, by]: [number, number]) =>
  ax === bx ? `h:${ax},${Math.min(ay, by)}` : `v:${Math.min(ax, bx)},${ay}`;
export const isWall = (a: [number, number], b: [number, number]) => roomAt(...a) !== roomAt(...b);
const same = (a: [number, number] | null, b: [number, number] | null) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
const around = ([x, y]: [number, number]): [number, number][] =>
  (
    [
      [x, y - 1],
      [x + 1, y],
      [x, y + 1],
      [x - 1, y],
    ] as [number, number][]
  ).filter(([a, b]) => a >= 0 && a < W && b >= 0 && b < H);
const passable = (q: Quest, a: [number, number], b: [number, number]) => !isWall(a, b) || q.doors.includes(edge(a, b));
/** Side by side, and no wall or closed door between them. */
export const touches = (q: Quest, a: [number, number], b: [number, number]) => around(a).some((c) => same(c, b)) && passable(q, a, b);
export const living = (q: Quest, side: Fig['side']) =>
  q.figs.filter((f): f is Fig & { at: [number, number] } => f.side === side && !!f.at && f.hp > 0);

/** Every square a monster gets to and how far it is. Monsters pass each other, but nobody passes a hero. */
export function reach(q: Quest, f: Fig, max = f.move): Map<string, number> {
  const far = new Map<string, number>();
  if (!f.at) return far;
  const heroes = new Set(living(q, 'held').map((h) => h.at.join()));
  const queue = [f.at];
  far.set(f.at.join(), 0);
  for (const s of queue) {
    const d = far.get(s.join())!;
    if (d >= max) continue;
    for (const n of around(s)) {
      const key = n.join();
      if (far.has(key) || heroes.has(key) || q.blocks.includes(key) || !passable(q, s, n)) continue;
      far.set(key, d + 1);
      queue.push(n);
    }
  }
  return far;
}
const square = (key: string) => key.split(',').map(Number) as [number, number];
/** Where it may also stop. */
export function stops(q: Quest, f: Fig, max = f.move): Map<string, number> {
  const taken = new Set(
    living(q, 'monster')
      .filter((m) => m.id !== f.id)
      .map((m) => m.at.join()),
  );
  return new Map([...reach(q, f, max)].filter(([key]) => !taken.has(key)));
}

/** The move without any help: to the weakest hero within reach, otherwise towards the nearest one. */
export function simpleMove(q: Quest, f: Fig): Move {
  const from = f.at!;
  const heroes = living(q, 'held');
  const near = [...stops(q, f)].sort((a, b) => a[1] - b[1]);
  const hit = heroes
    .flatMap((h) => {
      const s = near.find(([key]) => touches(q, square(key), h.at));
      return s ? [{ h, to: square(s[0]), d: s[1] }] : [];
    })
    .sort((a, b) => a.h.hp - b.h.hp || a.d - b.d)[0];
  if (hit) return { id: f.id, from, to: hit.to, first: 'ziehen', target: hit.h.id, say: '' };
  // the way back from every hero, so that the square nearest to one wins
  let best = { to: from, d: Infinity };
  const all = reach(q, f, W * H);
  for (const h of heroes)
    for (const goal of around(h.at)) {
      if (!all.has(goal.join()) || !passable(q, goal, h.at)) continue;
      const back = reach(q, { ...f, at: goal }, W * H);
      for (const [key] of near) if ((back.get(key) ?? Infinity) < best.d) best = { to: square(key), d: back.get(key)! };
    }
  return { id: f.id, from, to: best.to, first: 'ziehen', target: null, say: '' };
}

/** Takes what somebody proposed as far as the rules allow it; what is missing or not allowed is replaced. */
export function planMoves(q: Quest, raw: unknown): { moves: Move[]; fixed: number } {
  const now: Quest = structuredClone(q);
  const wanted = (Array.isArray(raw) ? raw : []).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');
  const monsters = living(now, 'monster');
  const order = [...new Set([...wanted.map((w) => String(w.id)), ...monsters.map((m) => m.id)])];
  const moves: Move[] = [];
  let fixed = 0;
  for (const id of order) {
    const f = monsters.find((m) => m.id === id);
    if (!f) continue;
    const w = wanted.find((x) => String(x.id) === id);
    const to = w && (squareOf(w.nach) ?? f.at);
    const first = w?.erst === 'angreifen' ? 'angreifen' : 'ziehen';
    const target = w?.angriff ? living(now, 'held').find((h) => h.id === w.angriff) : undefined;
    const good = to && stops(now, f).has(to.join()) && (!w.angriff || (target && touches(now, first === 'ziehen' ? to : f.at, target.at)));
    const move: Move = good
      ? {
          id,
          from: f.at,
          to,
          first,
          target: target?.id ?? null,
          say: String(w.satz ?? '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 160),
        }
      : simpleMove(now, f);
    if (!good && w) fixed++;
    f.at = move.to;
    moves.push(move);
  }
  return { moves, fixed };
}
