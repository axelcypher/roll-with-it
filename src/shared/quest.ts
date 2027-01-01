/** HeroQuest beside the table: the printed board, who stands where, and which moves a monster may make. */
import { type BoardName, boardOf } from './quest-boards.ts';
import type { Face, Roll } from './quest-dice.ts';
import { HEROES } from './quest-heroes.ts';
import { HIRED, MORE, type Printed, SKILLS } from './quest-monsters.ts';
import type { Online, OnlineOp, Seats } from './quest-online.ts';
import type { RoomText, Search } from './quest-rooms.ts';
import type { Fired, Gauge, QuestEvent } from './quest-script.ts';
import { type State, thingOf } from './quest-objects.ts';
import { ORIGINAL, type Rules, STATS, type Stat } from './quest-rules.ts';

export const W = 26;
export const H = 19;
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
  kind?: string; // of a monster, as in MONSTERS; of somebody hired, as in HIRED
  hero?: string; // which one, as in HEROES; only of heroes who joined later
  used?: string[]; // abilities that are used up
  hid?: boolean; // only the DM knows it
  note?: string; // of the DM, for the DM
  rank?: Rank; // set by the DM; without it the values decide. The players get what comes out, or nothing
  from?: string; // id of the event that brought it
  states?: string[];
  gold?: number;
  gear?: string;
  bag?: Good[]; // what can be used up, handed over or put down
  spells?: { name: string; used: boolean }[];
  reach?: 'schraeg' | 'fern' | 'beides'; // of a hero whose weapon hits more than the squares beside it; set by the DM
  later?: string[]; // ids of the heroes whose turn comes after; only of one who sits out
}
/** How far a monster stands out: not at all, a ring of gold, or one with a crown. */
export const RANKS = { '': 'Normal', mini: 'Miniboss', boss: 'Boss' } as const;
export type Rank = keyof typeof RANKS;
/** Something a hero carries, or can still find. */
export interface Good {
  id: string;
  name: string;
  text?: string; // everybody may read it
  note?: string; // for the DM only
  n: number;
  use?: boolean; // one goes at every use
  heal?: number; // body points a use gives back
  at?: [number, number]; // where it is found, for the DM only
  counts?: string; // id of a display that goes on when somebody gets it for the first time
  only?: boolean; // goes with the quest
  // only online
  card?: string; // id of the card it is
  worn?: { attack: number; defend: number; hand?: boolean; was?: Fig['reach'] }; // in use, and what that changed; hand: a weapon
}
/** What everybody at the table and on the big screen sees for a moment. */
export interface Scene {
  id: number;
  title: string;
  text?: string;
  sign?: string; // name of a thing or kind of a monster, for the picture
  look: string; // as in LOOKS
  hero?: string; // id of whoever got or used something
}
export const LOOKS = ['gegenstand', 'glocke', 'beben', 'feuer', 'dunkel', 'licht', 'sieg'];
/** Something the DM put on the board. `name` is what everybody may read once it is shown, `note` stays with the DM. */
export interface Item {
  id: string;
  kind: string; // as in ITEMS
  at: [number, number]; // the square at the top left; of a door the one beside its edge
  edge?: string; // of a door, written like the keys of `doors`
  w: number;
  h: number;
  name: string;
  note?: string;
  hid?: boolean;
  foto?: boolean; // a photo showed it, so everybody at the table may put it right
  used?: boolean; // an open chest, a trap that went off
  counts?: string; // id of a display that goes on when this is taken away or used
  good?: Good; // somebody can pick it up
}
/** A picture for the big screen, for the DM only until it is shown. */
export interface Pic {
  id: string;
  name: string;
  file: string; // what the server keeps it under
  note?: string;
  own?: boolean; // put in by hand, so it stays when another adventure begins
}
/** Somebody points at a square. It goes past everybody once and is kept nowhere. */
export interface Ping {
  id: number;
  at: [number, number];
  by: string;
  covered?: boolean; // the DM pointed at what nobody else may know of: only the DM gets it
}
/** Whom the dice of the app favour. Only the DM ever learns of it. */
export type Luck = 'normal' | Fig['side'];
export type Level = 'gnädig' | 'normal' | 'gemein';
export interface Move {
  id: string;
  from: [number, number];
  to: [number, number];
  first: 'ziehen' | 'angreifen';
  target: string | null; // id of a hero
  say: string;
  done?: boolean; // somebody did it at the table
  hit?: boolean; // the first of two attacks is rolled
  skip?: boolean; // done with it, but the monster stayed where it was
}
export type Mind = 'hand' | 'claude' | 'astra';
/** A photo of the real board; the picture itself and how things stood lie in the database. */
export interface Shot {
  id: number;
  round: number;
  when: 'vorher' | 'nachher' | 'zwischendurch'; // only `nachher` ends a round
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
/** One thing somebody did, for the DM and for taking it back. */
export interface Step {
  id: number;
  at: number;
  by: string;
  text: string;
  undone: boolean;
}
/** An adventure in the list of the DM. */
export interface Adventure {
  id: number;
  at: number;
  name: string;
  minutes: number; // how long it may take
  by: 'dm' | 'text' | 'app'; // who says so: the DM, the adventure itself, or a guess of the app
  monsters: number;
  rooms: number; // with something in them
  gone: boolean; // thrown away, can be fetched back
}
/** What the page gets: never the aim of the monsters, and what is hidden only for the DM. */
export type QuestView = Quest & {
  saves: Save[];
  undo: { id: number; text: string } | null;
  dm: boolean; // this browser is the DM
  dms: boolean; // there is a DM
  lead: boolean;
  steps: Step[]; // for the DM only
  maps: Adventure[]; // for the DM only
  presets: Rules[]; // for whoever may choose
  cam: number; // when the fixed camera sent its last picture
  table?: Seats; // online only
};
/** An attack on a hero, waiting for the shields. Nobody but the players rolls for a hero. */
export interface Blow {
  id: string;
  from: string;
  to: string;
  who: string; // names, in case somebody is taken off the board
  name: string;
  white: Face[];
  defend: number; // dice
  plan?: string;
}
/** The blow a hero still has to answer; one on somebody who is gone or down does not count. */
export const openBlow = (q: Pick<Quest, 'blow' | 'figs'>) =>
  q.blow && q.figs.some((f) => f.id === q.blow!.to && f.hp > 0) ? q.blow : null;
export interface Quest {
  board: BoardName; // the side of the printed board that lies on the table
  figs: Fig[];
  away: Fig[]; // heroes who sit out: they keep everything, but the game goes on without them
  doors: string[]; // open ones: "v:x,y" is the wall to the right of a square, "h:x,y" the one below
  blocks: string[]; // "x,y": rubble or furniture nobody walks over
  want: Mind;
  /** `only`: a photo is read, nobody waits for moves. */
  ask: { id: string; at: number; photo: boolean; by: string; only?: boolean; things?: boolean } | null;
  seen: string; // what came out of the last photo
  flip?: BoardName; // a photo showed this side, not the one in use
  unsure: string[]; // what to look at again: ids of figures and things, keys of doors and blocks
  gone?: string[]; // things taken away by hand, so that the next photo does not bring them back; the page never gets it
  maybe?: Record<string, [number, number]>; // where else such a figure may stand
  plan: { id: string; by: string; moves: Move[]; note: string; tell: string; round?: number } | null; // round: when it was made
  trouble: string;
  run: string; // changes with every new quest
  round: number;
  shots: Shot[]; // of this quest
  log: { runde: number; helden: string; zuege: string[] }[]; // the last turns of the monsters
  items: Item[];
  fog: boolean; // players see only what is open
  open: string; // one digit for every square, row by row: 1 = uncovered
  turn: string; // id of the hero whose turn it is, "monster", or nothing if nobody keeps track
  level: Level;
  luck: Luck; // for the DM only
  plain?: boolean; // the players do not see which monsters stand out; for the DM only
  rules: Rules; // for new monsters; those on the board stay as they are
  rolls: Roll[]; // the last ones, the newest at the end
  blow: Blow | null; // a hero was hit and has not rolled yet
  script: QuestEvent[]; // for the DM only
  rooms: RoomText[]; // for the DM only
  gauges: Gauge[];
  fired: Fired; // for the DM only
  loot: Good[]; // still to be found, for the DM only
  scene: Scene | null;
  pics: Pic[]; // for the DM only
  shown: { key: string; id?: string } | null; // on the big screen; `key` opens just this picture, just as long, `id` is for the DM only
  online?: Online; // of a game that is played online, apart from the one at the table
  aim: string; // what the monsters are up to; for the next answer only, the page never gets it
}

/** Body, mind, movement, attack, defence. Only a start: what is printed on the cards at the table counts. */
export const FIRST_BOX: Record<string, Printed> = {
  Goblin: ['G', 1, 1, 10, 2, 1],
  Ork: ['O', 1, 2, 8, 3, 2],
  Abscheulichkeit: ['A', 2, 3, 6, 3, 3],
  Schreckenskrieger: ['K', 3, 3, 7, 4, 4],
  Skelett: ['S', 1, 0, 6, 2, 2],
  Zombie: ['Z', 1, 0, 5, 2, 3],
  Mumie: ['M', 2, 0, 4, 3, 4],
  Gargoyle: ['Y', 3, 4, 6, 4, 5],
  Drache: ['D', 7, 6, 10, 5, 5],
  'Anderes Monster': ['X', 1, 1, 6, 2, 2],
};
export const MONSTERS: Record<string, Printed> = { ...FIRST_BOX, ...MORE };
/** The value as printed. */
export const printed = (kind: string, s: Stat) => MONSTERS[kind]![STATS.indexOf(s) + 1] as number;
/** The values a new monster starts with. */
export const valuesOf = (kind: string, rules: Rules) =>
  ({ ...Object.fromEntries(STATS.map((s) => [s, printed(kind, s)])), ...rules.values[kind] }) as Record<Stat, number>;
const BOSS = 3; // that many more body points and dice together make a boss
/** Values that are neither printed nor of the rules in use stand out. Lost body points do not count. */
export function rankOf(q: Pick<Quest, 'rules'>, f: Fig): Rank {
  if (f.side !== 'monster' || !f.kind || !Object.hasOwn(MONSTERS, f.kind)) return '';
  if (f.rank !== undefined) return f.rank;
  const usual = valuesOf(f.kind, q.rules);
  const own = STATS.map((s) => [s, s === 'hp' ? f.max : f[s]] as const).filter(
    ([s, n]) => n !== undefined && n !== usual[s] && n !== printed(f.kind!, s),
  );
  const more = own.reduce((sum, [s, n]) => (s === 'mind' || s === 'move' ? sum : sum + n - usual[s]), 0);
  return own.length ? (more >= BOSS ? 'boss' : 'mini') : '';
}
/** The same for a page everybody looks at: the server has worked it out, only the DM gets the values it comes from. */
export const shownRank = (q: QuestView, f: Fig): Rank => (q.dm ? (q.plain ? '' : rankOf(q, f)) : (f.rank ?? ''));
/** Mark on the board, what it is called, whether nobody walks over it, whether it shows by itself when its square is uncovered. */
export const ITEMS: Record<string, [mark: string, label: string, solid: boolean, shows: boolean]> = {
  falle: ['!', 'Falle', false, false],
  schatz: ['◆', 'Schatz', false, false],
  truhe: ['▣', 'Truhe', true, true],
  moebel: ['', 'Möbel', true, true],
  treppe: ['≡', 'Treppe', false, true],
  ding: ['●', 'Gegenstand', false, true],
  tuer: ['', 'Geschlossene Tür', false, true],
  geheimtuer: ['', 'Geheimtür', false, false],
  notiz: ['i', 'Notiz', false, false],
  unbekannt: ['?', 'Unbekannt', false, true],
};
export const FURNITURE = [
  ...['Tisch', 'Schrank', 'Bücherregal', 'Kamin', 'Thron', 'Grab', 'Waffenregal', 'Folterbank', 'Alchemistentisch', 'Zaubertisch'],
  ...['Fallgrube', 'Speerfalle', 'Steinschlag'],
];
/** What can be used up: an open chest, a trap that went off. */
export const USES: Record<string, [name: string, done: string, act: string, back: string]> = {
  truhe: ['Truhen', 'offen', 'Öffnen', 'Doch zu'],
  falle: ['Fallen', 'ausgelöst', 'Auslösen', 'Doch nicht'],
};
/** The second state of a thing on the board, if it has one. */
export const usesOf = (i: Pick<Item, 'kind' | 'name'>): State | undefined =>
  USES[i.kind] ? (USES[i.kind]!.slice(1) as State) : ['moebel', 'ding'].includes(i.kind) ? thingOf(i.name)?.state : undefined;
/** What lies on the floor or on furniture comes last, so that it is drawn on top. */
export const stacked = (items: Item[]) => [...items.filter((i) => i.kind !== 'ding'), ...items.filter((i) => i.kind === 'ding')];
export const STATES = ['schläft', 'setzt aus', 'gestärkt', 'geschützt', 'geschwächt'];
const idle = (f: Fig) => !!f.states?.some((s) => s === 'schläft' || s === 'setzt aus');
const hero = (id: string, name: string, hp: number, mind: number, attack: number): Fig => ({
  ...{ id, side: 'held', name, short: name.slice(0, 2), at: null, hp, max: hp, mind, move: 0, attack, defend: 2 },
});
/** Somebody who fights for gold. */
export const hired = (id: string, kind: string): Fig => {
  const [short, hp, mind, move, attack, defend] = HIRED[kind]!;
  return { ...{ id, side: 'held', name: kind, kind, short, at: null }, ...{ hp, max: hp, mind, move, attack, defend } };
};
/** Joins only when somebody adds him. */
export const RANGER = hero('h5', 'Waldläufer', 5, 3, 2);
export const joined = (id: string, name: string): Fig => {
  const [short, hp, mind, attack, defend] = HEROES[name]!.values;
  return { ...hero(id, name, hp, mind, attack), short, defend, hero: name };
};
export const freshQuest = (): Quest => ({
  board: 'vorn',
  figs: [hero('h1', 'Barbar', 8, 2, 3), hero('h2', 'Zwerg', 7, 3, 2), hero('h3', 'Elf', 6, 4, 2), hero('h4', 'Zauberer', 4, 6, 1)],
  away: [],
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
  items: [],
  fog: false,
  open: '0'.repeat(W * H),
  turn: '',
  level: 'normal',
  luck: 'normal',
  rules: ORIGINAL,
  rolls: [],
  blow: null,
  aim: '',
  script: [],
  rooms: [],
  gauges: [],
  fired: {},
  loot: [],
  scene: null,
  pics: [],
  shown: null,
  // named here, so that nothing of the game before stays
  gone: [],
  flip: undefined,
  maybe: {},
  online: undefined,
});

export type QuestOp =
  | OnlineOp
  | { type: 'add'; side: Fig['side']; kind: string; at?: [number, number] }
  | {
      type: 'set';
      id: string;
      to: Partial<Omit<Fig, 'id' | 'side' | 'rank' | 'reach'>> & { rank?: Rank | null; reach?: Fig['reach'] | null };
    } // rank: null = the values decide
  | { type: 'ability'; id: string; name: string; used: boolean } // without a name: all of them
  | { type: 'hp' | 'mind'; id: string; by: number }
  | { type: 'drop'; id: string }
  | { type: 'away'; id: string; on: boolean } // a hero sits out, or is back
  | { type: 'door'; key: string; to?: 'offen' | 'zu' | 'geheim' | 'weg' } // to: only the DM; without it the door opens or closes
  | { type: 'block'; key: string }
  | { type: 'want'; want: Mind }
  | { type: 'round'; by: number }
  | { type: 'save' }
  | { type: 'ping'; at: [number, number]; as?: string } // as: id of the player's own hero, for the name at the mark
  | { type: 'load'; id: number }
  | { type: 'dismiss' | 'reset' }
  | { type: 'accept'; plan?: string }
  | { type: 'done'; id: string; plan: string; stay?: boolean } // stay: neither moves nor attacks
  | { type: 'undo'; id: number }
  | { type: 'gold'; id: string; by: number }
  | { type: 'check'; id: string; ok: boolean; shut?: boolean } // a thing from a photo: right, or not there; a door that is there, but shut
  | { type: 'roll'; n: number; red?: boolean; id?: string } // id of the figure it is for
  | { type: 'fight'; id: string; to: string; attack: number; defend: number; plan?: string; skulls?: number; after?: string } // plan: the move of a monster is done with it; skulls: of a hero, from real dice; after: what `lastAttack` said on the page
  | { type: 'guard'; id: string; shields?: number } // the hero of the open blow: from real dice, or the server rolls for a player who tapped
  | { type: 'turn'; to: string } // id of a hero, "monster", "next" or nothing
  | { type: 'level'; to: Level }
  | { type: 'luck'; to: Luck }
  | { type: 'plain'; on: boolean }
  | { type: 'board'; to: BoardName }
  | { type: 'rules'; to: string } // name of a set
  | { type: 'rulesave'; rules: Rules }
  | { type: 'good'; to: string; name: string; text?: string; use?: boolean; heal?: number } // something new for a hero; without one (DM) it is still to be found
  | { type: 'give'; id: string; to: string } // id of a hero, `feld` = put down, `weg` = gone
  | { type: 'spend'; id: string }
  | { type: 'goodset'; id: string; use: boolean }
  // only the DM
  | { type: 'picshow'; id: string } // nothing: off the big screen again
  | { type: 'picdrop'; id: string }
  | { type: 'fog'; on: boolean }
  | { type: 'reveal'; at: [number, number]; on: boolean; one?: boolean }
  | { type: 'show'; id: string; on: boolean }
  // somebody looked around: what turned up comes to light together, with `room` the room or corridor as well
  | { type: 'search'; at: [number, number]; ids: string[]; what: Search[]; room?: boolean }
  | { type: 'item'; kind: string; at?: [number, number]; edge?: string; name?: string; w?: number; h?: number }
  | { type: 'itemset'; id: string; to: Partial<Pick<Item, 'kind' | 'name' | 'note' | 'w' | 'h' | 'at'>> }
  | { type: 'itemdrop'; id: string }
  | { type: 'use'; id: string; on: boolean } // a chest is open, a trap went off
  | { type: 'map'; id: number }
  | { type: 'script'; id: number } // only the texts and events of an adventure, for a game that is under way
  | { type: 'event'; id: string; skip?: boolean; counts?: number[] } // counts: how many of each group come instead
  | { type: 'gauge'; id: string; by?: number; all?: boolean }
  | { type: 'mapadd'; map: unknown }
  | { type: 'mapset'; id: number; name?: string; minutes?: number | null; gone?: boolean }; // null: back to the guess;

export const nameOf = ([x, y]: [number, number]) => String.fromCharCode(65 + x) + (y + 1);
export function squareOf(text: unknown): [number, number] | null {
  const m = /^([A-Z])(\d{1,2})$/.exec(String(text).trim().toUpperCase());
  if (!m) return null;
  const x = m[1]!.charCodeAt(0) - 65;
  const y = Number(m[2]) - 1;
  return y >= 0 && y < H ? [x, y] : null;
}
/** Where two rooms overlap the later one lies on top, as it is printed. */
export const roomAt = (board: BoardName, x: number, y: number) =>
  boardOf(board).rooms.findLastIndex(([a, b, c, d]) => x >= a && x <= c && y >= b && y <= d);
/** The key of the edge between two squares side by side. */
export const edge = ([ax, ay]: [number, number], [bx, by]: [number, number]) =>
  ax === bx ? `h:${ax},${Math.min(ay, by)}` : `v:${Math.min(ax, bx)},${ay}`;
export const isWall = (board: BoardName, a: [number, number], b: [number, number]) => roomAt(board, ...a) !== roomAt(board, ...b);
const same = (a: [number, number] | null, b: [number, number] | null) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
export const around = ([x, y]: [number, number]): [number, number][] =>
  (
    [
      [x, y - 1],
      [x + 1, y],
      [x, y + 1],
      [x - 1, y],
    ] as [number, number][]
  ).filter(([a, b]) => a >= 0 && a < W && b >= 0 && b < H);
export const passable = (q: Quest, a: [number, number], b: [number, number]) => !isWall(q.board, a, b) || q.doors.includes(edge(a, b));
/** Side by side, and no wall or closed door between them. */
export const touches = (q: Quest, a: [number, number], b: [number, number]) => around(a).some((c) => same(c, b)) && passable(q, a, b);
/** Two squares that meet at a corner, and at least one way around it is open. */
const slanting = (q: Quest, a: [number, number], b: [number, number]) =>
  Math.abs(a[0] - b[0]) === 1 &&
  Math.abs(a[1] - b[1]) === 1 &&
  (
    [
      [a[0], b[1]],
      [b[0], a[1]],
    ] as [number, number][]
  ).some((c) => passable(q, a, c) && passable(q, c, b));
/** A straight line from the middle of one square to the other, past walls, closed doors, rubble and whoever stands there. `who` shoots. */
export function sees(q: Quest, a: [number, number], b: [number, number], who = ''): boolean {
  const filled = new Set([...q.blocks, ...q.figs.filter((f) => f.at && f.hp > 0 && f.id !== who).map((f) => f.at!.join())]);
  const steps = 23 * Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
  let at = a; // an odd number of steps never lands on a corner
  for (let i = 1; i <= steps; i++) {
    const part = (k: 0 | 1) => Math.round(a[k] + ((b[k] - a[k]) * i) / steps);
    const next: [number, number] = [part(0), part(1)];
    if (same(at, next)) continue;
    const corner = at[0] !== next[0] && at[1] !== next[1];
    if (corner ? !slanting(q, at, next) : !passable(q, at, next)) return false;
    if (!same(next, b) && (filled.has(next.join()) || !isOpen(q, next))) return false;
    at = next;
  }
  return true;
}
/** Whether a figure hits somebody on `to` when it stands on `from`. */
export function strikes(q: Quest, f: Fig, from: [number, number], to: [number, number]): boolean {
  const s = SKILLS[f.kind ?? ''];
  const [slant, bow] = [s?.slant || /schraeg|beides/.test(f.reach ?? ''), s?.bow || /fern|beides/.test(f.reach ?? '')];
  return touches(q, from, to) || (!!slant && slanting(q, from, to)) || (!!bow && sees(q, from, to, f.id));
}
/** Dice for an attack from here. */
export const diceOf = (q: Quest, f: Fig, from: [number, number] | null, to: [number, number] | null) =>
  SKILLS[f.kind ?? '']?.bow && from && to && touches(q, from, to) ? Math.min(1, f.attack) : f.attack;
export const living = (q: Quest, side: Fig['side']) =>
  q.figs.filter((f): f is Fig & { at: [number, number] } => f.side === side && !!f.at && f.hp > 0);

export const acts = (f: Fig) => f.side === 'held' && f.hp > 0 && !idle(f);
/** Whose turn comes next: the heroes in their order, whoever fell, sleeps or misses a turn is passed over, then the monsters. */
export function nextTurn(q: Pick<Quest, 'turn' | 'figs'>): string {
  const at = q.figs.findIndex((f) => f.id === q.turn);
  return q.figs.find((f, i) => i > at && acts(f))?.id ?? 'monster';
}
/** Who begins a round. Nobody: no hero is left. */
export const firstTurn = (figs: Fig[]) => figs.find(acts)?.id ?? (figs.some((f) => f.side === 'held' && f.hp > 0) ? 'monster' : '');
/** The id of the last attack of somebody, or nothing. A second tap on the same button still names the one before. */
export const lastAttack = (rolls: Roll[], id: string) => rolls.findLast((r) => r.foe && r.from === id)?.id ?? '';
/** Whether somebody attacked in this round already. */
export const attacked = (q: Pick<Quest, 'rolls' | 'round' | 'blow' | 'figs'>, id: string) =>
  openBlow(q)?.from === id || q.rolls.some((r) => r.foe && r.from === id && r.round === q.round && !r.undone);

export const isOpen = (q: Quest, [x, y]: [number, number]) => !q.fog || (x < W && q.open[y * W + x] === '1');
/** The two squares beside an edge. */
export function sides(key: string): [[number, number], [number, number]] {
  const [x, y] = key.slice(2).split(',').map(Number) as [number, number];
  return [[x, y], key[0] === 'v' ? [x + 1, y] : [x, y + 1]];
}
/** Where a door stands. */
export function middle(key: string): [number, number] {
  const [x, y] = sides(key)[0];
  return key[0] === 'v' ? [x + 1, y + 0.5] : [x + 0.5, y + 1];
}
export const squares = (i: Item): [number, number][] =>
  i.edge ? sides(i.edge) : Array.from({ length: i.w * i.h }, (_, n) => [i.at[0] + (n % i.w), i.at[1] + Math.floor(n / i.w)]);

/** What somebody sees who looks from this square: the whole room, or the corridor in straight lines. */
export function sight(board: BoardName, [x, y]: [number, number]): [number, number][] {
  const room = roomAt(board, x, y);
  if (room >= 0) {
    const [a, b, c, d] = boardOf(board).rooms[room]!;
    return Array.from({ length: (c - a + 1) * (d - b + 1) }, (_, n): [number, number] => [
      a + (n % (c - a + 1)),
      b + Math.floor(n / (c - a + 1)),
    ]).filter((s) => roomAt(board, ...s) === room);
  }
  const all: [number, number][] = [[x, y]];
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const)
    for (let [i, j] = [x + dx, y + dy]; i >= 0 && i < W && j >= 0 && j < H && roomAt(board, i, j) < 0; i += dx, j += dy) all.push([i, j]);
  return all;
}
/** The number behind the name, counted among the monsters that everybody sees: a gap would tell of a hidden one. */
export function numbered(f: Fig, figs: Fig[]): Fig {
  const letter = f.kind && MONSTERS[f.kind]?.[0];
  if (!letter || f.name !== f.kind) return f;
  let n = 1;
  while (figs.some((o) => o.id !== f.id && !o.hid && o.short === letter + n)) n++;
  return { ...f, name: `${f.kind} ${n}`, short: letter + n };
}
export const shown = (f: Fig, figs: Fig[]): Fig => ({ ...numbered(f, figs), hid: undefined });
/** Back to a name without a number, so that nobody can count what is hidden. */
export const covered = (f: Fig): Fig => {
  const letter = f.kind && MONSTERS[f.kind]?.[0];
  return {
    ...f,
    hid: true,
    ...(letter && /^ \d+$/.test(f.name.slice(f.kind!.length)) && f.name.startsWith(f.kind!) ? { name: f.kind!, short: letter } : {}),
  };
};
/** Uncovers squares or covers them again, together with what stands there. Traps and secret doors stay hidden. */
export function uncover(q: Quest, which: [number, number][], on: boolean): Quest {
  const keys = new Set(which.map((s) => s.join()));
  const open = [...q.open].map((c, i) => (keys.has(`${i % W},${Math.floor(i / W)}`) ? (on ? '1' : '0') : c)).join('');
  let { figs } = q;
  for (const f of q.figs) {
    if (f.side !== 'monster' || !f.at || !keys.has(f.at.join()) || !!f.hid !== on) continue;
    figs = figs.map((o) => (o.id !== f.id ? o : on ? shown(o, figs) : covered(o)));
  }
  const next = { ...q, open };
  const items = q.items.map((i) => {
    const [, , , shows] = ITEMS[i.kind]!;
    if (!squares(i).some((s) => keys.has(s.join()))) return i;
    if (on) return shows || i.used ? { ...i, hid: undefined } : i;
    return squares(i).some((s) => isOpen(next, s)) ? i : { ...i, hid: true };
  });
  return { ...next, figs, items };
}
const plain = ({ note: _, counts: __, at: ___, ...g }: Good): Good => g;
/** The game as everybody may see it. Whatever leaves the server for somebody else than the DM goes through here. */
export function pub(q: Quest): Quest {
  const open = (all: Fig[]) =>
    all
      .filter((f) => !f.hid)
      .map(({ hid: _, note: __, from: ___, rank: ____, bag, ...f }, i, some) => ({
        ...f,
        ...(bag && { bag: bag.map(plain) }),
        ...(!q.plain && rankOf(q, some[i]!) && { rank: rankOf(q, some[i]!) }),
      }));
  const figs = open(q.figs);
  const seen = (id: string | null) => figs.some((f) => f.id === id);
  const items = q.items.filter((i) => !i.hid && i.kind !== 'notiz').map(({ hid: _, note: __, counts: ___, good: ____, ...i }) => i);
  const doors = q.doors.filter((k) => sides(k).some((s) => isOpen(q, s)));
  const blocks = q.blocks.filter((k) => isOpen(q, square(k)));
  return {
    ...q,
    ...{ figs, away: open(q.away), items, doors, blocks, gone: undefined },
    ...{ script: [], rooms: [], fired: {}, loot: [], gauges: q.gauges.filter((g) => g.all) },
    unsure: q.unsure.filter((id) => seen(id) || items.some((i) => i.id === id) || doors.includes(id) || blocks.includes(id)),
    maybe: Object.fromEntries(Object.entries(q.maybe ?? {}).filter(([id]) => q.unsure.includes(id) && seen(id))),
    plan: q.plan && { ...q.plan, moves: q.plan.moves.filter((m) => seen(m.id)) },
    rolls: q.rolls.filter((r) => !r.hid),
    luck: 'normal',
    plain: undefined,
    ...{ pics: [], shown: q.shown && { key: q.shown.key } },
    blow: q.blow && seen(q.blow.from) ? q.blow : null,
  };
}

