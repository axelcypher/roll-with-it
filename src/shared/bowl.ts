/** Blood Bowl: the state of a match and the rules that need no dice. Values are numbers only, no rule texts. */
export type Side = 'b' | 'n';
export type Size = 'sevens' | 'normal';
export type Face = 'down' | 'both' | 'push' | 'stumble' | 'pow';
export type At = { x: number; y: number };
export type Kind = keyof typeof KINDS;

export interface Pitch {
  w: number;
  h: number;
  lines: number[]; // lines of scrimmage, two of them in Sevens
  wide: number; // rows of a wide zone
  doors: [number, number][];
  turns: number;
  max: number; // players on the pitch
  perWide: number;
}
export const PITCH: Record<Size, Pitch> = {
  sevens: { w: 20, h: 11, lines: [7, 13], wide: 2, doors: [[5, 1], [14, 9]], turns: 6, max: 7, perWide: 1 }, // prettier-ignore
  normal: { w: 26, h: 15, lines: [13], wide: 4, doors: [], turns: 8, max: 11, perWide: 2 },
};
interface Stats {
  name: string;
  ma: number;
  st: number;
  ag: number;
  pa: number;
  av: number;
  skills: string[];
  line?: true;
  big?: true;
}
const kind = (name: string, [ma, st, ag, pa, av]: number[], skills: string[], more: Partial<Stats> = {}): Stats => ({
  ...{ name, ma: ma!, st: st!, ag: ag!, pa: pa!, av: av!, skills },
  ...more,
});
export const KINDS = {
  squire: kind('Squire', [6, 3, 3, 4, 8], ['Wrestle'], { line: true }),
  werfer: kind('Knight Thrower', [6, 3, 3, 3, 9], ['Dauntless', 'Nerves of Steel', 'Pass']),
  faenger: kind('Knight Catcher', [7, 3, 3, 4, 9], ['Catch', 'Dauntless', 'Nerves of Steel', 'Hit and Run']),
  gral: kind('Grail Knight', [7, 4, 3, 4, 10], ['Block', 'Dauntless', 'Steady Footing']),
  skelett: kind('Skeleton Lineman', [5, 3, 4, 6, 8], ['Regeneration', 'Thick Skull'], { line: true }),
  twerfer: kind('Tomb Kings Thrower', [6, 3, 4, 3, 9], ['Pass', 'Regeneration', 'Sure Hands', 'Thick Skull']),
  tblitzer: kind('Tomb Kings Blitzer', [6, 3, 4, 5, 9], ['Block', 'Regeneration', 'Thick Skull']),
  waechter: kind('Tomb Guardian', [4, 5, 5, 6, 10], ['Brawler', 'Decay', 'Regeneration'], { big: true }),
};
export const TEAM: Record<Side, { name: string; short: string }> = {
  b: { name: 'Brionne Barons', short: 'Barons' },
  n: { name: 'Nehekhara Nightmares', short: 'Nightmares' },
};
const times = (n: number, k: Kind): Kind[] => Array.from({ length: n }, () => k);
/** Within the budget of 600,000 for Sevens and 1,000,000 for the big game. */
const ROSTER: Record<Size, Record<Side, Kind[]>> = {
  sevens: { b: ['gral', 'werfer', ...times(6, 'squire')], n: ['waechter', 'tblitzer', 'twerfer', ...times(5, 'skelett')] },
  normal: {
    b: ['gral', 'gral', 'werfer', 'faenger', 'faenger', ...times(7, 'squire')],
    n: ['waechter', 'waechter', 'tblitzer', 'tblitzer', 'twerfer', ...times(7, 'skelett')],
  },
};
const REROLLS: Record<Size, number> = { sevens: 1, normal: 3 };

