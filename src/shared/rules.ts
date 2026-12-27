/** The rules at the table: bonus, target, result, and what follows. Pure functions, used by server and page. */
import {
  ALL_DOWN,
  ALL_HIT,
  CALM,
  DONE,
  DOWN,
  EASY,
  EMPTY,
  FOE_TURNS,
  FRIEND,
  HEAL,
  HITS,
  LEAD,
  LOOK,
  PLAN,
  RESULT_LINE,
  TALENT,
  WITH,
} from './kit.ts';
import type { Action, Adventure, Hero, Outcome, Result, Scene, State } from './types.ts';
import { ABILITY_OF, healDice, isAbout, isTrivial, kindOf, namedTalent, thirdPerson } from './words.ts';

export const ALMOST = 4; // up to 4 below the target still works, but
export const REPEAT = 5; // the same trick again is that much harder
export const DEFAULT_TARGET = 15;
export const HEAL_TARGET = 10; // bandages
const DAMAGE = 3;

export const heroOf = (adv: Adventure, name: string): Hero => adv.heroes.find((h) => h.name === name) ?? adv.heroes[0]!;
export const sceneOf = (adv: Adventure, state: State): Scene => adv.scenes[state.scene] ?? adv.scenes[0]!;

export function bonusOf(hero: Hero, skill: string): number {
  if (skill === 'Angriff') return hero.attack;
  return hero.skills[skill] ?? hero.abilities[skill] ?? hero.abilities[ABILITY_OF[skill] ?? ''] ?? 0;
}

export const weaponOf = (hero: Hero, a: Action) => (a.skill === 'Angriff' && a.weapon != null ? hero.weapons[a.weapon] : undefined);
export const rollBonus = (hero: Hero, a: Action) => weaponOf(hero, a)?.bonus ?? bonusOf(hero, a.skill);

/** The dice for the damage of an open attack; a 20 doubles them. */
export function damageDice(adv: Adventure, scene: Scene, a: Action): { count: number; faces: number; plus: number } {
  if (a.heal) return healDice(a.text, heroOf(adv, a.who))?.dice ?? { count: 0, faces: 1, plus: 1 };
  const own = a.foeTurn ? null : (weaponOf(heroOf(adv, a.who), a) ?? { dice: [1, 4], plus: 0 });
  const foe = a.foeTurn ? scene.foe?.dice.match(/(\d+)\s*W\s*(\d+)\s*(?:([+−-])\s*(\d+))?/i) : null;
  const twice = a.die === 20 ? 2 : 1;
  if (own) return { count: own.dice[0]! * twice, faces: own.dice[1]!, plus: own.plus };
  if (foe) return { count: +foe[1]! * twice, faces: +foe[2]!, plus: (foe[3] && foe[3] !== '+' ? -1 : 1) * +(foe[4] ?? 0) };
  return { count: twice, faces: 4, plus: 1 };
}
export const diceText = (d: { count: number; faces: number; plus: number }) =>
  d.count ? `${d.count}W${d.faces}${d.plus ? signed(d.plus) : ''}` : String(d.plus);

/** A hero without hit points and what to say about it. */
export function heroDown(adv: Adventure, s: State) {
  const here = adv.heroes.filter((h) => !s.away.includes(h.name));
  const out = here.filter((h) => (s.hp[h.name] ?? h.hp) === 0);
  if (out.length > 1 && out.length === here.length) return { name: '', lines: ALL_DOWN };
  const hero = out[0];
  return hero ? { name: hero.name, lines: DOWN.map((t) => t.replaceAll('{N}', hero.name)) } : null;
}

/** The scene is won: an effect said so, the counter is full, or not enough foes are left. */
export function sceneDone(adv: Adventure, s: State): NonNullable<Scene['done']> | null {
  const scene = sceneOf(adv, s);
  const full = !!scene.counter && (s.counters[s.scene] ?? 0) >= scene.counter.max;
  const left = (s.foes[s.scene] ?? []).filter((hp) => hp > 0).length;
  const beaten = scene.foes.length > 0 && left <= (scene.done?.foesLeft ?? 0);
  return full || beaten || s.solved[s.scene] ? (scene.done ?? DONE) : null;
}

export function resultOf(adv: Adventure, scene: Scene, a: Action, die: number): Result {
  const hero = heroOf(adv, a.who);
  if (a.sure) return a.empty || a.stale || (a.key != null && scene.keys?.[a.key]?.no) ? 's' : 'k';
  if (a.foeTurn) return die === 20 || (die > 1 && die + (scene.foe?.bonus ?? 0) >= hero.armor) ? 's' : 'k';
  if (die === 20) return 'k'; // nobody wants to roll a 20 and fail
  if (a.skill === 'Angriff' && die === 1) return 's';
  const sum = die + rollBonus(hero, a);
  return sum >= a.target ? 'k' : sum >= a.target - ALMOST ? 'h' : 's';
}

