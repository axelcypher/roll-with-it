/** A game against the tomb: the server applies every step here, the page asks here what is possible. */
import {
  EVENTS,
  type EventId,
  KINDS,
  type Kind,
  type KindId,
  PLOYS,
  type Side,
  type Todo,
  TEAM,
  TEAM_SIZE,
  TOMB,
  type Weapon,
  isKind,
} from './data.ts';
import {
  BH,
  BW,
  DOORS,
  type Disc,
  type Door,
  G,
  HALF,
  LIGHT,
  type Open,
  PADR,
  PADS,
  type Point,
  type Reach,
  cross,
  doorSeg,
  flood,
  gap,
  gx,
  hyp,
  look,
  near,
  segDist,
  solids,
} from './geo.ts';

export interface Fig extends Disc {
  id: string;
  kind: KindId;
  side: Side;
  name: string;
  w: number;
  order: 'O' | 'D';
  ready: boolean;
  out?: boolean;
  guard?: boolean;
  countered?: boolean;
  trail?: Point[];
  used?: number[]; // weapons that work only once
  slow?: boolean; // one action point less until the end of its next activation
  rose?: boolean; // stood up again in this turning point
}
export interface Mark {
  id: number;
  x: number;
  y: number;
  by?: string | null;
  gone?: boolean;
}
export interface Hit {
  v: number | 'D';
  g: number; // 0 nothing, 1 a hit, 2 a critical one
  off?: boolean;
  block?: boolean;
  u?: 'hieb' | 'block' | 'weg';
}
export interface Dice {
  t: 'shoot' | 'fight';
  a: string;
  b: string;
  wi: number;
  wj: number;
  ws: number[];
  cover: boolean;
  dark: boolean;
  d: number;
  st: 0 | 1 | 2;
  atk: number[];
  def: (number | 'D')[];
  guard?: boolean;
  re?: boolean; // paid for with a command point
  free?: boolean; // because of a ploy
  A?: Hit[];
  B?: Hit[];
  turn: 'a' | 'b';
  end?: boolean;
  say: string[];
}
export type Move = 'repo' | 'dash' | 'charge' | 'fallback';
export type Deed = Move | 'shoot' | 'fight' | 'door' | 'breach' | 'pick' | 'guard';
export interface Game {
  tp: number;
  cp: number;
  threat: number;
  phase: 'aufbau' | 'strategie' | 'kampf' | 'ende' | 'sieg' | 'verloren';
  turn: Side;
  counter: boolean;
  figs: Fig[];
  open: Open;
  marks: Mark[];
  found: boolean;
  act: { id: string; ap: number; max: number; did: Deed[]; counter: boolean; shot: number; left?: number; cheap?: boolean } | null;
  dice: Dice | null;
  npo: {
    id: string;
    steps: string[]; // since the last dice
    end: { t: 'shoot' | 'fight'; e: string } | null;
    moved: boolean;
    ap: number;
    did: Todo[];
  } | null;
  ploys: number[];
  tactic: 'O' | 'D';
  events: EventId[];
  deck: 'app' | 'echt'; // who draws the event cards
  strat: { a: number; b: number; mine: boolean; came: string[]; draw: number; told: string[] } | null;
  log: string[];
  note: string;
}
/** What the server sends: the game and which step it is after. */
export interface KillView {
  rev: number;
  run: number;
  back: boolean; // there is a step to take back
  games: { run: number; at: number; tp: number; phase: Game['phase'] }[];
  game: Game | null;
}
export type Op = { do: string } & Record<string, unknown>;
export type Roll = () => number;

export const kindOf = (f: Fig): Kind => KINDS[f.kind];
export const fig = (s: Game, id: string): Fig => s.figs.find((f) => f.id === id)!;
export const alive = (s: Game, side?: Side) => s.figs.filter((f) => !f.out && (!side || f.side === side));
const other = (side: Side): Side => (side === 'dw' ? 'nec' : 'dw');
export const lame = (f: Fig) => f.w < kindOf(f).w / 2;
export const hurt = (s: Game, f: Fig) => lame(f) && !(f.side === 'dw' && s.ploys.includes(3));
export const speed = (s: Game, f: Fig) => kindOf(f).move - (hurt(s, f) ? 2 : 0);
export const grade = (s: Game) => (s.threat > 10 ? 3 : s.threat > 5 ? 2 : s.threat ? 1 : 0);
export const inches = (n: number) => (Math.round(n * 10) / 10).toString().replace('.', ',') + ' Zoll';
export const foesNear = (s: Game, f: Fig) => alive(s, other(f.side)).filter((e) => near(f, e, s.open));
export const needs = (s: Game, f: Fig, w: Weapon) => Math.min(6, w.h + (hurt(s, f) ? 1 : 0));
const MIDDLE = gx(3); // above it the tomb is at home, below it the team
const START = gx(5);
const LIMIT = 10;
export const MAX_THREAT = 15;

const say = (s: Game, t: string) => {
  s.note = t;
  s.log = [t, ...s.log].slice(0, 60);
};
const alarm = (s: Game, n = 1) => {
  const asleep = !s.threat;
  s.threat = Math.max(0, Math.min(MAX_THREAT, s.threat + n));
  if (asleep !== !s.threat) for (const f of alive(s, 'nec')) f.ready = asleep;
};

export function valid(s: Game, f: Fig, e: Fig) {
  const v = look(f, e, s.open);
  return { ...v, ok: v.see && !(e.order === 'D' && v.cover) && !alive(s, f.side).some((p) => p.id !== f.id && near(p, e, s.open)) };
}
const guns = (f: Fig, t: Weapon['t']) =>
  kindOf(f)
    .ws.map((w, i) => ({ ...w, i }))
    .filter((w) => w.t === t);
/** The guns that reach that far and that may be used after what the figure has done. */
function ready(s: Game, f: Fig, d: number, all = true) {
  const act = all && s.act?.id === f.id ? s.act : null;
  const did = act?.did ?? [];
  const last = did.includes('shoot') ? kindOf(f).ws[act!.shot] : null;
  const moved = did.filter((k) => k === 'repo' || k === 'dash' || k === 'charge' || k === 'fallback');
  return guns(f, 'r')
    .map((w) => ({ ...w, cost: last && ((w.big && last.big) || w.once || last.once) ? 2 : 1 }))
    .filter(
      (w) =>
        (!w.rng || d <= w.rng) &&
        !(w.once && f.used?.includes(w.i)) &&
        (!w.after || (!s.dice?.guard && moved.every((k) => k === w.after))) &&
        (!act || act.ap >= w.cost),
    );
}
export const shots = (s: Game, f: Fig) =>
  foesNear(s, f).length
    ? []
    : alive(s, other(f.side))
        .map((e) => ({ e, v: valid(s, f, e) }))
        .filter(({ v }) => v.ok && ready(s, f, v.d).length);
const doorsNear = (f: Fig, k: Door['k']) =>
  DOORS.filter((o) => o.k === k && segDist(f.x, f.y, doorSeg(o)) - f.r <= 1).sort(
    (a, b) => hyp(a.x - f.x, a.y - f.y) - hyp(b.x - f.x, b.y - f.y),
  );
/** Whoever has the tools breaks through faster, but not while charging or shooting. */
const breachCost = (s: Game, f: Fig) =>
  guns(f, 'r').some((w) => (w.p ?? 0) > 1) && !s.act?.did.some((k) => k === 'charge' || k === 'shoot') ? 1 : 2;
