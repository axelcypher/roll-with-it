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
const QUESTION = /^(was|wie|wo|wer|welche[rs]?|wann|warum|woher|wohin)\b/i;
const YES_NO =
  /^(ist|sind|hat|haben|gibt'?s?|war|waren|steht|stehen|liegt|sieht|sehen|riecht|brennt|kennt|kennen|weiß|wissen|lebt|leben|schläft|schlafen|hört|bewegt|passt|kann man|sehe? ich|höre? ich|erkenne? ich)\b/i;
/** Said to somebody in the scene. */
const ASKED = /^(wollt|habt|seid|könnt|mögt|braucht|kennt|wisst) ihr\b|^(willst|hast|bist|kannst|magst|kennst|weißt|brauchst) du\b/i;
const SMALL_TALK = /sp[äa]t|wie viel uhr|(machen|macht|mache|tun|tut) (wir|ihr|ich)\b|\bjetzt$|dran/i;
const GUESS: [RegExp, string][] = [
  [/\bversteck\w* (mich|uns)\b/i, 'Heimlichkeit'],
  [/\b(block|wehre? .*ab|weiche? .*aus|flieh|flücht|rette mich|hau\w* ab\b|(renn|lauf)\w* weg)/i, 'Akrobatik'],
  [
    /\b(glaub|trau)\w* .*\bnicht\b|\bob\b.*\b(lüg|ehrlich|wahrheit|vorhat|vorhaben|meint|traue)|durchschau|\bmerk\w* .*\blüg/i,
    'Motiv erkennen',
  ],
  [/\b(biete?|(ver)?schenke?|versprech\w*|bezahl\w*|trinkgeld|bestech\w*)\b/i, 'Überzeugen'],
  [/\b(geb|gib|reich|überreich)\w* .*(trank|geschenk)/i, 'Überzeugen'],
  [/\brede?\b .*\bein,? dass\b/i, 'Täuschen'],
  [/\bverbinde? (?!.*\baugen)|verarzt|versorg\w* .*wunde/i, 'Heilkunde'],
  [/\bschreibe?\b|gedicht|\bergebe? (mich|uns)/i, 'Überzeugen'],
  [/\b(be)?droh/i, 'Einschüchtern'],
  [/donnerwoge|\bblitz|beschwör|verwandl|verhex|hypnotis|teleport/i, 'Arkane Kunde'],
  [/\bSchlaf\b/, 'Arkane Kunde'],
  [/\b(gebe?|stell\w*|leg\w*|werfe?) mich\b.*\b(als|tot)\b|\btot ?stell|tue? so|verkleid|lüg|täusch|behaupt|verkauf|bluff/i, 'Täuschen'],
  [
    /\b(geh|stürm|stürz)\w*\b.* (auf|gegen) .*\blos\b|\b(stürz|werf)e? mich auf\b|\bgreife?\b.*\ban\b|attackier|angreif|\bangriff/i,
    'Angriff',
  ],
  [/\b(werf|wirf|schmeiß|schleuder|schwing)[a-z]* (?!mich).*\b(nach|auf|gegen)\b/i, 'Angriff'],
  [/feuerpfeil|feuerball|feuerblitz|geschoss|armbrust|\b(ab|be)?(schieß|feuere)/i, 'Angriff'],
  [/(schubs|schups|stoß|werf|wirf|schmeiß|tret|schieb)\w* (?!mich).*\b(ins|in das) (lager)?feuer/i, 'Angriff'],
  [/magi|zauber|\bschlaf (auf|gegen|für)\b|rune|geisterhand/i, 'Arkane Kunde'],
  [/polizei|feueralarm/i, 'Täuschen'],
  [/segne|\bbete\b|göttlich|priester/i, 'Religion'],
  [/schleich|versteck|heimlich|unbemerkt|unauffällig/i, 'Heimlichkeit'],
  [
    /\brede|\breden|sprech|sprich|predig|überred|heirat|umarm|flirt|küss|kuss|tröst|schmeichel|kompliment|entschuldig|\bantrag|überzeug|\bbitte (ihn|sie|es|den|die|das|um)\b|verhandel|einlad|\blade\b.*\bein\b|erzähl|\bsing|witz|\bfrage?\b|adoptier|verführ|\bbewerb/i,
    'Überzeugen',
  ],
  [/droh|brüll|einschüchter|schrei(?!b)|erschreck|beleidig/i, 'Einschüchtern'],
  [/\b(er)?(hau(?!s)|schlag|stech|stich|prügel|beiß|box|ohrfeig|kopfnuss|spalt)|erschlag|verhau|verprügel|köpfe\b/i, 'Angriff'],
  [/\bheile?\b|verarzt|erste hilfe/i, 'Heilkunde'],
  [/befrei|\bh[ei]lfe?\b.*\baus\b|\brette?\b/i, 'Athletik'],
  [/klau|stehl|klemm|knack?|bastel|zünd|schneid|säg|kapp|steck|stopf|dreh|binde|knote/i, 'Fingerfertigkeit'],
  [/beschütz|\bschütze?\b|stelle? mich (vor|zwischen)/i, 'Akrobatik'],
  [/balancier|kitz(e)?l|salto|rutsch|tanz|ausweich/i, 'Akrobatik'],
  [
    /spring|zieh|heb|werf|wirf|schwing|reiß|kletter|\bringe|füßen|schubs|schups|drück|trag|tret|tritt|stoß|\brenn|schmeiß|stemm|pyramide|\breite?\b|\bzerbrech/i,
    'Athletik',
  ],
  [/trink(?!geld)|sauf|\bess|\biss|fress|schluck|furz|rülps|halte .* aus/i, 'Konstitution'],
  [
    /\b(durch|unter)?such|inspizier|begutacht|\bsehe?\b.*\b(an|nach|um)\b|schau|\bg[uc]+k|\bglotz|\blins|\bspäh|\bgaff|horch|lausch|beobacht/i,
    'Wahrnehmung',
  ],
  [/\b(ruf|sag)e?\b/i, 'Überzeugen'],
];
const WEAPON = /schwert|bogen|speer|dolch|axt|beil|kolben|pfeil|geschoss|hammer|armbrust|keule|lanze|säbel|degen|peitsche/;
export const FOE_CALL = '{Z} stürzt sich auf {N}.';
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
  wäre: 'wäre',
  hätte: 'hätte',
  könnte: 'könnte',
  müsste: 'müsste',
  dürfte: 'dürfte',
  wollte: 'wollte',
  konnte: 'konnte',
  war: 'war',
  hatte: 'hatte',
  brate: 'brät',
  rate: 'rät',
  schmelze: 'schmilzt',
  treffe: 'trifft',
  werde: 'wird',
  befehle: 'befiehlt',
  erschrecke: 'erschrickt',
  messe: 'misst',
  darf: 'darf',
  muss: 'muss',
  soll: 'soll',
  mag: 'mag',
  weiß: 'weiß',
  hab: 'hat',
  bewerbe: 'bewirbt',
  werbe: 'wirbt',
  sterbe: 'stirbt',
};
const PREFIX = /^(ver|er|be|zer|ent|miss|über|unter|um)(?=[a-zäöüß]{4})/;
/** Verbs that people also write without the last e, and that may stand right before a noun. */
const VERB =
  /^(mach|geh|nehm|werf|schlag|spring|pinkel|hau|sag|lauf|renn|zieh|stell|leg|schrei|ruf|sing|tanz|hol|steck|zeig|schieß|stech|trink|ess|halt|fang|lass|geb|stopf|pack|greif|schmeiß|kletter|tret|hüpf|red|erzähl|frag|küss|lach|brüll|tu|schau|guck|hör|kipp|gieß|zünd|schütt|bau|bastel|mal|schreib|lock|schubs|schups|drück|dreh|wackel|wink|furz|fress|reiß|heb|trag|brat|setz|hoff|klau|kitzel|wart|versteck|behaupt|verkauf|bewerf|erklär|versuch|benutz|schwing|schleich|duck|stürz|stürm|kriech|roll|klopf|klemm|spuck|streichel|umarm|flüster|biet|schenk|verkleid|verbeug|fessel|bind|beiß|box|leck|schnapp|verbrenn|polier|klatsch|stampf|warn|streu|tausch|bestech|schaukel|krabbel|wickel|sammel|zauber|zerr|knall|tipp|tupf|kratz|pfeif|piks|schmier|sprüh|schmelz|schnitz|gröl|prügel|heil|helf|befrei|rett|segn|besteig|spreng|zerstör|würg|pust|pack|tröst|bezahl|verhandel|verhau|verprügel|untersuch|inspizier|block|flieh|durchsuch|lad|bet|reit|bohr|bewerb|hetz|nutz|benutz|hang|häng|lach|wein|schnauf|atme|öffn|schließ|repariert?|reparier|adoptier|heirat|lausch|horch|glotz|spiel|koch|rauch|zieh|füll|üb|lüg|bitt|knot|schleif|zerr|schleck|schlürf|stups|stoß|stemm|steig|schwimm|tauch|fluch|jubel|jodel|rülps|kletter|wirf|häng|steh|sitz|lieg|zähl|zahl|sauf|such|pass|übernehm|schnarch|kotz|pups|blas|bleib|folg|schieb|wühl|grins|knurr|fauch|bell|heul|knack|brech|nick|wisch|putz|reib|rüttel|schüttel|grab|buddel|probier|zerreiß|zerbrech|brems|jag|verfolg|merk|spür|fühl|riech|schmeck|glaub|mein|denk|sprech|predig|schneid|kitzel|bohr|schütz|beschütz|frier|renn|schick|komm|bring|führ|start|nerv|ärger|bedroh|droh|schwör|lehn|schmuggel|verteil|sperr|sprint|stolper)e?$/;
