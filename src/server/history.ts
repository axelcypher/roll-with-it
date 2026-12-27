/**
 * What happened on an evening, from the first scene on. Every entry belongs to one run: an evening or a rehearsal.
 * It is kept in the database of its game, so nothing gets from one game or from a rehearsal into another evening.
 */
import { fill, outcomeOf, sceneDone, sceneOf } from '../shared/rules.ts';
import type { Action, Adventure, Result, ServerOp, State } from '../shared/types.ts';

/** `ref` names an entry that can be taken back later. */
export type Entry =
  | { kind: 'scene'; ref: string; name: string; read: string[] }
  | {
      kind: 'action';
      ref: string;
      who: string;
      foeTurn: boolean;
      text: string;
      skill: string;
      target: number;
      mode: number;
      die: number | null; // null: worked without a roll
      result: Result;
      applied: boolean;
      read: string[];
      one: string;
      after: string; // only for the game master
      fell: string[]; // who has no hit points left after this, heroes and foes
      rose: string[];
      solved: boolean;
    }
  | { kind: 'fall'; ref: string; who: string; up: boolean } // by hand
  | { kind: 'win'; ref: string } // by hand; the number of the scene
  | { kind: 'twist'; ref: string; read: string[] }
  | { kind: 'note'; ref: string; text: string }
  | { kind: 'roll'; ref: string; who: string; label: string; n: number; damage?: number }
  | { kind: 'change'; ref: string; op: ServerOp } // set by hand
  | { kind: 'chat'; ref: string; who: string; how: string; text: string; cut?: boolean };
export interface Log {
  run: string;
  add: Entry[];
  gone?: { kind: Entry['kind']; ref: string };
}

const sceneEntry = (adv: Adventure, s: State): Entry => {
  const scene = sceneOf(adv, s);
  return { kind: 'scene', ref: String(s.scene), name: scene.name, read: s.seen[s.scene] ? [] : scene.open };
};
/** Everybody who is down, by name; foes that share a name get a number. */
const downOf = (adv: Adventure, s: State, scene: number) => {
  const names = (adv.scenes[scene]?.foes ?? []).map((f) => f.name);
  const label = (name: string, i: number) => (names.indexOf(name) === names.lastIndexOf(name) ? name : `${name} (Nummer ${i + 1})`);
  return [
    ...adv.heroes.filter((h) => (s.hp[h.name] ?? h.hp) <= 0).map((h) => h.name),
    ...names.map(label).filter((_, i) => s.foes[scene]?.[i] === 0),
  ];
};
const without = (a: string[], b: string[]) => a.filter((x) => !b.includes(x));
/** `after`: the table as this outcome has left it. */
function actionEntry(adv: Adventure, s: State, a: Action, ref: string, after?: State, applied = true): Entry | null {
  const scene = sceneOf(adv, s);
  const o = outcomeOf(adv, scene, a);
  if (!o) return null;
  const before = downOf(adv, s, s.scene);
  return {
    kind: 'action',
    ref,
    who: a.who,
    foeTurn: a.foeTurn,
    text: a.foeTurn ? fill('{G}', adv, scene, a) : a.text,
    skill: a.skill,
    target: a.target,
    mode: a.mode,
    die: a.die,
    result: o.result,
    applied,
    read: [...o.lines, o.question],
    one: o.one,
    after: o.after,
    fell: after ? without(downOf(adv, after, s.scene), before) : [],
    rose: after ? without(before, downOf(adv, after, s.scene)) : [],
    solved: !!after && !sceneDone(adv, s) && !!sceneDone(adv, { ...after, scene: s.scene }),
  };
}

