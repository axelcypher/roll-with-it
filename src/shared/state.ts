/** The table as a reducer: the server applies every step, the page applies its own steps at once. No clock, no chance. */
import { DEFAULT_TARGET, REPEAT, heroOf, outcomeOf, sceneOf } from './rules.ts';
import { ADJUST_KEYS, type Action, type Adventure, type Next, type ServerOp, type State, type Undo } from './types.ts';
import { ASK_OPTIONS, guessSkill, kindOf, readPlan, sameTrick } from './words.ts';

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const MAX_NOTES = 60;
const MAX_ROLLS = 12;

export function freshState(adv: Adventure): State {
  return {
    scene: 0,
    hp: Object.fromEntries(adv.heroes.map((h) => [h.name, h.startHp ?? h.hp])),
    foes: adv.scenes.map((s) => s.foes.map((f) => f.hp)),
    counters: adv.scenes.map(() => 0),
    notes: adv.notes.map((text, i) => ({ id: 'start-' + i, text })),
    next: null,
    used: [],
    seen: adv.scenes.map(() => false),
    away: adv.heroes.filter((h) => h.bench).map((h) => h.name),
    uses: {},
    ai: true,
    turn: 0,
    action: null,
    idea: null,
    rolls: [],
    last: null,
  };
}

const newAction = (s: State, id: string, at: number, who: string): Action => ({
  id,
  at,
  foeTurn: false,
  who,
  text: '',
  skill: 'Geschick',
  target: DEFAULT_TARGET,
  mode: 0,
  tool: '',
  foe: null,
  tired: false,
  why: '',
  guess: 0,
  free: false,
  ask: s.turn % ASK_OPTIONS,
  variant: s.turn % 3,
  example: null,
  die: null,
  damage: null,
  source: 'kit',
  ai: { status: s.ai ? 'none' : 'off', since: at },
});

const waits = (n: Next, scene: boolean, who: string, skill: string) =>
  scene && (!n.who || n.who === who) && (!n.talkOnly || kindOf(skill) === 'talk');

function act(adv: Adventure, s: State, op: Extract<ServerOp, { type: 'act' }>): State {
  const text = op.text.trim().slice(0, 500);
  if (!text) return s;
  const scene = sceneOf(adv, s);
  const example = op.example != null ? scene.examples[op.example] : undefined;
  const named = adv.heroes.find((h) => text.startsWith(h.name + ' '))?.name;
  const who = heroOf(adv, example?.who ?? named ?? op.who).name;
  const guessed = guessSkill(text);
  const skill = example?.skill ?? guessed ?? 'Geschick';
  const plan = readPlan(text, scene);
  const foe = skill === 'Angriff' && plan.foe == null && scene.foes.length ? (scene.foeIndex ?? 0) : plan.foe;
  const tired = s.used.some((u) => u.scene === s.scene && sameTrick(text, u.text));
  const next = s.next && waits(s.next, true, who, skill) ? s.next : null;
  const base = example?.target ?? (skill === 'Angriff' && foe != null ? scene.foeArmor : DEFAULT_TARGET);
  const action: Action = {
    ...newAction(s, op.id, op.at, who),
    text,
    skill,
    tool: plan.tool,
    foe,
    tired,
    target: base + (tired ? REPEAT : 0) + (next?.dc ?? 0),
    mode: next?.mode ?? 0,
    why: next?.why ?? '',
    guess: example ? 0 : guessed ? 1 : 2,
    free: !example && !guessed,
    example: example ? op.example! : null,
    source: example ? 'prepared' : 'kit',
  };
  return { ...s, turn: s.turn + 1, action, next: next ? null : s.next, last: null, idea: null };
}

