/**
 * Requests to the helpers. Every plan and every "I am out of ideas" becomes one request; it is handed to one helper at
 * a time and passed on when that helper stays silent. Nothing at the table ever waits for it.
 */
import { randomUUID } from 'node:crypto';
import { heroOf, isSoft, sceneOf } from '../shared/rules.ts';
import type { Action, Effect, Idea, Outcome, Outcomes, Result, Scene, ServerOp } from '../shared/types.ts';
import type { Db } from './db.ts';
import type { Memory } from './history.ts';
import type { Table } from './table.ts';

export const PASS_ON_MS = 20_000; // then the next helper gets the request as well
export const GIVE_UP_MS = 60_000;
export const HELPER_SEEN_MS = 45_000;
const LAST_MS = 35_000; // however many stay silent, the paid way still has time to answer
const SETTLE_MS = 1500; // a paid way waits until the plan is no longer being changed
const FRESH_MS = 10 * 60_000;
const MEMORY = 12_000; // characters of what happened so far

const WORD: Record<Result, 'klappt' | 'haken' | 'scheitert'> = { k: 'klappt', h: 'haken', s: 'scheitert' };
const RESULTS: Result[] = ['k', 'h', 's'];

interface Option {
  id: string;
  text: string; // shown to the game master
  effect: Effect;
}
export interface Request {
  id: string; // new for every request, so that an answer to an older version of the plan is recognised
  about: string; // the action or the idea at the table
  basis: string; // hero, kind of roll and foe the texts are written for
  answered: boolean;
  kind: 'aktion' | 'einfall';
  at: number;
  asked: string[]; // helpers that got it, in this order
  askedAt: number;
  closed: boolean;
  options: Record<Result, Option[]>;
  data: Record<string, unknown>;
}
export interface PushWay {
  name: string;
  last?: boolean; // costs money: only when everybody else stayed silent or nobody else is there
  ready(request?: Request): boolean; // with a request: also for exactly this one, right now
  push(request: Request): Promise<void>;
}
export type Verdict =
  { status: 'angenommen' | 'zusatz' | 'bereits_beantwortet' | 'abgeschlossen' } | { status: 'ungueltig'; feld: string; grund: string };

/** What may happen in each outcome. The app does the numbers, a helper only picks. */
export function effectOptions(scene: Scene, a: Action): Record<Result, Option[]> {
  const foe = a.foe == null ? undefined : scene.foes[a.foe];
  const attack = a.skill === 'Angriff';
  const hit = (n: number): Option[] =>
    foe && !attack ? [{ id: 'gegner', text: `${foe.name} verliert ${n} TP.`, effect: { foes: [[a.foe!, -n]] } }] : [];
  const bell: Option[] = scene.counter ? [{ id: 'zaehler', text: `${scene.counter.name}: einer mehr.`, effect: { counter: 1 } }] : [];
  const adv: Option = {
    id: 'vorteil',
    text: 'Der nächste Wurf hat Vorteil.',
    effect: { next: { mode: 1, scene: true, why: 'Vorteil von vorhin.' } },
  };
  const dis: Option = {
    id: 'nachteil',
    text: `Beim nächsten Wurf hat ${a.who} Nachteil.`,
    effect: { next: { mode: 2, self: true, why: 'Nachteil von vorhin.' } },
  };
  const self = (n: number): Option => ({ id: 'selbst', text: `${a.who} verliert ${n} TP.`, effect: { self: -n } });
  const won: Option[] = scene.outcomes.k.effect?.done
    ? [{ id: 'geschafft', text: 'Die Szene ist geschafft.', effect: { done: true } }]
    : [];
  const soft = isSoft(scene, a);
  return {
    k: [...hit(4), ...bell, ...won, adv],
    h: [...hit(2), ...bell, ...won, dis, ...(soft ? [] : [self(1)])],
    s: [dis, ...(soft ? [] : [self(2)])],
  };
}

/** Nothing around the helpers may end the evening. */
const quietly = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    console.error('helper', e);
  }
};
const short = (v: unknown, max: number, min = 1) => {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  return s.length >= min && s.length <= max ? s : null;
};
class Bad extends Error {
  field: string;
  constructor(field: string, reason: string) {
    super(reason);
    this.field = field;
  }
}
const need = (o: Record<string, unknown>, key: string, max: number, path: string, min = 1) => {
  const v = short(o[key] ?? '', max, min);
  if (v == null) throw new Bad(`${path}.${key}`, `Text mit ${min} bis ${max} Zeichen erwartet`);
  return v;
};
const object = (v: unknown, path: string) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Bad(path, 'Objekt erwartet');
  return v as Record<string, unknown>;
};
const readLines = (v: unknown, path: string) => {
  if (!Array.isArray(v) || v.length < 1 || v.length > 6) throw new Bad(path, 'Liste mit 1 bis 6 Sätzen erwartet');
  return v.map((x, i) => {
    const s = short(x, 500);
    if (s == null) throw new Bad(`${path}[${i}]`, 'Text mit 1 bis 500 Zeichen erwartet');
    return s;
  });
};

