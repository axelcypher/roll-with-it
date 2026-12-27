/** The table as a reducer: the server applies every step, the page applies its own steps at once. No clock, no chance. */
import { DEFAULT_TARGET, HEAL_TARGET, LOOKS, REPEAT, damageOf, heroOf, outcomeOf, sceneDone, sceneOf } from './rules.ts';
import {
  ADJUST_KEYS,
  type Action,
  type Adventure,
  type Hero,
  type Next,
  type Scene,
  type ServerOp,
  type State,
  type Undo,
} from './types.ts';
import {
  ASK_OPTIONS,
  askedFriend,
  findFriend,
  findKey,
  findSpend,
  findWeapon,
  guessSkill,
  isAgain,
  isTrivial,
  kindOf,
  meansAll,
  meant,
  namedTalent,
  plain,
  proper,
  readHeal,
  readPlan,
  refrains,
  sameTrick,
} from './words.ts';

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const MAX_NOTES = 60;
const MAX_ROLLS = 12;
const MAX_UNDOS = 10;

export function freshState(adv: Adventure): State {
  return {
    scene: 0,
    hp: Object.fromEntries(adv.heroes.map((h) => [h.name, h.startHp ?? h.hp])),
    foes: adv.scenes.map((s) => s.foes.map((f) => f.hp)),
    counters: adv.scenes.map(() => 0),
    notes: adv.notes.map((text, i) => ({ id: 'start-' + i, text })),
    waiting: [],
    solved: adv.scenes.map(() => false),
    prey: null,
    did: [],
    used: [],
    seen: adv.scenes.map(() => false),
    away: adv.heroes.filter((h) => h.bench).map((h) => h.name),
    uses: {},
    ai: true,
    turn: 0,
    action: null,
    idea: null,
    rolls: [],
    undos: [],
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
  weapon: null,
  sure: false,
  key: null,
  took: [],
  stale: false,
  calm: false,
  all: false,
  heal: null,
  friend: null,
  empty: false,
  spends: null,
  mate: firstUp(s.foes[s.scene] ?? []),
  ask: s.turn % ASK_OPTIONS,
  variant: s.turn,
  example: null,
  die: null,
  damage: null,
  source: 'kit',
  ai: { status: s.ai ? 'none' : 'off', since: at },
});

const firstUp = (row: number[]) => (row.some((hp) => hp > 0) ? row.findIndex((hp) => hp > 0) : null);
const EVEN = 'Vorteil und Nachteil heben sich auf.';

/** The rules that wait for exactly this roll. */
function take(waiting: Next[], who: string, skill: string) {
  const fits = (n: Next) => (!n.who || n.who === who) && (!n.talkOnly || kindOf(skill) === 'talk');
  const took = waiting.filter(fits);
  const has = (mode: number) => took.some((n) => n.mode === mode);
  return {
    took,
    rest: waiting.filter((n) => !fits(n)),
    mode: (has(1) === has(2) ? 0 : has(1) ? 1 : 2) as Action['mode'],
    dc: took.reduce((sum, n) => sum + (n.dc ?? 0), 0),
    why: [...took.map((n) => n.why), ...(has(1) && has(2) ? [EVEN] : [])].filter((t, i, all) => all.indexOf(t) === i).join(' '),
  };
}
/** Hands the waiting rules out again after the hero or the kind of roll changed. */
function retake(s: State, before: Action, next: Action): State {
  const old = take(before.took, before.who, before.skill);
  const now = take([...before.took, ...s.waiting], next.who, next.skill);
  const mode = before.mode === old.mode ? now.mode : next.mode; // unless the game master chose it
  return {
    ...s,
    waiting: now.rest,
    action: { ...next, took: now.took, mode, why: now.why, target: next.target - old.dc + now.dc },
  };
}