/** What one step adds to the history. `first`: nothing is written down yet, so the scene comes before it. */
export function logOf(adv: Adventure, s: State, next: State, op: ServerOp, first: boolean): Omit<Log, 'run'> {
  const add: Entry[] = [];
  const a = s.action;
  // whatever comes next, the outcome that was on the screen has been told
  if (a && next.action?.id !== a.id) {
    const byHand = op.type === 'finish';
    const entry = actionEntry(adv, s, a, byHand ? op.note : 'z-' + a.id, op.type === 'reset' ? undefined : next, !byHand || op.apply);
    if (entry) add.push(entry);
  }
  let gone: Log['gone'];
  switch (op.type) {
    case 'scene':
      if (next.scene !== s.scene) add.push(sceneEntry(adv, next));
      break;
    case 'note':
      if (next !== s) add.push({ kind: 'note', ref: op.id, text: next.notes[0]!.text });
      break;
    case 'noteDel':
      gone = { kind: 'note', ref: op.id };
      break;
    case 'undo':
      if (next.undos.length < s.undos.length) gone = { kind: 'action', ref: s.undos[0]!.id };
      break;
    case 'twist':
      add.push({ kind: 'twist', ref: '', read: op.read });
      break;
    case 'phone':
      add.push({ kind: 'roll', ref: op.roll.id, who: op.roll.who, label: op.roll.label, n: op.roll.n, damage: op.roll.damage });
      break;
    case 'hp':
    case 'foeHp':
    case 'counter':
    case 'use':
    case 'away':
      if (next !== s) add.push({ kind: 'change', ref: '', op });
      if (op.type === 'hp' || op.type === 'foeHp') {
        const scene = op.type === 'foeHp' ? op.scene : s.scene;
        const [was, is] = [downOf(adv, s, scene), downOf(adv, next, scene)];
        for (const who of without(is, was)) add.push({ kind: 'fall', ref: '', who, up: false });
        for (const who of without(was, is)) add.push({ kind: 'fall', ref: '', who, up: true });
      }
      if (next !== s && (op.type === 'foeHp' || op.type === 'counter')) {
        const scene = op.type === 'foeHp' ? op.scene : s.scene;
        if (!sceneDone(adv, { ...s, scene }) && sceneDone(adv, { ...next, scene })) add.push({ kind: 'win', ref: String(scene) });
      }
      break;
  }
  if (first && add.length) add.unshift(sceneEntry(adv, s));
  return { add, gone };
}

const WORD: Record<Result, string> = { k: 'klappt', h: 'klappt mit Haken', s: 'scheitert' };
const FOE_WORD: Record<Result, string> = { k: 'daneben', h: 'daneben', s: 'trifft' }; // its luck is the bad luck of the hero
const cut = (t: string, max: number) => (t.length > max ? t.slice(0, max).replace(/\s\S*$/, '') + ' …' : t);
const LATEST = 4; // so many of the newest entries come with every word that was read aloud

/** One entry in words: 3 = every word, 2 = in one sentence, 1 = what was tried and how it went, 0 = the same, cut. */
function tell(e: Entry, detail: 0 | 1 | 2 | 3): string | null {
  switch (e.kind) {
    case 'scene': {
      const read = detail === 3 ? e.read.join(' ') : detail === 2 ? cut(e.read.join(' '), 240) : '';
      return `Szene „${e.name}“.${read ? ' Vorgelesen: ' + read : ''}`;
    }
    case 'action': {
      const what = e.foeTurn ? `${e.text} gegen ${e.who}` : `${e.who}: ${cut(e.text, detail ? 200 : 70)}`;
      const how =
        (e.foeTurn ? `Angriff ${FOE_WORD[e.result]}` : `${e.die == null ? 'ohne Wurf' : e.skill}, ${WORD[e.result]}`) +
        (e.applied ? '' : ', erzählt, aber ohne Folgen');
      const read = detail === 3 ? e.read.join(' ') : detail === 2 ? cut(e.one, 200) : '';
      return `${what} (${how}).${read ? ' ' + read : ''}${e.fell.length ? ` Danach liegt ${e.fell.join(' und ')} am Boden.` : ''}${e.rose.length ? ` Danach steht ${e.rose.join(' und ')} wieder.` : ''}${e.solved ? ' Damit ist die Szene geschafft.' : ''}`;
    }
    case 'fall':
      return e.up ? `${e.who} ist wieder auf den Beinen.` : `${e.who} geht zu Boden.`;
    case 'win':
      return 'Die Szene ist geschafft.';
    case 'twist':
      return detail ? `Kleine Wendung der Leitung: ${cut(e.read.join(' '), detail === 3 ? 1000 : 160)}` : null;
    case 'note':
      return `Geheime Notiz der Leitung: ${cut(e.text, detail ? 300 : 120)}`;
    default:
      return null;
  }
}