/** Name, colour and meaning of what may lie at a figure. The first two are how it lies, the rest are tokens. */
export const MARKS: Record<string, [string, string, string]> = {
  prone: ['Prone', '#ffd62e', 'Liegt. Kein Einfluss auf Gegner daneben. Aufstehen kostet 3 Felder.'],
  stunned: ['Stunned', '#f0635a', 'Außer Gefecht. Dreht sich am Ende des nächsten eigenen Zugs auf Prone.'],
  distracted: ['Distracted', '#4bb0ec', 'Steht, bindet aber niemanden und kann nicht fangen, bis er dran ist.'],
  rooted: ['Rooted', '#c9875c', 'Darf sein Feld nicht verlassen und nicht geschoben werden, bis zum Ende des Drives.'],
  chomped: ['Chomped', '#f3f0e6', 'Kommt nicht weg, solange der Beißer daneben steht.'],
  gouge: ['Eye Gouge', '#a884dc', 'Darf niemandem beim Block helfen, bis er wieder dran war.'],
  snack: ['Dodgy Snack', '#a6d644', 'MA und AV sind für diesen Drive um 1 schlechter.'],
};
export const FACE: Record<Face, string> = {
  down: 'Player Down',
  both: 'Both Down',
  push: 'Push Back',
  stumble: 'Stumble',
  pow: 'POW!',
};
export const FACES: Face[] = ['down', 'both', 'push', 'push', 'stumble', 'pow'];
/** The eight directions in the order of the numbers on a D8. */
export const COMPASS: [number, number][] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]; // prettier-ignore

export interface Man {
  id: string;
  side: Side;
  no: number;
  kind: Kind;
  box: 'field' | 'reserve' | 'ko' | 'out';
  x: number;
  y: number;
  down: '' | 'prone' | 'stunned';
  fresh: boolean; // stunned since the last own turn began
  marks: string[];
  done: boolean;
  left: number; // squares without a rush
  rush: number;
  fate?: string;
  veteran?: 'ready' | 'used';
  hot?: true; // sits out the next drive
}
export type Phase = 'toss' | 'setup' | 'shift' | 'charge' | 'play' | 'over';
export interface Line {
  t: string;
  kind: '' | 'turn' | 'big';
  side: Side;
}
export interface Bowl {
  size: Size;
  stone: boolean;
  bot: string; // the sides that play by themselves
  virtual: boolean; // the app rolls
  phase: Phase;
  setup: Side | null;
  kicker: Side;
  first: Side; // received in the first half
  shift: { side: Side; left: number; how: 'step' | 'lay' | 'charge'; moved: string[] } | null;
  half: number;
  turn: Record<Side, number>;
  on: Side;
  score: Record<Side, number>;
  rerolls: Record<Side, number>;
  most: Record<Side, number>;
  extra: Record<Side, number>; // for this drive only
  bribes: Record<Side, number>;
  mute: Record<Side, boolean>; // may not argue any more
  cheer: Record<Side, boolean>;
  weather: number;
  used: { blitz?: boolean; pass?: boolean; hand?: boolean; foul?: boolean; secure?: boolean };
  act: string | null;
  blitzed: boolean; // by the one who is acting
  stall: boolean; // the one who is acting could have scored without dice
  over: string; // why the turn ends at once
  td: string | null;
  ball: { by: string } | { x: number; y: number; air?: boolean } | null;
  men: Man[];
  unsure: string[];
  trail: [number, number, number, number][];
  log: Line[];
}
/** Something that everybody sees: a result, or a question that somebody answers. An answer is always a text. */
export interface Prompt {
  id: number;
  title: string;
  text?: string;
  dice?: (number | Face)[];
  sides?: number;
  roll?: { n: number; sides: 3 | 6 | 8 | 'block' };
  faces?: boolean; // one of the block dice is the answer
  buttons?: [string, string][];
  squares?: At[];
  by: Side;
  who?: string;
  shout?: string;
  warn?: boolean;
}
export interface BowlView {
  b: Bowl;
  ask: Prompt | null;
  busy: boolean;
  n: number; // counts the steps; sent along with what must not happen twice
  undo: boolean;
  reading: boolean; // a photo
  trouble: string;
}
export type BowlOp =
  | { type: 'new'; size: Size; bot: string; virtual: boolean }
  | { type: 'set'; bot?: string; virtual?: boolean; stone?: boolean }
  | { type: 'answer'; id: number; value: string }
  | { type: 'undo' | 'lineup' | 'ready' | 'endTurn' | 'botTurn' | 'sure' | 'calm' | 'td' }
  | { type: 'toss'; side: Side | '' }
  | { type: 'lay'; id: string; x?: number; y?: number }
  | { type: 'move'; id: string; x: number; y: number }
  | { type: 'stand' | 'secure' | 'done'; id: string }
  | { type: 'block' | 'blitz' | 'foul' | 'hand'; id: string; to: string }
  | { type: 'pass'; id: string; x: number; y: number }
  | { type: 'put'; id: string; x: number; y: number }
  | { type: 'ball'; x: number; y: number }
  | { type: 'box'; id: string; box: 'reserve' | 'ko' | 'out' }
  | { type: 'mark'; id: string; mark: string }
  | { type: 'count'; what: 'score' | 'turn' | 'rerolls'; side: Side; by: number }
  | { type: 'side'; side: Side }
  | { type: 'swap'; id: string; to: string };