/** Every square a monster gets to and how far it is. Monsters pass each other, but nobody passes a hero. */
export function reach(q: Quest, f: Fig, max = idle(f) ? 0 : f.move): Map<string, number> {
  const far = new Map<string, number>();
  if (!f.at) return far;
  const heroes = new Set(living(q, 'held').map((h) => h.at.join()));
  const solid = new Set([...q.blocks, ...q.items.filter((i) => ITEMS[i.kind]?.[2]).flatMap((i) => squares(i).map((s) => s.join()))]);
  const queue = [f.at];
  far.set(f.at.join(), 0);
  for (const s of queue) {
    const d = far.get(s.join())!;
    if (d >= max) continue;
    for (const n of around(s)) {
      const key = n.join();
      if (far.has(key) || heroes.has(key) || solid.has(key) || !isOpen(q, n) || !passable(q, s, n)) continue;
      far.set(key, d + 1);
      queue.push(n);
    }
  }
  return far;
}
const square = (key: string) => key.split(',').map(Number) as [number, number];
/** Where it may also stop. */
export function stops(q: Quest, f: Fig, max = idle(f) ? 0 : f.move): Map<string, number> {
  const taken = new Set(
    living(q, 'monster')
      .filter((m) => m.id !== f.id)
      .map((m) => m.at.join()),
  );
  return new Map([...reach(q, f, max)].filter(([key]) => !taken.has(key)));
}

