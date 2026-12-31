/** Monsters from other boxes than the first one, and people who fight for gold. What the page cannot do by itself is said in words. */
export type Printed = [short: string, hp: number, mind: number, move: number, attack: number, defend: number];

export const MORE: Record<string, Printed> = {
  Assassine: ['As', 2, 3, 10, 5, 3],
  Brutling: ['Br', 1, 0, 3, 0, 0],
  Eisgremlin: ['Eg', 3, 3, 10, 2, 3],
  Elfenbogenschütze: ['Eb', 3, 2, 10, 4, 2],
  Elfenkrieger: ['Ek', 3, 2, 6, 4, 3],
  Fäulniskriecher: ['Fk', 3, 4, 7, 4, 4],
  Fäulnisweber: ['Fw', 1, 2, 7, 2, 2],
  Frostschrecken: ['Fs', 6, 4, 8, 5, 4],
  Geist: ['Ge', 1, 0, 8, 3, 3],
  'Goblin-Bogenschütze': ['Gb', 1, 1, 10, 2, 1],
  'Magnus-Wache': ['Mw', 3, 3, 8, 4, 4],
  Oger: ['Og', 5, 2, 4, 6, 4],
  'Oger-Champion': ['Oc', 6, 1, 6, 5, 4],
  Ogerfürst: ['Of', 10, 5, 4, 6, 6],
  'Oger-Kommandant': ['Ok', 6, 2, 4, 6, 5],
  Ogerkrieger: ['Ow', 5, 1, 6, 5, 4],
  'Ork-Bogenschütze': ['Ob', 1, 2, 8, 3, 2],
  Polarkriegsbär: ['Pb', 6, 2, 6, 4, 3],
  Raptor: ['Ra', 2, 3, 8, 3, 2],
  Riesenaffe: ['Ri', 7, 5, 8, 4, 3],
  Riesenschlange: ['Rs', 6, 3, 8, 4, 3],
  Riesenwolf: ['Rw', 5, 1, 9, 6, 3],
  Schädelfäule: ['Sf', 2, 0, 6, 3, 2],
  Schreckensgespenst: ['Sg', 5, 5, 9, 6, 4],
  Schreckenskultist: ['Sk', 1, 2, 7, 2, 2],
  'Skelett-Bogenschütze': ['Sb', 1, 0, 6, 2, 2],
  Yeti: ['Ye', 5, 2, 8, 3, 3],
};
/** They stand on the side of the heroes and cost 75 gold each. */
export const HIRED: Record<string, Printed> = {
  Armbrustschütze: ['Ar', 2, 2, 6, 3, 3],
  Hellebardier: ['He', 2, 2, 6, 3, 3],
  Kundschafter: ['Ku', 2, 2, 9, 2, 3],
  Schwertkämpfer: ['Sc', 2, 2, 5, 4, 5],
};

export interface Skill {
  bow?: true; // hits whoever it sees, with a single die if they stand beside it
  slant?: true; // also hits across a corner
  twice?: true; // attacks twice in a turn
  note?: string; // for people: the table does not explain it, so nothing happens by itself
}
const BIG = 'Große Figur, steht hier auf einem Feld.';
export const SKILLS: Record<string, Skill> = {
  Assassine: { slant: true },
  Brutling: { note: 'Giftig, flink. Hängt sich an: 1 Körperkraft je Brutling am Ende des Heldenzugs, keine Abwehr.' },
  Eisgremlin: { note: 'Stiehlt Gegenstände.' },
  Elfenbogenschütze: { bow: true },
  Elfenkrieger: { note: 'Kann zaubern.' },
  Fäulniskriecher: { note: `Brut, flink, giftig. ${BIG}` },
  Fäulnisweber: { note: 'Zauber: Channel Dread, Creeping Grasp.' },
  Geist: { note: 'Zauber: Channel Dread.' },
  'Goblin-Bogenschütze': { bow: true },
  'Magnus-Wache': { note: 'Zauber: Ball of Flame, Tempest.' },
  'Oger-Champion': { note: BIG },
  Ogerfürst: { note: BIG },
  'Oger-Kommandant': { note: BIG },
  'Ork-Bogenschütze': { bow: true },
  Polarkriegsbär: { twice: true },
  Raptor: { note: 'Schlauer Taktiker.' },
  Riesenaffe: { note: `Flink. ${BIG}` },
  Riesenschlange: { note: `Brut, giftig. ${BIG}` },
  Riesenwolf: { note: BIG },
  Schädelfäule: { note: 'Fesselnde Wurzeln.' },
  Schreckensgespenst: { note: `Zauber: Dreadlights, Channel Dread, Fear, Summon Specters. ${BIG}` },
  Schreckenskultist: { note: 'Zauber: Dreadlights, Channel Dread.' },
  'Skelett-Bogenschütze': { bow: true },
  Yeti: { note: 'Umarmung als Angriff.' },
  Armbrustschütze: { note: 'Schießt mit der Armbrust.' },
  Hellebardier: { slant: true },
  Kundschafter: { note: 'Entschärft Fallen.' },
};
/** All of it in words, for people and for whoever plays the monsters. */
export function skillsOf(kind = ''): string {
  const s = SKILLS[kind];
  if (!s) return '';
  return [
    ...(s.bow ? ['Schießt auf Helden in Sicht, direkt daneben nur 1 Würfel.'] : []),
    ...(s.slant ? ['Greift auch schräg an.'] : []),
    ...(s.twice ? ['Greift zweimal an.'] : []),
    ...(s.note ? [s.note] : []),
  ].join(' ');
}
/** Whose picture they share: there is none of their own yet. */
export const LIKE: Record<string, string> = {
  Assassine: 'Schreckenskrieger',
  Eisgremlin: 'Goblin',
  Frostschrecken: 'Gargoyle',
  Fäulniskriecher: 'Abscheulichkeit',
  Geist: 'Skelett',
  'Goblin-Bogenschütze': 'Goblin',
  'Magnus-Wache': 'Schreckenskrieger',
  Oger: 'Ork',
  'Oger-Champion': 'Ork',
  Ogerfürst: 'Ork',
  'Oger-Kommandant': 'Ork',
  Ogerkrieger: 'Ork',
  'Ork-Bogenschütze': 'Ork',
  Raptor: 'Drache',
  Riesenschlange: 'Drache',
  Schädelfäule: 'Skelett',
  'Skelett-Bogenschütze': 'Skelett',
  Yeti: 'Abscheulichkeit',
};
