/** German wording: guess the roll from a plan, find the tool and the foe, turn "Ich ..." into the third person. */
import type { Hero, Kind, Scene } from './types.ts';

export const ABILITY_OF: Record<string, string> = {
  Athletik: 'Stärke',
  Akrobatik: 'Geschick',
  Heimlichkeit: 'Geschick',
  Fingerfertigkeit: 'Geschick',
  Wahrnehmung: 'Weisheit',
  Überlebenskunst: 'Weisheit',
  Heilkunde: 'Weisheit',
  'Motiv erkennen': 'Weisheit',
  Täuschen: 'Charisma',
  Überzeugen: 'Charisma',
  Einschüchtern: 'Charisma',
  'Arkane Kunde': 'Intelligenz',
  Geschichte: 'Intelligenz',
  Nachforschungen: 'Intelligenz',
  Naturkunde: 'Intelligenz',
  Religion: 'Intelligenz',
};
const GUESS: [RegExp, string][] = [
  [/\b(werf|wirf|schmeiß|schleuder)[a-z]* .*(nach|auf|gegen) /i, 'Angriff'],
  [/magi|zauber|rune|geisterhand/i, 'Arkane Kunde'],
  [/segne|\bbete|gott|göttlich|priester/i, 'Religion'],
  [/verkauf|lüg|täusch|verkleid|tue? so|behaupt/i, 'Täuschen'],
  [
    /überrede|heirat|umarm|flirt|küss|kuss|tröst|schmeichel|kompliment|entschuldig|antrag|überzeug|bitte|verhandel|einlad|lade .* ein|erzähl|\bsing|witz|frage/i,
    'Überzeugen',
  ],
  [/droh|brüll|einschüchter|schrei/i, 'Einschüchtern'],
  [/\b(er)?(hau|schlag|stech|stich|schieß|prügel|beiß|box|ohrfeig|kopfnuss)|erschlag|verhau|verprügel/i, 'Angriff'],
  [/schleich|versteck/i, 'Heimlichkeit'],
  [/klau|stehl|klemm|knack|bastel|steck|dreh|binde|knote/i, 'Fingerfertigkeit'],
  [/balancier|salto|rutsch|tanz/i, 'Akrobatik'],
  [/spring|zieh|heb|werf|wirf|schwing|reiß|kletter|\bringe|füßen|schubs|drück|trag|tret|tritt|stoß|\brenn|schmeiß/i, 'Athletik'],
  [/trink|sauf|\bess|\biss|fress|schluck|halte .* aus/i, 'Konstitution'],
  [/such|schau|horch|lausch/i, 'Wahrnehmung'],
];
export const ASK = [
  'Wie genau stellst du das an?',
  'Beschreib uns, wie das aussieht.',
  'Was machst du dabei als Allererstes?',
  'Und was soll am Ende dabei herauskommen?',
];
export const RESULT = { k: 'Klappt', h: 'Klappt, aber', s: 'Geht schief' };
export const FAST = [
  ['Reden', 'Überzeugen'],
  ['Kraft', 'Athletik'],
  ['Flink sein', 'Akrobatik'],
  ['Heimlich', 'Heimlichkeit'],
  ['Zaubern', 'Arkane Kunde'],
];
const IRREGULAR: Record<string, string> = {
  werfe: 'wirft',
  nehme: 'nimmt',
  esse: 'isst',
  fresse: 'frisst',
  gebe: 'gibt',
  trage: 'trägt',
  schlage: 'schlägt',
  erschlage: 'erschlägt',
  laufe: 'läuft',
  saufe: 'säuft',
  trete: 'tritt',
  fange: 'fängt',
  halte: 'hält',
  lasse: 'lässt',
  breche: 'bricht',
  verspreche: 'verspricht',
  spreche: 'spricht',
  sehe: 'sieht',
  lese: 'liest',
  falle: 'fällt',
  stoße: 'stößt',
  fahre: 'fährt',
  lade: 'lädt',
  blase: 'bläst',
  steche: 'sticht',
  helfe: 'hilft',
  stehle: 'stiehlt',
  grabe: 'gräbt',
  wasche: 'wäscht',
  schlafe: 'schläft',
  vergesse: 'vergisst',
  habe: 'hat',
  bin: 'ist',
  will: 'will',
  kann: 'kann',
  möchte: 'möchte',
  sollte: 'sollte',
  tue: 'tut',
  tu: 'tut',
  sei: 'sei',
  würde: 'würde',
  brate: 'brät',
  rate: 'rät',
};
const NOT_A_VERB =
  /^(sie|wie|nie|eure|jene|gute|neue|rote|nahe|eine|keine|meine|seine|ihre|deine|unsere|die|alle|viele|diese|jede|beide|ohne|ganze|große|kleine|alte|heute|gerne|leise|bitte|danke|solche|welche|andere|schöne|laute)$/;
const inflect = (w: string): string => {
  const e = /e$/.test(w) ? w : w + 'e',
    k = IRREGULAR[w] || IRREGULAR[e];
  if (k) return k;
  let s = e.slice(0, -1);
  if (/[^aeiouäöülrh]l$/.test(s)) return s.slice(0, -1) + 'elt';
  return s + (/([dt]|[^aeiouäöülrh][mn])$/.test(s) && !/(mm|nn)$/.test(s) ? 'et' : 't');
};

