/** HeroQuest online: nobody sits at one board, so the app keeps the turns and says what a hero may do. The DM may change all of it. */
import type { Search } from './quest-rooms.ts';
import {
  type Fig,
  H,
  ITEMS,
  type Item,
  type Quest,
  type QuestView,
  W,
  acts,
  around,
  firstTurn,
  isOpen,
  living,
  passable,
  sides,
  sight,
  squares,
  strikes,
} from './quest.ts';

type Sq = [number, number];
/** Something only the DM can settle. The next turn waits for it. */
export interface Wish {
  id: string;
  hero: string; // id
  text: string; // everybody reads it
  at?: Sq;
  act?: boolean; // it took the action of the turn that is still going on
  left?: number; // and with it these squares
  spell?: number; // it used up this one of the spells
  sought?: string[]; // as in `Online`; when it did not work, the room can be searched again. Stays on the server
  card?: string; // id of the card it is about
}
/** The turn of the hero in `turn`, and who comes after. */
export interface Online {
  queue: string[]; // who is still to come in this round: ids of heroes and "monster"
  rolled: boolean;
  dice: number[];
  left: number; // squares
  walked: boolean;
  acts: number; // actions left
  pause: boolean;
  free: boolean; // nobody counts squares, actions and turns
  wishes: Wish[];
  extra?: number; // squares from the DM that come on top of the dice
  order?: string[]; // the order of every round, when the DM changed it
  deck?: string[]; // the treasures still in the pile, the next one first; stays on the server
  sought?: string[]; // who searched which room for treasure (id of the hero, @, side of the board, number of the room), and # with what the DM was told of; stays on the server
  drawn?: { card: string; hero: string }; // the last card somebody drew, until the next turn
  shop?: boolean; // the heroes may buy equipment
}
const TURN = { rolled: false, dice: [] as number[], left: 0, extra: undefined, drawn: undefined, walked: false, acts: 1 };
export const freshOnline = (): Online => ({ queue: [], ...TURN, pause: false, free: false, wishes: [] });
export const onlineOf = (q: Pick<Quest, 'online'>): Online => q.online ?? freshOnline();

/** Only online. */
export type OnlineOp =
  | { type: 'seat'; id: string; on: boolean; name?: string } // a player takes a hero or leaves it; the DM makes it free again
  | { type: 'stride'; id: string } // the dice for the movement
  | { type: 'walk'; id: string; to: Sq }
  | { type: 'open'; id: string; key: string }
  | { type: 'seek'; id: string; what: Search }
  | { type: 'cast'; id: string; name: string }
  | { type: 'disarm'; id: string; trap: string }
  | { type: 'end'; id: string }
  | { type: 'wear'; id: string; good: string; on: boolean }
  | { type: 'buy'; id: string; card: string }
  // only the DM
  | { type: 'wishdone'; id: string; back?: boolean } // back: it did not work, so the action comes back
  | { type: 'order'; queue: string[]; always?: boolean } // always: the following rounds go in this order too
  | { type: 'grant'; what: 'aktion' | 'felder' | 'zug'; id?: string; n?: number }
  | { type: 'pause' | 'free'; on: boolean }
  | { type: 'suggest' } // the app proposes the moves of the monsters
  | { type: 'deal'; id: string; card?: string } // a hero gets this card, without one the next treasure
  | { type: 'learn'; id: string; pile: string } // all spells of a pile
  | { type: 'shop'; on: boolean }
  | { type: 'shuffle' }
  | { type: 'cardset'; cards: { id: string; effect?: unknown; n?: number }[] }; // what cards do

const isHero = (figs: Fig[], id: string) => figs.some((f) => f.id === id && f.side === 'held');
/** Everybody of a round in the usual order: the heroes, then the monsters. */
export function everybody({ figs, online }: Pick<Quest, 'figs' | 'online'>): string[] {
  const usual = [...figs.filter((f) => f.side === 'held').map((f) => f.id), 'monster'];
  const order = online?.order?.filter((id) => usual.includes(id));
  if (!order) return usual;
  const late = usual.filter((id) => !order.includes(id));
  return order.toSpliced(order.indexOf('monster'), 0, ...late);
}
/** In the next turn nothing of the last one can be given back. */
const carried = (wishes: Wish[]) => wishes.map(({ act: _, left: __, ...w }) => w);

export function newRound(q: Quest): Partial<Quest> {
  const all = everybody(q);
  const n = firstTurn(q.figs) ? all.findIndex((id) => id === 'monster' || q.figs.some((f) => f.id === id && acts(f))) : all.length;
  const now = onlineOf(q);
  return { round: q.round + 1, turn: all[n] ?? '', online: { ...now, ...TURN, queue: all.slice(n + 1), wishes: carried(now.wishes) } };
}
/** The next one of this round who can do something, otherwise a new round. */
export function advance(q: Quest): Partial<Quest> {
  const now = onlineOf(q);
  const n = now.queue.findIndex((id) => id === 'monster' || q.figs.some((f) => f.id === id && acts(f)));
  if (n < 0) return newRound(q);
  return { turn: now.queue[n]!, online: { ...now, ...TURN, queue: now.queue.slice(n + 1), wishes: carried(now.wishes) } };
}
/** What the turn and the queue are after a step, whoever did it: a new turn begins with everything a turn has, and nobody gets lost. */
export function settled(before: Quest, after: Quest): Online | undefined {
  let now = after.online;
  if (before.turn !== after.turn && now === before.online) {
    const was = onlineOf(before);
    let queue: string[];
    if (!after.turn) queue = [];
    else if (!before.turn || before.round !== after.round) queue = everybody(after).filter((id) => id !== after.turn);
    else {
      // somebody was called up before it was their turn; who had not begun yet comes right after
      const waits = before.turn === 'monster' || (!was.rolled && !was.walked && was.acts === TURN.acts);
      queue = [...(waits ? [before.turn] : []), ...was.queue].filter((id, i, all) => id !== after.turn && all.indexOf(id) === i);
    }
    now = { ...was, ...TURN, queue, wishes: carried(was.wishes) };
  }
  if (!now) return now;
  let { queue, wishes } = now;
  queue = queue.filter((id) => id === 'monster' || isHero(after.figs, id));
  const joined = after.turn ? after.figs.filter((f) => f.side === 'held' && !before.figs.some((o) => o.id === f.id)) : [];
  const late = joined.map((f) => f.id).filter((id) => id !== after.turn && !queue.includes(id));
  if (late.length) {
    const at = queue.indexOf('monster');
    queue = at < 0 ? [...queue, ...late] : queue.toSpliced(at, 0, ...late);
  }
  wishes = wishes.filter((w) => isHero(after.figs, w.hero));
  return queue.length === now.queue.length && !late.length && wishes.length === now.wishes.length ? now : { ...now, queue, wishes };
}