export const attacksFoe = (scene: Scene, a: Action) => !a.foeTurn && a.skill === 'Angriff' && a.foe != null && !!scene.foes[a.foe];
/** Nobody gets hurt when a clever plan fails: talking, sneaking, nonsense. */
export const isSoft = (scene: Scene, a: Action) => a.free || kindOf(a.skill) !== 'force' || (a.foe == null && scene.foes.length > 0);
/** The damage that was entered, else the average of the dice. */
export function damageOf(adv: Adventure, scene: Scene, a: Action): number {
  if (a.damage != null) return a.damage;
  if (a.foeTurn && a.die !== 20) return scene.foe?.damage ?? DAMAGE;
  const d = damageDice(adv, scene, a);
  return Math.max(1, Math.round((d.count * (d.faces + 1)) / 2) + d.plus);
}

export function fill(text: string, adv: Adventure, scene: Scene, a: Action): string {
  const f = heroOf(adv, a.who).pronoun === 'sie';
  const foe = a.foe == null ? undefined : scene.foes[a.foe];
  const words: Record<string, string> = {
    N: a.who,
    W: a.tool || 'dem Ding',
    Z: foe?.name ?? 'Der Gegner',
    L: (a.mate == null ? undefined : scene.foes[a.mate]?.name) ?? foe?.name ?? 'Der Gegner',
    H: a.heal ?? a.friend ?? a.who,
    G: foe?.name ?? scene.foeAny ?? 'Einer der Gegner',
    er: f ? 'sie' : 'er',
    Er: f ? 'Sie' : 'Er',
    ihm: f ? 'ihr' : 'ihm',
    ihn: f ? 'sie' : 'ihn',
    ihre: f ? 'ihre' : 'seine',
    ihr: f ? 'ihr' : 'sein',
    ihrem: f ? 'ihrem' : 'seinem',
    ihren: f ? 'ihren' : 'seinen',
    ihrer: f ? 'ihrer' : 'seiner',
    ihres: f ? 'ihres' : 'seines',
  };
  const done = text.replace(/\{(\w+)\}/g, (all, key: string) => words[key] ?? all);
  return done.charAt(0).toUpperCase() + done.slice(1);
}

