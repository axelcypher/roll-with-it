/** What a tap on the sheet of a player rolls: the phones and the practice players use the same dice. */
import { bonusOf } from './rules.ts';
import type { Hero, Mode, Weapon } from './types.ts';

/** A fair die. */
export function dice(faces: number): number {
  const limit = Math.floor(256 / faces) * faces;
  const b = new Uint8Array(1);
  do crypto.getRandomValues(b);
  while (b[0]! >= limit);
  return 1 + (b[0]! % faces);
}

export interface Throw {
  label: string;
  n: number;
  both?: [number, number];
  damage?: number;
  text: string;
}
type Ask = { skill: string; mode: Mode; weapon: string | null } | null;
const plus = (n: number, bonus: number) => `${n} ${bonus < 0 ? '−' : '+'} ${Math.abs(bonus)} = ${n + bonus}`;

/** Two dice with advantage or disadvantage, but only for the roll that was asked for. */
function d20(ask: Ask, skill: string) {
  const a = dice(20);
  if (ask?.skill !== skill || !ask.mode) return { n: a, pair: '' };
  const b = dice(20);
  const n = ask.mode === 1 ? Math.max(a, b) : Math.min(a, b);
  return { n, both: [a, b] as [number, number], pair: `${a} und ${b}, es zählt die ${ask.mode === 1 ? 'höhere' : 'niedrigere'}: ` };
}
export function throwSkill(hero: Hero, ask: Ask, skill: string): Throw {
  const { n, both, pair } = d20(ask, skill);
  return { label: skill, n, both, text: pair + plus(n, bonusOf(hero, skill)) };
}
export function throwWeapon(hero: Hero, ask: Ask, weapon: Weapon): Throw {
  const { n, both, pair } = d20(ask, 'Angriff');
  let damage = weapon.plus;
  for (let i = 0; i < weapon.dice[0] * (n === 20 ? 2 : 1); i++) damage += dice(weapon.dice[1]);
  const text =
    n === 20
      ? `Volltreffer, ${damage} Schaden`
      : n === 1
        ? 'Geht immer daneben'
        : `${plus(n, weapon.bonus)}, bei Treffer ${damage} Schaden`;
  return { label: weapon.name, n, both, damage, text: pair + text };
}
/** The big die: whatever the game master asked for. */
export function throwAsked(hero: Hero, ask: NonNullable<Ask>): Throw {
  if (ask.skill !== 'Angriff') return throwSkill(hero, ask, ask.skill);
  // with a belt or a table leg it is no weapon of the sheet
  const improvised: Weapon = { name: 'Angriff', bonus: hero.attack, dice: [1, 4], plus: 0 };
  return throwWeapon(hero, ask, hero.weapons.find((w) => w.name === ask.weapon) ?? improvised);
}