/** Puts the open action aside. A plan that was never rolled did not happen: its waiting rule comes back. */
function close(s: State): State {
  const a = s.action;
  if (!a) return s;
  if (a.die == null && !a.sure) return { ...s, action: null, waiting: [...a.took, ...s.waiting] };
  return { ...s, action: null, used: a.foeTurn ? s.used : [...s.used, { scene: s.scene, who: a.who, text: a.text }].slice(-80) };
}

/** Before something new begins: what was told already also counts, even if nobody tapped "take over". */
const settle = (adv: Adventure, s: State): State =>
  s.action && (s.action.die != null || s.action.sure) ? finish(adv, s, s.action, true, 'z-' + s.action.id) : close(s);

/** The foe with this number, or the next one that still stands. */
const standing = (row: number[], foe: number | null) => {
  if (foe == null || row[foe]! > 0) return foe;
  const next = row.findIndex((hp) => hp > 0);
  return next < 0 ? foe : next;
};

/** The same hero doing the same thing again. Hitting twice with the sword is no trick, and neither is what the scene asks for. */
function isTired(s: State, scene: Scene, a: Pick<Action, 'who' | 'text' | 'sure' | 'example' | 'key' | 'heal' | 'weapon'>): boolean {
  // where something is counted, the scene asks for the same thing again and again
  if (a.sure || a.heal || a.weapon != null || (scene.counter && (a.example != null || a.key != null))) return false;
  const mine = s.used.filter((u) => u.scene === s.scene && u.who === a.who);
  const special = a.key != null && !!scene.keys?.[a.key]?.outcomes;
  if (mine.some((u) => sameTrick(a.text, u.text, scene) || (special && findKey(u.text, scene) === a.key))) return true;
  const last = mine.at(-1);
  if (a.example != null || a.key != null) return !!last && isAgain(a.text) && a.key != null && findKey(last.text, scene) === a.key;
  return !!last && isAgain(a.text) && !!guessSkill(a.text) && guessSkill(a.text) === guessSkill(last.text);
}
const spendOf = (s: State, hero: Hero, text: string, weapon: number | null) =>
  findSpend(text, hero, weapon, (t) => s.uses[hero.name + '|' + t] ?? 0);

/** "goblin" -> "Goblin", "Goblins" */
const foeWords = (scene: Scene) => {
  const w = scene.foeWord?.trim();
  return w ? ['', 's'].map((end) => w[0]!.toUpperCase() + w.slice(1) + end) : [];
};