/** What is left of a move that was interrupted to open a hatch. */
const onward = (s: Game): Move | null => {
  const a = s.act;
  const k = a?.did.at(-2);
  return a?.did.at(-1) === 'door' && (a.left ?? 0) >= 0.5 && (k === 'repo' || k === 'dash') ? k : null;
};
const markNear = (s: Game, f: Fig) => s.marks.find((m) => !m.by && !m.gone && hyp(m.x - f.x, m.y - f.y) - f.r - 0.4 <= 1);

/** Everything a figure could do, and why it can not. */
export function options(s: Game, f: Fig): { k: Deed; n: string; c: number; text: string; why: string }[] {
  const a = s.act!;
  const did = (...k: Deed[]) => a.did.filter((x) => k.includes(x)).length;
  const melee = foesNear(s, f).length > 0;
  // twice shooting or twice fighting, but not both
  const again = (k: Deed, o: Deed) => did(k) < 2 && !(did(k) === 1 && did(o) > 1);
  const mv = a.counter ? Math.min(2, speed(s, f)) : speed(s, f);
  const close = melee ? 'Feind zu nah' : '';
  const attack = f.order === 'D' ? 'nur mit Offensivbefehl' : '';
  const cheap = breachCost(s, f) < 2;
  const L: [Deed, string, number, string, string][] = [
    [
      'repo',
      'Positionswechsel',
      1,
      `${mv} Zoll`,
      close || (did('repo') ? 'schon gemacht' : did('charge', 'fallback') ? 'nicht nach Angriff' : ''),
    ],
    [
      'dash',
      'Sprinten',
      1,
      `${a.counter ? 2 : 3} Zoll`,
      close || (did('dash') ? 'schon gemacht' : did('charge') ? 'nicht nach Angriff' : ''),
    ],
    [
      ...(['charge', 'Angriff', 1, `${a.counter ? 2 : mv + 2} Zoll an den Feind`] as const),
      (kindOf(f).sneak ? '' : attack) ||
        (a.cheap ? 'nicht nach dem Durchbruch' : '') ||
        (melee ? 'schon am Feind' : did('repo', 'dash', 'fallback', 'charge') ? 'nicht nach Bewegung' : ''),
    ],
    ['fallback', 'Rückzug', 2, `${mv} Zoll weg`, !melee ? 'kein Feind nah' : did('repo', 'charge') ? 'nicht nach Bewegung' : ''],
    [
      ...(['shoot', 'Schießen', 1, ''] as const),
      attack ||
        close ||
        (a.cheap ? 'nicht nach dem Durchbruch' : '') ||
        (did('guard') || (did('shoot') && !again('shoot', 'fight')) ? 'schon gemacht' : !shots(s, f).length ? 'kein Ziel in Sicht' : ''),
    ],
    ['fight', 'Kämpfen', 1, '', !melee ? 'kein Feind nah' : did('fight') && !again('fight', 'shoot') ? 'schon gemacht' : ''],
    ['door', 'Portal bedienen', 1, '', !doorsNear(f, 'schott').length ? 'kein Portal nah' : close || (did('door') ? 'schon gemacht' : '')],
    [
      'breach',
      'Durchbruch',
      cheap ? 1 : 2,
      cheap ? 'dann kein Schuss' : '',
      !doorsNear(f, 'bruch').some((o) => !s.open[o.id]) ? 'keine Bruchstelle nah' : close,
    ],
    ['pick', 'Marker bergen', 1, '', !markNear(s, f) ? 'kein Marker nah' : close],
    [
      'guard',
      'Wache',
      1,
      'unterbricht den Feind',
      (a.counter && 'nicht beim Kontern') || attack || close || (did('shoot', 'guard') ? 'zählt als Schießen' : ''),
    ],
  ];
  const on = onward(s);
  return L.map(([k, n, c, text, no]) => {
    if (k === on) return { k, n: 'Weitergehen', c: 0, text: `noch ${inches(a.left!)}`, why: close };
    let why = no;
    if (!why && a.counter && (did(k) || (k === 'fight' && did('shoot')) || (k === 'shoot' && did('fight')))) why = 'nicht beim Kontern';
    if (!why && a.ap < c) why = 'zu wenig AP';
    return { k, n, c, text, why };
  });
}
/** Whether somebody can be picked for the next activation. */
export const mayAct = (s: Game, f: Fig) =>
  s.phase === 'kampf' &&
  !s.dice &&
  !s.npo &&
  !s.act?.did.length &&
  !f.out &&
  f.side === 'dw' &&
  s.turn === 'dw' &&
  (s.counter ? !f.countered : f.ready);
export const isMove = (k: unknown): k is Move => k === 'repo' || k === 'dash' || k === 'charge' || k === 'fallback';
const limitOf = (s: Game, f: Fig, k: Move) =>
  onward(s) === k ? s.act!.left! : s.act?.counter ? 2 : k === 'dash' ? 3 : speed(s, f) + (k === 'charge' ? 2 : 0);
export function reachOf(s: Game, f: Fig, k: Move): Reach {
  const max = limitOf(s, f, k);
  const pals = alive(s, f.side).filter((p) => p.id !== f.id);
  return flood(f, max, { open: s.open, foes: alive(s, other(f.side)), pals, charge: k === 'charge' || k === 'fallback' });
}
export interface Goal {
  x: number;
  y: number;
  pts: Point[];
  len: number;
  legs: number[];
}
/** Where a move to this place ends, or why it can not. */
export function goalOf(s: Game, f: Fig, k: Move, R: Reach, x: number, y: number): Goal | string {
  const jump = jumpOf(s, f, k);
  const foes = alive(s, other(f.side));
  const ends = (to: Point) => {
    const c = { x: to[0], y: to[1], r: f.r };
    const at = foes.some((e) => near(c, e, s.open));
    if (k === 'charge') return at ? '' : 'Ein Angriff muss höchstens 1 Zoll vor einem Feind enden.';
    return at ? `${k === 'fallback' ? 'Der Rückzug' : 'Der Zug'} darf nicht neben einem Feind enden.` : '';
  };
  if (jump && hyp(jump[0] - x, jump[1] - y) < PADR)
    return ends(jump) || { x: jump[0], y: jump[1], pts: [[f.x, f.y], jump], len: 0, legs: [] };
  const n = R.snap(x, y);
  if (n < 0) return `Da kommt ${f.name} nicht hin (Luftlinie ${inches(hyp(x - f.x, y - f.y))}).`;
  const to = R.at(n);
  const pts = R.path(n);
  return (
    ends(to) || {
      ...{ x: to[0], y: to[1], pts, len: R.g[n] },
      legs: pts.slice(1).map((q, i) => Math.ceil(hyp(q[0] - pts[i][0], q[1] - pts[i][1]) - 0.02)),
    }
  );
}
/** The other teleport pad, for somebody who stands on one of them. */
export function jumpOf(s: Game, f: Fig, k: Move): Point | null {
  if (s.tp < 2 || k === 'dash' || s.act?.counter || onward(s)) return null;
  const i = PADS.findIndex(([x, y]) => hyp(x - f.x, y - f.y) + f.r <= PADR + 0.3);
  return i < 0 ? null : PADS[1 - i];
}

