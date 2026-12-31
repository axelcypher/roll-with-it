/**
 * Heroes of the first box and of the official expansions, with what they can do in our own words. Nothing here rolls or counts:
 * the people at the table play it, the page shows it and remembers what is used up.
 *
 * Looked up on 31.12.2026. Values come from photos of the printed cards where there is one: geekdad.com (2024/01 Rogue Heir and
 * Wandering Monk, 2024/01 Rise of the Dread Moon, 2024/04 Prophecy of Telor and Spirit Queen's Torment) and elvyler.com (2024/05
 * Jungles of Delthrak). Abilities are compared with hquestmaster.com. The first box follows its rulebook. What no card confirmed
 * says so in `unsure`. The Waldläufer follows a card of the table, the names of its abilities are
 * ours. The other German names are translations, `card` is the English name on the card.
 */
export interface Ability {
  name: string;
  card?: string;
  text: string;
  /** It is used up, until the quest is over or until this happens. Without it the ability always works. */
  back?: string;
}
export interface Hero {
  values: [short: string, hp: number, mind: number, attack: number, defend: number];
  box?: string; // the expansion
  start?: string; // what the hero carries at first
  limits?: string;
  can: Ability[];
  unsure?: string;
}
const QUEST = 'einmal je Abenteuer';
const STYLE = 'kommt zurück, wenn zu Beginn deines Zugs kein Monster in Sicht ist';
const FIRE = 'Nur, wenn Wasser, Luft und Erde verbraucht sind.';