function readOutcome(raw: unknown, options: Option[], path: string): Outcome {
  const o = object(raw, path);
  const wanted = o.wirkung ?? [];
  if (!Array.isArray(wanted)) throw new Bad(`${path}.wirkung`, 'Liste erwartet');
  // an unknown effect is dropped, the text around it is still good
  const picked = [...new Set(wanted.map(String))].map((id) => options.find((x) => x.id === id)).filter((x) => !!x);
  const effect: Effect = Object.assign({}, ...picked.slice(0, 2).map((x) => x.effect));
  const note = short(o.notiz, 300) ?? '';
  const read = readLines(o.vorlesen, `${path}.vorlesen`);
  return {
    lines: read,
    question: need(o, 'frage', 300, path),
    see: short(o.sieht, 200) ?? read[0]!.slice(0, 80),
    hear: short(o.hoert, 200) ?? 'nichts Besonderes',
    one: short(o.satz, 400) ?? read[0]!,
    after: [...picked.slice(0, 2).map((x) => x.text), note].filter(Boolean).join(' ') || 'Keine weitere Folge.',
    effect: picked.length ? effect : undefined,
  };
}

const basisOf = (a: Action) => [a.who, a.skill, a.foe].join('|');

export class Broker {
  private open: Request | null = null;
  private ideaOpen: Request | null = null;
  private waiting: { name: string; give: (r: Request | null) => void }[] = [];
  private seen = new Map<string, number>();
  private timer: NodeJS.Timeout;
  pushWays: PushWay[] = [];
  /** After a start the helpers on a computer need a moment to come back, until then nothing that costs money is asked. */
  freeOnlyUntil = Date.now() + PASS_ON_MS;
  /** What was said in a rehearsal; null outside of one. */
  talk: () => string[] | null = () => null;
  /** While this says yes, nothing that costs money is asked at all. */
  freeOnly = () => false;

  private table: Table;
  private db: Db;
  constructor(table: Table, db: Db) {
    this.table = table;
    this.db = db;
    table.watch((op) => {
      this.closeOld();
      if (op) this.onOp(op);
    });
    // the server restarted while somebody was writing: that answer is lost, so ask again
    const a = table.state.action;
    if (a?.ai.status === 'wait') {
      if (table.state.ai && a.die == null && !a.sure && Date.now() - a.at < GIVE_UP_MS) this.open = this.build('aktion', a.id, a);
      else table.apply({ type: 'aiNone', id: a.id });
    }
    this.timer = setInterval(() => quietly(() => this.tick()), 1000);
    this.timer.unref();
  }
  stop() {
    clearInterval(this.timer);
    for (const w of this.waiting.splice(0)) w.give(null);
  }

  /** Somebody may have been signed out: whoever waits asks again at once, and has to show that it may. */
  wake() {
    for (const w of this.waiting.splice(0)) w.give(null);
  }
  /** The helpers go to another game: whoever waits here asks again at once and ends up there. */
  release() {
    this.wake();
    this.seen.clear();
  }

  private get requests() {
    return [this.open, this.ideaOpen].filter((r): r is Request => !!r && !r.closed && !r.answered);
  }
  current() {
    return this.requests.find((r) => Date.now() - r.at < GIVE_UP_MS) ?? null;
  }

  /** Names of everybody who could answer right now. */
  helpers(): string[] {
    const now = Date.now();
    const live = [...this.seen].filter(([, at]) => now - at < HELPER_SEEN_MS).map(([name]) => name);
    return [...new Set([...live, ...this.pushWays.filter((w) => w.ready()).map((w) => w.name)])];
  }
  private hasPuller() {
    const now = Date.now();
    return this.waiting.length > 0 || [...this.seen.values()].some((at) => now - at < HELPER_SEEN_MS);
  }

  /** Also after another adventure was loaded: what is no longer on the table needs no answer. */
  private closeOld() {
    const s = this.table.state;
    if (this.open && s.action?.id !== this.open.about) this.open.closed = true;
    if (this.ideaOpen && s.idea?.id !== this.ideaOpen.about) this.ideaOpen.closed = true;
  }
  private onOp(op: ServerOp) {
    const s = this.table.state;
    if (op.type === 'ai' && !op.on) for (const r of this.requests) r.closed = true;
    if (!s.ai) return;
    const a = s.action;
    const wantsText = op.type === 'act' || op.type === 'who' || op.type === 'adjust' || (op.type === 'ai' && op.on);
    if (wantsText && a && !a.foeTurn && a.die == null && !a.sure && !a.heal && !a.ai.outcomes) {
      const known = this.open && !this.open.closed && this.open.about === a.id ? this.open : null;
      if (known?.basis !== basisOf(a) || !known.asked.length) {
        if (this.open) this.open.closed = true;
        this.open = this.build('aktion', a.id, a);
        this.offer(this.open);
      }
    } else if (a?.sure && this.open?.about === a.id) this.open.closed = true;
    if (op.type === 'idea' && s.idea?.id === op.id) {
      if (this.ideaOpen) this.ideaOpen.closed = true;
      this.ideaOpen = this.build('einfall', op.id, null);
      this.offer(this.ideaOpen);
    }
  }