// --- dice ---
export function grades(s: Game, vals: number[], w: Weapon, f: Fig, dark = false): Hit[] {
  const need = needs(s, f, w);
  const o: Hit[] = vals.map((v) => ({ v, g: v === 1 ? 0 : v >= (w.leth ?? 6) ? 2 : v >= need ? 1 : 0 }));
  if (dark) {
    for (const x of o) if (x.g === 2) x.g = 1;
    const x = o.find((q) => q.g);
    if (x) Object.assign(x, { g: 0, off: true });
    return o;
  }
  const up = (from: number, to: number) => {
    const x = o.find((q) => q.g === from);
    if (x) x.g = to;
  };
  if (o.some((x) => x.g === 2)) {
    if (w.pun) up(0, 1);
    if (w.rend) up(1, 2);
  } else if (w.sev) up(1, 2);
  return o;
}
/** What one hit takes from somebody. */
function bite(s: Game, e: Fig, d: number, melee: boolean) {
  if (melee && d >= 3 && kindOf(e).tough) return d - 1;
  return e.side === 'dw' && d >= 4 && s.ploys.includes(2) && e.y + e.r < MIDDLE ? d - 1 : d;
}
const defenders = (s: Game, D: Dice) => {
  const w = kindOf(fig(s, D.a)).ws[D.wi];
  const crit = grades(s, D.atk, w, fig(s, D.a), D.dark).some((x) => x.g === 2);
  const p = Math.max(w.p ?? 0, crit ? (w.pcrit ?? 0) : 0) - (kindOf(fig(s, D.b)).shield ? 1 : 0);
  return Math.max(0, 3 - Math.max(0, p));
};
/** What comes out of a shot when the defender blocks as well as possible. */
export function outcome(s: Game, D: Dice) {
  const f = fig(s, D.a);
  const e = fig(s, D.b);
  const w = kindOf(f).ws[D.wi];
  const A = grades(s, D.atk, w, f, D.dark);
  const B: Hit[] = D.def.map((v) => ({ v, g: v === 'D' ? 1 : v === 6 ? 2 : v >= kindOf(e).save && v > 1 ? 1 : 0 }));
  const count = (L: Hit[], g: number) => L.filter((x) => x.g === g).length;
  const [N, C, n, c] = [count(A, 1), count(A, 2), count(B, 1), count(B, 2)];
  const d = w.d.map((x) => bite(s, e, x, false));
  let best = { dmg: Infinity, normal: 0, crit: 0 };
  for (let cc = 0; cc <= Math.min(c, C); cc++)
    for (let two = 0; two <= Math.min(n >> 1, C - cc); two++) {
      if (w.brut && two) continue;
      const cn = Math.min(c - cc, N);
      const nn = w.brut ? 0 : Math.min(n - 2 * two, N - cn);
      const dmg = (N - cn - nn) * d[0] + (C - cc - two) * d[1];
      if (dmg < best.dmg) best = { dmg, normal: cn + nn, crit: cc + two };
    }
  const left = [0, best.normal, best.crit];
  for (const x of A) if (x.g && left[x.g]-- > 0) x.block = true;
  const dmg = best.dmg + (w.dev ?? 0) * C;
  return { A, B, dmg, hits: A.filter((x) => x.g && !x.block).map((x) => d[x.g - 1]), left: Math.max(0, e.w - dmg) };
}
export const leftOf = (L: Hit[] = []) => L.filter((x) => x.g && !x.u);
/** Whoever strikes next in a fight, and whether a hit of theirs can block one. */
export function striker(s: Game) {
  const D = s.dice!;
  const a = D.turn === 'a';
  const [m, y] = [fig(s, a ? D.a : D.b), fig(s, a ? D.b : D.a)];
  const [w, yw] = [kindOf(m).ws[a ? D.wi : D.wj], kindOf(y).ws[a ? D.wj : D.wi]];
  const [mine, theirs] = a ? [D.A, D.B] : [D.B, D.A];
  const brut = yw.brut === 1 || (yw.brut === 2 && !a);
  return { m, y, w, mine: mine!, theirs: theirs!, blocks: (g: number) => leftOf(theirs).some((q) => q.g <= g) && !(brut && g < 2) };
}
/** Which dice a ploy lets somebody roll anew without a command point. */
export function freeRoll(s: Game): 'atk' | 'def' | null {
  const D = s.dice;
  if (!D?.st || D.free) return null;
  const [f, e] = [fig(s, D.a), fig(s, D.b)];
  if (f.side === 'dw') return s.ploys.includes(0) && e.order === s.tactic && !tooDark(s, D) ? 'atk' : null;
  return D.t === 'shoot' && D.st === 2 && D.def.some((v) => v !== 'D') && s.ploys.includes(1) && e.y - e.r > MIDDLE ? 'def' : null;
}
const tooDark = (s: Game, D: Dice) => D.t === 'shoot' && D.d > 8 && s.events.includes('dark');
export function paidRoll(s: Game): 'atk' | 'def' | null {
  const D = s.dice;
  if (!D?.st || D.re || !s.cp) return null;
  if (fig(s, D.a).side === 'dw') return tooDark(s, D) ? null : 'atk';
  return D.t === 'fight' || (D.st === 2 && D.def.some((v) => v !== 'D')) ? 'def' : null;
}
export const guards = (s: Game) =>
  s.npo
    ? alive(s, 'dw').filter((g) => {
        const e = fig(s, s.npo!.id);
        if (!g.guard || e.out) return false;
        const v = look(g, e, s.open);
        return v.see && !foesNear(s, g).length && ready(s, g, v.d, false).length > 0;
      })
    : [];

const make = (s: Game, kind: KindId, x: number, y: number, more: Partial<Fig> = {}): Fig => {
  const k = KINDS[kind];
  const nr = s.figs.reduce((n, f) => (f.kind === kind ? Math.max(n, Number(/\d+$/.exec(f.name)?.[0] ?? 1)) : n), 0) + 1;
  const id = 'f' + (1 + Math.max(0, ...s.figs.map((f) => Number(f.id.slice(1)))));
  return {
    id,
    kind,
    side: k.side,
    x,
    y,
    r: k.base / 50.8,
    w: k.w,
    order: 'D',
    ready: true,
    name: k.side === 'dw' ? k.n : `${k.n} ${nr}`,
    ...more,
  };
};
const kindBy = (n: number): KindId => (n < 4 ? 'scarab' : n < 7 ? 'macro' : n < 11 ? 'warrior' : 'crawler');
const free = (s: Game, c: Disc, room = 0.1) =>
  c.x >= c.r &&
  c.y >= c.r &&
  c.x <= BW - c.r &&
  c.y <= BH - c.r &&
  !solids(s.open).some((w) => segDist(c.x, c.y, w) < c.r + HALF) &&
  !LIGHT.some((t) => hyp(t.x - c.x, t.y - c.y) < t.r + c.r * 0.7) &&
  alive(s).every((g) => hyp(g.x - c.x, g.y - c.y) > g.r + c.r + room);
