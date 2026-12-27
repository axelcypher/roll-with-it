/** The one table of this app: the adventure, the state, and everybody who watches it. */
import { readFileSync } from 'node:fs';
import { checkAdventure } from '../shared/adventure.ts';
import { freshState, reduce } from '../shared/state.ts';
import type { Adventure, ServerOp, State } from '../shared/types.ts';
import { sha } from './auth.ts';
import type { Db } from './db.ts';

const STEPS_KEPT = 200;
const DEMO = new URL('./demo.json', import.meta.url);

export class Table {
  adventure!: Adventure;
  state!: State;
  rev: number; // grows across restarts
  adventureRev: number; // the same after a restart: a page that waits with steps must not throw them away
  private begun: number; // the revision with which this evening began
  locked = ''; // why no other adventure can be loaded right now
  private watchers = new Set<(op: ServerOp | null) => void>();
  private done = new Map<string, number>(); // step -> revision, so that a repeated step counts once

  private db: Db;
  private id: string;
  constructor(db: Db, id = '') {
    this.db = db;
    this.id = id;
    this.rev = Math.max(Date.now(), Number(db.get('rev') ?? 0) + 1);
    this.adventureRev = Number(db.get('adventure_rev') ?? 0) || this.rev;
    db.setAll({ rev: String(this.rev), adventure_rev: String(this.adventureRev) });
    const saved = db.get('adventure');
    const checked = checkAdventure(JSON.parse(saved ?? readFileSync(DEMO, 'utf8')));
    if ('error' in checked) throw new Error('Das gespeicherte Abenteuer ist nicht lesbar: ' + checked.error);
    this.adventure = checked.adventure;
    this.begun = Number(db.get('evening') ?? 0) || this.adventureRev;
    const state = db.get('state');
    this.done = new Map(JSON.parse(db.get('steps') ?? '[]'));
    this.state = state ? { ...freshState(this.adventure), ...JSON.parse(state) } : freshState(this.adventure);
  }

  /**
   * Another one for every game, every loaded adventure, every rehearsal and every start from the beginning. Whoever
   * remembers something of the last request forgets it when this has changed.
   */
  get evening() {
    return sha(`${this.id}:${this.begun}`).slice(0, 12);
  }

  watch(fn: (op: ServerOp | null) => void) {
    this.watchers.add(fn);
    return () => this.watchers.delete(fn);
  }
  /** Tell everybody that something besides the state changed. */
  touch(op: ServerOp | null = null) {
    for (const fn of [...this.watchers]) fn(op);
  }

  /** Steps that are part of the state already; a page still waits for the receipt of some of them. */
  lastSteps() {
    return [...this.done.keys()].slice(-30);
  }

  apply(op: ServerOp, key?: string): number {
    const known = key && this.done.get(key);
    if (known) return known;
    const next = reduce(this.adventure, this.state, op);
    const rev = next === this.state ? this.rev : this.rev + 1;
    const done = key ? new Map([...this.done, [key, rev] as const].slice(-STEPS_KEPT)) : this.done;
    // first on disk: a step that could not be stored did not happen, and the page sends it again
    this.db.setAll({
      ...(next === this.state ? {} : { state: JSON.stringify(next), rev: String(rev) }),
      ...(op.type === 'reset' ? { evening: String(rev) } : {}),
      ...(key ? { steps: JSON.stringify([...done]) } : {}),
    });
    this.state = next;
    this.rev = rev;
    if (op.type === 'reset') this.begun = rev;
    this.done = done;
    this.touch(op);
    return this.rev;
  }

  /** Another adventure or another state on the table; `more` is stored in the same moment. */
  replace(adventure: Adventure, state: State, more: Record<string, string> = {}) {
    const rev = this.rev + 1;
    this.db.setAll({
      rev: String(rev),
      adventure_rev: String(rev),
      evening: String(rev),
      adventure: JSON.stringify(adventure),
      state: JSON.stringify(state),
      ...more,
    });
    this.adventure = adventure;
    this.state = state;
    this.rev = rev;
    this.adventureRev = rev;
    this.begun = rev;
  }

  /** Loads an adventure and starts from the beginning. The old one is kept as a backup. */
  load(raw: unknown): string | null {
    const checked = checkAdventure(raw);
    if ('error' in checked) return checked.error;
    if (this.locked) return this.locked;
    this.db.backupAdventure(JSON.stringify(this.adventure));
    this.db.backupAdventure(JSON.stringify({ state: this.state }));
    const state = { ...freshState(checked.adventure), ai: this.state.ai };
    this.replace(checked.adventure, state, { state_before: JSON.stringify(this.state) });
    this.touch();
    return null;
  }
}

/** The small adventure that comes with the app. */
export function demo(): Adventure {
  const checked = checkAdventure(JSON.parse(readFileSync(DEMO, 'utf8')));
  if ('error' in checked) throw new Error(checked.error);
  return checked.adventure;
}
