/** Checks an adventure that is loaded as JSON and says in plain words what is wrong with it. */
import type { Adventure } from './types.ts';

export const ARTS = ['village', 'campfire', 'door', 'clockwork', 'belfry'];
export const PORTRAIT_KEYS = ['dwarf', 'halfling', 'cleric', 'elf', 'orc', 'goblin', 'ice'];

/** What a text may have in curly brackets; filled in by fill() in rules.ts. */
export const PLACEHOLDERS = ['N', 'W', 'Z', 'L', 'H', 'G', 'er', 'Er', 'ihm', 'ihn', 'ihr', 'ihre', 'ihrem', 'ihren', 'ihrer', 'ihres'];

type Check = (v: unknown, path: string) => void;
class Wrong extends Error {}
const fail = (path: string, what: string): never => {
  throw new Wrong(`${path || 'Abenteuer'}: ${what}`);
};
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

const text =
  (max = 600, min = 1): Check =>
  (v, p) => {
    if (typeof v !== 'string' || v.trim().length < min || v.length > max) fail(p, `Text mit ${min} bis ${max} Zeichen erwartet`);
    for (const m of (v as string).matchAll(/\{(.*?)\}/g))
      if (!PLACEHOLDERS.includes(m[1]!)) fail(p, `${m[0].slice(0, 30)} ist kein Platzhalter`);
  };
const int =
  (min: number, max: number): Check =>
  (v, p) => {
    if (!Number.isInteger(v) || (v as number) < min || (v as number) > max) fail(p, `ganze Zahl von ${min} bis ${max} erwartet`);
  };
const oneOf =
  (list: readonly unknown[]): Check =>
  (v, p) => {
    if (!list.includes(v)) fail(p, `erlaubt sind ${list.join(', ')}`);
  };
const bool: Check = (v, p) => {
  if (typeof v !== 'boolean') fail(p, 'true oder false erwartet');
};
const list =
  (item: Check, min = 0, max = 40): Check =>
  (v, p) => {
    if (!Array.isArray(v) || v.length < min || v.length > max) return fail(p, `Liste mit ${min} bis ${max} Einträgen erwartet`);
    v.forEach((x, i) => item(x, `${p}[${i}]`));
  };
const tuple =
  (...items: Check[]): Check =>
  (v, p) => {
    if (!Array.isArray(v) || v.length !== items.length) return fail(p, `Liste mit genau ${items.length} Einträgen erwartet`);
    items.forEach((c, i) => c(v[i], `${p}[${i}]`));
  };
const table =
  (item: Check): Check =>
  (v, p) => {
    if (!isObject(v)) return fail(p, 'Objekt erwartet');
    for (const [k, x] of Object.entries(v)) {
      if (k === '__proto__') fail(p, 'Name nicht erlaubt');
      item(x, `${p}.${k}`);
    }
  };
/** Keys ending in "?" may be missing; unknown keys are refused so that a typo is noticed. */
const shape = (fields: Record<string, Check>): Check => {
  const known = Object.entries(fields).map(([k, c]) => ({ key: k.replace(/\?$/, ''), optional: k.endsWith('?'), check: c }));
  return (v, p) => {
    if (!isObject(v)) return fail(p, 'Objekt erwartet');
    const at = (k: string) => (p ? `${p}.${k}` : k);
    for (const k of Object.keys(v)) if (!known.some((f) => f.key === k)) fail(at(k), 'unbekanntes Feld');
    for (const f of known) {
      if (v[f.key] === undefined) {
        if (!f.optional) fail(at(f.key), 'fehlt');
      } else f.check(v[f.key], at(f.key));
    }
  };
};

