/** The one table of this app: the adventure, the state, and everybody who watches it. */
import { readFileSync } from 'node:fs';
import { checkAdventure } from '../shared/adventure.ts';
import { freshState, reduce } from '../shared/state.ts';
import type { Adventure, ServerOp, State } from '../shared/types.ts';
import type { Db } from './db.ts';

const DEMO = new URL('./demo.json', import.meta.url);

export class Table {
  adventure!: Adventure;
  state!: State;
  rev = Date.now(); // grows across restarts
  adventureRev = Date.now();
  private watchers = new Set<(op: ServerOp | null) => void>();
  private done = new Map<string, number>(); // step -> revision, so that a repeated step counts once

  private db: Db;
  constructor(db: Db) {
    this.db = db;
    const saved = db.get('adventure');
    const checked = checkAdventure(JSON.parse(saved ?? readFileSync(DEMO, 'utf8')));
    if ('error' in checked) throw new Error('Das gespeicherte Abenteuer ist nicht lesbar: ' + checked.error);
    this.adventure = checked.adventure;
    const state = db.get('state');
    this.state = state ? { ...freshState(this.adventure), ...JSON.parse(state) } : freshState(this.adventure);
  }

  watch(fn: (op: ServerOp | null) => void) {
    this.watchers.add(fn);
    return () => this.watchers.delete(fn);
  }
  /** Tell everybody that something besides the state changed. */
  touch(op: ServerOp | null = null) {
    for (const fn of [...this.watchers]) fn(op);
  }

  apply(op: ServerOp, key?: string): number {
    const known = key && this.done.get(key);
    if (known) return known;
    const next = reduce(this.adventure, this.state, op);
    if (next !== this.state) {
      this.state = next;
      this.rev++;
      this.db.set('state', JSON.stringify(next));
    }
    if (key) {
      this.done.set(key, this.rev);
      if (this.done.size > 1000) this.done.delete(this.done.keys().next().value!);
    }
    this.touch(op);
    return this.rev;
  }

  /** Replaces the adventure and starts from the beginning. The old one is kept as a backup. */
  load(raw: unknown): string | null {
    const checked = checkAdventure(raw);
    if ('error' in checked) return checked.error;
    this.db.backupAdventure(JSON.stringify(this.adventure));
    this.adventure = checked.adventure;
    this.db.set('adventure', JSON.stringify(checked.adventure));
    this.state = { ...freshState(this.adventure), ai: this.state.ai };
    this.db.set('state', JSON.stringify(this.state));
    this.rev++;
    this.adventureRev = this.rev;
    this.touch();
    return null;
  }
}
