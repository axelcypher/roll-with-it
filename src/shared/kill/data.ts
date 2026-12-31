/** What the figures can do: numbers from the official data cards, everything else in our own words. */
export type Side = 'dw' | 'nec';
export interface Weapon {
  n: string;
  t: 'r' | 'm';
  a: number; // dice
  h: number; // hits from
  d: [number, number]; // damage of a normal and of a critical hit
  rng?: number;
  p?: number; // piercing
  pcrit?: number; // piercing only with a critical hit
  leth?: number;
  dev?: number; // damage of every critical hit at once
  rend?: 1;
  pun?: 1;
  sev?: 1;
  brut?: 1 | 2; // 2: only for whoever started the fight
  hot?: 1;
  twin?: 1; // one block stops two hits
  sat?: 1; // cover does not help
  big?: 1; // a second shot costs one more
  once?: 1;
  after?: 'dash' | 'repo'; // the only move it allows in the same activation
  note?: string; // left to the people at the table
}
export type Todo = 'fallback' | 'shoot' | 'repo' | 'dash' | 'fight' | 'charge';
export interface Kind {
  n: string;
  side: Side;
  base: number; // millimetres
  apl: number;
  move: number;
  save: number;
  w: number;
  ws: Weapon[];
  ai?: Todo[];
  gravis?: 1;
  sneak?: 1; // may charge with a conceal order
  tough?: 1; // one damage less in a fight
  shield?: 1; // piercing is one worse against it
  text?: string;
}
const W = (n: string, t: Weapon['t'], a: number, h: number, d: Weapon['d'], x: Partial<Weapon> = {}): Weapon => ({ n, t, a, h, d, ...x });
const PISTOL = W('Bolt pistol', 'r', 4, 3, [3, 4], { rng: 8 });
const SPECIAL = W('Special issue bolt pistol', 'r', 4, 3, [3, 4], { rng: 8, p: 1 });
const FISTS = W('Fäuste', 'm', 4, 3, [3, 4]);
const dw = (n: string, move: number, w: number, ws: Weapon[], more: Partial<Kind> = {}): Kind => ({
  ...{ n, side: 'dw', base: more.gravis ? 40 : 32, apl: 3, move, save: 3, w, ws },
  ...more,
});