  /** After a restart, once it is known whether this is a rehearsal. */
  refresh() {
    if (this.open) this.open.data.verlauf = this.memory(MEMORY) ?? undefined;
  }
  /** What happened so far on this evening or in this rehearsal. */
  memory(max: number): Memory | null {
    const memory = this.table.memory(max);
    const talk = this.talk();
    if (!talk?.length) return memory;
    const hinweis = 'Was in dieser Übung bisher war. "gespraech" ist, was am Tisch gesagt wurde, Früheres zusammengefasst.';
    return { ereignisse: [], ...memory, hinweis: memory ? `${memory.hinweis} ${hinweis}` : hinweis, gespraech: talk };
  }

  private build(kind: Request['kind'], about: string, a: Action | null): Request {
    const id = 'a-' + randomUUID().slice(0, 13);
    const { adventure: adv, state: s } = this.table;
    const scene = sceneOf(adv, s);
    const options = a ? effectOptions(scene, a) : { k: [], h: [], s: [] };
    const hero = a ? heroOf(adv, a.who) : null;
    const now = Date.now();
    const memory = this.memory(MEMORY);
    const foes = scene.foes.map((f, i) => ({ id: `g${i}`, name: f.name, tp: s.foes[s.scene]?.[i] ?? f.hp, tp_voll: f.hp }));
    const data: Record<string, unknown> = {
      anfrage: id,
      spiel: adv.title,
      abend: this.table.evening,
      art: kind,
      frist_s: GIVE_UP_MS / 1000,
      frist_bis: new Date(now + GIVE_UP_MS).toISOString(),
      ...(a && hero
        ? {
            figur: { name: hero.name, art: hero.sub, pronomen: hero.pronoun, tp: s.hp[hero.name], tp_voll: hero.hp, ruestung: hero.armor },
            was: a.text,
            womit: a.tool || null,
            probe: a.skill,
            ziel: a.target,
            ziel_id: a.foe == null ? null : `g${a.foe}`,
            wiederholt: a.tired,
            wirkungen: Object.fromEntries(RESULTS.map((r) => [WORD[r], options[r].map((o) => ({ id: o.id, text: o.text }))])),
          }
        : {}),
      szene: {
        name: scene.name,
        vorlesbar: scene.open,
        gegner: foes,
        preis: a && scene.softPrice && isSoft(scene, a) ? scene.softPrice : scene.price,
        ...(scene.counter ? { zaehler: { name: scene.counter.name, stand: s.counters[s.scene], ziel: scene.counter.max } } : {}),
      },
      gruppe: adv.heroes.filter((h) => !s.away.includes(h.name)).map((h) => ({ name: h.name, art: h.sub, tp: s.hp[h.name] })),
      geheim: { fakten: scene.facts.map(([x, y]) => `${x}: ${y}`), merkzettel: s.notes.slice(0, 12).map((n) => n.text) },
      zuletzt: s.used.slice(-5).map((u) => u.text),
      ...(memory ? { verlauf: memory } : {}),
    };
    const basis = a ? basisOf(a) : '';
    return { id, about, basis, kind, at: now, asked: [], askedAt: now, closed: false, answered: false, options, data };
  }

  private mark(r: Request, name: string) {
    r.asked.push(name);
    r.askedAt = Date.now();
    if (r.kind === 'aktion') queueMicrotask(() => quietly(() => this.table.apply({ type: 'aiWait', id: r.about, by: name })));
  }

  /** Gives the request to one more helper: first the ones that wait on the line, then the ones that get an event. */
  private offer(r: Request) {
    const i = this.waiting.findIndex((w) => !r.asked.includes(w.name));
    if (i >= 0) {
      const [w] = this.waiting.splice(i, 1);
      this.mark(r, w!.name);
      w!.give(r);
      return;
    }
    // a laptop helper is around but busy: it gets a short head start before the event goes out
    if (!r.asked.length && this.hasPuller() && Date.now() - r.at < 3000) return;
    const way = this.pushWays.find((w) => (!w.last || this.worthMoney(r)) && w.ready(r) && !r.asked.includes(w.name));
    if (!way) return;
    const { name } = way;
    this.mark(r, name);
    way.push(r).catch(() => {
      r.askedAt = 0; // could not be delivered: pass it on with the next tick
      const a = this.table.state.action;
      if (way.last && a?.id === r.about && a.ai.status === 'wait' && a.ai.by === name)
        quietly(() => this.table.apply({ type: 'aiNone', id: r.about }));
    });
  }