export const HEROES: Record<string, Hero> = {
  Barbar: { values: ['Ba', 8, 2, 3, 2], can: [], unsure: 'Hat laut Regelheft keine eigene Fähigkeit.' },
  Zwerg: {
    values: ['Zw', 7, 3, 2, 2],
    can: [
      {
        name: 'Fallen entschärfen',
        text: 'Braucht kein Werkzeug. Wirf einen Kampfwürfel: Nur ein schwarzer Schild misslingt.',
      },
    ],
  },
  Elf: {
    values: ['El', 6, 4, 2, 2],
    can: [
      {
        name: 'Zaubern',
        text: 'Kennt die drei Zauber eines Elements. Zaubert statt anzugreifen, jeden Zauber einmal je Abenteuer. Trag sie bei „Zauber dazu“ ein.',
      },
    ],
  },
  Zauberer: {
    values: ['Za', 4, 6, 1, 2],
    limits: 'Kaum Rüstung, keine großen Waffen.',
    can: [
      {
        name: 'Zaubern',
        text: 'Kennt die neun Zauber dreier Elemente. Zaubert statt anzugreifen, jeden Zauber einmal je Abenteuer. Trag sie bei „Zauber dazu“ ein.',
      },
    ],
  },
  Waldläufer: {
    values: ['Wa', 5, 3, 2, 2],
    limits: 'Kein Helm, keine schwere Rüstung.',
    can: [
      {
        name: 'Schneller Schütze',
        text: 'Mit einer Fernkampfwaffe: Verzichtest du auf die Bewegung, hast du dafür eine zweite Aktion.',
      },
      { name: 'Leichtfüßig', text: 'Du kannst immer mindestens 4 Felder weit ziehen, wenn dich nichts aufhält.' },
    ],
  },
  Barde: {
    values: ['Bd', 5, 4, 2, 2],
    box: "Spirit Queen's Torment",
    start: 'Rapier, trifft auch über Eck',
    limits: 'Ohne Metallrüstung und ohne Schild ein Abwehrwürfel mehr.',
    can: [
      {
        name: 'Wiegenlied',
        card: 'Lullaby',
        text: 'Ein Monster schläft ein: Es zieht nicht, greift nicht an und wehrt nicht ab. Es wirft sofort und in jedem seiner Züge einen roten Würfel je Punkt Intelligenz und wacht bei einer 6 auf. Wirkt nicht auf Mumien, Zombies und Skelette.',
        back: QUEST,
      },
      {
        name: 'Heillied',
        card: 'Healing Song',
        text: 'Du und jeder Held in deiner Sicht bekommen bis zu 2 Körperkraft zurück.',
        back: QUEST,
      },
      {
        name: 'Inspirierende Geschichte',
        card: 'Inspiring Tale',
        text: 'Ein anderer Held hat beim nächsten Angriff einen Würfel mehr.',
        back: 'kommt zurück, wenn ein anderer Held in deiner Sicht beim Abwehren zwei weiße Schilde wirft',
      },
    ],
    unsure: 'Ob die 2 bei Abwehr den Zusatzwürfel schon enthält, geht aus den Quellen nicht hervor.',
  },
  Berserker: {
    values: ['Be', 7, 2, 3, 2],
    box: 'Jungles of Delthrak',
    can: [
      {
        name: 'Wut',
        card: 'Enrage',
        text: 'Als Aktion: Verlier bis zu 2 Körperkraft und greif sofort mit ebenso vielen Würfeln mehr an.',
        back: QUEST,
      },
      {
        name: 'Vergeltung',
        card: 'Retaliation',
        text: 'Mit höchstens 5 Körperkraft: Verletzt dich ein Monster neben dir, greifst du es sofort an.',
        back: QUEST,
      },
      {
        name: 'Raserei',
        card: 'Frenzy',
        text: 'Mit höchstens 3 Körperkraft, als Aktion: ein Angriff auf alle Monster rund um dich, auch über Eck.',
        back: QUEST,
      },
    ],
    unsure: 'Die Startwaffe war auf keiner Karte zu lesen.',
  },
  Druide: {
    values: ['Dr', 6, 4, 1, 2],
    box: 'Against the Ogre Horde',
    start: 'Dolch',
    limits: 'Kein Helm, keine Metallrüstung.',
    can: [
      {
        name: 'Pixie',
        card: 'Pixie',
        text: 'Ein Held bekommt bis zu 2 Körperkraft zurück. Oder: Alle Fallen und Geheimtüren an einem Ort in deiner Sicht werden aufgedeckt.',
        back: QUEST,
      },
      {
        name: 'Lebenskraft',
        card: 'Lifeforce',
        text: 'Ein Held, auch du selbst, bekommt bis zu 4 Körperkraft zurück.',
        back: QUEST,
      },
      {
        name: 'Gestaltwandlung',
        card: 'Shapeshift',
        text: 'Als Bär hast du einen Angriffs- und einen Abwehrwürfel mehr, bis du Schaden nimmst.',
        back: 'kommt zurück, wenn deine Körperkraft wieder voll ist',
      },
    ],
    unsure: 'Die Werte stehen nur bei Spielern im Netz, eine Karte war nicht zu sehen.',
  },
  Entdecker: {
    values: ['En', 5, 5, 2, 2],
    box: 'Jungles of Delthrak',
    start: 'Handaxt',
    limits: 'Keine Metallrüstung.',
    can: [
      {
        name: 'Fallen entschärfen',
        text: 'Braucht kein Werkzeug. Wirf einen Kampfwürfel: Nur ein schwarzer Schild misslingt.',
      },
      { name: 'Schatzjäger', text: 'Bringt dir eine Schatzkarte Gold, bekommst du 25 mehr.' },
      {
        name: 'Gefahrensinn',
        text: 'Einmal je Zug: Ziehst du bei den Schatzkarten eine Gefahr, leg sie unter den Stapel und zieh neu.',
      },
      {
        name: 'Fallenkunde',
        card: 'Trapsmith',
        text: 'Einmal je Zug: Kommst du neben eine Falle, muss der Spielleiter dich warnen. Sie bleibt verdeckt und löst nicht aus.',
      },
    ],
  },
  Hexenmeister: {
    values: ['Hx', 4, 5, 2, 2],
    box: 'Prophecy of Telor',
    start: 'Zauberstab, greift jedes Monster in Sicht an',
    can: [
      {
        name: 'Dunkle Schwingen',
        card: 'Dark Wings',
        text: 'Im Zug der Monster, nachdem du Schaden genommen hast: Der Schaden zählt nicht, und du stehst sofort auf einem freien Feld in deiner Sicht.',
        back: QUEST,
      },
      {
        name: 'Furcht',
        card: 'Fear',
        text: 'Ein Monster greift nur noch mit einem Würfel an. In seinen späteren Zügen wirft es einen roten Würfel je Punkt Intelligenz, eine 6 beendet die Furcht.',
        back: QUEST,
      },
      {
        name: 'Dämonengestalt',
        card: 'Demonform',
        text: 'Ein Angriffswürfel mehr, und Fallgruben machen dir nichts, bis du Schaden nimmst.',
        back: 'kommt zurück, wenn du ein Monster besiegst',
      },
    ],
  },
  Mönch: {
    values: ['Mö', 6, 4, 1, 3],
    box: 'Path of the Wandering Monk',
    limits: 'Keine Rüstung, kein Schild. Waffen nur Dolch, Armbrust, Handaxt, Kurzschwert, Stab. Ohne Waffe ein Angriffswürfel mehr.',
    can: [
      {
        name: 'Wasser',
        card: 'Tidal Surge, Twisting Torrent',
        text: 'Teil deine Bewegung vor und nach der Aktion auf. Oder: Schaden, den du gerade bekommen hast, zählt nicht.',
        back: STYLE,
      },
      {
        name: 'Luft',
        card: 'Eye of the Storm, Soaring Dragon',
        text: 'Als Aktion ein Angriff ohne Waffe auf alle Gegner rund um dich, auch über Eck. Oder: Ein Sprung über eine Falle gelingt ohne Wurf.',
        back: STYLE,
      },
      {
        name: 'Erde',
        card: 'Strength of Mountain, Speak with Stone',
        text: 'Zwei Würfel mehr bei einem Angriff ohne Waffe. Oder: Such mit einer Aktion nach Geheimtüren und Fallen zugleich.',
        back: STYLE,
      },
      {
        name: 'Feuer',
        card: 'Burning Spirit, Touch of Endless Inferno',
        text: `${FIRE} Als Aktion ein Strahl, gerade oder schräg bis zur Wand oder geschlossenen Tür, 2 Schaden für jeden Gegner darin. Oder: 1 Schaden für einen Gegner neben dir und 2 weitere am Ende seines nächsten Zugs.`,
        back: STYLE,
      },
    ],
    unsure: 'Die 3 bei Abwehr war auf dem Foto der Karte halb verdeckt.',
  },
  Ritter: {
    values: ['Rt', 7, 2, 2, 3],
    box: 'Rise of the Dread Moon',
    start: 'Kurzschwert und Schild, der Schild steckt schon in der Abwehr',
    can: [
      {
        name: 'Unerschütterlich',
        card: 'Stalwart',
        text: 'Nur mit Schild: Fällt deine Körperkraft auf 0, bleibt dir 1.',
        back: QUEST,
      },
      {
        name: 'Schildblock',
        card: 'Shield Block',
        text: 'Nur mit Schild, im Zug der Monster: Ein Angriff hat einen Helden neben dir verletzt. Der Schaden zählt nicht.',
        back: QUEST,
      },
      {
        name: 'Ritterliche Herausforderung',
        card: "Knight's Challenge",
        text: 'Taucht in deinem Raum ein wanderndes Monster auf, giltst du als der Suchende: Es greift dich an.',
        back: QUEST,
      },
    ],
  },
  Schurke: {
    values: ['Su', 5, 4, 1, 2],
    box: 'Rogue Heir of Elethorn',
    start: 'Dolch',
    limits: 'Keine Metallrüstung, kein Schild.',
    can: [
      { name: 'Kampfbeweglichkeit', card: 'Combat Mobility', text: 'Du ziehst durch Felder, auf denen Monster stehen.' },
      {
        name: 'Beidhändig',
        card: 'Ambidextrous',
        text: 'Einmal je Zug: Nach einem Angriff mit Kurzschwert oder Dolch greifst du noch einmal mit einem Dolch an.',
      },
      {
        name: 'Gelegenheitsangriff',
        card: 'Opportunistic Striker',
        text: 'Einmal je Zug: ein Würfel mehr gegen ein Monster, das neben einem anderen Helden steht, auch beim Werfen und Schießen.',
      },
    ],
  },
};
/** What can be added; the four of the first box are there from the start. */
export const EXPANSION = Object.keys(HEROES).filter((k) => HEROES[k]!.box);

const FIRST: Record<string, string> = { h1: 'Barbar', h2: 'Zwerg', h3: 'Elf', h4: 'Zauberer' };
type Who = { id: string; side: string; name: string; kind?: string; hero?: string };
/** Which hero this is, also under a name of its own and in a game from before there were classes. */
export const heroOf = (f: Who): string => {
  if (f.side !== 'held' || f.kind) return '';
  if (f.hero !== undefined) return Object.hasOwn(HEROES, f.hero) ? f.hero : '';
  return Object.hasOwn(HEROES, f.name) ? f.name : (FIRST[f.id] ?? '');
};
export const abilitiesOf = (f: Who): Ability[] => HEROES[heroOf(f)]?.can ?? [];