export const KINDS = {
  sergeant: dw('Watch Sergeant', 6, 15, [
    W('Plasma pistol, normal', 'r', 4, 3, [3, 5], { rng: 8, p: 1, big: 1 }),
    W('Plasma pistol, überladen', 'r', 4, 3, [4, 5], { rng: 8, p: 1, leth: 5, hot: 1, big: 1 }),
    W('Power weapon', 'm', 5, 3, [4, 6], { leth: 5 }),
  ]),
  aegis: dw('Aegis', 6, 15, [PISTOL, W('Power maul', 'm', 5, 3, [4, 6], { twin: 1, note: 'Schock' })], {
    ...{ save: 2, shield: 1 },
  }),
  blademaster: dw('Blademaster', 6, 15, [
    SPECIAL,
    W('Xenophase blade', 'm', 5, 3, [4, 6], { brut: 1, leth: 5 }),
    W('Xenophase blade, Rundumschlag', 'm', 4, 3, [4, 6], { brut: 1, leth: 5, note: 'danach frei gegen jeden weiteren Feind daneben' }),
  ]),
  bombard: dw(
    'Bombard',
    5,
    18,
    [
      W('Frag cannon, Granate', 'r', 4, 3, [5, 7], { p: 1, rend: 1, big: 1 }),
      W('Frag cannon, Splitter', 'r', 5, 3, [4, 5], { big: 1, note: 'trifft auch Ziele bis 2 Zoll daneben' }),
      PISTOL,
      FISTS,
    ],
    { gravis: 1 },
  ),
  breacher: dw(
    'Breacher',
    5,
    18,
    [
      W('Hellstorm bolt rifle', 'r', 4, 3, [4, 5], { note: 'trifft auch Ziele bis 1 Zoll daneben' }),
      W('Granatwerfer, Krak', 'r', 4, 3, [4, 5], { p: 1, big: 1 }),
      W('Granatwerfer, Splitter', 'r', 4, 3, [2, 4], { big: 1, note: 'trifft alle bis 2 Zoll um das Ziel' }),
      W('Melta bomb', 'r', 4, 3, [5, 3], { rng: 3, p: 2, dev: 3, once: 1, after: 'repo', big: 1 }),
      FISTS,
    ],
    { gravis: 1 },
  ),
  demolisher: dw(
    'Demolisher',
    6,
    15,
    [
      PISTOL,
      W('Heavy thunder hammer', 'm', 5, 4, [6, 7], { brut: 2, note: 'Schock, Betäubung, nach einem Angriff eine Zahl neu würfeln' }),
    ],
    { tough: 1 },
  ),
  disruptor: dw('Disruptor', 7, 13, [W('Marksman bolt carbine', 'r', 4, 3, [3, 4], { leth: 5 }), FISTS]),
  gunner: dw('Gunner', 6, 15, [
    W('Plasma, normal', 'r', 5, 3, [4, 6], { p: 1, big: 1 }),
    W('Plasma, überladen', 'r', 5, 3, [5, 6], { p: 1, leth: 5, hot: 1, big: 1 }),
    PISTOL,
    FISTS,
  ]),
  headtaker: dw('Headtaker', 7, 13, [SPECIAL, W('Combat knives', 'm', 5, 3, [4, 5])], { sneak: 1 }),
  slayer: dw(
    'Horde-Slayer',
    5,
    18,
    [
      W('Heavy bolter, gezielt', 'r', 5, 3, [4, 5], { pcrit: 1, big: 1 }),
      W('Heavy bolter, Streufeuer', 'r', 4, 3, [4, 5], { pcrit: 1, big: 1, note: 'trifft auch Ziele bis 1 Zoll daneben' }),
      W('Heavy bolter, Flammen', 'r', 5, 2, [3, 3], { rng: 8, sat: 1, big: 1, note: 'trifft auch Ziele bis 2 Zoll daneben' }),
      PISTOL,
      FISTS,
    ],
    { gravis: 1 },
  ),
  marksman: dw('Marksman', 6, 15, [
    W('Stalker bolt rifle, schwer', 'r', 4, 2, [3, 5], { leth: 5, pcrit: 1, after: 'dash', big: 1 }),
    W('Stalker bolt rifle, beweglich', 'r', 4, 3, [3, 4], { big: 1 }),
    FISTS,
  ]),
  warrior: {
    ...{ n: 'Warrior', side: 'nec', base: 32, apl: 2, move: 5, save: 4, w: 9 },
    ai: ['fallback', 'shoot', 'repo', 'dash', 'fight'],
    ws: [W('Gauss flayer', 'r', 4, 4, [3, 4], { p: 1 }), W('Nahkampfaufsatz', 'm', 3, 4, [3, 4])],
  },
  scarab: {
    ...{ n: 'Scarab Swarm', side: 'nec', base: 40, apl: 2, move: 6, save: 5, w: 10 },
    ai: ['fight', 'charge', 'repo', 'dash'],
    ws: [W('Feeder mandibles', 'm', 5, 4, [1, 2])],
  },
  macro: {
    ...{ n: 'Macrocyte', side: 'nec', base: 28, apl: 2, move: 7, save: 4, w: 7 },
    ai: ['fight', 'shoot', 'repo', 'dash'],
    ws: [W('Gauss scalpel', 'r', 4, 4, [3, 4], { p: 1 }), W('Klauen und Schwanz', 'm', 4, 4, [3, 4])],
  },
  crawler: {
    ...{ n: 'Tomb Crawler', side: 'nec', base: 50, apl: 2, move: 5, save: 3, w: 21 },
    ai: ['fight', 'shoot', 'repo', 'dash'],
    ws: [W('Twin gauss reapers', 'r', 5, 4, [4, 5], { p: 1, pun: 1 }), W('Klauen', 'm', 4, 4, [4, 4], { brut: 1 })],
  },
} satisfies Record<string, Kind>;
export type KindId = keyof typeof KINDS;
export const isKind = (v: unknown): v is KindId => typeof v === 'string' && Object.hasOwn(KINDS, v);
export const TEAM = (Object.keys(KINDS) as KindId[]).filter((k) => KINDS[k].side === 'dw');
export const TOMB = (Object.keys(KINDS) as KindId[]).filter((k) => KINDS[k].side === 'nec');
export const TEAM_SIZE = 5;