const next = shape({
  'self?': bool,
  'talkOnly?': bool,
  'mode?': oneOf([0, 1, 2]),
  'dc?': int(-10, 10),
  'scene?': bool,
  why: text(200),
});
const effect = shape({
  'self?': int(-40, 40),
  'foes?': list(tuple(int(0, 19), int(-200, 200)), 0, 20),
  'counter?': int(-10, 10),
  'done?': bool,
  'prey?': bool,
  'next?': next,
});
const outcome = shape({
  lines: list(text(), 1, 10),
  question: text(200),
  see: text(200),
  hear: text(200),
  one: text(300),
  after: text(300),
  'effect?': effect,
});
const three = { k: outcome, h: outcome, s: outcome };
const time: Check = (v, p) => {
  if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) fail(p, 'Uhrzeit wie 20:15 erwartet');
};
const abilities = table(int(-10, 20));
const heroName: Check = (v, p) => {
  if (typeof v !== 'string' || !/^[\p{L}][\p{L}' -]{0,30}$/u.test(v)) fail(p, 'Name aus Buchstaben erwartet');
};

const adventure = shape({
  version: oneOf([1]),
  title: text(100),
  'playerArt?': oneOf(ARTS),
  notes: list(text(300), 0, 40),
  heroes: list(
    shape({
      name: heroName,
      pronoun: oneOf(['sie', 'er']),
      sub: text(80),
      portrait: oneOf(PORTRAIT_KEYS),
      armor: int(1, 40),
      hp: int(1, 500),
      'startHp?': int(0, 500),
      initiative: int(-10, 20),
      speed: text(20),
      attack: int(-10, 30),
      abilities,
      skills: abilities,
      weapons: list(
        shape({
          name: text(60),
          bonus: int(-10, 30),
          dice: tuple(int(0, 20), int(1, 100)),
          plus: int(-10, 50),
          'note?': text(200),
          'sure?': bool,
          'all?': bool,
        }),
        0,
        12,
      ),
      'bench?': bool,
      talents: list(shape({ name: text(60), text: text(300), uses: int(0, 12) }), 0, 20),
    }),
    1,
    8,
  ),
  scenes: list(
    shape({
      name: text(60),
      start: time,
      end: time,
      art: oneOf(ARTS),
      foes: list(shape({ name: text(40), hp: int(1, 999), portrait: oneOf(PORTRAIT_KEYS) }), 0, 12),
      'foeWord?': text(40),
      'foeIndex?': int(0, 11),
      'foeAny?': text(60),
      foeArmor: int(1, 40),
      'foe?': shape({ bonus: int(-10, 30), dice: text(40), damage: int(0, 100), 'call?': text(200) }),
      'counter?': shape({ name: text(40), max: int(1, 10) }),
      price: text(200),
      'softPrice?': text(200),
      'softFail?': outcome,
      'softMore?': list(outcome, 1, 9),
      open: list(text(), 1, 10),
      facts: list(tuple(text(100), text(100)), 0, 12),
      ideas: list(shape({ lines: list(text(), 1, 8), question: text(200) }), 1, 12),
      outcomes: shape(three),
      'more?': shape({ 'k?': list(outcome, 1, 9), 'h?': list(outcome, 1, 9), 's?': list(outcome, 1, 9) }),
      'quiet?': shape(three),
      'look?': shape(three),
      'keys?': list(
        shape({
          words: list(text(60, 2), 1, 40),
          'not?': list(text(60, 2), 1, 40),
          'bare?': bool,
          'skill?': text(40),
          'target?': int(1, 40),
          'win?': outcome,
          'no?': outcome,
          'others?': list(outcome, 1, 9),
          'outcomes?': shape(three),
          'once?': outcome,
        }),
        0,
        20,
      ),
      'done?': shape({ 'foesLeft?': int(0, 11), lines: list(text(), 1, 10), question: text(200), 'art?': oneOf(ARTS) }),
      'hits?': shape({ k: list(text(300), 1, 9), h: list(text(300), 1, 9) }),
      'foeTurns?': shape({ k: list(list(text(300), 1, 6), 1, 9), s: list(list(text(300), 1, 6), 1, 9) }),
      examples: list(shape({ who: heroName, text: text(300), skill: text(40), target: int(1, 40), ...three }), 0, 12),
    }),
    1,
    12,
  ),
});

/** Returns the adventure, or the first mistake as a sentence. */
export function checkAdventure(v: unknown): { adventure: Adventure } | { error: string } {
  try {
    adventure(v, '');
    const a = v as Adventure;
    const names = a.heroes.map((h) => h.name);
    if (new Set(names).size !== names.length) fail('heroes', 'jeder Name darf nur einmal vorkommen');
    a.scenes.forEach((s, i) => {
      if (s.foeIndex != null && !s.foes[s.foeIndex]) fail(`scenes[${i}].foeIndex`, 'diesen Gegner gibt es nicht');
      s.examples.forEach((e, j) => {
        if (!names.includes(e.who)) fail(`scenes[${i}].examples[${j}].who`, 'diese Figur gibt es nicht');
      });
    });
    return { adventure: a };
  } catch (e) {
    if (e instanceof Wrong) return { error: e.message };
    throw e;
  }
}