export const other = (s: Side): Side => (s === 'b' ? 'n' : 'b');
export const pitchOf = (b: Bowl) => PITCH[b.size];
export const manOf = (b: Bowl, id: string) => b.men.find((m) => m.id === id);
export const onField = (m: Man) => m.box === 'field';
export const up = (m: Man) => onField(m) && !m.down;
export const team = (b: Bowl, s: Side) => b.men.filter((m) => m.side === s && onField(m));
export const at = (b: Bowl, x: number, y: number) => b.men.find((m) => onField(m) && m.x === x && m.y === y);
export const inside = (b: Bowl, o: At) =>
  Number.isInteger(o.x) && Number.isInteger(o.y) && o.x >= 0 && o.y >= 0 && o.x < pitchOf(b).w && o.y < pitchOf(b).h;
export const far = (a: At, c: At) => Math.max(Math.abs(a.x - c.x), Math.abs(a.y - c.y));
export const beside = (a: At, c: At) => far(a, c) === 1;
export const spot = (o: At) => String.fromCharCode(65 + o.x) + (o.y + 1);
export const has = (m: Man, skill: string) => KINDS[m.kind].skills.includes(skill);
export const nameOf = (m: Man) => `${KINDS[m.kind].name} ${m.no}`;
export const stat = (m: Man, k: 'ma' | 'st' | 'ag' | 'pa' | 'av') =>
  KINDS[m.kind][k] - (m.marks.includes('snack') && (k === 'ma' || k === 'av') ? 1 : 0) - (m.veteran && k === 'ma' ? 1 : 0);
export const holds = (m: Man) => up(m) && !m.marks.includes('distracted');
/** Opponents who mark this square. */
export const foes = (b: Bowl, o: At, s: Side) => b.men.filter((e) => e.side !== s && holds(e) && beside(e, o));
export const free = (b: Bowl, m: Man) => up(m) && !foes(b, m, m.side).length;
export const goal = (b: Bowl, s: Side) => (s === 'b' ? pitchOf(b).w - 1 : 0);
export const carrier = (b: Bowl) => (b.ball && 'by' in b.ball ? manOf(b, b.ball.by) : undefined);
export const loose = (b: Bowl) => (b.ball && 'x' in b.ball && !b.ball.air ? b.ball : null);
export const isBot = (b: Bowl, s: Side) => b.bot.includes(s);
export const rerollsOf = (b: Bowl, s: Side) => b.rerolls[s] + b.extra[s];
/** What a die has to show: a 1 always fails and a 6 always does it. */
export const need = (target: number, mod = 0) => Math.min(6, Math.max(2, target - mod));
export const rushNeed = (b: Bowl) => (b.weather === 12 ? 3 : 2);
export const WEATHER = (n: number) =>
  n === 2 ? 'Sweltering Heat' : n === 3 ? 'Very Sunny' : n === 11 ? 'Pouring Rain' : n === 12 ? 'Blizzard' : 'Perfect Conditions';
export const WEATHER_TEXT: Record<number, string> = {
  2: 'Nach jedem Drive setzen je W3 Spieler aus',
  3: 'Pässe um 1 schwerer',
  11: 'Aufheben, Fangen und Abfangen um 1 schwerer',
  12: 'Rennen um 1 schwerer, nur Quick und Short Pass',
};
const wet = (b: Bowl) => (b.weather === 11 ? -1 : 0);
export const dodgeMod = (b: Bowl, o: At, s: Side) => -foes(b, o, s).length;
export const pickMod = (b: Bowl, m: Man, o: At = m) => dodgeMod(b, o, m.side) + wet(b);
export const catchMod = (b: Bowl, m: Man) => (has(m, 'Nerves of Steel') ? 0 : dodgeMod(b, m, m.side)) + wet(b);
export const catchable = (m: Man) => up(m) && !m.marks.includes('distracted');