export const weaponText = (w: Weapon) =>
  [
    w.rng && `bis ${w.rng} Zoll`,
    w.p && `Durchschlag ${w.p}`,
    w.pcrit && `Durchschlag ${w.pcrit} nach kritischem Treffer`,
    w.leth && `kritisch ab ${w.leth}`,
    w.dev && `jeder kritische Treffer macht sofort ${w.dev} Schaden`,
    w.sat && 'Deckung hilft nicht',
    w.rend && 'Reißend',
    w.pun && 'Strafend',
    w.sev && 'Schwer',
    w.brut && (w.brut > 1 ? 'Brutal, wenn er selbst angreift' : 'Brutal'),
    w.hot && 'kann überhitzen',
    w.twin && 'wehrt mit einem Erfolg zwei Treffer ab',
    w.once && 'einmal im Spiel',
    w.note,
  ]
    .filter(Boolean)
    .join(', ');

export const PLOYS = [
  { n: 'Mission Tactics', text: 'Gegen Ziele mit einem Befehl, den du wählst, einmal neu würfeln.' },
  { n: 'The Long Vigil', text: 'In eurer Hälfte einen Abwehrwürfel neu würfeln.' },
  { n: 'The Shield that Slays', text: 'In der Hälfte der Gruft macht jeder Treffer ab 4 Schaden 1 weniger.' },
  { n: 'And They Shall Know No Fear', text: 'Verletzungen ändern keine Werte.' },
] as const;

export const EVENTS = {
  metal: { n: 'Living Metal Flux', text: 'Alle Necrons heilen.' },
  stir: { n: 'Stirrings of Horror', text: 'Die Bedrohung steigt um 1, bei 15 kommt stattdessen ein Necron mehr.' },
  dark: { n: 'Dark of the Tomb', text: 'Schüsse eures Trupps über 8 Zoll werden in diesem Wendepunkt nicht neu gewürfelt.' },
  shift: { n: 'Countertemporal Shifting', text: 'Trifft ein Würfel einen Necron mit 3 Schaden oder mehr, zieht eine 5 oder 6 davon 1 ab.' },
  maze: { n: 'The Maze Reforms', text: 'Eine offene Bruchstelle und bis zu drei Portale schließen sich.' },
  drone: { n: 'A Chittering Drone', text: 'Ein Scarab Swarm kommt dazu oder heilt.' },
  awake: { n: 'Awakened Warrior', text: 'Ein Warrior erwacht in einer Wand. Stell ihn dorthin, wo das Brett ihn zeigt.' },
  awake2: { n: 'Awakened Warrior', text: 'Ein Warrior erwacht in einer Wand. Stell ihn dorthin, wo das Brett ihn zeigt.' },
  will: { n: 'My Will Be Done', text: 'Necrons in der Halle mit dem Sarkophag haben bei jedem Angriff einen sicheren Erfolg.' },
  rise: { n: 'Reanimation Protocols', text: 'Fällt ein Necron zum ersten Mal, steht er bei 4+ mit 1 Wunde wieder auf.' },
  glyphs: { n: 'Subjugation Glyphs', text: 'Sie können einem aus deinem Trupp 1 AP nehmen.' },
  swap: { n: 'Transdimensional Relocation', text: 'Dreimal tauschen zwei aus deinem Trupp die Plätze.' },
} as const;
export type EventId = keyof typeof EVENTS;
