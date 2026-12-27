/** The table as the page sees it: the state of the server plus the own steps that are still on their way. */
import { useEffect, useMemo, useState } from 'preact/hooks';
import { reduce } from '../shared/state.ts';
import type { Adventure, Op, State } from '../shared/types.ts';
import type { LeadView } from '../shared/views.ts';
import { ApiError, api, inGame, live, uid } from './common.ts';

interface Pending {
  key: string;
  op: Op;
  game?: string;
  for?: number; // the adventure it was meant for
  rev?: number; // the server has applied it in this revision
}

export class Store {
  adventure: Adventure | null = null;
  view: LeadView | null = null;
  up = false;
  problem = ''; // why the server did not take a step
  private adventureRev = 0;
  private pending: Pending[] = [];
  private busy = false;
  private listeners = new Set<() => void>();
  private stop: () => void;

  constructor(signedOut: () => void) {
    this.pending = this.unsent();
    this.stop = live<LeadView>('/api/lead/live', {
      data: (v) => this.take(v),
      up: (up) => {
        this.up = up;
        this.tell();
        if (up) this.send();
      },
      bye: signedOut,
    });
    this.signedOut = signedOut;
  }
  private signedOut: () => void;
  private closed = false;
  close() {
    this.closed = true;
    this.stop();
  }
  listen(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  private tell() {
    for (const fn of [...this.listeners]) fn();
  }

  clearProblem() {
    this.problem = '';
    this.tell();
  }

  /** Steps of this tab that never reached the server, also after a reload. */
  private unsent(): Pending[] {
    try {
      const list = JSON.parse(sessionStorage.getItem('rwi-unsent') ?? '[]') as Pending[];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }
  private keep() {
    if (this.closed) return;
    try {
      sessionStorage.setItem('rwi-unsent', JSON.stringify(this.pending.filter((p) => p.rev == null)));
    } catch {
      // without storage they last until the page is closed
    }
  }

  private async take(v: LeadView) {
    if (this.closed) return; // or it would lead the page back into the game from before
    inGame(v.game);
    // another tab opened another game: its revisions say nothing about those of this one
    if (this.view && this.view.game !== v.game) {
      this.view = null;
      this.adventure = null;
      this.adventureRev = 0;
      this.pending = [];

      this.tell();
    }
    this.pending = this.pending.filter((p) => p.game === undefined || p.game === v.game);
    if (v.adventureRev !== this.adventureRev) {
      if (this.adventureRev) this.pending = []; // steps for another adventure
      try {
        const a = await api<{ rev: number; adventure: Adventure }>('/api/lead/adventure');
        if (this.closed) return;
        this.adventure = a.adventure;
        this.adventureRev = a.rev;
      } catch {
        setTimeout(() => this.take(this.view && this.view.game === v.game && this.view.rev > v.rev ? this.view : v), 1000);
        return;
      }
    }
    if (this.view && v.rev < this.view.rev) return;
    this.view = v;
    this.pending = this.pending.filter((p) => !v.steps.includes(p.key) && (p.rev == null || p.rev > v.rev));
    this.keep();
    this.tell();
    this.send();
  }

  get state(): State | null {
    if (!this.view || !this.adventure) return null;
    return this.pending.reduce((s, p) => reduce(this.adventure!, s, p.op), this.view.state);
  }

  do(op: Op) {
    this.pending.push({ key: uid(), op, game: this.view?.game, for: this.adventureRev });
    this.keep();
    this.tell();
    this.send();
  }

  /** One step after the other, so that the order at the table is the order on the server. */
  private async send() {
    if (this.busy || this.closed || !this.view) return; // the first view says which game this is
    this.busy = true;
    try {
      for (;;) {
        const p = this.pending.find((x) => x.rev == null);
        if (this.closed) return;
        if (!p) return;
        try {
          p.rev = (await api<{ rev: number }>('/api/lead/op', { key: p.key, op: p.op, for: p.for })).rev;
          this.pending = this.pending.filter((x) => x.rev == null || x.rev > (this.view?.rev ?? 0));
          this.keep();
        } catch (e) {
          if (this.closed) return;
          if (e instanceof ApiError && e.own && e.status === 401) return this.signedOut();
          if (e instanceof ApiError && e.own && e.status === 400) {
            this.pending = this.pending.filter((x) => x !== p);
            this.keep();
            this.problem = `Ein Schritt ging nicht durch: ${e.message}`;
            this.tell();
          } else {
            // no answer, or one from a proxy while the app restarts: the step stays until it is through
            setTimeout(() => this.send(), 1500);
            return;
          }
        }
      }
    } finally {
      this.busy = false;
    }
  }
}

export function useStore(signedOut: () => void): Store {
  const store = useMemo(() => new Store(signedOut), []);
  const [, again] = useState(0);
  useEffect(() => {
    const off = store.listen(() => again((n) => n + 1));
    again((n) => n + 1); // the first message may have come before this effect
    return () => {
      off();
      store.close();
    };
  }, [store]);
  return store;
}