function finish(adv: Adventure, s: State, a: Action, apply: boolean, noteId: string): State {
  const done: State = {
    ...s,
    action: null,
    last: null,
    seen: s.seen.map((v, i) => v || i === s.scene),
    used: a.foeTurn ? s.used : [...s.used, { scene: s.scene, text: a.text }].slice(-80),
  };
  const scene = sceneOf(adv, s);
  const o = outcomeOf(adv, scene, a);
  if (!apply || !o) return done;
  const e = o.effect ?? {};
  const hero = heroOf(adv, a.who);
  const undo: Undo = {
    scene: s.scene,
    who: a.who,
    self: 0,
    foes: [],
    counter: 0,
    note: null,
    next: s.next,
    text: o.after,
    used: !a.foeTurn,
  };
  if (e.self) {
    const now = s.hp[a.who] ?? hero.hp;
    const then = clamp(now + e.self, 0, hero.hp);
    undo.self = then - now;
    done.hp = { ...s.hp, [a.who]: then };
  }
  if (e.foes?.length) {
    const row = [...(s.foes[s.scene] ?? [])];
    for (const [i, by] of e.foes) {
      if (row[i] == null) continue;
      const then = clamp(row[i] + by, 0, scene.foes[i]!.hp);
      undo.foes.push([i, then - row[i]]);
      row[i] = then;
    }
    done.foes = s.foes.map((r, i) => (i === s.scene ? row : r));
  }
  if (e.counter && scene.counter) {
    const now = s.counters[s.scene] ?? 0;
    const then = clamp(now + e.counter, 0, scene.counter.max);
    undo.counter = then - now;
    done.counters = s.counters.map((c, i) => (i === s.scene ? then : c));
  }
  if (e.next) {
    const { self, ...next } = e.next;
    done.next = { ...next, ...(self ? { who: a.who } : {}) };
  }
  if (!(a.foeTurn && o.result === 'k') && o.after) {
    undo.note = noteId;
    done.notes = [{ id: noteId, text: o.after, fresh: true }, ...s.notes.map((n) => (n.fresh ? { ...n, fresh: false } : n))].slice(
      0,
      MAX_NOTES,
    );
  }
  done.last = undo;
  return done;
}

function undo(adv: Adventure, s: State): State {
  const u = s.last;
  if (!u) return s;
  const hero = heroOf(adv, u.who);
  const row = [...(s.foes[u.scene] ?? [])];
  for (const [i, by] of u.foes) row[i] = clamp(row[i]! - by, 0, adv.scenes[u.scene]!.foes[i]!.hp);
  return {
    ...s,
    hp: { ...s.hp, [u.who]: clamp((s.hp[u.who] ?? hero.hp) - u.self, 0, hero.hp) },
    foes: s.foes.map((r, i) => (i === u.scene ? row : r)),
    counters: s.counters.map((c, i) => (i === u.scene ? Math.max(0, c - u.counter) : c)),
    notes: s.notes.filter((n) => n.id !== u.note),
    used: u.used ? s.used.slice(0, -1) : s.used,
    next: u.next,
    last: null,
  };
}

/** Changing the hero or the kind of roll makes a prepared or AI text wrong, so the kit takes over. */
const ownText = (a: Action): Action => ({
  ...a,
  source: 'kit',
  example: null,
  ai: { ...a.ai, status: a.ai.status === 'off' ? 'off' : 'none', outcomes: undefined },
});