/** The rooms with a marker, as far as they belong to the tomb. */
const ROOMS = [
  [0, 2],
  [2, 5],
  [5, 7],
];
function hide(s: Game, kind: KindId, room: number, die: Roll) {
  const [from, to] = ROOMS[room % ROOMS.length];
  const r = KINDS[kind].base / 50.8;
  const spots: Point[] = [];
  for (let x = gx(from) + r; x < Math.min(BW, gx(to)) - r; x += 0.5)
    for (let y = gx(1) + r; y < MIDDLE - r; y += 0.5)
      if (
        free(s, { x, y, r }, 0.8) &&
        solids(s.open).some((w) => segDist(x, y, w) < r + HALF + 1) &&
        s.marks.every((m) => hyp(m.x - x, m.y - y) > r + 0.5)
      )
        spots.push([x, y]);
  const n = (die() - 1) * 36 + (die() - 1) * 6 + die() - 1;
  const [x, y] = spots[n % spots.length] ?? [gx(from) + G, gx(2)];
  s.figs.push(make(s, kind, x, y));
}
/** A new game before the first turn. */
export function fresh(team: KindId[], deck: Game['deck'], die: Roll): Game {
  const s: Game = {
    ...{
      tp: 1,
      cp: 2,
      threat: 0,
      phase: 'aufbau',
      turn: 'dw',
      counter: false,
      figs: [],
      open: {},
      found: false,
      act: null,
      dice: null,
      npo: null,
    },
    marks: [
      [gx(0.5), gx(3.5)],
      [gx(3) - 0.3, gx(3)],
      [gx(5.5), gx(2.5)],
    ].map(([x, y], id) => ({ id, x, y })),
    ...{ ploys: [], tactic: 'D', events: [], deck, strat: null, log: [], note: '' },
  };
  team.forEach((k, i) => s.figs.push(make(s, k, 3.5 + (i * (BW - 7)) / Math.max(1, team.length - 1), 22.2)));
  const d3 = () => Math.ceil(die() / 2);
  const many = d3() + d3() + 3;
  for (let i = 0; i < many; i++) hide(s, kindBy(die() + die()), i, die);
  return s;
}

// --- steps ---
function harm(s: Game, f: Fig, n: number) {
  const had = f.w;
  f.w = Math.max(0, f.w - n);
  if (f.w || !had) return;
  f.out = true;
  f.guard = false;
  for (const m of s.marks) if (m.by === f.id) m.by = null;
}
/** Damage from the dice. Some of the tomb stand up again; then the action is over for both. */
function wound(s: Game, f: Fig, n: number, die: Roll) {
  harm(s, f, n);
  if (!f.out || f.side !== 'nec' || f.rose || !s.events.includes('rise')) return '';
  f.rose = true;
  if (die() < 4) return '';
  Object.assign(f, { out: false, w: 1, ready: false, slow: true });
  return ` ${f.name} steht mit 1 Wunde wieder auf.`;
}
/** Some machines burst when somebody close brings them down. */
function burst(s: Game, e: Fig, by: Fig, die: Roll) {
  if (!e.out || e.kind !== 'macro' || by.out || gap(e, by) > 2) return '';
  const n = Math.ceil(die() / 2);
  if (n < 2) return '';
  harm(s, by, n);
  return ` ${e.name} platzt: ${n} Schaden an ${by.name}.`;
}
/** One hit on a figure of the tomb may slip past. */
const slip = (s: Game, e: Fig, d: number, die: Roll) => (e.side === 'nec' && d >= 3 && s.events.includes('shift') && die() > 4 ? d - 1 : d);
const canCounter = (s: Game, side: Side) =>
  alive(s, side).some((f) => !f.ready && !f.countered && (side === 'dw' || (f.order === 'O' && s.threat > 0)));