export interface Memory {
  hinweis: string;
  ereignisse: string[];
  gespraech?: string[]; // what was said in a rehearsal
}
/** Leaves out where the game master only looked: scenes without anything in them, and twists that made room for another one. */
const happened = (entries: Entry[]) => {
  const told: Entry[] = [];
  for (const e of entries) {
    if (tell(e, 1) == null) continue;
    if ((e.kind === 'scene' || e.kind === 'twist') && told.at(-1)?.kind === e.kind) told.pop();
    // back in the scene from before
    if (e.kind === 'scene' && told.findLast((x) => x.kind === 'scene')?.ref === e.ref) continue;
    told.push(e);
  }
  return told;
};
const weighty = (e: Entry) => e.kind === 'action' && (e.solved || e.fell.length > 0);
/** The whole evening in at most `max` characters: the newest word for word, older things shorter and shorter. */
export function remember(entries: Entry[], max: number): Memory | null {
  const told = happened(entries);
  if (!told.length) return null;
  const lines = told.map((e, i) => tell(e, i >= told.length - LATEST ? 3 : 2));
  let size = lines.reduce((n, t) => n + t!.length + 3, 0);
  const shorten = (to: (e: Entry) => string | null, until: number) => {
    for (let i = 0; i < until && size > max; i++) {
      if (lines[i] == null) continue;
      const short = to(told[i]!);
      size += short == null ? -lines[i]!.length - 3 : short.length - lines[i]!.length;
      lines[i] = short;
    }
  };
  const old = told.length - LATEST;
  const minor = (detail: 0 | 1) => (e: Entry) => tell(e, weighty(e) ? 2 : detail);
  shorten(minor(1), old);
  shorten(minor(0), old);
  shorten((e) => tell(e, 0), old);
  shorten((e) => (e.kind === 'scene' ? tell(e, 0) : null), old); // then only the way through the scenes is left
  shorten((e) => tell(e, 2), told.length - 1);
  shorten(() => null, old);
  return {
    hinweis:
      'Was bisher passiert ist, das Älteste zuerst und kürzer. Es gilt weiter. Greif Früheres auf, wenn es zum Vorhaben passt oder die Figur sich darauf bezieht. Geheime Notizen nie vorlesen lassen.',
    ereignisse: lines.filter((t): t is string => t != null),
  };
}

/** Only the end of it, for a way that should not carry so much. */
export function latest(m: Memory, max: number): Memory {
  if (m.gespraech) m = { ...m, gespraech: m.gespraech.slice(-10) };
  let from = Math.max(0, m.ereignisse.length - 1);
  if (!from) return m;
  for (let size = m.ereignisse[from]!.length; from > 0 && size + m.ereignisse[from - 1]!.length <= max;)
    size += m.ereignisse[--from]!.length;
  if (!from) return m;
  return { ...m, hinweis: m.hinweis + ' Hier nur das Letzte, lies_tisch zeigt den ganzen Abend.', ereignisse: m.ereignisse.slice(from) };
}

/** Corrections by hand and with "undo" cross each other: in the end the table is right, not what was written down. */
export function settled(entries: Entry[], adv: Adventure, s: State): Entry[] {
  const won = new Set<number>();
  // a win counts once, and only where the scene still is done
  const wins = (scene: number) => !won.has(scene) && !!adv.scenes[scene] && sceneDone(adv, { ...s, scene }) && !!won.add(scene);
  let scene = 0;
  const told = entries.flatMap((e): Entry[] => {
    if (e.kind === 'scene') scene = +e.ref;
    if (e.kind === 'win') return wins(+e.ref) ? [e] : [];
    return e.kind === 'action' && e.solved && !wins(scene) ? [{ ...e, solved: false }] : [e];
  });
  const down = new Set<string>();
  for (const e of told) {
    if (e.kind === 'fall') down[e.up ? 'delete' : 'add'](e.who);
    if (e.kind !== 'action') continue;
    for (const x of e.fell) down.add(x);
    for (const x of e.rose) down.delete(x);
  }
  const really = adv.scenes.flatMap((_, i) => downOf(adv, s, i));
  const late = (who: string[], up: boolean) => who.map((x): Entry => ({ kind: 'fall', ref: '', who: x, up }));
  return [...told, ...late(without([...down], really), true), ...late(without(downOf(adv, s, s.scene), [...down]), false)];
}
/** The outcome that is on the screen right now belongs to it as well. */
export function withOpen(entries: Entry[], adv: Adventure, s: State): Entry[] {
  const open = s.action && actionEntry(adv, s, s.action, 'open');
  return open ? [...entries, open] : entries;
}
