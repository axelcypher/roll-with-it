/** Sets of rules for HeroQuest: what changes compared with the values as printed. */
export const STATS = ['hp', 'mind', 'move', 'attack', 'defend'] as const;
export type Stat = (typeof STATS)[number];
export const STAT_NAMES: Record<Stat, string> = {
  hp: 'Körperkraft',
  mind: 'Intelligenz',
  move: 'Bewegung',
  attack: 'Angriff',
  defend: 'Abwehr',
};
export interface Rules {
  name: string;
  values: Record<string, Partial<Record<Stat, number>>>; // by kind of monster, only what differs
  // the rest is advice for the DM, nothing of it happens by itself
  extra: number; // more weak monsters in a room without an ork
  boss: number; // more body points for the last enemy
  gold: number; // times the gold that is found
}
export const ORIGINAL: Rules = { name: 'Original', values: {}, extra: 0, boss: 0, gold: 1 };
export const FIVE: Rules = { name: 'Fünf Helden', values: { Ork: { hp: 2 } }, extra: 1, boss: 1, gold: 1.25 };
export const BUILT_IN = [ORIGINAL, FIVE];

const times = (n: number) => `mal ${String(n).replace('.', ',')}`;
/** What the DM may do by hand. */
export const advice = (r: Rules): string[] => [
  ...(r.extra
    ? [`Räume ohne Ork: ${r.extra === 1 ? 'ein schwaches Monster' : `${r.extra} schwache Monster`} mehr, Goblin oder Skelett`]
    : []),
  ...(r.boss ? [`Endgegner: ${r.boss} Körperkraft mehr, wer das ist, bestimmst du`] : []),
  ...(r.gold !== 1 ? [`Feste Goldfunde ${times(r.gold)}, Schatzkarten bleiben`] : []),
];
/** What is different after changing from one set to another. `base`: a value as printed. */
export function differences(a: Rules, b: Rules, base: (kind: string, s: Stat) => number): string[] {
  const all: string[] = [];
  for (const kind of new Set([...Object.keys(a.values), ...Object.keys(b.values)]))
    for (const s of STATS) {
      const [was, is] = [a, b].map((r) => r.values[kind]?.[s] ?? base(kind, s));
      if (was !== is) all.push(`${kind}: ${STAT_NAMES[s]} ${was} → ${is}`);
    }
  if (a.extra !== b.extra) all.push(`Zusätzliche Monster je Raum ohne Ork: ${a.extra} → ${b.extra}`);
  if (a.boss !== b.boss) all.push(`Mehr Körperkraft für den Endgegner: ${a.boss} → ${b.boss}`);
  if (a.gold !== b.gold) all.push(`Goldfunde: ${times(a.gold)} → ${times(b.gold)}`);
  return all;
}