function pass(s: Game, from: Side) {
  s.counter = false;
  const to = other(from);
  const can = (side: Side) => alive(s, side).some((f) => f.ready);
  if (can(to)) s.turn = to;
  else if (can(from)) {
    s.counter = canCounter(s, to);
    s.turn = s.counter ? to : from;
  } else s.phase = 'ende';
}
function finish(s: Game) {
  const f = fig(s, s.act!.id);
  if (s.act!.counter) f.countered = true;
  else f.ready = f.slow = false;
  s.act = s.dice = null;
  pass(s, 'dw');
}
function finishTomb(s: Game) {
  const n = s.npo!;
  const f = fig(s, n.id);
  if (s.counter) f.countered = true;
  else f.ready = f.slow = false;
  if (!n.end && (n.steps.length || !n.did.length)) say(s, `${f.name} ${n.steps.join(', ') || 'wartet'}.`);
  s.npo = s.dice = null;
  pass(s, 'nec');
}
function walk(s: Game, f: Fig, to: Goal) {
  if (!to.legs.length) {
    // whoever stands on the other pad changes places
    const there = alive(s).find((g) => g !== f && hyp(g.x - to.x, g.y - to.y) < g.r + f.r);
    if (there) {
      [there.x, there.y] = [f.x, f.y];
      carry(s, there);
    }
  }
  [f.x, f.y] = [to.x, to.y];
  f.trail = to.pts;
  carry(s, f);
}
const carry = (s: Game, f: Fig) => {
  for (const m of s.marks) if (m.by === f.id) [m.x, m.y] = [f.x, f.y];
};
function aim(s: Game, f: Fig, e: Fig, guard = false): string | void {
  const v = guard ? look(f, e, s.open) : valid(s, f, e);
  const ws = ready(s, f, v.d, !guard);
  if (!v.see || ('ok' in v && !v.ok) || !ws.length) return 'Dieses Ziel geht nicht.';
  s.dice = {
    ...{ t: 'shoot', a: f.id, b: e.id, wi: ws[0].i, wj: 0, ws: ws.map((w) => w.i), cover: v.cover, dark: v.dark, d: v.d },
    ...{ st: 0, atk: [], def: [], turn: 'a', say: [], guard },
  };
}
function brawl(s: Game, f: Fig, e: Fig) {
  const ws = guns(f, 'm').map((w) => w.i);
  s.dice = {
    ...{ t: 'fight', a: f.id, b: e.id, wi: ws[0], wj: guns(e, 'm')[0].i, ws, cover: false, dark: false, d: 0 },
    ...{ st: 0, atk: [], def: [], turn: 'a', say: [] },
  };
}
function over(s: Game, D: Dice) {
  s.dice = null;
  if (D.guard) {
    fig(s, D.a).guard = false;
    if (fig(s, s.npo!.id).out) finishTomb(s);
  } else if (s.act) {
    const w = kindOf(fig(s, D.a)).ws[D.wi];
    const last = s.act.did.includes('shoot') ? kindOf(fig(s, D.a)).ws[s.act.shot] : null;
    s.act.ap -= D.t === 'shoot' && last && ((w.big && last.big) || w.once || last.once) ? 2 : 1;
    s.act.did.push(D.t);
    if (D.t === 'shoot') s.act.shot = D.wi;
    if (fig(s, s.act.id).out) finish(s);
  } else {
    const n = s.npo!;
    n.did.push(D.t);
    // with a point left it goes on down its list
    if (--n.ap < 1 || fig(s, n.id).out || !alive(s, 'dw').length || !plan(s, fig(s, n.id), n.ap, n.did)) finishTomb(s);
  }
}
function settle(s: Game, die: Roll) {
  const D = s.dice!;
  const [f, e] = [fig(s, D.a), fig(s, D.b)];
  const w = kindOf(f).ws[D.wi];
  const o = outcome(s, D);
  const all = o.hits.reduce((n, d) => n + slip(s, e, d, die), 0) + (o.dmg - o.hits.reduce((n, d) => n + d, 0));
  const up = wound(s, e, all, die);
  let t =
    `${f.name} schießt auf ${e.name}: ${all ? all + ' Schaden' : 'kein Schaden'}${e.out ? ', ausgeschaltet' : ''}.` +
    up +
    burst(s, e, f, die);
  if (w.once) f.used = [...(f.used ?? []), D.wi];
  if (w.hot) {
    const r = die();
    if (r < w.h) {
      harm(s, f, r * 2);
      t += ` Überhitzt: ${r * 2} Schaden an ${f.name}.`;
    }
  }
  alarm(s);
  say(s, t);
  over(s, D);
}
function blow(s: Game, block: boolean, crit: boolean, die: Roll): string | void {
  const D = s.dice!;
  const { m, y, w, mine, theirs, blocks } = striker(s);
  const g = crit ? 2 : 1;
  const x = leftOf(mine).find((q) => q.g === g);
  if (!x || (block && !blocks(g))) return 'Das geht mit diesem Erfolg nicht.';
  if (block) {
    x.u = 'block';
    const gone = leftOf(theirs)
      .filter((q) => q.g <= g)
      .sort((a, b) => b.g - a.g)
      .slice(0, w.twin ? 2 : 1);
    for (const q of gone) q.u = 'weg';
    D.say.unshift(`${m.name} wehrt ${gone.length > 1 ? 'zwei' : 'einen'} Treffer ab.`);
  } else {
    x.u = 'hieb';
    const n = slip(s, y, bite(s, y, w.d[g - 1], true), die);
    const up = wound(s, y, n, die);
    D.say.unshift(`${m.name} trifft: ${n} Schaden.` + up + burst(s, y, m, die));
    if (up) return void (D.end = true);
  }
  D.turn = D.turn === 'a' ? 'b' : 'a';
  flow(s, die);
}
/** Goes on until somebody at the table has to choose. The tomb always strikes. */
function flow(s: Game, die: Roll): void {
  const D = s.dice!;
  if (fig(s, D.a).out || fig(s, D.b).out || (!leftOf(D.A).length && !leftOf(D.B).length)) return void (D.end = true);
  const { m, mine } = striker(s);
  if (!leftOf(mine).length) {
    D.turn = D.turn === 'a' ? 'b' : 'a';
    return flow(s, die);
  }
  if (m.side === 'nec')
    blow(
      s,
      false,
      leftOf(mine).some((q) => q.g === 2),
      die,
    );
}
function deed(s: Game, k: Deed, die: Roll) {
  const a = s.act!;
  const f = fig(s, a.id);
  if (k === 'breach') a.cheap = breachCost(s, f) < 2;
  a.ap -= k === 'breach' && !a.cheap ? 2 : 1;
  a.did.push(k);
  if (k === 'door') {
    const o = doorsNear(f, 'schott')[0];
    const r = die();
    s.open[o.id] = s.open[o.id] ? 0 : 1;
    if (r > 3) alarm(s);
    say(s, `${f.name} ${s.open[o.id] ? 'öffnet' : 'schließt'} ein Portal. Bedrohung: ${r} gewürfelt, ${r > 3 ? 'steigt um 1' : 'bleibt'}.`);
  } else if (k === 'breach') {
    const n = die() > 3 ? 2 : 1;
    const o = doorsNear(f, 'bruch').find((q) => !s.open[q.id])!;
    s.open[o.id] = 1;
    alarm(s, n);
    let t = `${f.name} sprengt eine Bruchstelle auf. Die Bedrohung steigt um ${n}.`;
    const side = (g: Fig) => (o.d === 'h' ? g.y > o.y : g.x > o.x);
    for (const g of alive(s)) {
      if (side(g) === side(f) || segDist(g.x, g.y, doorSeg(o)) - g.r > 1) continue;
      const r = die();
      if (r < 4) continue;
      g.slow = true;
      t += ` Trümmer treffen ${g.name}: ${Math.ceil(r / 2)} Schaden, 1 AP weniger.` + wound(s, g, Math.ceil(r / 2), die);
    }
    say(s, t);
  } else if (k === 'guard') {
    f.guard = true;
    say(s, `${f.name} hält Wache und darf einen Zug der Gruft unterbrechen.`);
  } else if (k === 'pick') {
    const m = markNear(s, f)!;
    const rest = s.marks.filter((x) => !x.gone).length - 1;
    const r = Math.ceil(die() / 2);
    if (s.found || r > rest) {
      for (const x of s.marks) x.gone = x !== m;
      m.by = f.id;
      say(s, s.found ? `${f.name} trägt den Transponder.` : `W3: ${r}. ${f.name} hat den Transponder! Jetzt über die eigene Kante hinaus.`);
      s.found = true;
      carry(s, f);
    } else {
      m.gone = true;
      say(s, `W3: ${r}, nötig war mehr als ${rest}. Hier ist nichts, der Marker kommt weg.`);
    }
  }
}

