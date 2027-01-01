/** The dice of HeroQuest: white ones for a fight, red ones for the way of a hero. The server rolls, everybody sees it. */
import type { Fig } from './quest.ts';

/** The six sides of a white die. */
export const SIDES = ['kopf', 'kopf', 'kopf', 'weiss', 'weiss', 'schwarz'] as const;
export type Face = (typeof SIDES)[number];
export const MAX_DICE = 12;

export interface Roll {
  id: string;
  at: number;
  by: string; // who tapped
  round: number;
  who: string; // name of the figure, if one was meant
  from?: string; // id of whoever attacked
  red?: number[]; // the way, 1 to 6 each
  white?: Face[];
  /** Somebody was attacked. `shield` is the side that helps them; without a skull they do not roll. */
  foe?: { name: string; side: Fig['side']; dice: Face[]; lost: number; dead: boolean };
  undone?: boolean;
  hid?: boolean; // the DM rolled for somebody hidden
}
export const count = (dice: Face[] | undefined, face: Face) => dice?.filter((d) => d === face).length ?? 0;
export const shieldOf = (side: Fig['side']): Face => (side === 'held' ? 'weiss' : 'schwarz');
export const damage = (attack: Face[], defend: Face[], side: Fig['side']) =>
  Math.max(0, count(attack, 'kopf') - count(defend, shieldOf(side)));
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** What a roll says, short enough to read across a table. */
export function outcome(r: Roll): string {
  if (r.red)
    return many(
      r.red.reduce((a, b) => a + b, 0),
      'Feld',
      'Felder',
    );
  const skulls = many(count(r.white, 'kopf'), 'Totenkopf', 'Totenköpfe');
  if (!r.foe) return `${skulls}, ${count(r.white, 'weiss')} weiß, ${count(r.white, 'schwarz')} schwarz`;
  if (!count(r.white, 'kopf')) return 'Daneben';
  if (!r.foe.lost) return `${r.foe.name} wehrt alles ab`;
  return r.foe.dead ? `${r.foe.name} ist besiegt` : `${r.foe.name} verliert ${r.foe.lost}`;
}
export const title = (r: Roll) =>
  r.foe ? `${r.who} gegen ${r.foe.name}` : r.red ? `${r.who || r.by || 'Bewegung'} zieht` : r.who || r.by || 'Wurf';
/** One line for the history and for whoever plays the monsters. */
export const told = (r: Roll) =>
  r.foe
    ? `${r.who} greift ${r.foe.name} an: ${count(r.white, 'kopf')} Treffer, ${count(r.foe.dice, shieldOf(r.foe.side))} abgewehrt, ${outcome(r)}`
    : `${title(r)}: ${outcome(r)}`;