export const ASK_OPTIONS = ASK.length;
export const kindOf = (skill: string): Kind =>
  /^(Angriff|Athletik|Stärke|Konstitution)$/.test(skill)
    ? 'force'
    : /^(Täuschen|Überzeugen|Einschüchtern|Charisma|Religion)$/.test(skill)
      ? 'talk'
      : /^(Akrobatik|Geschick)$/.test(skill)
        ? 'free'
        : 'head';

export const guessSkill = (text: string): string | null => GUESS.find(([re]) => re.test(text))?.[1] ?? null;

const DATIVE: Record<string, string> = {
  meinem: 'dem',
  meiner: 'der',
  einem: 'dem',
  einer: 'der',
  seinem: 'dem',
  seiner: 'der',
  ihrem: 'dem',
  ihrer: 'der',
  meinen: 'den',
  seinen: 'den',
  dem: 'dem',
  der: 'der',
  den: 'den',
};

/** The tool in the dative ("dem Gürtel") and the foe that is meant. */
export function readPlan(text: string, scene: Scene): { tool: string; foe: number | null } {
  const word = (scene.foeWord ?? '').trim();
  let foe = scene.foes.findIndex((f) => text.includes(f.name));
  if (foe < 0 && word && text.toLowerCase().includes(word.toLowerCase())) foe = scene.foeIndex ?? 0;
  if (foe < 0 && scene.foes.length === 1) foe = 0;
  const target = foe < 0 ? null : foe;

  const withIt = text.match(
    /\bmit (meinem|meiner|meinen|einem|einer|seinem|seiner|seinen|ihrem|ihrer|dem|der|den) ((?:[a-zäöüß]+en )*[A-ZÄÖÜ][a-zäöüß-]+)/,
  );
  if (withIt) return { tool: DATIVE[withIt[1]!] + ' ' + withIt[2], foe: target };
  const taken = text.match(/\b(?:werf|wirf|nehm|schmeiß|schleuder|schwing)[a-z]* (meinen|einen|mein|ein|eine|meine) ([A-ZÄÖÜ][a-zäöüß-]+)/);
  if (!taken) return { tool: '', foe: target };
  const feminine = /eine$/.test(taken[1]!);
  const tool = !feminine ? 'dem ' + taken[2] : /e$|ung$/.test(taken[2]!) ? 'der ' + taken[2] : '';
  return { tool, foe: target };
}

/** "Ich haue ihn mit meinem Gürtel" -> "{N} haut ihn mit seinem Gürtel." Returns '' if there is nothing to repeat. */
export function thirdPerson(plan: string, hero: Hero, names: string[]): string {
  const f = hero.pronoun === 'sie';
  const t = plan
    .trim()
    .replace(/[.!?…]+$/, '')
    .replace(/^(kann|könnte|darf|dürfte) ich (mal |bitte )?/i, 'Ich will ')
    .replace(/^ich (würde|möchte) (gerne? |mal )?/i, 'Ich will ');
  if (t.length < 4) return '';
  if (names.some((n) => t.startsWith(n + ' '))) return t + '.';
  const m = t.match(/^ich ([a-zäöüß]+)(.*)$/i);
  // more than one sentence or direct speech: repeating it word for word is safer than bending it
  if (!m || /[.!?:„“"]/.test(m[2]!)) return '{N} hat einen Plan: „' + t + '“.';
  const verb = m[1]!.toLowerCase();
  const modal = /^(will|möchte|kann|würde|sollte)$/.test(verb);
  const cut = m[2]!.search(/,| ob | dass | weil | damit /);
  const head = cut < 0 ? m[2]! : m[2]!.slice(0, cut);
  const tail = (cut < 0 ? '' : m[2]!.slice(cut)).replace(
    /(\s)(mich|mir)(?![a-zäöüß])/g,
    (_, a, p) => a + (p === 'mich' ? (f ? 'sie' : 'ihn') : f ? 'ihr' : 'ihm'),
  );
  const rest = (head + tail)
    .replace(/(^|[\s„"])(mich|mir|ich)(?![a-zäöüß])/g, (_, a, p) => a + (p === 'ich' ? (f ? 'sie' : 'er') : 'sich'))
    .replace(/(^|\s)mein(e[mnrs]?)?(?![a-zäöüß])/g, (_, a, z) => a + (f ? 'ihr' : 'sein') + (z || ''))
    .replace(/((?:\sund|,)(?: dann| danach)?\s)([a-zäöüß]+e)(?![a-zäöüß])/g, (x, a, v) =>
      modal || NOT_A_VERB.test(v) ? x : a + inflect(v),
    )
    .replace(/ bin(?=,| und|$)/g, ' ist')
    .replace(/ habe(?=,| und|$)/g, ' hat');
  return '{N} ' + inflect(verb) + rest + '.';
}

const bigWords = (s: string): string[] => s.toLowerCase().match(/[a-zäöüß]{4,}/g) ?? [];
/** Is this the same trick again? */
export function sameTrick(a: string, b: string): boolean {
  const x = bigWords(a);
  const y = bigWords(b);
  const shared = x.filter((w) => y.includes(w)).length;
  return shared > 0 && shared >= Math.min(x.length, y.length) * 0.6;
}
