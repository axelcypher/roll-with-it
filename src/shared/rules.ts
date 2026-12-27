/** The rules at the table: bonus, target, result, and what follows. Pure functions, used by server and page. */
import { FOE_TURNS, FREE_WIN, HITS, LEAD, RESULT_LINE, WITH } from './kit.ts';
import type { Action, Adventure, Hero, Outcome, Result, Scene, State } from './types.ts';
import { ABILITY_OF, kindOf, thirdPerson } from './words.ts';

export const ALMOST = 4; // up to 4 below the target still works, but
export const REPEAT = 5; // the same trick again is that much harder
export const DEFAULT_TARGET = 15;
const DAMAGE = 3;

export const heroOf = (adv: Adventure, name: string): Hero => adv.heroes.find((h) => h.name === name) ?? adv.heroes[0]!;
export const sceneOf = (adv: Adventure, state: State): Scene => adv.scenes[state.scene] ?? adv.scenes[0]!;

export function bonusOf(hero: Hero, skill: string): number {
  if (skill === 'Angriff') return hero.attack;
  return hero.skills[skill] ?? hero.abilities[skill] ?? hero.abilities[ABILITY_OF[skill] ?? ''] ?? 0;
}

export function resultOf(adv: Adventure, scene: Scene, a: Action, die: number): Result {
  const hero = heroOf(adv, a.who);
  if (a.foeTurn) return die === 20 || (die > 1 && die + (scene.foe?.bonus ?? 0) >= hero.armor) ? 's' : 'k';
  if (a.skill === 'Angriff' && die === 20) return 'k';
  if (a.skill === 'Angriff' && die === 1) return 's';
  const sum = die + bonusOf(hero, a.skill);
  return sum >= a.target ? 'k' : sum >= a.target - ALMOST ? 'h' : 's';
}

export const attacksFoe = (scene: Scene, a: Action) => !a.foeTurn && a.skill === 'Angriff' && a.foe != null && !!scene.foes[a.foe];
/** Nobody gets hurt when a clever plan fails: talking, sneaking, nonsense. */
export const isSoft = (scene: Scene, a: Action) => a.free || kindOf(a.skill) !== 'force' || (a.foe == null && scene.foes.length > 0);
export const damageOf = (scene: Scene, a: Action) => a.damage ?? (a.foeTurn ? (scene.foe?.damage ?? DAMAGE) : DAMAGE);

export function fill(text: string, adv: Adventure, scene: Scene, a: Action): string {
  const f = heroOf(adv, a.who).pronoun === 'sie';
  const foe = a.foe == null ? undefined : scene.foes[a.foe];
  const words: Record<string, string> = {
    N: a.who,
    W: a.tool || 'dem Ding',
    Z: foe?.name ?? 'Der Gegner',
    G: foe?.name ?? scene.foeAny ?? 'Einer der Gegner',
    er: f ? 'sie' : 'er',
    Er: f ? 'Sie' : 'Er',
    ihm: f ? 'ihr' : 'ihm',
    ihn: f ? 'sie' : 'ihn',
    ihre: f ? 'ihre' : 'seine',
    ihrem: f ? 'ihrem' : 'seinem',
  };
  const done = text.replace(/\{(\w+)\}/g, (all, key: string) => words[key] ?? all);
  return done.charAt(0).toUpperCase() + done.slice(1);
}

function foeOutcome(scene: Scene, a: Action, r: Result): Outcome {
  const hit = r === 's';
  const turns = (scene.foeTurns ?? FOE_TURNS)[hit ? 's' : 'k'];
  const lines = turns[a.variant % turns.length]!;
  const n = damageOf(scene, a);
  return {
    lines,
    question: hit ? 'Und jetzt? Wer ist dran?' : '{N}, das war knapp. Was machst du?',
    see: hit ? 'der Angriff trifft {N}' : 'der Angriff geht ins Leere',
    hear: hit ? 'ein dumpfer Schlag' : 'ein Luftzug, sonst nichts',
    one: lines.at(-1)!,
    after: hit ? `{N} verliert ${n} TP.` : 'Daneben. Nichts passiert.',
    effect: hit ? { self: -n } : undefined,
  };
}

/** What an attack does to the foe: always from the dice at the table, never from a helper. */
function hitEffect(scene: Scene, a: Action, r: Result, base?: Outcome): Pick<Outcome, 'after' | 'effect'> {
  const n = damageOf(scene, a);
  const dealt = r === 'h' ? Math.max(1, Math.floor(n / 2)) : n;
  const self = r === 'h' ? base?.effect?.self : undefined;
  return {
    after: `{Z} verliert ${dealt} TP.` + (self ? ` {N} verliert ${-self} TP.` : ''),
    effect: { foes: [[a.foe!, -dealt]], self },
  };
}

/** The version that never needs an AI. */
export function kitOutcome(adv: Adventure, scene: Scene, a: Action, r: Result): Outcome {
  if (a.foeTurn) return foeOutcome(scene, a, r);
  const v = a.variant % 3;
  const base =
    r === 's' && scene.softFail && isSoft(scene, a)
      ? scene.softFail
      : r === 'k' && (a.free || a.skill === 'Konstitution')
        ? FREE_WIN
        : scene.outcomes[r];
  const lead = [...LEAD[a.free ? 'free' : kindOf(a.skill)][r][v]!];
  const names = adv.heroes.map((h) => h.name);
  const plan = thirdPerson(a.text, heroOf(adv, a.who), names);
  const quoted = / hat einen Plan: /.test(plan);
  if (plan) lead.splice(0, 2, r === 'k' || quoted ? plan : 'Der Plan ist einfach: ' + plan, RESULT_LINE[r][v]!);
  if (a.tool && !(plan && a.text.includes(a.tool.split(' ').pop()!))) lead[1] = WITH[r][v]!;
  if (!attacksFoe(scene, a) || r === 's') return { ...base, lines: [...lead, ...base.lines] };
  const hits = (scene.hits ?? HITS)[r];
  const hit = hits[v % hits.length]!;
  return {
    lines: [lead[0]!, ...(a.tool || plan ? [lead[1]!] : []), hit, ...(r === 'h' ? base.lines.slice(0, 1) : [])],
    question: base.question,
    see: hit.replace(/\.$/, ''),
    hear: base.hear,
    one: hit,
    ...hitEffect(scene, a, r, base),
  };
}

/** The outcome that is on screen now, with all names filled in. */
export function outcomeOf(adv: Adventure, scene: Scene, a: Action): (Outcome & { result: Result }) | null {
  if (a.die == null) return null;
  const r = resultOf(adv, scene, a, a.die);
  const kit = kitOutcome(adv, scene, a, r);
  const example = a.example == null ? undefined : scene.examples[a.example];
  let o = kit;
  if (a.source === 'ai' && a.ai.outcomes) o = a.ai.outcomes[r];
  else if (a.source === 'prepared' && example) o = example[r];
  if (o !== kit && attacksFoe(scene, a) && r !== 's') o = { ...o, ...hitEffect(scene, a, r, scene.outcomes[r]) };
  const f = (t: string) => fill(t, adv, scene, a);
  return {
    ...o,
    result: r,
    lines: o.lines.map(f),
    question: f(o.question),
    see: f(o.see),
    hear: f(o.hear),
    one: f(o.one),
    after: f(o.after),
  };
}

export const signed = (n: number) => (n < 0 ? '−' + -n : '+' + n);