const NOT_A_VERB =
  /^(sie|wie|nie|eure|jene|gute|neue|rote|nahe|eine|keine|meine|seine|ihre|deine|unsere|die|alle|viele|diese|jede|beide|ohne|ganze|große|kleine|alte|heute|gerne|leise|bitte|danke|solche|welche|andere|schöne|laute)$/;
const inflect = (w: string): string => {
  const e = /e$/.test(w) ? w : w + 'e',
    k = IRREGULAR[w] || IRREGULAR[e];
  if (k) return k;
  const part = e.match(PREFIX)?.[0];
  if (part && IRREGULAR[e.slice(part.length)]) return part + IRREGULAR[e.slice(part.length)];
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

/** "Ich red mit ihm" -> "Ich rede mit ihm" */
const full = (text: string) => text.replace(/^ich ([a-zäöüß]+)/i, (all, v) => (VERB.test(v) && !/e$/.test(v) ? all + 'e' : all));
/** "Ich schlage nicht zu": where the plan begins with what the hero does not do. */
const refusal = (text: string) => {
  const [all, first = '', rest = ''] =
    text.match(/^((?:ich|wir) .*?)(?:(?:[,.;!?]+ ?|\s(?=(?:und|aber|also|sondern|dass|damit|sodass|ob|weil|wenn|bis)\s))(.*))?$/i) ?? [];
  if (!all || !/\b(nicht|niemand(en|em)?|kein(e|en|em|er)?)\b/i.test(first)) return null;
  // "ich lasse nicht los", "ich glaube ihm nicht": that is something to do
  if (/^(ich|wir) (lass|geb|halt|hör|weich|glaub|trau)/i.test(first)) return null;
  return /^(dass|damit|sodass|ob|weil|wenn|bis|soll\w*|das|die|der|da|denn|es|mir)\b/i.test(rest) ? '' : rest;
};
/** Nothing but "I do not". */
export const refrains = (text: string) => refusal(text)?.replace(/[^a-zäöüß]/gi, '') === '';
/** "Ich greife nicht an, sondern rede" is about talking. */
export const meant = (text: string) => {
  const rest = text.match(/\bnicht\b.*?\bsondern (.*)$/i)?.[1] ?? refusal(text);
  if (!rest) return text;
  const does = rest.replace(/^((und|aber|also|sondern|dann|jetzt) )+/i, '').replace(/^(ich|wir) /i, '');
  return 'Ich ' + does.replace(/^([a-zäöüß]+) ich\b/i, '$1');
};
/** "Tilda und ich greifen an", "wir greifen an" -> "Ich greife an", to understand it. */
export const solo = (said: string, text = meant(said)) =>
  full(text).replace(/^(?:[^ ]+ und ich|ich und [^ ]+|wir)(?: beide| alle)? ([a-zäöüß]+?)e?n(?=[ .!?]|$)/i, 'Ich $1e');
/** Names the way they are written in the adventure, however fast somebody typed. */
export const proper = (text: string, names: string[]) =>
  names
    .map((n) => n.replace(/^(der|die|das) /i, ''))
    .reduce((t, n) => t.replace(new RegExp(`(?<![a-zäöüß])${n.replace(/[^a-zäöüß0-9 -]/gi, '\\$&')}(?![a-zäöüß])`, 'gi'), () => n), text);

const ARMS = '(schwert|bogen|speer|dolch|axt|beil|kolben|hammer|armbrust|keule|waffe)';
/** Laying the sword down, showing it or giving it away is no attack. */
const PEACE = new RegExp(
  `\\b(leg|werf|wirf|schmeiß|steck|lass)\\w* (mein\\w*|das|die|den|alle|unsere) (\\S+ )?\\S*${ARMS}\\w* .*\\b(weg|nieder|hin|ab|fallen|ein|zur seite|(auf den|zu) boden|in den schnee)\\b` +
    `|\\b(zeig|geb|gib|schenk|überreich|biet)\\w* (?!.*\\bmit\\b).*${ARMS}`,
  'i',
);

/** The kind of roll a plan sounds like. With foes around, naming a weapon means using it. */
export function guessSkill(plan: string, foes = false): string | null {
  const text = solo(plan);
  if (ASKED.test(plan.trim())) return 'Überzeugen';
  // a question about the scene is answered by looking and listening
  if (QUESTION.test(plan.trim()) || YES_NO.test(plan.trim())) return SMALL_TALK.test(plan) ? null : 'Wahrnehmung';
  if (foes && PEACE.test(text)) return 'Überzeugen';
  const found = GUESS.find(([re]) => re.test(text))?.[1] ?? null;
  if (foes && WEAPON.test(text.toLowerCase()) && (!found || kindOf(found) !== 'talk') && found !== 'Fingerfertigkeit') return 'Angriff';
  return found;
}

/** Which weapon of the hero is meant; null = something improvised. */
export function findWeapon(text: string, hero: Hero, tool: string): number | null {
  if (!hero.weapons.length) return null;
  const t = text.toLowerCase();
  const names = hero.weapons.map((w) => w.name.toLowerCase());
  const exact = names.findIndex((n) => t.includes(n));
  if (exact >= 0) return exact;
  const alike = names.findIndex((n) => t.includes(n.match(WEAPON)?.[0] ?? '\n'));
  if (alike >= 0) return alike;
  if (/schieß|schoss/.test(t)) {
    const far = names.findIndex((n) => /bogen|armbrust|pfeil|geschoss|schleuder/.test(n));
    if (far >= 0) return far;
  }
  // "meinen Gürtel" is no weapon of the sheet either
  if (/\bmein(e|en|em|er)? (?!Waffe)[A-ZÄÖÜ]/.test(text)) return null;
  const bare = /faust|fäust|kopf|zähn|beiß|tret|tritt|ohrfeig|box|werf|wirf|schmeiß|schleuder|schubs|schups|stoß|schieb/.test(t);
  return tool || bare ? null : 0;
}

/** Spoken short forms and the two ways to write ß make no difference. */
const loose = (text: string) =>
  text
    .toLowerCase()
    .replaceAll('ß', 'ss')
    .replace(/(?<![a-zäöü'’])['’]?n(e|en|em|er)?(?![a-zäöü])/g, (_, end) => 'ein' + (end ?? ''))
    .replace(/(?<![a-zäöü])['’]s(?![a-zäöü])/g, 'das');
/** The first thing the scene already knows about this plan, or -1. */
export function findKey(text: string, scene: Scene): number {
  if (refrains(text)) return -1;
  const said = loose(meant(text));
  const t = said + ' \n ' + loose(solo(text));
  const words = t.split(/[^a-zäöüß0-9]+/);
  const has = (part: string) => {
    if (part[0] !== '^') return t.includes(part.replaceAll('_', ' '));
    const whole = part.endsWith('$');
    const w = part.slice(1, whole ? -1 : undefined);
    return words.some((x) => (whole ? x === w : x.startsWith(w)));
  };
  const all = (w: string) => loose(w).split(' ').every(has);
  const bare = said.trim().split(/\s+/).length <= 4 && !/^(ich|wir)\b/.test(said) && !guessSkill(text) && !isTrivial(text);
  return (scene.keys ?? []).findIndex((k) => (k.words.some(all) && !k.not?.some(all)) || (k.bare && bare));
}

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

const COUNT = ['ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn'];
const ORDER = ['erst', 'zweit', 'dritt', 'viert', 'fünft', 'sechst', 'siebt', 'acht', 'neunt', 'zehnt'];
/** "Wolf vier", "der dritte Wolf", "Wolf Nummer 5": which one, or -1. */
function numbered(text: string, word: string, scene: Scene): number {
  const t = text.toLowerCase();
  const w = word.toLowerCase().replace(/[^a-zäöüß]/g, '');
  const after = t.match(new RegExp(w + '(?: nummer| nr\\.?)? (\\d+|[a-zäöüß]+)'))?.[1] ?? '';
  const before = t.match(new RegExp('([a-zäöüß]+)e[nmrs]? ' + w))?.[1] ?? '';
  const n = /^\d+$/.test(after) ? +after : COUNT.indexOf(after.replace(/^eins$/, 'ein')) + 1 || ORDER.indexOf(before) + 1;
  if (/letzte[nmrs]? $/.test(t.slice(0, Math.max(0, t.indexOf(w))))) return scene.foes.length - 1;
  if (!n) return -1;
  const same = scene.foes.findIndex((f) => f.name.endsWith(' ' + n));
  return same >= 0 ? same : scene.foes[n - 1] ? n - 1 : -1;
}

/** The tool in the dative ("dem Gürtel") and the foe that is meant. */
export function readPlan(text: string, scene: Scene): { tool: string; foe: number | null } {
  const word = (scene.foeWord ?? '').trim();
  let foe = scene.foes.findIndex((f) => text.includes(f.name));
  if (foe < 0 && word) foe = numbered(text, word, scene);
  if (foe < 0 && word && text.toLowerCase().includes(word.toLowerCase())) foe = scene.foeIndex ?? 0;
  if (foe < 0 && scene.foes.length === 1) foe = 0;
  const target = foe < 0 ? null : foe;

  // a long story names many things, and the first one is rarely the tool
  if (text.length > 140) return { tool: '', foe: target };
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

const SUB = /^(dass|ob|weil|damit|während|wenn|bis|sodass|obwohl)$/;
const SUB_AFTER_COMMA = /^(als|wo|wie|um|die|der|das|den|dem|wer|was|bevor|nachdem)$/;

/**
 * "Ich haue ihn mit meinem Gürtel" -> "{N} haut ihn mit seinem Gürtel." Returns '' if it is better not to repeat the
 * plan, and quotes it if bending it could go wrong.
 */
export function thirdPerson(plan: string, hero: Hero, names: string[]): string {
  const f = hero.pronoun === 'sie';
  const he = f ? 'sie' : 'er';
  const t = plan
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.!?…]+$/, '')
    .replace(/^(kann|könnte|darf|dürfte) ich ((mal|bitte|nicht|einfach|auch|jetzt|vielleicht) )*/i, 'Ich will ')
    .replace(/^ich (würde|möchte) ((bitte|gerne?|mal|einfach|nur) )*/i, 'Ich will ');
  if (t.length < 4 || t.length > 140) return '';
  const both = t.match(/^(\S+) und ich (.*)$/);
  if (both && names.includes(both[1]!))
    return /(^| )(ich|mein\w*|mich|mir|uns|unser\w*)( |$)/i.test(both[2]!) ? '' : `{N} und ${both[1]} ${both[2]}.`;
  if (/ sondern /.test(t)) return `{N} hat einen Plan: „${t[0]!.toUpperCase() + t.slice(1)}“.`;
  if (names.some((n) => t.startsWith(n + ' ')))
    return /(^| )(ich|mein\w*|mich|mir|uns|unser\w*)( |$)/i.test(t) ? `{N} hat einen Plan: „${t}“.` : t + '.';
  const m = t.match(/^ich ([a-zäöüß]+)(.*)$/i);
  // letters in an order that no German word has: a typo would be read aloud
  if (/kc|hcs|shc|hcn|hct|chn\b|^ich nem\b|\bnemt\b|ff(?= in\b)|cih|\bihc|([a-zäöüß])\1\1/i.test(t)) return '';
  // "Feuerpfeil auf den Wolf", "wir klettern hoch"
  if (!m) return /[„“"?]/.test(plan) ? '' : `{N} hat einen Plan: „${t[0]!.toUpperCase() + t.slice(1)}“.`;
  // more than one sentence, direct speech or "we": word for word is safer
  if (/[.!?:„“"]|(^| )(wir|uns|unser[a-z]*)( |$)/.test(m[2]!)) return '{N} hat einen Plan: „I' + t.slice(1) + '“.';

  const pronouns = (c: string, own: boolean) =>
    c
      .replace(/([a-zäöüß]+)(?= ich( |$))/g, (v) =>
        VERB.test(v) || /^(bin|habe?|kann|will|muss)$/.test(v) || (/e$/.test(v) && !NOT_A_VERB.test(v)) ? inflect(v) : v,
      )
      .replace(/(^|\s)ich (bin|habe?|kann|will|muss)(?![a-zäöüß])/g, (_, a, v) => a + he + ' ' + inflect(v))
      .replace(/(^|\s)ich ([a-zäöüß]+)(?![a-zäöüß])/g, (all, a, v) => (VERB.test(v) ? a + he + ' ' + inflect(v) : all))
      .replace(/(^|\s)(mich|mir)(?![a-zäöüß])/g, (_, a, p) => a + (own ? 'sich' : p === 'mich' ? (f ? 'sie' : 'ihn') : f ? 'ihr' : 'ihm'))
      .replace(/(^|\s)ich(?![a-zäöüß])/g, '$1' + he)
      .replace(/(^|\s)mein(e[mnrs]?)?(?![a-zäöüß])/g, (_, a, z) => a + (f ? 'ihr' : 'sein') + (z || ''));
  /** A verb at the start of a clause: "und fliege über", ", sage ich". */
  const first = (c: string) =>
    c.replace(/^(\s*(?:(?:und|oder|aber|dann|danach|dabei|dafür|so) )*)([a-zäöüß]+)(?=$|\s+(\S*))/, (all, lead, v, after) => {
      const known = VERB.test(v);
      const likely = /e$/.test(v) && !NOT_A_VERB.test(v) && !/^[A-ZÄÖÜ]/.test(after ?? '');
      return known || likely ? lead + inflect(v) : all;
    });
  /** A verb at the end of a clause: "weil ich müde bin", "während ich stehe". */
  const last = (c: string) =>
    c.replace(/([a-zäöüß]+)$/, (v) => (/^(bin|habe?)$/.test(v) || VERB.test(v) || (/e$/.test(v) && !NOT_A_VERB.test(v)) ? inflect(v) : v));

  const parts = m[2]!.split(/(, ?|\s(?=(?:und|oder|aber|dass|ob|weil|damit|während|wenn|bis|sodass|obwohl)\s))/);
  let sub = false;
  let own = true;
  let out = pronouns(parts[0]!, true);
  for (let i = 1; i < parts.length; i += 2) {
    const sep = parts[i]!;
    const c = parts[i + 1] ?? '';
    const word = c.trim().split(' ')[0]!;
    if (SUB.test(word) || (sep.startsWith(',') && SUB_AFTER_COMMA.test(word))) {
      sub = true;
      own = / ich( |$)/.test(c) || word === 'um';
    } else if (sub && word === 'und' && /^ ?und (sie|er|es|ihr|die|der|das|alle|jeder) /.test(c.trimEnd())) {
      own = false; // "und sie mich reinlassen"
    } else if (!/^(und|oder|aber)$/.test(word)) {
      sub = false;
      own = true;
    }
    out += sep + pronouns(sub ? (own ? last(c) : c) : first(c), own);
  }
  return '{N} ' + inflect(m[1]!.toLowerCase()) + out + '.';
}

const FILLER =
  /^((mein|dein|sein|ihr|ein|kein)(e[mnrs]?)?|möchte|würde|gerne|dann|dass|damit|noch|nochmal|wieder|über|unter|gegen|nach|auch|doch|aber|oder|jetzt|ganz|sich|einfach|versuche|mich)$/;
const bigWords = (s: string): string[] =>
  (s.toLowerCase().match(/[a-zäöüß]{4,}/g) ?? []).filter((w) => !FILLER.test(w)).map((w) => (VERB.test(w) ? w.replace(/e$/, '') : w));
const nouns = (s: string): string[] => (s.match(/(?<=[a-zäöüß,] )[A-ZÄÖÜ][a-zäöüß]{2,}/g) ?? []).map((w) => w.toLowerCase());
/** "And another one", "once more": it does not matter what else is in the sentence. */
export const isAgain = (text: string) => /\b(noch (mal|ein\w*|n|ne|nen|ner)|nochmal\w*|schon wieder|wieder)\b/i.test(text);
/** Is this the same trick again? The same thing done to somebody or something else is a new one. */
export function sameTrick(a: string, b: string, scene?: Scene): boolean {
  const does = (t: string) =>
    t
      .toLowerCase()
      .match(/[a-zäöüß]{3,}/g)
      ?.filter((w) => VERB.test(w))
      .map((w) => w.replace(/e$/, '')) ?? [];
  // sneaking up to the box and stealing the box are two things
  if (does(a).length && does(b).length && !does(a).some((w) => does(b).includes(w)) && guessSkill(a) !== guessSkill(b)) return false;
  const foes = scene ? bigWords([scene.foeWord ?? '', ...scene.foes.map((f) => f.name)].join(' ')) : [];
  const other = (w: string) => !foes.some((f) => w.startsWith(f));
  const [m, n] = [nouns(a).filter(other), nouns(b).filter(other)];
  if (m.length && n.length ? !m.some((w) => n.includes(w)) : m.length !== n.length) return false;
  const [p, q] = [bigWords(a).filter(other), bigWords(b).filter(other)];
  // typed in small letters: what it is done with counts, not only the verb
  const [v, w] = [p.filter((x) => !VERB.test(x)), q.filter((x) => !VERB.test(x))];
  const [x, y] = v.length && w.length ? [v, w] : [p, q];
  const shared = x.filter((w) => y.includes(w)).length;
  return shared > 0 && shared >= Math.max(x.length, y.length) * 0.5;
}

export const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-zäöüß0-9]+/g, ' ')
    .trim();
/** How somebody feels is no plan. */
const TIRED =
  /^(ich |wir )((bin|sind) (so |echt |total |ganz |voll )*(müde|hungrig|durstig|satt|traurig|gelangweilt|fertig|platt)|hab\w* (\S+ )?(hunger|durst|langeweile))(?![a-zäöüß])(\W*$|,? und (setz|ruh|leg|schlaf|gähn|geh schlafen)\w*( mich)?( \w+)?\W*$)/i;
const AWAY =
  /^(ich |wir )(lass\w* .* in (ruhe|frieden)|halt\w* (mich|uns) (da |hier |lieber |jetzt )*raus)(?!.*\b(und|aber) (?!(pass|schau|guck|wart|seh|geh weg|lauf weiter)))/i;
/** Anybody can do that: waiting, asking the time, walking somewhere. No die needed. */
export const isTrivial = (plan: string, text = solo(plan)) =>
  text.length < 90 &&
  !/\b(schleich|heimlich|über|durch|obwohl|trotz)/i.test(text) &&
  (/^(ich |wir )?(warten?|mach\w* (gar )?(nix|nichts)|mach\w* ((erst ?mal|kurz|jetzt|eine?) )*pause|(geh\w*|muss) (mal |kurz |schnell )*(aufs|auf das) klo|gucke? (nur )?zu|schaue? (nur )?zu|haue ab|schlage vor|setze mich|stehe auf|bleibe|gehe|laufe|folge|nicke|lächle|mache nichts|tue nichts|sage nichts|passe)\b(?!.*\b(und (?!(trinke?|esse?|schaue?|gucke?|warte?|höre?|ruhe?|schlafe?|genieße?)\b)|auf (ihn|sie|es|den|die|das|einen)|gegen|damit)\b)/i.test(
    text.trim(),
  ) ||
    refrains(text) ||
    TIRED.test(text) ||
    AWAY.test(text) ||
    (QUESTION.test(text.trim()) && SMALL_TALK.test(text)));
export const meansAll = (text: string) =>
  /\b(allen?|jeden|sämtliche|beiden?) (\w+ )?[A-ZÄÖÜ]|\b(alle|allen) (gleichzeitig|auf einmal)\b|\bsie alle\b/.test(text);

export interface Heal {
  who: string;
  sure: boolean; // a potion or a spell works without a roll, bandages do not
  dice: { count: number; faces: number; plus: number };
  talent?: string; // the spell that is meant
}
const POTION = { count: 2, faces: 4, plus: 2 };
const BANDAGE = { count: 0, faces: 1, plus: 1 };
/** How a plan heals: with a spell or talent of the sheet, with a potion, or only with bandages. */
export function healDice(text: string, hero: Hero): Pick<Heal, 'sure' | 'dice' | 'talent'> | null {
  const t = text.toLowerCase();
  if (/trank|fläschchen|elixier|\bphiole/.test(t)) return { sure: true, dice: POTION };
  const heals = hero.talents.flatMap((x) => {
    const d = x.text.match(/heilt (\d+)\s*W\s*(\d+)(?:\s*\+\s*(\d+))?/i);
    return d ? [{ name: x.name.toLowerCase(), dice: { count: +d[1]!, faces: +d[2]!, plus: +(d[3] ?? 0) } }] : [];
  });
  const named = heals.find((h) => {
    // "ich schnaufe durch" is "Durchschnaufen"
    const split = h.name.match(/^(durch|auf|aus|ein|ab|an)(\S{4,})en$/);
    if (split && t.includes(split[2]!) && new RegExp(`\\b${split[1]}\\b`).test(t)) return true;
    return h.name
      .split(/[ ,]+/)
      .filter((w) => w.length > 3)
      .slice(0, 2)
      .every((w) => t.includes(w.slice(0, Math.max(6, Math.ceil(w.length * 0.55)))));
  });
  if (named) return { sure: true, dice: named.dice, talent: named.name };
  if (
    !/\bheil(|e|en|t|ung|zauber|ende[ns]?)(?![a-zäöüß])|wunden? (heil|versorg|verbind)|verarzt|verband|verbinde.*wunde|erste hilfe|wiederbeleb/.test(
      t,
    )
  )
    return null;
  // a talent like "second wind" only helps its owner, so it has to be named
  const spell = heals.find((h) => /heil|wunde/.test(h.name) && !/trank/.test(h.name));
  return spell ? { sure: true, dice: spell.dice, talent: spell.name } : { sure: false, dice: BANDAGE };
}
/** The talent with uses that a plan takes: a potion, a spell of its own, or one of the big spells. */
export function findSpend(text: string, hero: Hero, weapon: number | null, used: (talent: string) => number): string | null {
  const healing = healDice(text, hero)?.talent;
  const t = text.toLowerCase() + (healing ? ' ' + healing : '');
  const counted = hero.talents.filter((x) => x.uses > 0);
  const stems = (s: string) =>
    (s.toLowerCase().match(/[a-zäöüß]{4,}/g) ?? []).map((w) => w.slice(0, Math.max(5, Math.ceil(w.length * 0.55))));
  if (/trank|fläschchen|elixier|\bphiole/.test(t)) return counted.find((x) => /trank|elixier/i.test(x.name))?.name ?? null;
  const named = counted.filter((x) =>
    stems(x.name)
      .slice(0, 2)
      .every((w) => t.includes(w)),
  );
  // what pays for a spell: the note of the weapon or the talent says so, or the talent lists the spell
  const free = hero.talents.filter((x) => !x.uses && stems(x.name).length > 0 && stems(x.name).every((w) => t.includes(w)));
  const note = (weapon == null ? '' : (hero.weapons[weapon]!.note ?? '')) + free.map((x) => x.text).join(' ');
  const paid = counted.filter(
    (x) =>
      stems(x.name).every((w) => note.toLowerCase().includes(w)) ||
      (weapon == null &&
        (healing || /zauber|wirk|cast|\bmit (dem )?schlaf|^(ich )?nutze? \S+!?$|^\S+!?$/.test(t)) &&
        x.text.split(/, | und /).some((w) => w.length > 5 && t.includes(w.toLowerCase()))),
  );
  const all = [...named, ...paid];
  return (all.find((x) => used(x.name) < x.uses) ?? all.at(-1))?.name ?? null;
}
export function readHeal(text: string, hero: Hero, heroes: Hero[], hp: (h: Hero) => number, foes: string[] = []): Heal | null {
  const how = healDice(text, hero);
  if (!how || refrains(text) || ['Gegner', ...foes].some((f) => text.toLowerCase().includes(f.toLowerCase()))) return null;
  // a potion that is sold, poured out or thrown heals nobody
  const poured = heroes.some((h) => h !== hero && text.includes(h.name)) && /\b(mund|hals|rachen|kehle|gesicht|wunden?|zu)\b/i.test(text);
  if (!poured && /\b(ver)?(kauf|schütt|gieß|gies|kipp|werf|wirf|schmeiß|tausch|schenk|klau|stehl|biet|zerbrech|zeig)/i.test(text))
    return null;
  const whom = text.replace(/\bvon \S+/gi, '').replace(/\S+s (?=\S*(trank|fläschchen|elixier|phiole))/gi, '');
  const named = heroes.find(
    (h) => h !== hero && new RegExp('(?<![a-zäöüß])' + h.name.replace(/[^a-zäöüß0-9 -]/gi, '\\$&'), 'i').test(whom),
  );
  const self = /\b(mich|mir|meine wunden?|trinke?|durchschnauf)/i.test(text);
  const down = heroes.find((h) => h !== hero && hp(h) === 0);
  // somebody who is no hero: that takes a roll like any other plan
  if (
    !named &&
    !self &&
    /\b(heile?|verarzte?|verbinde?|gebe?|helfe?)\b (mal )?(dem|den|der|das|die|einen?|einem|ihm|ihn|ihr|alle[ns]?)\b(?! \S*(trank|wunde|heil))/i.test(
      text,
    )
  )
    return null;
  return { ...how, who: (named ?? (self ? hero : (down ?? hero))).name };
}

/** Nothing but the name of a talent or of one of the big spells: "Kampfrausch!", "Ich caste Schild". */
export function namedTalent(text: string, hero: Hero): { name: string; text: string } | null {
  const said = plain(text)
    .replace(/^(ich )?((be)?nutze?|aktivier\w*|wirke?|caste?|zauber\w*|mache?|starte?|geh\w* in|verfall\w* in|setze?)\b/, '')
    .replace(/^ (jetzt |mal |den |die |das |mein\w* )*/, '')
    .replace(/ (ein|auf mich)$/, '')
    .trim();
  const own = hero.talents.find((t) => plain(t.name) === said);
  if (own) return own;
  // a sleeping spell is for somebody, so it takes a roll
  const spell = hero.talents
    .filter((t) => t.uses > 0)
    .flatMap((t) => t.text.split(/, | und /))
    .find((s) => s.length > 4 && plain(s) === said && !/schlaf|heil/i.test(s) && !hero.weapons.some((w) => w.name === s));
  return spell ? { name: spell, text: 'Der Zauber wirkt.' } : null;
}
/** The hero of the table who gets it: "Ich schubs Finn ins Feuer". */
export function findFriend(text: string, hero: Hero, heroes: Hero[], foes: string[]): string | null {
  if (foes.some((f) => text.toLowerCase().includes(f.toLowerCase()))) return null;
  const verb =
    '(hau|schlag|erschlag|schubs|schups|stoß|stups|tret|box|greif|attackier|schieß|beiß|prügel|verprügel|verhau|ohrfeig|würg|stech|erstech|kneif)';
  const hit = (name: string) =>
    new RegExp(`\\b${verb}e?( auf| nach)?( de[nmr]| die)? ${name.replace(/[^a-zäöüß0-9 -]/gi, '\\$&')}(?![a-zäöüß])`, 'i');
  return heroes.find((h) => h !== hero && hit(h.name).test(text))?.name ?? null;
}

/** Does a plan name anything that this scene is about? */
export function isAbout(text: string, scene: Scene): boolean {
  const things =
    [scene.name, ...scene.open, ...scene.facts, ...scene.foes.map((f) => f.name)]
      .join(' ')
      .match(/(?<=[a-zäöüß,] )[A-ZÄÖÜ][a-zäöüß]{2,}/g) ?? [];
  const known = things.map((w) => w.toLowerCase());
  const keys =
    (scene.keys ?? [])
      .flatMap((k) => k.words)
      .join(' ')
      .toLowerCase()
      .match(/[a-zäöüß]{5,}/g) ?? [];
  known.push(...keys);
  return plain(text)
    .split(' ')
    .some(
      (w) =>
        w.length > 2 &&
        known.some(
          (k) =>
            k === w ||
            (w.length > 4 && k.startsWith(w)) ||
            (k.length > 4 && (w.startsWith(k) || (w.endsWith(k) && !(keys as string[]).includes(k)))),
        ),
    );
}

/** Two heroes talking to each other: "Ich frag Finn, ob er einen Plan hat". Nobody else has to answer. */
export function askedFriend(text: string, hero: Hero, heroes: Hero[]): string | null {
  const name = (h: Hero) => h.name.replace(/[^a-zäöüß0-9 -]/gi, '\\$&');
  return (
    heroes.find(
      (h) =>
        h !== hero &&
        new RegExp(
          `^((ich|wir) (frage?|sage?|erzähle?|bitte?|flüster\\w*|rede?|spreche?|erkläre?)( mal| kurz| schnell)*( mit| zu)?( de[nmr]| die)? ${name(h)}(?![a-zäöüß])|${name(h)}, )(?!.*\\bund (ich )?(hau|schlag|greif|geh|nehm|renn|werf|schieß|kletter|zieh|spring|klau))`,
          'i',
        ).test(text),
    )?.name ?? null
  );
}