function act(adv: Adventure, before: State, op: Extract<ServerOp, { type: 'act' }>): State {
  const s = settle(adv, before);
  const scene = sceneOf(adv, s);
  const foes = [...foeWords(scene), ...scene.foes.map((f) => f.name)];
  const names = [...foes, ...adv.heroes.map((h) => h.name)];
  // "once more" means what this hero did last
  const more = /^((ich|und) )*(das (gleiche|selbe) )?(nochmal|noch ?mal|noch einmal|das gleiche|dasselbe)[.! ]*$/i.test(op.text.trim());
  const last = more ? s.used.findLast((u) => u.scene === s.scene && u.who === op.who)?.text : undefined;
  const text = proper((last ?? op.text).trim().slice(0, 500), names);
  const aim = meant(text); // without what the hero does not do
  const idle = refrains(text);
  if (!text) return before;
  const named = adv.heroes.find((h) => text.startsWith(h.name + ' ') && !text.startsWith(h.name + ' und ich '))?.name;
  const typed = scene.examples.findIndex((e) => plain(e.text) === plain(text) && e.who === (named ?? op.who));
  const number = op.example ?? (typed < 0 ? null : typed);
  const example = number == null ? undefined : scene.examples[number];
  const hero = heroOf(adv, example?.who ?? named ?? op.who);
  const plan = readPlan(aim, scene);
  const known = example ? -1 : findKey(text, scene);
  // "ich hau Finn eine und zieh am Seil" is about the rope
  const friend = example || idle || (known >= 0 && /,| und /.test(aim)) ? null : findFriend(aim, hero, adv.heroes, foes);
  const asked = example || idle ? null : askedFriend(aim, hero, adv.heroes);
  const found = friend || asked ? -1 : known;
  const key = scene.keys?.[found];
  const heal = example || key || friend || asked ? null : readHeal(aim, hero, adv.heroes, (h) => s.hp[h.name] ?? h.hp, foes);
  const talent = !example && !key && !heal && !idle && !!namedTalent(aim, hero);
  const sound = guessSkill(text, scene.foes.length > 0);
  const spell = /feuer(pfeil|ball|blitz|strahl)|geschoss/i.test(aim);
  const said = sound === 'Angriff' && (!scene.foes.length || friend) ? (spell ? 'Arkane Kunde' : 'Athletik') : sound; // nobody to attack here
  const armed =
    scene.foes.length > 0 && !friend && !idle && !talent && hero.weapons.some((w) => aim.toLowerCase().includes(w.name.toLowerCase()));
  const guessed =
    key?.skill ?? (armed && !heal && !key && !(said && kindOf(said) === 'talk') ? 'Angriff' : null) ?? (heal ? 'Heilkunde' : said);
  const skill = example?.skill ?? (idle ? null : guessed) ?? 'Geschick';
  const attack = skill === 'Angriff';
  const foe = attack && plan.foe == null && scene.foes.length ? (scene.foeIndex ?? 0) : plan.foe;
  const weapon = attack ? findWeapon(aim, hero, plan.tool) : null;
  const wanted = example || idle || asked ? null : spendOf(s, hero, aim, weapon);
  // a blow and a drink are two turns
  const later = attack && !heal && /trank/i.test(wanted ?? '');
  const spends = later ? null : wanted;
  const left = (hero.talents.find((t) => t.name === spends)?.uses ?? 0) - (s.uses[hero.name + '|' + spends] ?? 0);
  // a spell that is paid with something else does not work any more; a hit with an empty extra still does
  const paid = !!spends && !aim.toLowerCase().includes(spends.toLowerCase().slice(0, 6));
  const empty = !!spends && left < 1 && (talent || !!heal?.sure || paid);
  const up = standing(s.foes[s.scene] ?? [], foe);
  // the one who was named is down already
  const gone = attack && foe != null && up !== foe && text.includes(scene.foes[foe]!.name) ? scene.foes[foe]!.name : '';
  const next = gone ? scene.foes[up!]!.name : '';
  const stale = !!key?.once && s.did.includes(`${s.scene}:${found}`);
  const alive = (s.foes[s.scene] ?? []).filter((hp) => hp > 0).length;
  const all = attack && alive > 1 && (meansAll(aim) || (weapon != null && !!hero.weapons[weapon]!.all));
  const sure =
    stale ||
    !!(key?.win ?? key?.no) ||
    !!heal?.sure ||
    talent ||
    !!asked ||
    empty ||
    (!example && isTrivial(text)) ||
    (weapon != null && foe != null && !!hero.weapons[weapon]!.sure);
  const chosen = example ? number : null;
  const tired = isTired(s, scene, {
    who: hero.name,
    text,
    sure,
    example: chosen,
    key: key ? found : null,
    heal: heal?.who ?? null,
    weapon,
  });
  const rules = sure ? { took: [], rest: s.waiting, mode: 0 as const, dc: 0, why: '' } : take(s.waiting, hero.name, skill);
  const base = example?.target ?? key?.target ?? (heal ? HEAL_TARGET : attack && foe != null ? scene.foeArmor : DEFAULT_TARGET);
  const action: Action = {
    ...newAction(s, op.id, op.at, hero.name),
    text: gone ? text.replaceAll(gone, next) : text,
    skill,
    tool: !friend && kindOf(skill) === 'force' && weapon == null ? plan.tool : '',
    foe: friend ? null : up,
    weapon,
    sure,
    key: key ? found : null,
    took: rules.took,
    stale,
    calm: scene.foes.length > 0 && !!sceneDone(adv, s),
    all,
    spends,
    friend: friend ?? asked,
    empty,
    heal: heal?.who ?? null,
    tired,
    target: base + (tired ? REPEAT : 0) + rules.dc,
    mode: rules.mode,
    why: [
      rules.why,
      !all && attack && scene.foes.filter((f) => text.includes(f.name)).length > 1 && 'Ein Angriff trifft nur einen.',
      heal && adv.heroes.filter((h) => text.includes(h.name)).length > 1 && 'Das hilft nur einer Person auf einmal.',
      later && 'Den Trank danach als eigenen Zug eingeben.',
      gone && `${gone} liegt schon, jetzt trifft es ${next}.`,
    ]
      .filter(Boolean)
      .join(' '),
    guess: example || key || heal || sure ? 0 : guessed ? 1 : 2,
    free: !example && !guessed,
    example: chosen,
    source: example ? 'prepared' : 'kit',
  };
  return { ...s, turn: s.turn + 1, action, waiting: rules.rest, idea: null };
}

