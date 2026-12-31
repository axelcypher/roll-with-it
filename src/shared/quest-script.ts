/** What a scenario brings along besides the board: texts to read aloud, events, and displays of its own such as strokes of a bell. */
import { type Fig, ITEMS, type Quest, type Scene, isOpen, nameOf, roomAt, squares, W, H, living } from './quest.ts';

type Sq = [number, number];
/** All of it has to hold. Empty: only the DM decides. */
export interface When {
  start?: true;
  gauge?: string; // with `from`: this display shows at least that much; without `gauge` the round counts
  from?: number;
  open?: string; // key of a door
  shut?: string;
  seen?: Sq; // uncovered
  on?: Sq; // a hero stands there
  used?: Sq; // the chest there is open, the trap there went off
  dead?: string; // name of a monster, or its kind
  weak?: { name: string; hp: number }; // has that many body points or fewer
  fallen?: number; // so many heroes lie on the ground
  after?: string; // id of an event that happened
}
/** Monsters that come. `row` is written like a monster of an adventure. */
export interface Spawn {
  row: Record<string, unknown>;
  at: Sq[]; // taken in turn; whoever finds one taken gets the nearest free one of the same room or corridor
  n: number;
  more: number; // so many more every time the event happens again
  most: number; // so many of them may live at once, 0 = no limit
  when?: When;
}
export interface QuestEvent {
  id: string;
  name: string;
  text: string; // read aloud
  hint: string; // for the DM only
  when: When;
  every: number; // again after so many rounds or points of the display, 0 = once
  spawn: Spawn[];
  values: { name: string; to: Partial<Record<'attack' | 'defend' | 'move' | 'mind', number>>; hp: number }[];
  doors: { key: string; to: 'offen' | 'zu' }[];
  items: Record<string, unknown>[]; // as in an adventure
  blocks: string[];
  free: string[];
  reveal: Sq[];
  scene?: Omit<Scene, 'id' | 'hero'>; // for everybody, once it happens
  gauges: { id: string; by?: number; to?: number; text?: string; all?: boolean }[];
}
/** A display. With `per` it goes on by itself every round. */
export interface Gauge {
  id: string;
  name: string;
  sign: string; // as in SIGNS_OF_GAUGES
  base: number; // in the first round
  per: number;
  max: number; // 0 = no end; 1 = something to tick off
  text?: string; // words instead of a number
  all: boolean; // players see it
}
/** How often an event happened, and what its display or the round said the last time it was dealt with. */
export type Fired = Record<string, { n: number; at: number }>;

export const SIGNS_OF_GAUGES = ['glocke', 'kette', 'schluessel', 'siegel', 'uhr', 'totenkopf', 'ziel'];
export const valueOf = (g: Gauge, round: number) => Math.max(0, g.base + (round - 1) * g.per);
/** The number an event counts by. */
export const clock = (q: Quest, w: When) => {
  const g = q.gauges.find((o) => o.id === w.gauge);
  return g ? valueOf(g, q.round) : q.round;
};
/** Monsters that go by their kind get a number once everybody sees them. */
export const goesBy = (f: Fig, name: string) => f.name === name || (f.kind === name && f.name.startsWith(name));
export function holds(q: Quest, w: When): boolean {
  const named = (name: string) => q.figs.filter((f) => f.side === 'monster' && goesBy(f, name));
  return (
    (w.from === undefined || clock(q, w) >= w.from) &&
    (!w.open || q.doors.includes(w.open)) &&
    (!w.shut || !q.doors.includes(w.shut)) &&
    (!w.seen || isOpen(q, w.seen)) &&
    (!w.on || living(q, 'held').some((f) => f.at.join() === w.on!.join())) &&
    (!w.used || q.items.some((i) => i.used && squares(i).some((s) => s.join() === w.used!.join()))) &&
    (!w.dead || named(w.dead).some((f) => !f.hp)) &&
    (!w.weak || named(w.weak.name).some((f) => f.hp <= w.weak!.hp)) &&
    (!w.fallen || q.figs.filter((f) => f.side === 'held' && !f.hp).length >= w.fallen) &&
    (!w.after || !!q.fired[w.after]?.n)
  );
}
/** Whether the DM has to deal with an event now. Follows from the game alone, so a step back takes it back as well. */
export function isDue(q: Quest, e: QuestEvent): boolean {
  if (!Object.keys(e.when).length || !holds(q, e.when)) return false;
  const last = q.fired[e.id];
  if (!last) return true;
  if (!e.every) return false;
  const part = (n: number) => Math.floor((n - (e.when.from ?? 1)) / e.every);
  return part(clock(q, e.when)) > part(last.at);
}
export const dueNow = (q: Quest) => q.script.filter((e) => isDue(q, e));
/** The next events that only wait for a number, the nearest first; `left` is how far that is. */
export function ahead(q: Quest): { e: QuestEvent; at: number; left: number }[] {
  return q.script
    .flatMap((e) => {
      if (e.when.from === undefined || isDue(q, e)) return [];
      const { when, every } = e;
      const from = when.from!;
      const [now, last] = [clock(q, when), q.fired[e.id]];
      if (last && !every) return [];
      const at = now < from ? from : every ? from + (Math.floor((now - from) / every) + 1) * every : null;
      return at === null ? [] : [{ e, at, left: at - now }];
    })
    .sort((a, b) => a.left - b.left);
}
/** How many of a group come now. */
export function coming(q: Quest, e: QuestEvent, s: Spawn): number {
  if (s.when && !holds(q, s.when)) return 0;
  const n = s.n + s.more * (q.fired[e.id]?.n ?? 0);
  const here = q.figs.filter((f) => f.from === e.id && f.hp > 0).length;
  return s.most ? Math.max(0, Math.min(n, s.most - here)) : n;
}
/** The square itself, or the nearest free one that is in the same room or corridor. */
export function freeNear(q: Quest, at: Sq): Sq | null {
  const taken = new Set([
    ...q.blocks,
    ...q.figs.filter((f) => f.at && f.hp > 0).map((f) => f.at!.join()),
    ...q.items.filter((i) => ITEMS[i.kind]?.[2]).flatMap((i) => squares(i).map((s) => s.join())),
  ]);
  const room = roomAt(q.board, ...at);
  const queue: Sq[] = [at];
  const known = new Set([at.join()]);
  for (const s of queue) {
    if (!taken.has(s.join())) return s;
    for (const [dx, dy] of [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ] as const) {
      const n: Sq = [s[0] + dx, s[1] + dy];
      if (n[0] < 0 || n[1] < 0 || n[0] >= W || n[1] >= H || known.has(n.join()) || roomAt(q.board, ...n) !== room) continue;
      known.add(n.join());
      queue.push(n);
    }
  }
  return null;
}

