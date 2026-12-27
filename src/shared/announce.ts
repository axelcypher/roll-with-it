/** What the game master says before a roll: on the big page to read aloud, in the chat room to send. */
import { ALMOST, heroOf, isSoft, rollBonus, weaponOf } from './rules.ts';
import type { Action, Adventure, Scene } from './types.ts';

export function announce(adv: Adventure, scene: Scene, a: Action): [string, string, string] {
  const hero = heroOf(adv, a.who);
  if (a.foeTurn) {
    const from = Math.max(2, hero.armor - (scene.foe?.bonus ?? 0));
    return ['Wirf einen W20 und tipp die Zahl an.', `Ab einer ${from} trifft es. ${a.who} hat Rüstung ${hero.armor}.`, ''];
  }
  const weapon = weaponOf(hero, a);
  const what =
    a.skill === 'Angriff' ? 'einen Angriff' + (weapon ? ` (${weapon.name})` : '') : a.skill in hero.abilities ? 'auf ' + a.skill : a.skill;
  const how = a.mode === 1 ? ' mit zwei Würfeln, der höhere zählt.' : a.mode === 2 ? ' mit zwei Würfeln, der niedrigere zählt.' : '.';
  const from = a.target - rollBonus(hero, a);
  const attack = a.skill === 'Angriff';
  const chance =
    from > 20 && !attack
      ? ' Ganz sauber klappt das nur mit einer 20.' + (from - ALMOST < 20 ? ` Ab einer ${from - ALMOST} klappt es mit einem Haken.` : '')
      : from < 2
        ? ' Das klappt fast sicher.'
        : ` Ab einer ${Math.min(20, from)} klappt es` +
          (from > 2 || attack ? `, ab ${Math.max(attack ? 2 : 1, from - ALMOST)} mit einem Haken.` : '.');
  if (from - ALMOST <= 1 && !attack) return ['Klar, versuch’s.', `Wirf ${what}${how}${chance}`, 'Richtig schiefgehen kann das nicht.'];
  const price = a.example == null && scene.softPrice && isSoft(scene, a) ? scene.softPrice : scene.price;
  return [
    'Klar, versuch’s.' + (scene.foes.length && !a.calm ? ' Das kostet deine Aktion.' : ''),
    `Wirf ${what}${how}${chance}`,
    a.heal ? '' : a.calm ? 'Wenn es schiefgeht, ist es nicht schlimm.' : `Wenn es schiefgeht, ${price}.`,
  ];
}