/** The tomb moves by the fixed list of its mission pack. */
function tomb(s: Game) {
  const foes = alive(s, 'dw');
  const L = alive(s, 'nec').filter((f) => (s.counter ? !f.ready && !f.countered && f.order === 'O' : f.ready));
  const rank = (f: Fig) => (foesNear(s, f).length || shots(s, f).length ? 0 : 10) + Math.min(...foes.map((e) => gap(f, e))) / 30;
  if (!L.length) return pass(s, 'nec');
  const f = L.map((q) => [rank(q), q] as const).sort((a, b) => a[0] - b[0])[0][1];
  plan(s, f, s.counter ? 1 : kindOf(f).apl - (f.slow ? 1 : 0), []);
}
/** What it does until the next dice. False: nothing more after what it did. */
function plan(s: Game, f: Fig, ap: number, done: Todo[]): boolean {
  const foes = alive(s, 'dw');
  const k = kindOf(f);
  const steps: string[] = [];
  const from: Point = [f.x, f.y];
  const trail: Point[] = [from];
  const mv = Math.min(speed(s, f), s.counter ? 2 : 99);
  let end: NonNullable<Game['npo']>['end'] = null;
  const did = new Set(done);
  const moved = () => did.has('repo') || did.has('charge') || did.has('fallback');
  const fired = did.has('shoot');
  const pals = alive(s, 'nec').filter((p) => p !== f);
  const area = (max: number, charge = false) => flood(f, max, { open: s.open, foes, pals, charge });
  const go = (R: Reach, n: number) => {
    trail.push(...R.path(n).slice(1));
    [f.x, f.y] = R.at(n);
    return R.g[n];
  };
  const beside = ([x, y]: Point, open: Open) => foes.some((e) => near({ x, y, r: f.r }, e, open));
  const best = (R: Reach, score: (p: Point, g: number) => number | null, step = 1) => {
    let [b, bs] = [-1, Infinity];
    for (let n = 0; n < R.N; n += step) {
      const v = R.okAt(n) ? score(R.at(n), R.g[n]) : null;
      if (v !== null && v < bs) [b, bs] = [n, v];
    }
    return b;
  };
  /** Towards the closest one of the team; hatches in the way count as open, because it can open them. */
  const closer = (R: Reach): number | 'opens' => {
    const all: Open = { ...s.open };
    for (const o of DOORS) if (o.k === 'schott') all[o.id] = 1;
    const far = flood(f, 60, { open: all, foes, charge: true });
    const goal = best(far, (p, g) => (beside(p, all) ? g : null), 2);
    if (goal < 0) return -1;
    const p = far.path(goal);
    const shut = DOORS.find(
      (o) => o.k === 'schott' && !s.open[o.id] && p.some((u, i) => i && cross(p[i - 1][0], p[i - 1][1], u[0], u[1], doorSeg(o))),
    );
    if (shut && ap >= 2 && segDist(f.x, f.y, doorSeg(shut)) - f.r <= 1) {
      s.open[shut.id] = 1;
      return 'opens';
    }
    const [tx, ty] = shut ? [shut.x, shut.y] : p[Math.min(2, p.length - 1)];
    return best(R, ([x, y], g) => hyp(x - tx, y - ty) + 0.2 * g);
  };
  /** The first thing on its list that it can do. False: nothing. */
  const next = (): boolean => {
    const melee = foesNear(s, f);
    for (const a of k.ai!) {
      if (did.has(a)) continue;
      if (a === 'fight' && melee.length) {
        end = { t: 'fight', e: melee.sort((x, y) => x.w - y.w)[0].id };
        return false;
      }
      if (a === 'shoot' && !melee.length) {
        const rate = ({ e, v }: ReturnType<typeof shots>[number]) => (e.w <= 6 ? 0 : 1000) + (v.dark ? 500 : 0) + (v.cover ? 200 : 0) + v.d;
        const t = shots(s, f).sort((x, y) => rate(x) - rate(y))[0];
        if (!t) continue;
        end = { t: 'shoot', e: t.e.id };
        return false;
      }
      if (a === 'fallback' && melee.length && ap >= 2 && !moved()) {
        const R = area(mv, true);
        const b = best(R, (p) => (beside(p, s.open) ? null : -Math.min(...foes.map((e) => hyp(e.x - p[0], e.y - p[1])))), 3);
        if (b < 0) continue;
        steps.push(`zieht sich ${inches(go(R, b))} zurück`);
        did.add(a);
        ap -= 2;
        return true;
      }
      if (a === 'charge' && !melee.length && !moved() && !did.has('dash')) {
        const R = area(s.counter ? 2 : mv + 2, true);
        const b = best(R, (p, g) => (beside(p, s.open) ? g : null));
        if (b < 0) continue;
        steps.push(`greift an, ${inches(go(R, b))}`);
        did.add(a);
        ap--;
        return true;
      }
      if (((a === 'repo' && !moved()) || (a === 'dash' && !did.has('charge'))) && !melee.length) {
        const R = area(a === 'dash' ? Math.min(3, s.counter ? 2 : 3) : mv);
        const at: Point = [f.x, f.y];
        const aims = (p: Point, g: number) => {
          [f.x, f.y] = p;
          const t = shots(s, f);
          if (!t.length) return null;
          // whoever has shot already looks for cover and keeps a target in sight
          const bare = fired && t.some((q) => !look(q.e, f, s.open).cover);
          return g + (t.every((q) => q.v.dark) ? 5 : 0) + (bare ? 20 : 0);
        };
        let b: number | 'opens' = f.kind === 'scarab' ? -1 : best(R, aims, 5);
        [f.x, f.y] = at;
        if (b === -1) b = closer(R);
        if (b === 'opens') steps.push('öffnet ein Portal');
        else if (b < 0 || R.g[b] < 0.2) continue;
        else {
          steps.push(`${a === 'dash' ? 'sprintet' : 'geht'} ${inches(go(R, b))}`);
          did.add(a);
        }
        ap--;
        return true;
      }
    }
    return false;
  };
  while (ap > 0 && next());
  if (done.length && !steps.length && !end) return false;
  if (!s.counter && !done.length) f.order = end || did.has('charge') ? 'O' : 'D';
  f.trail = trail.length > 1 ? trail : undefined;
  s.npo = { id: f.id, steps, end, moved: hyp(f.x - from[0], f.y - from[1]) > 0.2, ap, did: [...did] };
  return true;
}