export interface Step extends At {
  jump?: true;
}
export interface Way extends At {
  cost: number; // minus the logarithm of the chance, plus a trifle for each square
  n: number;
  path: Step[];
  dodges: number[];
  jumps: number[];
  rushes: number;
  pick: number;
}
const SMALL = 1e-4;
const price = (needed: number) => -Math.log((7 - needed) / 6);
export const safe = (w: Way) => w.cost < 0.01;
export const chance = (w: Way) => Math.round(Math.exp(-w.cost + SMALL * w.n) * 100);
/** Everywhere this player can get to, each by the way with the best chance. `keep` squares stay for a block. */
export function ways(b: Bowl, m: Man, keep = 0): Map<string, Way> {
  const { w, h } = pitchOf(b);
  const best = new Map<string, Way>();
  if (!onField(m) || m.down === 'stunned' || m.marks.includes('rooted') || m.marks.includes('chomped')) return best;
  const plain = m.left - (m.down ? 3 : 0);
  const most = Math.min(plain, m.left) + m.rush - keep;
  const ball = loose(b);
  const who = new Map(b.men.filter(onField).map((p) => [p.y * w + p.x, p]));
  const marks = new Map<number, number>();
  const marked = (o: At) => {
    const k = o.y * w + o.x;
    if (!marks.has(k)) marks.set(k, foes(b, o, m.side).length);
    return marks.get(k)!;
  };
  const rush = price(rushNeed(b));
  const layers: Map<number, Way>[] = Array.from({ length: Math.max(0, most) + 1 }, () => new Map());
  if (most < 1) return best;
  layers[0]!.set(m.y * w + m.x, { x: m.x, y: m.y, cost: 0, n: 0, path: [], dodges: [], jumps: [], rushes: 0, pick: 0 });
  const go = (v: Way, o: Step, steps: number) => {
    const n = v.n + steps;
    if (n > most) return;
    const next: Way = {
      ...v,
      x: o.x,
      y: o.y,
      n,
      path: [...v.path, o],
      cost: v.cost + SMALL * steps * (o.x !== v.x && o.y !== v.y ? 1.01 : 1),
    };
    const hard = Math.max(0, n - Math.max(v.n, plain));
    next.rushes += hard;
    next.cost += hard * rush;
    if (o.jump) {
      const z = need(stat(m, 'ag'), -Math.max(marked(v), marked(o)));
      next.jumps = [...v.jumps, z];
      next.cost += price(z);
    } else if (marked(v)) {
      const z = need(stat(m, 'ag'), -marked(o));
      next.dodges = [...v.dodges, z];
      next.cost += price(z);
    }
    if (ball && ball.x === o.x && ball.y === o.y) {
      next.pick = need(stat(m, 'ag'), pickMod(b, m, o));
      next.cost += price(next.pick);
    }
    const k = o.y * w + o.x;
    const now = layers[n]!.get(k);
    if (!now || now.cost > next.cost) layers[n]!.set(k, next);
  };
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && !who.has(y * w + x);
  for (let s = 0; s < most; s++)
    for (const v of layers[s]!.values()) {
      if (s && ball && v.x === ball.x && v.y === ball.y) continue; // first see whether the ball is picked up
      for (const [dx, dy] of COMPASS) {
        const [x, y] = [v.x + dx, v.y + dy];
        if (open(x, y)) go(v, { x, y }, 1);
        else if (who.get(y * w + x)?.down && x >= 0 && x < w)
          for (const [ex, ey] of COMPASS) {
            const o = { x: x + ex, y: y + ey };
            if (open(o.x, o.y) && far(o, v) === 2) go(v, { ...o, jump: true }, 2);
          }
      }
    }
  for (const l of layers.slice(1))
    for (const v of l.values()) {
      const k = v.x + ',' + v.y;
      if (!best.has(k) || best.get(k)!.cost > v.cost) best.set(k, v);
    }
  return best;
}
export const wayTo = (b: Bowl, m: Man, o: At, keep = 0) => ways(b, m, keep).get(o.x + ',' + o.y);
/** Whoever holds the ball and does not run in although it takes no dice is stalling. */
export const couldScore = (b: Bowl, m: Man) =>
  carrier(b) === m && !m.done && [...ways(b, m).values()].some((w) => w.x === goal(b, m.side) && safe(w));