const door = (key: string) => {
  const [x, y] = key.slice(2).split(',').map(Number) as Sq;
  return `${nameOf([x, y])}/${nameOf(key[0] === 'v' ? [x + 1, y] : [x, y + 1])}`;
};
/** When an event comes, for the DM. */
export function whenText(q: Quest, w: When, every = 0): string {
  const g = q.gauges.find((o) => o.id === w.gauge);
  const parts = [
    w.start && 'zu Beginn',
    w.from !== undefined && `${g ? g.name : 'Runde'} ${w.from}${every ? (every === 1 ? ', dann jedes Mal' : `, dann alle ${every}`) : ''}`,
    w.open && `Tür ${door(w.open)} offen`,
    w.shut && `Tür ${door(w.shut)} zu`,
    w.seen && `${nameOf(w.seen)} aufgedeckt`,
    w.on && `Held auf ${nameOf(w.on)}`,
    w.used && `Truhe oder Falle ${nameOf(w.used)} benutzt`,
    w.dead && `${w.dead} besiegt`,
    w.weak && `${w.weak.name} hat höchstens ${w.weak.hp}`,
    w.fallen && (w.fallen === 1 ? 'ein Held gefallen' : `${w.fallen} Helden gefallen`),
    w.after && `nach „${q.script.find((e) => e.id === w.after)?.name ?? w.after}“`,
  ].filter(Boolean);
  return parts.join(', ') || 'wann du willst';
}
export const spawnName = (s: Spawn) => String(s.row.name || s.row.art);
/** What an event does besides its text and its monsters. */
export function effects(q: Quest, e: QuestEvent): string[] {
  const label = { attack: 'Angriff', defend: 'Abwehr', move: 'Bewegung', mind: 'Intelligenz' };
  return [
    ...(e.scene ? [`Alle sehen: „${e.scene.title}“`] : []),
    ...e.values.map((v) =>
      [
        `${v.name}:`,
        [
          ...Object.entries(v.to).map(([k, n]) => `${label[k as keyof typeof label]} ${n}`),
          ...(v.hp ? [`Körperkraft ${v.hp > 0 ? '+' : '−'}${Math.abs(v.hp)}`] : []),
        ].join(', '),
      ].join(' '),
    ),
    ...e.doors.map((d) => `Tür ${door(d.key)} ${d.to === 'offen' ? 'geht auf' : 'fällt zu'}`),
    ...(e.reveal.length ? [`Aufgedeckt: ${e.reveal.map(nameOf).join(', ')}`] : []),
    ...(e.blocks.length ? [`Gesperrt: ${e.blocks.map((k) => nameOf(k.split(',').map(Number) as Sq)).join(', ')}`] : []),
    ...(e.free.length ? [`Wieder frei: ${e.free.map((k) => nameOf(k.split(',').map(Number) as Sq)).join(', ')}`] : []),
    ...e.items.map((i) => `Neu: ${i.name || ITEMS[String(i.art)]?.[1]}`),
    ...e.gauges.map((c) => {
      const name = q.gauges.find((g) => g.id === c.id)?.name ?? c.id;
      const to = [
        c.by && `${c.by > 0 ? '+' : '−'}${Math.abs(c.by)}`,
        c.to !== undefined && String(c.to),
        c.text,
        c.all === true && 'jetzt für alle',
        c.all === false && 'nur noch für dich',
      ];
      return `${name}: ${to.filter(Boolean).join(', ')}`;
    }),
  ];
}