// --- between the turns ---
function arrive(s: Game, kind: KindId, die: Roll): string | null {
  if (alive(s, 'nec').length >= LIMIT) return null;
  const hatches = DOORS.filter((o) => o.k === 'schott');
  const r = KINDS[kind].base / 50.8;
  const off = r + HALF + 0.15;
  const first = die() - 1;
  // when there is no room at the hatch the dice chose, the next one takes it
  for (let i = 0; i < hatches.length; i++) {
    const o = hatches[(first + i) % hatches.length];
    for (const l of [0, 0.7, -0.7, 1.4, -1.4])
      for (const side of [-1, 1]) {
        const [x, y] = o.d === 'h' ? [o.x + l, o.y + side * off] : [o.x + side * off, o.y + l];
        if (!free(s, { x, y, r })) continue;
        const f = make(s, kind, x, y);
        s.figs.push(f);
        return f.name;
      }
  }
  return null;
}
function draw(s: Game, came: string[], told: string[], die: Roll) {
  const ids = (Object.keys(EVENTS) as EventId[]).filter((e) => !s.events.includes(e));
  for (let i = ids.length - 1; i > 0; i--) {
    const j = ((die() - 1) * 6 + die() - 1) % (i + 1);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const nec = alive(s, 'nec');
  for (const e of ids) {
    if (e === 'metal') {
      const weak = nec.filter((f) => f.w < kindOf(f).w);
      if (!weak.length) continue;
      for (const f of weak) f.w = Math.min(kindOf(f).w, f.w + 2 + Math.ceil(die() / 2));
    } else if (e === 'stir') {
      if (s.threat < MAX_THREAT) alarm(s);
      else came.push(...[arrive(s, kindBy(die() + die()), die)].filter((n) => n !== null));
    } else if (e === 'maze') {
      const open = (k: Door['k']) =>
        DOORS.filter((o) => o.k === k && s.open[o.id] && !alive(s).some((f) => segDist(f.x, f.y, doorSeg(o)) < f.r));
      const shut = [...open('bruch').slice(0, 1), ...open('schott').slice(0, Math.ceil(die() / 2))];
      if (!shut.length) continue;
      for (const o of shut) s.open[o.id] = 0;
    } else if (e === 'drone') {
      const there = nec.filter((f) => f.kind === 'scarab');
      const weak = there.find((f) => f.w < KINDS.scarab.w);
      if (weak) weak.w = KINDS.scarab.w;
      else {
        const name = there.length ? null : arrive(s, 'scarab', die);
        if (!name) continue;
        came.push(name);
      }
    } else if (e === 'awake' || e === 'awake2') {
      if (nec.length >= LIMIT) continue;
      hide(s, 'warrior', die(), die);
      came.push(s.figs.at(-1)!.name);
    } else if (e === 'glyphs') {
      const left = alive(s, 'dw');
      while (left.length) {
        const [f] = left.splice((die() - 1) % left.length, 1);
        if (die() <= kindOf(f).apl) continue;
        f.slow = true;
        told.push(`${f.name} hat 1 AP weniger.`);
        break;
      }
      if (!alive(s, 'dw').some((f) => f.slow)) told.push('Die Glyphen treffen niemanden.');
    } else if (e === 'swap') {
      const team = alive(s, 'dw');
      if (team.length < 2) continue;
      for (let i = 0; i < 3; i++) {
        const n = (die() - 1) % team.length;
        const [a, b] = [team[n], team[(n + 1 + ((die() - 1) % (team.length - 1))) % team.length]];
        [a.x, a.y, b.x, b.y] = [b.x, b.y, a.x, a.y];
        for (const q of [a, b]) {
          q.trail = undefined;
          carry(s, q);
        }
        told.push(`${a.name} und ${b.name} tauschen die Plätze.`);
      }
    }
    s.events.push(e);
    return;
  }
}
function nextPoint(s: Game, die: Roll) {
  Object.assign(s, { phase: 'strategie', tp: s.tp + 1, ploys: [], events: [], counter: false, note: '' });
  let [a, b] = [die(), die()];
  while (a === b) [a, b] = [die(), die()];
  const mine = !s.threat || a > b;
  s.turn = mine ? 'dw' : 'nec';
  s.cp += mine ? 1 : 2;
  for (const f of s.figs)
    Object.assign(f, { ready: f.side === 'dw' || s.threat > 0, countered: false, guard: false, trail: undefined, rose: false });
  const cards = grade(s) < 3 ? 0 : mine || s.threat === MAX_THREAT ? 2 : 1;
  const [came, told]: string[][] = [[], []];
  if (s.deck === 'app') for (let i = 0; i < cards; i++) draw(s, came, told, die);
  for (let i = grade(s); i > 0; i--) came.push(...[arrive(s, kindBy(die() + die()), die)].filter((n) => n !== null));
  s.strat = { a, b, mine, came, draw: s.deck === 'echt' ? cards : 0, told };
}

const NO = 'Das geht gerade nicht.';
/** Changes the game by one step. Says why when it can not; then the game must be thrown away. */
export function apply(s: Game, op: Op, die: Roll): string | null {
  const said = step(s, op, die);
  if (said) return said;
  // whatever happened: without a team the game is lost, and a wound taken back by hand brings it back
  const up = alive(s, 'dw').length > 0;
  if (!up && s.phase !== 'aufbau') Object.assign(s, { phase: 'verloren', act: null, dice: null, npo: null });
  else if (up && s.phase === 'verloren') {
    s.phase = 'ende';
    if (s.figs.some((f) => !f.out && f.ready))
      Object.assign(s, { phase: 'kampf', counter: false, turn: alive(s, 'dw').some((f) => f.ready) ? 'dw' : 'nec' });
  }
  // by hand somebody may have fallen who was about to act
  const can = (side: Side) => (s.counter ? canCounter(s, side) : alive(s, side).some((f) => f.ready));
  if (s.phase === 'kampf' && !s.act && !s.dice && !s.npo && !can(s.turn)) pass(s, s.turn);
  return null;
}
function step(s: Game, op: Op, die: Roll): string | null | void {
  const f = typeof op.id === 'string' ? s.figs.find((q) => q.id === op.id) : undefined;
  const D = s.dice;
  const quiet = !s.act && !D && !s.npo;
  s.note = '';
  switch (op.do) {
    // by hand, when the table is right and the page is not
    case 'place': {
      const [x, y] = [Number(op.x), Number(op.y)];
      if (!f || f.out || !quiet || !Number.isFinite(x) || !Number.isFinite(y)) return NO;
      const to = { x: Math.max(f.r, Math.min(BW - f.r, x)), y: Math.max(f.r, Math.min(BH - f.r, y)) };
      if (s.phase === 'aufbau' && f.side === 'dw' && to.y - f.r < START) return 'Dein Trupp startet unterhalb der unteren Wand.';
      if (alive(s).some((g) => g !== f && hyp(g.x - to.x, g.y - to.y) < g.r + f.r - 0.05)) return 'Da steht schon jemand.';
      Object.assign(f, to, { trail: undefined });
      carry(s, f);
      return s.phase === 'aufbau' ? null : say(s, `${f.name} von Hand versetzt.`);
    }
    case 'wound': {
      if (!f || !quiet || (op.by !== 1 && op.by !== -1)) return NO;
      if (op.by === -1) harm(s, f, 1);
      else if (f.w < kindOf(f).w) {
        f.w++;
        f.out = false;
      }
      return say(s, `${f.name}: Wunden von Hand auf ${f.w} gesetzt.`);
    }
    case 'hatch': {
      const o = DOORS.find((q) => q.id === op.id);
      if (!o || !quiet) return NO;
      s.open[o.id] = s.open[o.id] ? 0 : 1;
      return say(s, `${o.k === 'schott' ? 'Portal' : 'Bruchstelle'} von Hand ${s.open[o.id] ? 'geöffnet' : 'geschlossen'}.`);
    }
    case 'threat':
      if (!quiet || s.phase === 'aufbau' || (op.by !== 1 && op.by !== -1)) return NO;
      alarm(s, op.by);
      return say(s, `Bedrohung von Hand auf ${s.threat} gesetzt.`);
    case 'add': {
      if (!quiet || !isKind(op.kind) || !TOMB.includes(op.kind)) return NO;
      if (alive(s, 'nec').length >= LIMIT) return `Mehr als ${LIMIT} Necrons stehen nie auf dem Brett.`;
      if (s.phase === 'aufbau') return hide(s, op.kind, s.figs.length, die);
      const name = arrive(s, op.kind, die);
      return name ? say(s, `${name} kommt dazu.`) : 'An den Portalen ist kein Platz.';
    }
    case 'drop':
      if (s.phase !== 'aufbau' || f?.side !== 'nec') return NO;
      s.figs = s.figs.filter((q) => q !== f);
      return;
    case 'start':
      if (s.phase !== 'aufbau') return NO;
      for (const q of s.figs) q.ready = q.side === 'dw'; // the tomb sleeps until somebody makes noise
      Object.assign(s, { phase: 'strategie', cp: s.cp + 1 });
      return;

    case 'ploy': {
      const i = Number(op.i);
      if (s.phase !== 'strategie' || !PLOYS[i]) return NO;
      if (s.ploys.includes(i)) {
        s.ploys = s.ploys.filter((q) => q !== i);
        s.cp++;
      } else if (s.cp) {
        s.ploys.push(i);
        s.cp--;
      } else return 'Dafür fehlt ein Befehlspunkt.';
      return;
    }
    case 'tactic':
      if (s.phase !== 'strategie' || (op.order !== 'O' && op.order !== 'D')) return NO;
      s.tactic = op.order;
      return;
    case 'fight':
      if (s.phase !== 'strategie') return NO;
      s.phase = 'kampf';
      if (s.turn === 'nec' && !alive(s, 'nec').some((q) => q.ready)) s.turn = 'dw';
      return;
    case 'next':
      return s.phase === 'ende' && quiet ? nextPoint(s, die) : NO;

    case 'begin': {
      if (!f || !mayAct(s, f)) return NO;
      const max = s.counter ? 2 : kindOf(f).apl - (f.slow ? 1 : 0);
      s.act = { id: f.id, ap: max, max, did: [], counter: s.counter, shot: -1 };
      f.guard = false;
      return;
    }
    case 'cancel':
      if (!s.act || s.act.did.length || D) return NO;
      s.act = null;
      return;
    case 'skip':
      if (!s.counter || s.turn !== 'dw' || !quiet) return NO;
      s.counter = false;
      s.turn = 'nec';
      return;
    case 'end':
      return s.act && !D ? finish(s) : NO;
    case 'order':
      if (!s.act || s.act.did.length || s.act.counter || D || (op.order !== 'O' && op.order !== 'D')) return NO;
      fig(s, s.act.id).order = op.order;
      return;
    case 'move': {
      const k = op.k;
      if (!s.act || D || !isMove(k)) return NO;
      const q = fig(s, s.act.id);
      const o = options(s, q).find((x) => x.k === k)!;
      if (o.why) return o.why;
      const max = limitOf(s, q, k);
      const to = goalOf(s, q, k, reachOf(s, q, k), Number(op.x), Number(op.y));
      if (typeof to === 'string') return to;
      s.act.left = to.legs.length ? max - to.len : 0;
      walk(s, q, to);
      s.act.ap -= o.c;
      s.act.did.push(k);
      say(s, `${q.name}: ${o.n}, ${to.legs.length ? inches(to.len) : 'über das Teleportfeld'}.`);
      if (s.marks.some((m) => m.by === q.id) && q.y > BH - q.r - 0.3) {
        s.phase = 'sieg';
        s.act = null;
        say(s, 'Der Transponder ist draußen. Auftrag erfüllt.');
      }
      return;
    }
    case 'deed': {
      const k = op.k;
      if (!s.act || D) return NO;
      const q = fig(s, s.act.id);
      const o = options(s, q).find((x) => x.k === k);
      if (!o || isMove(o.k)) return NO;
      if (o.why) return o.why;
      if (o.k !== 'shoot' && o.k !== 'fight') return deed(s, o.k, die);
      const e = s.figs.find((x) => x.id === op.at && !x.out && x.side === 'nec');
      if (!e) return NO;
      if (o.k === 'shoot') return aim(s, q, e);
      return near(q, e, s.open) ? brawl(s, q, e) : NO;
    }

    case 'weapon':
      if (!D || D.st || !D.ws.includes(op.i as number) || fig(s, D.a).side !== 'dw') return NO;
      D.wi = op.i as number;
      return;
    case 'retaliate': {
      if (D?.t !== 'fight' || D.st || fig(s, D.b).side !== 'dw' || !guns(fig(s, D.b), 'm').some((w) => w.i === op.i)) return NO;
      D.wj = op.i as number;
      return;
    }
    case 'cover':
    case 'dark':
      if (D?.t !== 'shoot' || D.st) return NO;
      D[op.do] = !D[op.do];
      return;
    case 'back':
      if (!D || D.st || (s.npo && !D.guard)) return NO;
      s.dice = null;
      return;
    case 'roll': {
      if (!D) return NO;
      /** In the hall of the sarcophagus one hit of the tomb is certain. */
      const many = (n: number, f?: Fig, w?: Weapon) => {
        const L = Array.from({ length: n }, die);
        if (f?.side === 'nec' && s.events.includes('will') && f.x > gx(2) && f.x < gx(5) && f.y > gx(1) && f.y < gx(5)) {
          L[0] = needs(s, f, w!);
          s.note = `My Will Be Done: Ein Erfolg von ${f.name} ist sicher.`;
        }
        return L;
      };
      const w = kindOf(fig(s, D.a)).ws[D.wi];
      if (D.st === 0) {
        D.atk = many(w.a, fig(s, D.a), w);
        if (D.t === 'fight') D.def = many(kindOf(fig(s, D.b)).ws[D.wj].a, fig(s, D.b), kindOf(fig(s, D.b)).ws[D.wj]);
        D.st = 1;
      } else if (D.st === 1 && D.t === 'shoot') {
        D.def = many(defenders(s, D));
        if (D.cover && !w.sat && D.def.length) D.def[0] = 'D';
        D.st = 2;
      } else return NO;
      return;
    }
    case 'reroll': {
      const which = op.free === true ? freeRoll(s) : paidRoll(s);
      if (!D || !which || D.A) return NO;
      const [a, b] = [fig(s, D.a), fig(s, D.b)];
      const o = D.t === 'shoot' ? outcome(s, D) : null;
      const now =
        which === 'atk' ? (o?.A ?? grades(s, D.atk, kindOf(a).ws[D.wi], a)) : (o?.B ?? grades(s, D.def as number[], kindOf(b).ws[D.wj], b));
      let worst = -1;
      now.forEach((x, i) => {
        if (x.v !== 'D' && (worst < 0 || x.g < now[worst].g)) worst = i;
      });
      if (worst < 0) return NO;
      const old = D[which][worst];
      D[which][worst] = die();
      if (op.free === true) D.free = true;
      else {
        D.re = true;
        s.cp--;
      }
      s.note = `Aus der ${old} wird eine ${D[which][worst]}.`;
      return;
    }
    /** Somebody rolled real dice and tells what they show. */
    case 'die': {
      const L = op.of === 'a' ? D?.atk : op.of === 'd' ? D?.def : undefined;
      const v = L?.[Number(op.i)];
      if (!D || D.A || !L || typeof v !== 'number') return NO;
      L[Number(op.i)] = (v % 6) + 1;
      // other attack dice can change how many dice the defence gets
      if (op.of === 'a' && D.t === 'shoot' && D.st === 2) {
        const n = defenders(s, D);
        while (D.def.length < n) D.def.push(die());
        D.def.length = n;
      }
      return;
    }
    case 'settle':
      return D?.t === 'shoot' && D.st === 2 ? settle(s, die) : NO;
    case 'blows': {
      if (D?.t !== 'fight' || D.st !== 1) return NO;
      const [a, b] = [fig(s, D.a), fig(s, D.b)];
      D.A = grades(s, D.atk, kindOf(a).ws[D.wi], a);
      D.B = grades(s, D.def as number[], kindOf(b).ws[D.wj], b);
      D.st = 2;
      return flow(s, die);
    }
    case 'blow':
      if (D?.t !== 'fight' || D.st !== 2 || D.end) return NO;
      return blow(s, op.block === true, op.crit === true, die);
    case 'fought': {
      if (D?.t !== 'fight' || !D.end) return NO;
      const [a, b] = [fig(s, D.a), fig(s, D.b)];
      const now = (q: Fig) => `${q.name} ${q.out ? 'ausgeschaltet' : `hat noch ${q.w}`}`;
      // a quiet kill that nobody of the tomb sees wakes nobody
      if (a.side === 'nec' || !b.out || alive(s, 'nec').some((q) => look(q, a, s.open).see)) alarm(s);
      say(s, `${a.name} gegen ${b.name}: ${now(a)}, ${now(b)}.`);
      return over(s, D);
    }

    case 'tomb':
      return s.phase === 'kampf' && s.turn === 'nec' && quiet ? tomb(s) : NO;
    case 'tombgo': {
      if (!s.npo || D) return NO;
      const { end, id } = s.npo;
      if (!end || fig(s, end.e).out) return finishTomb(s);
      if (end.t === 'fight') return brawl(s, fig(s, id), fig(s, end.e));
      return aim(s, fig(s, id), fig(s, end.e)) ? finishTomb(s) : undefined;
    }
    case 'interrupt':
      if (!f || D || !guards(s).includes(f)) return NO;
      return aim(s, f, fig(s, s.npo!.id), true);
  }
  return 'Diesen Schritt gibt es nicht.';
}
/** Five of the team, everybody once and one in heavy armour at most. */
export function readTeam(v: unknown): KindId[] | string {
  if (!Array.isArray(v) || !v.every((k): k is KindId => isKind(k) && TEAM.includes(k))) return 'Diesen Kämpfer gibt es nicht.';
  if (v.length !== TEAM_SIZE || new Set(v).size !== v.length) return `Wähle ${TEAM_SIZE} verschiedene Kämpfer.`;
  if (v.filter((k) => (KINDS[k] as Kind).gravis).length > 1) return 'Nur einer mit schwerer Rüstung (Bombard, Breacher, Horde-Slayer).';
  return v;
}