export function reduce(adv: Adventure, s: State, op: ServerOp): State {
  const a = s.action;
  const mine = 'id' in op && a && a.id === op.id ? a : null;
  const scene = sceneOf(adv, s);
  switch (op.type) {
    case 'act':
      return act(adv, s, op);
    case 'foeTurn': {
      if (!scene.foes.length) return s;
      const alive = (s.foes[s.scene] ?? []).findIndex((hp) => hp > 0);
      const here = adv.heroes.filter((h) => !s.away.includes(h.name) && (s.hp[h.name] ?? h.hp) > 0);
      const who = a?.who ?? (here[s.turn % here.length] ?? adv.heroes[0]!).name;
      const next = { ...newAction(s, op.id, op.at, who), foeTurn: true, foe: Math.max(0, alive) };
      return { ...s, turn: s.turn + 1, action: { ...next, ai: { status: 'off', since: op.at } }, last: null, idea: null };
    }
    case 'adjust': {
      if (!mine) return s;
      const patch = Object.fromEntries(Object.entries(op.patch).filter(([k]) => ADJUST_KEYS.includes(k as never)));
      const next: Action = { ...mine, ...patch };
      if ('skill' in patch && !mine.foeTurn) {
        next.guess = 0;
        next.free = false;
        if (next.skill === 'Angriff' && scene.foes.length) {
          next.target = scene.foeArmor;
          next.foe = next.foe ?? 0;
        } else if (mine.skill === 'Angriff') next.target = DEFAULT_TARGET;
      }
      if (next.foe != null && !scene.foes[next.foe]) next.foe = null;
      return { ...s, action: next };
    }
    case 'who': {
      if (!a || a.die != null || a.who === op.who || !adv.heroes.some((h) => h.name === op.who)) return s;
      return { ...s, action: a.foeTurn ? { ...a, who: op.who } : ownText({ ...a, who: op.who }) };
    }
    case 'roll': {
      if (!mine) return s;
      const source = mine.die != null ? mine.source : mine.ai.outcomes ? 'ai' : mine.source;
      const damage = op.damage ?? mine.damage;
      return { ...s, action: { ...mine, die: clamp(Math.round(op.n), 1, 20), source, damage } };
    }
    case 'finish':
      return mine ? finish(adv, s, mine, op.apply, op.note) : s;
    case 'undo':
      return undo(adv, s);
    case 'scene': {
      if (!adv.scenes[op.scene]) return s;
      const next = s.next?.scene ? null : s.next;
      return { ...s, scene: op.scene, action: null, idea: null, last: null, next };
    }
    case 'hp': {
      const hero = adv.heroes.find((h) => h.name === op.who);
      if (!hero) return s;
      return { ...s, hp: { ...s.hp, [hero.name]: clamp((s.hp[hero.name] ?? hero.hp) + op.by, 0, hero.hp) } };
    }
    case 'foeHp': {
      const foe = adv.scenes[op.scene]?.foes[op.foe];
      if (!foe) return s;
      const row = s.foes[op.scene]!.map((hp, i) => (i === op.foe ? clamp(hp + op.by, 0, foe.hp) : hp));
      return { ...s, foes: s.foes.map((r, i) => (i === op.scene ? row : r)) };
    }
    case 'counter':
      if (!scene.counter) return s;
      return { ...s, counters: s.counters.map((c, i) => (i === s.scene ? clamp(op.to, 0, scene.counter!.max) : c)) };
    case 'note': {
      const text = op.text.trim().slice(0, 300);
      if (!text || s.notes.some((n) => n.id === op.id)) return s;
      return { ...s, notes: [{ id: op.id, text }, ...s.notes].slice(0, MAX_NOTES) };
    }
    case 'noteDel':
      return { ...s, notes: s.notes.filter((n) => n.id !== op.id) };
    case 'use': {
      const talent = adv.heroes.find((h) => h.name === op.who)?.talents.find((t) => t.name === op.talent);
      if (!talent) return s;
      return { ...s, uses: { ...s.uses, [op.who + '|' + op.talent]: clamp(op.used, 0, talent.uses) } };
    }
    case 'away': {
      if (!adv.heroes.some((h) => h.name === op.who)) return s;
      const away = s.away.filter((n) => n !== op.who);
      if (op.away) away.push(op.who);
      return away.length < adv.heroes.length ? { ...s, away } : s;
    }
    case 'ai': {
      if (!a) return { ...s, ai: op.on };
      const source = op.on || a.source !== 'ai' ? a.source : a.example != null ? 'prepared' : 'kit';
      const status = !op.on ? 'off' : a.ai.outcomes ? 'ready' : 'none';
      return { ...s, ai: op.on, action: { ...a, source, ai: { ...a.ai, status } } };
    }
    case 'idea':
      return { ...s, idea: { id: op.id, at: op.at } };
    case 'reset':
      return { ...freshState(adv), ai: s.ai, away: s.away };
    case 'aiWait':
      return mine ? { ...s, action: { ...mine, ai: { ...mine.ai, status: 'wait', by: op.by } } } : s;
    case 'aiNone':
      return mine && !mine.ai.outcomes ? { ...s, action: { ...mine, ai: { ...mine.ai, status: 'none' } } } : s;
    case 'aiAnswer':
      if (!mine || mine.ai.outcomes || mine.ai.status === 'off') return s;
      return { ...s, action: { ...mine, ai: { ...mine.ai, status: 'ready', by: op.by, outcomes: op.outcomes } } };
    case 'ideaAnswer':
      return s.idea?.id === op.id ? { ...s, idea: { ...s.idea, by: op.by, idea: op.idea } } : s;
    case 'phone':
      return { ...s, rolls: [op.roll, ...s.rolls.filter((r) => r.id !== op.roll.id)].slice(0, MAX_ROLLS) };
  }
}

/** A phone roll that fits the open action and has not been taken yet. */
export function waitingRoll(s: State) {
  const a = s.action;
  if (!a || a.foeTurn || a.die != null) return null;
  return s.rolls.find((r) => r.who === a.who && r.at >= a.at - 45_000) ?? null;
}