  /** Somebody still waits for this answer. */
  private needed(r: Request) {
    const { action: a, idea, ai } = this.table.state;
    if (!ai || r.closed || r.answered) return false;
    return r.kind === 'aktion' ? a?.id === r.about && a.die == null && !a.sure : idea?.id === r.about && !idea.idea;
  }
  /** Needed, and nobody else gives it. */
  private worthMoney(r: Request) {
    if (this.freeOnly()) return false;
    const age = Date.now() - r.at;
    if (!this.needed(r) || age < SETTLE_MS || Date.now() < this.freeOnlyUntil) return false;
    const now = Date.now();
    const others =
      [...this.seen].some(([name, at]) => now - at < HELPER_SEEN_MS && !r.asked.includes(name)) ||
      this.pushWays.some((w) => !w.last && w.ready(r) && !r.asked.includes(w.name));
    return !others || age > LAST_MS;
  }

  private tick() {
    const now = Date.now();
    for (const r of this.requests) {
      if (now - r.at > GIVE_UP_MS) {
        if (r.kind === 'aktion' && this.table.state.action?.ai.status === 'wait') this.table.apply({ type: 'aiNone', id: r.about });
        continue; // a late answer is still welcome as an extra
      }
      const lastCall = now - r.at > LAST_MS && this.pushWays.some((w) => w.last && !r.asked.includes(w.name) && w.ready(r));
      if (!r.asked.length || now - r.askedAt > PASS_ON_MS || lastCall) this.offer(r);
    }
  }

  /** A helper waits for the next request; null after `ms`. */
  next(name: string, ms: number, signal?: AbortSignal): Promise<Request | null> {
    this.see(name);
    const now = Date.now();
    const free = this.requests.find(
      (r) => now - r.at < GIVE_UP_MS && !r.asked.includes(name) && (!r.asked.length || now - r.askedAt > PASS_ON_MS),
    );
    if (free) {
      this.mark(free, name);
      return Promise.resolve(free);
    }
    return new Promise((done) => {
      let over = false;
      const give = (r: Request | null) => {
        clearTimeout(timer);
        if (over) return; // answered already; the game may be gone since
        over = true;
        this.waiting = this.waiting.filter((w) => w !== entry);
        this.see(name);
        done(r);
      };
      const entry = { name, give };
      const timer = setTimeout(() => give(null), ms);
      signal?.addEventListener('abort', () => give(null), { once: true });
      this.waiting.push(entry);
    });
  }
  see(name: string) {
    const known = this.helpers().includes(name);
    this.seen.set(name, Date.now());
    if (!known) this.table.touch();
  }

  answer(name: string, id: unknown, raw: Record<string, unknown>): Verdict {
    const r = [this.open, this.ideaOpen].find((x) => x?.id === id);
    if (!r) return { status: 'abgeschlossen' };
    const s = this.table.state;
    const late = Date.now() - r.at > GIVE_UP_MS;
    try {
      if (r.kind === 'einfall') {
        const o = object(raw.einfall, 'einfall');
        const idea: Idea = { lines: readLines(o.vorlesen, 'einfall.vorlesen'), question: need(o, 'frage', 300, 'einfall') };
        if (s.idea?.id !== r.about || r.closed) return { status: 'abgeschlossen' };
        if (s.idea.idea) return { status: 'bereits_beantwortet' };
        this.table.apply({ type: 'ideaAnswer', id: r.about, by: name, idea });
      } else {
        const o = object(raw.ausgaenge, 'ausgaenge');
        const outcomes = Object.fromEntries(
          RESULTS.map((k) => [k, readOutcome(o[WORD[k]], r.options[k], `ausgaenge.${WORD[k]}`)]),
        ) as Outcomes;
        const a = s.action;
        if (a?.id !== r.about || r.closed || Date.now() - r.at > FRESH_MS) return { status: 'abgeschlossen' };
        if (a.ai.outcomes) return { status: 'bereits_beantwortet' };
        this.table.apply({ type: 'aiAnswer', id: r.about, by: name, outcomes });
      }
    } catch (e) {
      if (e instanceof Bad) return { status: 'ungueltig', feld: e.field, grund: e.message };
      throw e;
    }
    r.answered = true;
    this.db.addTime(name, Date.now() - r.at);
    return { status: late || s.action?.die != null ? 'zusatz' : 'angenommen' };
  }
}
