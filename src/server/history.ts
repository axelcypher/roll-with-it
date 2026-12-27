/**
 * What happened on an evening, from the first scene on. Every entry belongs to one run: an evening or a rehearsal.
 * It is kept in the database of its game, so nothing gets from one game or from a rehearsal into another evening.
 */
import { fill, outcomeOf, sceneOf } from '../shared/rules.ts';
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
      solved: boolean;
    }
  | { kind: 'idea'; ref: string; read: string[] }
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
function actionEntry(adv: Adventure, s: State, a: Action, ref: string, applied = true): Entry | null {
  const scene = sceneOf(adv, s);
  const o = outcomeOf(adv, scene, a);
  if (!o) return null;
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
    solved: applied && !!o.effect?.done,
  };
}

/** What one step adds to the history. `first`: nothing is written down yet, so the scene comes before it. */
export function logOf(adv: Adventure, s: State, next: State, op: ServerOp, first: boolean): Omit<Log, 'run'> {
  const add: Entry[] = [];
  const a = s.action;
  // whatever comes next, the outcome that was on the screen has been told
  if (a && next.action?.id !== a.id && op.type !== 'reset') {
    const byHand = op.type === 'finish';
    const entry = actionEntry(adv, s, a, byHand ? op.note : 'z-' + a.id, !byHand || op.apply);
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
    case 'ideaAnswer':
      if (next !== s) add.push({ kind: 'idea', ref: op.id, read: [...op.idea.lines, op.idea.question] });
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
      break;
  }
  if (first && add.length) add.unshift(sceneEntry(adv, s));
  return { add, gone };
}

const WORD: Record<Result, string> = { k: 'klappt', h: 'klappt mit Haken', s: 'scheitert' };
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
      const how = `${e.die == null ? 'ohne Wurf' : e.foeTurn ? 'Angriff' : e.skill}, ${WORD[e.result]}${e.applied ? '' : ', zählt nicht'}`;
      const read = detail === 3 ? e.read.join(' ') : detail === 2 ? cut(e.one, 200) : '';
      return `${what} (${how}).${read ? ' ' + read : ''}${e.solved ? ' Damit ist die Szene geschafft.' : ''}`;
    }
    case 'idea':
      return detail ? `Vorgeschlagene Wendung, vielleicht vorgelesen: ${cut(e.read.join(' '), detail === 3 ? 1000 : 160)}` : null;
    case 'note':
      return `Geheime Notiz der Leitung: ${cut(e.text, detail ? 300 : 120)}`;
    default:
      return null;
  }
}

export interface Memory {
  hinweis: string;
  ereignisse: string[];
}
/** The whole evening in at most `max` characters: the newest word for word, older things shorter and shorter. */
export function remember(entries: Entry[], max: number): Memory | null {
  const told = entries.filter((e) => tell(e, 1) != null);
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
  shorten((e) => tell(e, 1), old);
  shorten((e) => tell(e, 0), old);
  shorten((e) => (e.kind === 'scene' ? tell(e, 0) : null), old); // then only the way through the scenes is left
  shorten((e) => tell(e, 2), told.length - 1);
  return {
    hinweis:
      'Alles, was bisher passiert ist, das Älteste zuerst. Es gilt weiter. Greif Früheres auf, wenn es zum Vorhaben passt oder die Figur sich darauf bezieht. Geheime Notizen nie vorlesen lassen.',
    ereignisse: lines.filter((t): t is string => t != null),
  };
}

/** Only the end of it, for a way that should not carry so much. */
export function latest(m: Memory, max: number): Memory {
  let from = m.ereignisse.length - 1;
  for (let size = m.ereignisse[from]!.length; from > 0 && size + m.ereignisse[from - 1]!.length <= max;)
    size += m.ereignisse[--from]!.length;
  if (!from) return m;
  return { hinweis: m.hinweis + ' Hier nur das Letzte, lies_tisch zeigt den ganzen Abend.', ereignisse: m.ereignisse.slice(from) };
}

/** The outcome that is on the screen right now belongs to it as well. */
export function withOpen(entries: Entry[], adv: Adventure, s: State): Entry[] {
  const open = s.action && actionEntry(adv, s, s.action, 'open');
  return open ? [...entries, open] : entries;
}