export interface Power {
  n: number;
  who: Side; // chooses the die
  a: number;
  v: number;
  helpA: number;
  helpV: number;
}
export const dicePower = (a: number, v: number, side: Side): Pick<Power, 'n' | 'who'> => ({
  n: a === v ? 1 : Math.max(a, v) > 2 * Math.min(a, v) ? 3 : 2,
  who: a >= v ? side : other(side),
});
export function power(b: Bowl, a: Man, v: Man, from: At = a): Power {
  const men = b.men.map((m) => (m === a ? { ...a, x: from.x, y: from.y, down: '' as const } : m));
  const field = { ...b, men };
  const help = (s: Side, foe: Man) =>
    men.filter(
      (h) =>
        h.side === s &&
        h.id !== a.id &&
        h.id !== v.id &&
        holds(h) &&
        !h.marks.includes('gouge') &&
        beside(h, foe) &&
        !foes(field, h, h.side).some((e) => e.id !== foe.id),
    ).length;
  const helpA = help(a.side, v) + (b.cheer[a.side] && b.on === a.side ? 1 : 0);
  const helpV = help(
    v.side,
    men.find((m) => m.id === a.id)!,
  );
  const [A, V] = [stat(a, 'st') + helpA, stat(v, 'st') + helpV];
  return { ...dicePower(A, V, a.side), a: A, v: V, helpA, helpV };
}
export const canBlock = (a: Man, v: Man) => a.side !== v.side && up(a) && up(v) && beside(a, v);
/** Has not done anything yet in this turn. */
export const unused = (m: Man) => !m.done && m.left === stat(m, 'ma') && m.rush === 2;
export function blitzWay(b: Bowl, m: Man, v: Man): Way | null {
  if (b.used.blitz || m.done || v.side === m.side || !up(v)) return null;
  const here: Way = { x: m.x, y: m.y, cost: 0, n: 0, path: [], dodges: [], jumps: [], rushes: 0, pick: 0 };
  const steps = m.left - (m.down ? 3 : 0);
  if (beside(m, v) && steps + m.rush > 0) return steps > 0 ? here : { ...here, rushes: 1, cost: price(rushNeed(b)) };
  let best: Way | null = null;
  for (const w of ways(b, m, 1).values()) {
    if (!beside(w, v)) continue;
    const last = w.n >= steps ? price(rushNeed(b)) : 0;
    if (!best || w.cost + last < best.cost) best = last ? { ...w, cost: w.cost + last, rushes: w.rushes + 1 } : w;
  }
  return best;
}
/** How far a pass goes, counted between the middles of the squares; at the table the ruler decides. */
export function range(b: Bowl, a: At, c: At): [string, number] | null {
  const d = Math.hypot(a.x - c.x, a.y - c.y);
  const all: [number, string, number][] = [
    [3.6, 'Quick Pass', 0],
    [6.7, 'Short Pass', -1],
    [10.3, 'Long Pass', -2],
    [13.4, 'Long Bomb', -3],
  ];
  const hit = d ? all.find(([most]) => d <= most) : undefined;
  return hit && (b.weather !== 12 || hit[2] >= -1) ? [hit[1], hit[2]] : null;
}
export const passMod = (b: Bowl, m: Man, to: At) =>
  range(b, m, to)![1] - (has(m, 'Nerves of Steel') ? 0 : foes(b, m, m.side).length) - (b.weather === 3 ? 1 : 0);
/** Opponents who stand under the ruler. */
export function between(b: Bowl, m: Man, to: At): Man[] {
  const [dx, dy] = [to.x - m.x, to.y - m.y];
  const long = dx * dx + dy * dy;
  if (!long) return [];
  return b.men.filter((e) => {
    if (e.side === m.side || !holds(e)) return false;
    const t = ((e.x - m.x) * dx + (e.y - m.y) * dy) / long;
    const c = Math.min(1, Math.max(0, t));
    return Math.hypot(m.x + c * dx - e.x, m.y + c * dy - e.y) <= 1.1 && t > 0;
  });
}
export const canSecure = (b: Bowl, m: Man) => {
  const ball = loose(b);
  if (!ball || b.used.secure || KINDS[m.kind].big || !unused(m)) return false;
  return !b.men.some((e) => e.side !== m.side && holds(e) && far(e, ball) <= 2);
};