function foeOutcome(adv: Adventure, scene: Scene, a: Action, r: Result): Outcome {
  const hit = r === 's';
  const turns = (scene.foeTurns ?? FOE_TURNS)[hit ? 's' : 'k'];
  const lines = turns[a.variant % turns.length]!;
  const n = damageOf(adv, scene, a);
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
function hitEffect(adv: Adventure, scene: Scene, a: Action, r: Result, base?: Outcome): Pick<Outcome, 'after' | 'effect'> {
  const n = damageOf(adv, scene, a);
  const dealt = r === 'h' ? Math.max(1, Math.floor(n / 2)) : n;
  const self = r === 'h' ? base?.effect?.self : undefined;
  if (a.all) {
    const each = Math.max(1, Math.floor(dealt / 2));
    return {
      after: `Jeder Gegner verliert ${each} TP.` + (self ? ` {N} verliert ${-self} TP.` : ''),
      effect: { foes: scene.foes.map((_, i) => [i, -each]), self },
    };
  }
  return {
    after: `{Z} verliert ${dealt} TP.` + (self ? ` {N} verliert ${-self} TP.` : ''),
    effect: { foes: [[a.foe!, -dealt]], self },
  };
}

export const LOOKS = /^(Wahrnehmung|Nachforschungen|Geschichte|Naturkunde|Motiv erkennen)$/;
const ASIDE = /^(Konstitution|Heimlichkeit|Akrobatik)$/;
/** What the scene has to say about this result. */
function baseOutcome(scene: Scene, a: Action, r: Result): Outcome {
  const known = a.key == null ? undefined : scene.keys?.[a.key]?.outcomes;
  if (a.friend) return FRIEND[r];
  if (known) return known[r];
  // a plan that has nothing to do with the scene does not move it on
  if (
    a.key == null &&
    (a.free || ASIDE.test(a.skill)) &&
    (scene.outcomes.k.effect?.done || scene.outcomes.k.effect?.counter) &&
    !isAbout(a.text, scene)
  )
    return CALM[r];
  if (a.calm) return CALM[r];
  if (LOOKS.test(a.skill)) return (scene.look ?? LOOK)[r];
  if (r === 's' && scene.softFail && isSoft(scene, a)) {
    const soft = [scene.softFail, ...(scene.softMore ?? [])];
    return soft[a.variant % soft.length]!;
  }
  if (scene.quiet && /^(Heimlichkeit|Fingerfertigkeit)$/.test(a.skill)) return scene.quiet[r];
  const all = [scene.outcomes[r], ...(scene.more?.[r] ?? [])];
  return all[a.variant % all.length]!;
}

/** The version that never needs an AI. */
export function kitOutcome(adv: Adventure, scene: Scene, a: Action, r: Result): Outcome {
  if (a.foeTurn) return foeOutcome(adv, scene, a, r);
  const v = a.variant % 3;
  if (a.empty) return EMPTY;
  if (a.sure && a.friend)
    return {
      ...EASY,
      lines: [
        thirdPerson(
          a.text,
          heroOf(adv, a.who),
          adv.heroes.map((h) => h.name),
        ),
        '{H} denkt kurz nach.',
      ].filter(Boolean),
      question: '{H}, was sagst du?',
      one: '{H} denkt kurz nach.',
    };
  if (a.heal) {
    const kind = a.heal === a.who ? 'self' : 'other';
    const how = !a.sure ? 'care' : /trank|fläschchen|elixier|phiole/i.test(a.text) ? 'potion' : 'spell';
    const back = damageOf(adv, scene, a);
    const lines = r === 's' ? HEAL.fail : HEAL[how][kind];
    return {
      ...HEAL.rest,
      lines,
      one: lines.at(-1)!,
      after:
        r === 's'
          ? 'Es hilft nicht. Jemand anderes kann es versuchen.'
          : back >= heroOf(adv, a.heal).hp
            ? '{H} hat wieder alle TP.'
            : `{H} bekommt ${back} TP zurück.`,
    };
  }
  const base = baseOutcome(scene, a, r);
  const lead = [...LEAD[a.free ? 'free' : kindOf(a.skill)][r][v]!];
  const names = adv.heroes.map((h) => h.name);
  const plan = thirdPerson(a.text, heroOf(adv, a.who), names);
  const quoted = / hat einen Plan: /.test(plan);
  if (a.sure && isTrivial(a.text)) return { ...EASY, lines: [plan || EASY.one, 'Keiner hat etwas dagegen.'] };
  const talent = a.sure && a.key == null && a.weapon == null ? namedTalent(a.text, heroOf(adv, a.who)) : null;
  if (talent) return { ...TALENT, after: `${talent.name}: ${talent.text}` };
  if (plan) lead.splice(0, 2, r === 'k' || quoted ? plan : PLAN[v]! + plan, RESULT_LINE[r][a.variant % RESULT_LINE[r].length]!);
  if (a.tool && !(plan && a.text.includes(a.tool.split(' ').pop()!))) lead[1] = WITH[r][v]!;
  if (!attacksFoe(scene, a) || r === 's') return { ...base, lines: [...lead, ...base.lines] };
  const hits = a.all ? ALL_HIT[r] : (scene.hits ?? HITS)[r];
  const hit = hits[a.variant % hits.length]!;
  return {
    lines: [lead[0]!, ...(a.tool || plan ? [lead[1]!] : []), hit, ...(r === 'h' ? base.lines.slice(0, 1) : [])],
    question: base.question,
    see: hit.replace(/\.$/, ''),
    hear: base.hear,
    one: hit,
    ...hitEffect(adv, scene, a, r, base),
  };
}

/** The outcome that is on screen now, with all names filled in. */
export function outcomeOf(adv: Adventure, scene: Scene, a: Action): (Outcome & { result: Result }) | null {
  if (a.die == null && !a.sure) return null;
  const r = resultOf(adv, scene, a, a.die ?? 20);
  const kit = kitOutcome(adv, scene, a, r);
  const example = a.example == null ? undefined : scene.examples[a.example];
  const key = a.key == null ? undefined : scene.keys?.[a.key];
  const known = key?.win ?? key?.no;
  const turns = known ? [known, ...(key?.others ?? [])] : [];
  let o = (a.sure && (a.stale ? key?.once : turns[a.variant % turns.length])) || kit;
  if (a.source === 'ai' && a.ai.outcomes) o = a.ai.outcomes[r];
  else if (a.source === 'prepared' && example) o = example[r];
  if (o !== kit && attacksFoe(scene, a) && r !== 's') o = { ...o, ...hitEffect(adv, scene, a, r, baseOutcome(scene, a, r)) };
  const f = (t: string) => fill(t, adv, scene, a);
  return {
    ...o,
    result: r,
    lines: o.lines.map(f),
    question: f(o.question),
    see: f(o.see),
    hear: f(o.hear),
    // read on its own, the one sentence has to say who it is about
    one: f(/\{[NZLGH]\}/.test(o.one) ? o.one : o.one.replace(/\{(er|Er|ihm|ihn)\}/, '{N}')),
    after: f(o.after),
  };
}

export const signed = (n: number) => (n < 0 ? '−' + -n : '+' + n);