function finish(adv: Adventure, s: State, a: Action, apply: boolean, noteId: string): State {
  const done = close(s);
  // a roll from a phone was meant for this plan
  if (a.die == null && !a.sure) return { ...done, rolls: s.rolls.filter((r) => r.who !== a.who) };
  done.seen = s.seen.map((v, i) => v || i === s.scene);
  const scene = sceneOf(adv, s);
  const o = outcomeOf(adv, scene, a);
  if (!apply || !o) return done;
  const e = o.effect ?? {};
  const undo: Undo = {
    id: noteId,
    scene: s.scene,
    hp: [],
    foes: [],
    counter: 0,
    spent: null,
    note: null,
    waiting: done.waiting.length || a.took.length ? [...a.took, ...s.waiting] : [],
    solved: s.solved[s.scene] ?? false,
    prey: s.prey ?? null,
    did: s.did,
    text: o.after,
    plan: a.foeTurn ? null : a.text,
  };
  const change = (name: string, by: number) => {
    const full = heroOf(adv, name).hp;
    const now = done.hp[name] ?? full;
    const then = clamp(now + by, 0, full);
    undo.hp.push([name, then - now]);
    done.hp = { ...done.hp, [name]: then };
  };
  if (a.spends) {
    const spent = a.who + '|' + a.spends;
    const uses = heroOf(adv, a.who).talents.find((t) => t.name === a.spends)?.uses ?? 0;
    if ((s.uses[spent] ?? 0) < uses) {
      undo.spent = spent;
      done.uses = { ...s.uses, [spent]: (s.uses[spent] ?? 0) + 1 };
    }
  }
  if (a.foeTurn) done.prey = null;
  if (e.prey) done.prey = a.who;
  if (e.self) change(a.who, e.self);
  if (a.heal && o.result !== 's') change(a.heal, damageOf(adv, scene, a));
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
    const { self, ...rest } = e.next;
    const next: Next = { ...rest, ...(self ? { who: a.who } : {}) };
    const same = (n: Next) => n.who === next.who && n.mode === next.mode && n.dc === next.dc && n.talkOnly === next.talkOnly;
    done.waiting = [...done.waiting.filter((n) => !same(n)), next].slice(-12);
  }
  const solves = a.foeTurn ? -1 : (a.key ?? findKey(a.text, scene));
  const solved = `${s.scene}:${solves}`;
  if ((e.done || (e.counter ?? 0) > 0) && scene.keys?.[solves]?.once && !s.did.includes(solved)) done.did = [...s.did, solved];
  if (e.done) done.solved = s.solved.map((v, i) => v || i === s.scene);
  // the slip keeps what the table found out; what waits for a roll stands at the portraits
  const found = o.result !== 's' && !a.foeTurn && LOOKS.test(a.skill) && !!(scene.look || a.key != null);
  const matters = !!(e.done || found || (a.key != null && a.sure && !e.counter && o.result !== 's'));
  if (matters && o.after && !s.notes.some((n) => n.text === o.after)) {
    undo.note = noteId;
    const old = s.notes.map((n) => (n.fresh ? { ...n, fresh: false } : n));
    done.notes = [{ id: noteId, text: o.after, fresh: true }, ...old].slice(0, MAX_NOTES);
  }
  done.undos = [undo, ...s.undos].slice(0, MAX_UNDOS);
  return done;
}