/** The move without any help: to the weakest hero within reach (to the healthiest one when it should be merciful), otherwise towards the nearest one. */
export function simpleMove(q: Quest, f: Fig): Move {
  const from = f.at!;
  if (idle(f)) return { id: f.id, from, to: from, first: 'ziehen', target: null, say: '' };
  const heroes = living(q, 'held');
  const near = [...stops(q, f)].sort((a, b) => a[1] - b[1]);
  const hit = heroes
    .flatMap((h) => {
      const from = near.filter(([key]) => strikes(q, f, square(key), h.at));
      // whoever shoots stays away if they can
      const s = from.find(([key]) => !SKILLS[f.kind ?? '']?.bow || !touches(q, square(key), h.at)) ?? from[0];
      return s ? [{ h, to: square(s[0]), d: s[1] }] : [];
    })
    .sort((a, b) => (a.h.hp - b.h.hp) * (q.level === 'gnädig' ? -1 : 1) || a.d - b.d)[0];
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

/** What is left of a plan: whoever fell does not move, nobody attacks the fallen, and who only waits is no work for anybody. */
export function movesLeft(moves: Move[], figs: Fig[]): Move[] {
  const alive = (id: string | null) => figs.find((f) => f.id === id && f.hp > 0);
  return moves
    .filter((m) => !m.done && alive(m.id))
    .map((m) => (alive(m.target) ? m : { ...m, target: null }))
    .filter((m) => {
      const at = alive(m.id)!.at?.join();
      return m.target || (at !== m.to.join() && at === m.from.join()); // moved by hand: nothing left to do
    });
}

/** Whoever wanted to attack somebody who just fell or left looks for somebody else, after all the others have moved. */
export function retarget(q: Quest, moves: Move[], lost: (id: string) => boolean): Move[] {
  const open = (m: Move) => !m.done && !!m.target && lost(m.target);
  if (!moves.some(open)) return moves;
  const now: Quest = structuredClone(q);
  const fig = (id: string) => now.figs.find((f) => f.id === id && f.hp > 0 && f.at);
  const rest = moves.filter((m) => !open(m));
  for (const m of rest) {
    const f = fig(m.id);
    if (f && !m.done && f.at!.join() === m.from.join()) f.at = m.to;
  }
  const again = moves.filter(open).map((m) => {
    const f = fig(m.id);
    if (!f) return m;
    const next = simpleMove(now, f);
    f.at = next.to;
    return next;
  });
  return [...rest, ...again];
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
    const target = w?.angriff && !idle(f) ? living(now, 'held').find((h) => h.id === w.angriff) : undefined;
    const good =
      to && stops(now, f).has(to.join()) && (!w.angriff || (target && strikes(now, f, first === 'ziehen' ? to : f.at, target.at)));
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