// --- setting up ---
const LINEUP: Record<Size, [number, number][]> = {
  sevens: [[6, 4], [6, 5], [6, 6], [5, 1], [5, 9], [4, 3], [3, 6]], // prettier-ignore
  normal: [[12, 6], [12, 7], [12, 8], [11, 2], [11, 12], [10, 5], [10, 9], [8, 4], [8, 10], [5, 6], [5, 8]], // prettier-ignore
};
export const mirror = (b: Bowl, s: Side, x: number) => (s === 'b' ? x : pitchOf(b).w - 1 - x);
/** Squares of a side behind its own line, where it sets up. */
export const ownHalf = (b: Bowl, s: Side, o: At) => inside(b, o) && mirror(b, s, o.x) < pitchOf(b).lines[0]!;
const isWide = (b: Bowl, o: At) => o.y < pitchOf(b).wide || o.y >= pitchOf(b).h - pitchOf(b).wide;
export const ready = (b: Bowl, s: Side) => b.men.filter((m) => m.side === s && (m.box === 'field' || m.box === 'reserve') && !m.hot);
/** Empty, or what is wrong with the way a side stands. */
export function badLineup(b: Bowl, s: Side): string {
  const p = pitchOf(b);
  const all = team(b, s);
  const want = Math.min(p.max, ready(b, s).length);
  const line = all.filter((m) => mirror(b, s, m.x) === p.lines[0]! - 1 && !isWide(b, m)).length;
  const wide = (low: boolean) => all.filter((m) => isWide(b, m) && m.y < p.h / 2 === low).length;
  if (all.some((m) => !ownHalf(b, s, m))) return 'Alle müssen hinter der eigenen Linie stehen.';
  if (all.length > p.max) return `Höchstens ${p.max} Spieler dürfen aufs Feld.`;
  if (all.length < want) return `Es müssen ${want} Spieler aufs Feld, es sind ${all.length}.`;
  if (line < Math.min(3, want))
    return `Mindestens ${Math.min(3, want)} Spieler müssen in der Mitte direkt an der Linie stehen, es sind ${line}.`;
  if (wide(true) > p.perWide || wide(false) > p.perWide)
    return `In jeder Außenzone ${p.perWide === 1 ? 'darf höchstens 1 Spieler' : `dürfen höchstens ${p.perWide} Spieler`} stehen.`;
  return '';
}
export function lineup(b: Bowl, s: Side) {
  const men = ready(b, s);
  for (const m of men) m.box = 'reserve';
  men.slice(0, pitchOf(b).max).forEach((m, i) => {
    const [x, y] = LINEUP[b.size][i]!;
    Object.assign(m, { box: 'field', x: mirror(b, s, x), y });
  });
}
export const refresh = (m: Man) => Object.assign(m, { done: false, left: stat(m, 'ma'), rush: 2 });

export function freshBowl(size: Size = 'sevens', bot = 'n', virtual = true, stone = false): Bowl {
  const both = <T>(v: T): Record<Side, T> => ({ b: v, n: v });
  const men = (['b', 'n'] as const).flatMap((side) =>
    ROSTER[size][side].map((k, i): Man => {
      const first = ROSTER[size][side].findIndex((o) => KINDS[o].line);
      const base = { id: side + (i + 1), side, no: i + 1, kind: k, box: 'reserve', x: 0, y: 0, down: '', fresh: false } as const;
      const man: Man = {
        ...base,
        marks: [],
        done: false,
        left: 0,
        rush: 2,
        ...(size === 'sevens' && i === first ? { veteran: 'ready' } : {}),
      };
      return refresh(man);
    }),
  );
  return {
    ...{ size, stone, bot, virtual, phase: 'toss', setup: null, kicker: 'n', first: 'b', shift: null, half: 1, turn: both(0), on: 'b' },
    ...{ score: both(0), rerolls: both(REROLLS[size]), most: both(REROLLS[size]), extra: both(0), bribes: both(0), mute: both(false) },
    ...{ cheer: both(false), weather: 7, used: {}, act: null, blitzed: false, stall: false, over: '', td: null, ball: null, men },
    ...{ unsure: [], trail: [], log: [] },
  };
}