function undo(adv: Adventure, s: State, id?: string): State {
  const [u, ...undos] = s.undos;
  if (!u || (id && u.id !== id)) return s; // somebody else took it back already
  const used = s.used.findLastIndex((x) => x.scene === u.scene && x.text === u.plan);
  const hp = { ...s.hp };
  for (const [who, by] of u.hp.toReversed()) hp[who] = clamp((hp[who] ?? 0) - by, 0, heroOf(adv, who).hp);
  const row = [...(s.foes[u.scene] ?? [])];
  for (const [i, by] of u.foes) row[i] = clamp(row[i]! - by, 0, adv.scenes[u.scene]!.foes[i]!.hp);
  return {
    ...s,
    hp,
    foes: s.foes.map((r, i) => (i === u.scene ? row : r)),
    counters: s.counters.map((c, i) => (i === u.scene ? Math.max(0, c - u.counter) : c)),
    notes: s.notes.filter((n) => n.id !== u.note),
    used: s.used.filter((x, i) => i !== used),
    waiting: u.waiting,
    prey: u.prey,
    did: u.did,
    solved: s.solved.map((v, i) => (i === u.scene ? u.solved : v)),
    uses: u.spent ? { ...s.uses, [u.spent]: Math.max(0, (s.uses[u.spent] ?? 0) - 1) } : s.uses,
    undos,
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
      const ready = settle(adv, s);
      const alive = scene.foes.map((_, i) => i).filter((i) => ready.foes[s.scene]![i]! > 0);
      const here = adv.heroes.filter((h) => !s.away.includes(h.name) && (ready.hp[h.name] ?? h.hp) > 0);
      const who = here.find((h) => h.name === ready.prey)?.name ?? a?.who ?? (here[s.turn % here.length] ?? adv.heroes[0]!).name;
      const next = { ...newAction(s, op.id, op.at, who), foeTurn: true, foe: alive[s.turn % alive.length] ?? 0 };
      return { ...ready, turn: s.turn + 1, action: { ...next, ai: { status: 'off', since: op.at } }, idea: null };
    }
    case 'adjust': {
      if (!mine) return s;
      const patch = Object.fromEntries(Object.entries(op.patch).filter(([k]) => ADJUST_KEYS.includes(k as never)));
      const next: Action = { ...mine, ...patch };
      const extra = (x: Action) => (x.tired ? REPEAT : 0) + take(mine.took, mine.who, mine.skill).dc;
      if ('tired' in patch && !mine.foeTurn && next.tired !== mine.tired) next.target += next.tired ? REPEAT : -REPEAT;
      if ('skill' in patch && !mine.foeTurn) {
        next.guess = 0;
        next.free = false;
        next.all &&= next.skill === 'Angriff';
        if (next.skill !== 'Heilkunde') next.heal = null;
        if (next.skill === 'Angriff' && scene.foes.length) {
          next.target = scene.foeArmor + extra(next);
          next.foe = standing(s.foes[s.scene] ?? [], next.foe ?? 0);
          next.weapon = next.tool ? null : 0;
        } else if (mine.skill === 'Angriff') next.target = DEFAULT_TARGET + extra(next);
      }
      if (next.foe != null && !scene.foes[next.foe]) next.foe = null;
      if (next.weapon != null && !heroOf(adv, mine.who).weapons[next.weapon]) next.weapon = null;
      if (patch.sure) next.damage = null;
      if ('sure' in patch) next.empty = false;
      if (next.skill === 'Angriff') next.friend = null;
      if (next.heal != null && !adv.heroes.some((h) => h.name === next.heal)) next.heal = null;
      // a text from a helper was written for this foe and this kind of roll
      if (mine.ai.outcomes && (next.foe !== mine.foe || next.skill !== mine.skill)) {
        next.ai = { ...mine.ai, status: 'none', outcomes: undefined };
        if (next.source === 'ai') next.source = mine.example != null ? 'prepared' : 'kit';
      }
      if (next.skill === mine.skill) return { ...s, action: next };
      return retake(s, mine, next);
    }
    case 'who': {
      if (!a || (op.id && op.id !== a.id) || a.die != null || a.who === op.who || !adv.heroes.some((h) => h.name === op.who)) return s;
      if (a.foeTurn) return { ...s, action: { ...a, who: op.who } };
      const hero = heroOf(adv, op.who);
      // the plan names a weapon or spell of this hero: then it is another roll
      const own = hero.weapons.some((w) => a.text.toLowerCase().includes(w.name.toLowerCase()));
      const talent = a.sure && a.key == null && a.heal == null && !isTrivial(a.text);
      if ((own && a.guess && a.skill !== 'Angriff') || a.empty || a.friend || talent) {
        const again = act(
          adv,
          { ...s, action: null, waiting: [...a.took, ...s.waiting] },
          { type: 'act', id: a.id, at: a.at, who: op.who, text: a.text },
        );
        if (again.action?.who === op.who) return again;
      }
      const next = ownText({
        ...a,
        who: op.who,
        weapon: a.weapon == null || !hero.weapons.length ? null : (findWeapon(a.text, hero, a.tool) ?? 0),
      });
      next.spends = spendOf(s, hero, a.text, next.weapon);
      next.tired = isTired(s, scene, next);
      next.target += (Number(next.tired) - Number(a.tired)) * REPEAT;
      return retake(s, a, next);
    }
    case 'roll': {
      if (!mine) return s;
      // the page says which text it shows, so that an answer that arrived in between changes nothing
      const source = mine.die == null && op.source === 'ai' && mine.ai.status === 'ready' ? 'ai' : mine.source;
      const phone = s.rolls.find((r) => r.id === op.phone);
      const weapon = phone && mine.skill === 'Angriff' ? heroOf(adv, mine.who).weapons.findIndex((w) => w.name === phone.label) : -1;
      const action: Action = {
        ...mine,
        die: clamp(Math.round(op.n), 1, 20),
        source,
        damage: phone?.damage ?? mine.damage,
        weapon: weapon >= 0 ? weapon : mine.weapon,
      };
      // whatever lay there for this hero is dealt with now
      return { ...s, action, rolls: s.rolls.filter((r) => r.who !== mine.who) };
    }
    case 'finish':
      return mine ? finish(adv, s, mine, op.apply, op.note) : s;
    case 'undo':
      return undo(adv, s, op.id);
    case 'scene': {
      if (!adv.scenes[op.scene]) return s;
      if (op.scene === s.scene) return s;
      const left = settle(adv, s);
      return { ...left, scene: op.scene, idea: null, rolls: [], prey: null, waiting: left.waiting.filter((n) => !n.scene) };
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
    case 'twist':
      return s;
    case 'reset':
      return { ...freshState(adv), ai: s.ai, away: s.away };
    case 'aiWait':
      return mine && !mine.ai.outcomes ? { ...s, action: { ...mine, ai: { ...mine.ai, status: 'wait', by: op.by } } } : s;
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

const ROLL_LASTS = 45_000;
/** A phone roll that fits the open action: the same hero, the same kind of roll, and not from long ago. */
export function waitingRoll(adv: Adventure, s: State) {
  const a = s.action;
  if (!a || a.foeTurn || a.die != null || a.sure) return null;
  const weapons = heroOf(adv, a.who).weapons.map((w) => w.name);
  const fits = (label: string) => label === a.skill || label === 'W20' || (a.skill === 'Angriff' && weapons.includes(label));
  return s.rolls.find((r) => r.who === a.who && fits(r.label) && r.at >= a.at - ROLL_LASTS) ?? null;
}