/** Whether there is an unused trap that everybody knows of. */
export const isTrap = (i: Item) => i.kind === 'falle' && !i.used;
/**
 * Every square a hero gets to, how far it is and where the way comes from. Heroes let each other pass, nobody passes a monster or a
 * closed door, and the way goes around traps that are known. `q` is what the players see.
 */
export function ways(q: Quest, f: Fig, max: number): Map<string, { d: number; from: Sq | null }> {
  const far = new Map<string, { d: number; from: Sq | null }>();
  if (!f.at) return far;
  const shut = new Set([
    ...q.blocks,
    ...living(q, 'monster').map((m) => m.at.join()),
    ...q.items.filter((i) => !i.edge && (ITEMS[i.kind]![2] || isTrap(i))).flatMap((i) => squares(i).map((s) => s.join())),
  ]);
  const queue: Sq[] = [f.at];
  far.set(f.at.join(), { d: 0, from: null });
  for (const s of queue) {
    const { d } = far.get(s.join())!;
    if (d >= max) continue;
    for (const n of around(s)) {
      if (far.has(n.join()) || shut.has(n.join()) || !isOpen(q, n) || !passable(q, s, n)) continue;
      far.set(n.join(), { d: d + 1, from: s });
      queue.push(n);
    }
  }
  return far;
}
/** Where the hero may end. */
export function goals(q: Quest, f: Fig, max: number): Map<string, number> {
  const taken = new Set(living(q, 'held').map((h) => h.at.join()));
  return new Map([...ways(q, f, max)].filter(([key]) => !taken.has(key)).map(([key, { d }]) => [key, d]));
}
/** The squares of the shortest way, without the one the hero stands on. */
export function wayTo(q: Quest, f: Fig, to: Sq, max: number): Sq[] | null {
  const far = ways(q, f, max);
  if (!goals(q, f, max).has(to.join())) return null;
  const way: Sq[] = [];
  for (let s: Sq | null = to; s && s.join() !== f.at!.join(); s = far.get(s.join())!.from) way.unshift(s);
  return way;
}
/** Squares a hero has for this turn. */
export const stepsOf = (q: Pick<Quest, 'online'>) => (onlineOf(q).free ? W * H : onlineOf(q).left);

/** Doors right beside a hero that are closed, or open with nobody having looked through yet. */
export function doorsAt(q: Quest, f: Fig): { key: string; to: Sq; shut: boolean; item?: Item }[] {
  if (!f.at) return [];
  const at = f.at;
  const keys = new Set([...q.items.filter((i) => i.edge && !i.hid).map((i) => i.edge!), ...q.doors]);
  return [...keys].flatMap((key) => {
    const [a, b] = sides(key);
    const to = a.join() === at.join() ? b : b.join() === at.join() ? a : null;
    const shut = !q.doors.includes(key);
    return to && (shut || !isOpen(q, to)) ? [{ key, to, shut, item: q.items.find((i) => i.edge === key) }] : [];
  });
}
/** Traps that are known, on the square of the hero or beside it. */
export const trapsAt = (q: Quest, f: Fig) =>
  q.items.filter(
    (i) =>
      isTrap(i) &&
      !i.hid &&
      !!f.at &&
      squares(i).some((s) => s.join() === f.at!.join() || (around(f.at!).some((n) => n.join() === s.join()) && passable(q, f.at!, s))),
  );
/** Monsters a hero can attack from where it stands. */
export const targets = (q: Quest, f: Fig) => (f.at ? living(q, 'monster').filter((m) => !m.hid && strikes(q, f, f.at!, m.at)) : []);
/** Monsters in the same room, or along the same corridor: while they are there nobody searches. */
export function watchers(q: Quest, at: Sq) {
  const here = new Set(sight(q.board, at).map((s) => s.join()));
  return living(q, 'monster').filter((m) => !m.hid && isOpen(q, m.at) && here.has(m.at.join()));
}
/** What the page of somebody knows about the seats. */
export interface Seats {
  seats: Record<string, string>; // id of a hero: name of whoever plays it
  mine: string[];
  cards?: string; // another one whenever somebody has to look again at the cards
  pile?: { left: number; all: number }; // the treasures
  only?: string; // a guest plays this hero and no other
  guests?: GuestList; // for the DM, where there is an address from outside
}
/** Who may come in from outside, and until when. */
export interface GuestList {
  until: number; // 0 = nobody
  invites: { id: string; hero: string; name: string; at: number; here: boolean }[];
}
export const seatsOf = (q: QuestView): Seats => q.table ?? { seats: {}, mine: [] };
