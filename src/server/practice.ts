/**
 * A rehearsal: models from the subscriptions of the game master sit at the table as players. They see what a phone
 * shows and what was said, nothing else. The real evening is put aside before and comes back afterwards.
 */
import { randomUUID } from 'node:crypto';
import { announce } from '../shared/announce.ts';
import { type Throw, throwAsked, throwSkill, throwWeapon } from '../shared/dice.ts';
import { fill, outcomeOf, sceneOf } from '../shared/rules.ts';
import { freshState, waitingRoll } from '../shared/state.ts';
import type { Adventure, State } from '../shared/types.ts';
import type { LeadView, Pace, PlayerView, RoomView, Said } from '../shared/views.ts';
import { checkAdventure } from '../shared/adventure.ts';
import { ASK, FOE_CALL } from '../shared/words.ts';
import { CAST, type Model, NOTES, type Provider, STAND_IN, URGES, type Why, systemOf, taskOf } from './cast.ts';
import type { Db } from './db.ts';
import type { Entry } from './history.ts';
import { type Table, demo } from './table.ts';

// The brakes: the subscriptions are also needed for other things.
export const MAX_DAY: Record<Provider, number> = { claude: 600, codex: 250 }; // Codex sends far more along with every answer
export const MAX_HOUR = 300;
export const SILENCE_MS = 8 * 60_000; // nothing from the game master for so long: everybody stops
const UNWATCHED_MS = 20_000; // the page of the chat room is closed
const JOB_MS = 60_000;
const UNASKED_JOB_MS = 20_000; // no computer took it
const SEEN_MS = 45_000;
const GONE_MS = 6000; // a computer that hung up may come back at once
const UNTOLD_MS = 30_000; // so long a player waits for the game master to ask for the roll, as people do
const REMIND_MS = 25_000;
const STALE_MS = 20_000; // whoever could not get a word in for so long lets it be
const MAX_TROUBLE = 5;
const EAGER_MS = 90_000; // so long nobody rolls again without being asked
const KEEP = 200; // on the page; the history has all of them
// What players remember: the newest messages word for word, everything before as chapters that a model sums up. The
// chapters only grow at the end, so that the programs can reuse what they have read already.
const VERBATIM = { messages: 80, chars: 14_000 }; // more than that becomes a chapter
const CHAPTER = 40; // messages
const RECENT = 10; // never summed up
const BOOK = 12_000; // characters of all chapters; then the older half becomes one
const CHAPTER_MAX = 3000;
const TALK = { chapters: 5000, message: 120 }; // characters for the helper at the table
const NOTES_REST_MS = 60_000;

const PACE: Record<Pace, { extra: [number, number]; chain: number; react: number; gap: [number, number]; alone: number; cut: number }> = {
  calm: { extra: [0, 1], chain: 1, react: 0.3, gap: [50_000, 90_000], alone: 1, cut: 0.4 },
  normal: { extra: [1, 2], chain: 3, react: 0.5, gap: [25_000, 50_000], alone: 3, cut: 1 },
  wild: { extra: [2, 3], chain: 5, react: 0.75, gap: [10_000, 22_000], alone: 6, cut: 1.8 },
};
export const PACES = Object.keys(PACE) as Pace[];

interface Asked {
  id: string;
  due: number;
  times: number;
  told: boolean; // everybody at the table knows about it
  rolled: boolean;
}
interface Saved {
  active: boolean;
  own: boolean;
  pace: Pace;
  run: string;
  seats: { hero: string; cast: number }[];
  rest: boolean; // the game master pressed the button for a break
  asked: [string, Asked][]; // what the app wants from whom; nobody rolls twice because of a restart
  messages: Said[];
  book: Book; // what was said before the messages that players get word for word
  last: Said[]; // the rehearsal before, in case nobody says anything in this one
  faces: Record<string, string>;
  next: number;
  day: number;
  used: Record<Provider, number>;
  hour: number[]; // when the last answers were asked for
}
/** `from`: the last message before this run began. */
interface Book {
  run: string;
  from: number;
  chapters: Chapter[];
}
interface Chapter {
  to: number; // the last message in it
  text: string;
}
interface Plan {
  at: number;
  why: Why;
}
export interface Job {
  id: string;
  hero: string;
  provider: Provider;
  model: string;
  talk: string; // the same as long as it is one conversation
  system: string;
  full: string; // everything a new conversation needs
  news: string; // enough for one that already knows everything up to `from`
  from: number;
  to: number;
}
interface Open extends Job {
  why: Why;
  at: number;
  sent: boolean;
}
interface Speech {
  hero: string;
  text: string;
  roll: string | null;
  why: Why;
  at: number;
}
/** Somebody sums up what was said, so that nobody forgets the beginning of the evening. */
interface NotesJob extends Job {
  sent: boolean;
  at: number;
  merge: number; // so many chapters become one; 0: messages become a chapter
}
type Sees = (hero: string) => PlayerView;

const RANK: Record<Why['kind'], number> = { roll: 5, named: 4, cut: 3, lead: 2, react: 1, still: 0 };

export class Practice {
  private s: Saved;
  private paused: RoomView['paused'] = '';
  private trouble = '';
  private failed = 0;
  private plans = new Map<string, Plan>();
  private jobs = new Map<string, Open>(); // one per hero
  private queue: Speech[] = [];
  private floor: { speech: Speech; id: number; from: number; until: number } | null = null;
  private chain = 0; // answers among the players since the game master spoke
  private alone = 0; // how often somebody spoke up without being asked since then
  private quietUntil = 0;
  private lastLead = 0;
  private watched = 0; // when the page was seen last
  private watchers = 0;
  private asked = new Map<string, Asked>();
  private notes: NotesJob | null = null;
  private notesFailed = 0;
  private notesFrom = 0; // not before
  private missed = new Set<string>(); // heroes that were meant and whose answer got lost
  private eager = new Map<string, number>(); // hero -> the last roll that nobody had asked for
  private lastCut = '';
  private heard = new Map<string, number>(); // hero -> the last message in their last question
  private there = ''; // the programs that the page knows about
  private waiting: { can: Provider[]; give: (j: Job | null) => void }[] = [];
  private computers = new Map<string, { can: Provider[]; at: number }>();
  private timer: NodeJS.Timeout;

  private table: Table;
  private db: Db;
  private sees: Sees;
  private now: () => number;
  private chance: () => number;
  constructor(table: Table, db: Db, sees: Sees, now = Date.now, chance = Math.random) {
    this.table = table;
    this.db = db;
    this.sees = sees;
    this.now = now;
    this.chance = chance;
    const fresh: Saved = {
      active: false,
      own: true,
      pace: 'normal',
      run: '',
      seats: [],
      rest: false,
      asked: [],
      messages: [],
      book: { run: '', from: 0, chapters: [] },
      last: [],
      faces: {},
      next: 1,
      day: 0,
      used: { claude: 0, codex: 0 },
      hour: [],
    };
    this.s = { ...fresh, ...JSON.parse(db.get('practice') || '{}') };
    this.s.messages = this.s.messages.map(({ live: _, ...m }) => m);
    // a version without chapters may have begun another rehearsal in between
    if (this.s.book.run !== this.s.run) this.s.book = { run: this.s.run, from: 0, chapters: [] };
    // stopped between a start from the beginning and what follows from it; runs of older versions have shorter names
    if (this.active && this.s.run.length === table.evening.length && this.s.run !== table.evening) this.forget();
    this.asked = new Map(this.s.asked);
    this.paused = this.active && this.s.rest ? 'hand' : '';
    this.lock();
    this.lastLead = now();
    table.watch((op) => {
      if (!this.active) return;
      if (op?.type === 'reset') this.forget();
      this.checkAsks();
    });
    this.timer = setInterval(() => {
      try {
        this.tick();
      } catch (e) {
        console.error('practice', e); // the table goes on without the players
      }
    }, 250);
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
  /** The computers go to another game. */
  release() {
    this.wake();
    this.computers.clear();
  }

  get active() {
    return this.s.active;
  }
  get heroes() {
    return this.active ? this.s.seats.map((x) => x.hero) : [];
  }
  private lock() {
    this.table.locked = this.active ? 'Gerade läuft eine Übung. Beende sie zuerst.' : '';
  }
  private save(add: Entry[] = []) {
    this.s.asked = [...this.asked];
    this.db.setAll({ practice: JSON.stringify(this.s) }, { run: this.s.run, add });
  }
  private between = ([a, b]: [number, number]) => a + this.chance() * (b - a);

  // --- begin and end ---
  /** `taken`: heroes that a person plays on a phone. */
  start(own: boolean, pace: Pace, taken: string[]): string | null {
    if (this.active) return 'Es läuft schon eine Übung.';
    const { table } = this;
    const adventure = own ? table.adventure : demo();
    const state: State = { ...freshState(adventure), ai: table.state.ai };
    if (own) state.away = table.state.away;
    const free = adventure.heroes.filter((h) => !state.away.includes(h.name) && !taken.includes(h.name));
    if (!free.length) return 'Alle Figuren sind schon vergeben.';
    // nobody works on an answer for that evening any more
    const a = table.state.action;
    const before: State = a?.ai.status === 'wait' ? { ...table.state, action: { ...a, ai: { ...a.ai, status: 'none' } } } : table.state;
    const next: Saved = {
      ...this.s,
      active: true,
      own,
      pace,
      run: table.nextEvening,
      seats: free.slice(0, CAST.length).map((h, i) => ({ hero: h.name, cast: i })),
      rest: false,
      asked: [],
      last: talked(this.s.messages) ? this.s.messages : this.s.last,
      faces: { ...this.s.faces, ...Object.fromEntries(adventure.heroes.map((h) => [h.name, h.portrait])) },
      messages: [],
      book: { run: table.nextEvening, from: 0, chapters: [] },
      next: 1,
    };
    // all in one step on the disk, so that a power cut can not lose the evening
    table.replace(adventure, state, {
      practice_before: JSON.stringify({ adventure: table.adventure, state: before, begun: table.begun }),
      practice: JSON.stringify(next),
    });
    this.s = next;
    this.lock();
    this.clear();
    this.heard.clear();
    this.asked.clear();
    this.paused = '';
    this.failed = 0;
    this.lastLead = this.now();
    this.watched = this.now();
    this.add({ who: '', kind: 'info', text: 'Alle sitzen am Tisch. Fang an, wann du willst.' });
    table.touch();
    return null;
  }

  /** The evening from before comes back as it was. The conversation stays readable until the next rehearsal. */
  end(): string | null {
    if (!this.active) return null;
    const next = { ...this.s, active: false };
    const saved = JSON.parse(this.db.get('practice_before') || 'null') as { adventure: unknown; state: State; begun?: number } | null;
    const checked = saved && checkAdventure(saved.adventure);
    // never throw the evening away: it stays on the disk until it can be read
    if (checked && 'error' in checked) return `Dein Abend liegt noch beiseite, lässt sich aber nicht lesen: ${checked.error}`;
    this.clear();
    if (!talked(this.s.messages)) next.messages = this.s.last;
    else next.messages = this.s.messages.map(({ live: _, ...m }) => m);
    const adventure: Adventure = checked ? checked.adventure : this.table.adventure;
    const state = saved && checked ? { ...freshState(adventure), ...saved.state } : freshState(adventure);
    this.table.replace(adventure, state, { practice: JSON.stringify(next), practice_before: '' }, saved?.begun);
    this.s = next;
    this.lock();
    this.table.touch();
    return null;
  }

  private clear() {
    this.plans.clear();
    this.jobs.clear();
    this.notes = null;
    this.notesFailed = 0;
    this.notesFrom = 0;
    this.missed.clear();
    this.queue = [];
    if (this.floor) this.settle(false);
    this.chain = 0;
    this.alone = 0;
    this.quietUntil = this.now() + 20_000;
  }

  /** Quiet now, but whoever was meant still answers afterwards. */
  private hush() {
    this.paused ||= 'hand'; // nobody reacts to what is broken off here
    const open = [...this.plans, ...this.jobs].filter(([, x]) => x.why.kind === 'named').map(([hero]) => hero);
    const missed = [...this.missed, ...open];
    this.clear();
    this.missed = new Set(missed);
  }

  pause(on: boolean) {
    if (!this.active) return;
    this.failed = 0;
    this.paused = on ? 'hand' : '';
    this.s = { ...this.s, rest: on };
    this.save();
    this.trouble = '';
    if (on) this.hush();
    else {
      this.lastLead = this.now();
      this.again();
    }
    this.table.touch();
  }
  setPace(pace: Pace) {
    this.s = { ...this.s, pace };
    this.save();
    this.table.touch();
  }

  // --- the game master ---
  /** The page of the chat room is open; without it nobody says anything. */
  watch() {
    this.watchers++;
    this.watched = this.now();
    return () => {
      this.watchers--;
      this.watched = this.now();
    };
  }
  /** The game master did something on the other page. */
  leadDid() {
    if (!this.active) return;
    this.lastLead = this.now();
    if (this.paused === 'silence' || (this.paused === 'limit' && !(this.spent('claude') && this.spent('codex')))) {
      this.paused = '';
      this.table.touch();
    }
  }
  say(text: string) {
    if (!this.active) return;
    this.leadDid();
    if (this.floor) this.settle(true);
    this.queue = this.queue.filter((q) => q.why.kind === 'roll');
    this.add({ who: '', kind: 'say', text });
    this.chain = 0;
    this.alone = 0;
    if (!this.paused) this.missed.clear();
    this.invite(text);
    this.table.touch();
  }
  /** Who reacts to the game master. */
  private invite(text: string) {
    const named = this.named(text, '');
    const wait = [...this.asked].filter(([hero, a]) => {
      const what = a.id.split('|')[1]!.toLowerCase();
      // others can be named as well: "Wirf Athletik, sonst landet Finn im Topf"
      return !a.rolled && (!named.length || named.includes(hero) || text.toLowerCase().includes(what));
    });
    const called = /wirf|würf|w20/i.test(text) ? wait.map(([hero]) => hero) : [];
    for (const [i, hero] of called.entries()) {
      const due = this.now() + this.between([500, 2000]) + i * 1500;
      this.asked.set(hero, { ...this.asked.get(hero)!, due, times: 0, told: true });
    }
    for (const h of named) if (!called.includes(h)) this.plan(h, { kind: 'named' }, [300, 1200]);
    if (called.length) return; // everybody waits for the number
    const { extra } = PACE[this.pace];
    const count = Math.max(named.length ? 0 : 1, Math.round(this.between(extra)));
    const later = named.length ? 1 : 0; // whoever is meant gets to answer first
    for (let i = later; i < count + later; i++) this.plan(this.pick(named), { kind: 'lead' }, [400 + i * 1500, 2000 + i * 3500]);
  }
  /** Nobody could answer the game master, because of a break or because the computer was gone: now they do. */
  private again() {
    if (!this.active || this.paused || !this.can().length) return;
    const busy = this.jobs.size || this.plans.size || this.queue.length || this.floor;
    for (const hero of this.missed) if (!this.jobs.has(hero)) this.plan(hero, { kind: 'named' }, [0, 500]);
    this.missed.clear();
    if (busy) return;
    const said = this.spoken;
    // everything since a player spoke last
    const open = said.slice(said.findLastIndex((m) => m.who) + 1);
    if (open.length) this.invite(open.map((m) => m.text).join(' '));
  }
  private lose(j: Open) {
    this.jobs.delete(j.hero);
    if (j.why.kind === 'named') this.missed.add(j.hero);
  }

  // --- who says something, and when ---
  private seat = (hero: string) => this.s.seats.find((x) => x.hero === hero)!;
  private who = (hero: string) => CAST[this.seat(hero).cast]!;
  private named(text: string, not: string) {
    const words = text.toLowerCase().split(/[^\p{L}]+/u);
    return this.heroes.filter((h) => {
      const name = h.toLowerCase().split(' ')[0]!;
      return h !== not && (words.includes(name) || words.includes(name + 's'));
    });
  }
  /** Somebody who has nothing to do right now; the last speaker rather not. */
  private pick(not: string[] = [], weight: (hero: string) => number = (h) => this.who(h).who.talk): string | null {
    const last = this.s.messages.findLast((m) => m.kind === 'say' && m.who)?.who;
    const free = this.heroes.filter(
      (h) =>
        !not.includes(h) &&
        !this.jobs.has(h) &&
        !this.plans.has(h) &&
        this.floor?.speech.hero !== h &&
        !this.queue.some((q) => q.hero === h),
    );
    const weights = free.map((h) => weight(h) * (h === last ? 0.3 : 1));
    let x = this.chance() * weights.reduce((a, b) => a + b, 0);
    return free.find((_, i) => (x -= weights[i]!) < 0) ?? free.at(-1) ?? null;
  }
  private plan(hero: string | null, why: Why, [from, to]: [number, number]) {
    if (!hero || this.paused) return;
    const old = this.plans.get(hero);
    if (old && RANK[old.why.kind] > RANK[why.kind]) return;
    this.plans.set(hero, { at: this.now() + this.between([from, to]), why });
  }

  private checkAsks() {
    for (const hero of this.heroes) {
      const ask = this.sees(hero).me?.ask ?? null;
      const old = this.asked.get(hero);
      // another kind of roll for the same plan is a new question
      const id = ask && [ask.id, ask.skill, ask.mode, ask.weapon].join('|');
      if (!ask) {
        if (!old) continue;
        this.asked.delete(hero);
        if (this.plans.get(hero)?.why.kind === 'roll') this.plans.delete(hero);
      } else if (old?.id !== id) {
        // the same plan with another skill: the game master has already said that a roll is needed
        const told = !!old?.told && old.id.split('|')[0] === ask!.id;
        // whoever was faster than the question has rolled already
        const rolled = waitingRoll(this.table.adventure, this.table.state)?.who === hero;
        this.asked.set(hero, { id: id!, due: this.now() + (told ? 2000 : UNTOLD_MS), times: 0, told, rolled });
      }
    }
  }

  tick() {
    const now = this.now();
    // the page learns that a computer is gone without waiting for something else to happen
    let changed = this.can().join() !== this.there;
    this.there = this.can().join();
    if (!this.active) {
      if (changed) this.table.touch();
      return;
    }
    let lost = false;
    for (const j of [...this.jobs.values()]) {
      if (now - j.at < (j.sent ? JOB_MS : UNASKED_JOB_MS)) continue;
      this.lose(j);
      changed = lost = true;
      if (j.sent) this.failed++;
    }
    if (this.notes && now - this.notes.at >= JOB_MS) this.noNotes(this.notes.sent);
    if (this.failed >= MAX_TROUBLE && !this.paused) this.halt('trouble', 'Es kommt keine Antwort mehr zurück.');
    if (lost) this.again();
    if (this.floor && now >= this.floor.until) {
      this.settle(false);
      changed = true;
    }
    if (this.watchers) this.watched = now;
    if (!this.paused && now - this.lastLead > SILENCE_MS) changed = this.halt('silence');
    if (!this.paused && now - this.watched < UNWATCHED_MS) {
      if (!this.floor) changed = this.speak() || changed;
      for (const [hero, a] of this.asked) {
        if (a.rolled || now < a.due || a.times > 2 || this.jobs.has(hero) || !this.can().length) continue;
        this.asked.set(hero, { ...a, due: now + REMIND_MS, times: a.times + 1, told: true });
        this.plan(hero, { kind: 'roll', again: a.times > 0 }, [0, 0]);
      }
      const { gap, alone } = PACE[this.pace];
      const busy = this.floor || this.queue.length || this.jobs.size || this.plans.size;
      if (busy) this.quietUntil = now + this.between(gap);
      else if (this.can().length && now > this.quietUntil && this.alone < alone && this.spoken.some((m) => !m.who)) {
        this.alone++;
        this.plan(this.pick(), { kind: 'still', urge: URGES[Math.floor(this.chance() * URGES.length)]! }, [0, 0]);
      }
      for (const [hero, p] of [...this.plans]) {
        if (p.at > now || this.jobs.has(hero)) continue;
        this.plans.delete(hero);
        changed = this.ask(hero, p.why) || changed;
      }
      this.takeNotes();
    }
    if (changed) this.table.touch();
  }
  private halt(why: RoomView['paused'], trouble = '') {
    this.hush();
    this.paused = why;
    this.trouble = trouble;
    return true;
  }

  // --- talking ---
  private add(m: Omit<Said, 'id' | 'at'>) {
    const id = this.s.next;
    const messages = [...this.s.messages, { id, at: this.now(), ...m }];
    // nothing goes that is not in a chapter yet, unless nobody writes chapters any more
    const kept = messages.filter((x, i) => i >= messages.length - KEEP || (x.id > this.past && i >= messages.length - 5 * KEEP));
    this.s = { ...this.s, next: id + 1, messages: kept };
    this.save([chat({ id, at: 0, ...m })]);
    return id;
  }
  /** Lets the next one speak. */
  private speak(): boolean {
    this.queue = this.queue.filter((q) => q.why.kind === 'roll' || this.now() - q.at < STALE_MS);
    const speech = this.queue.shift();
    if (!speech) return false;
    if (!speech.text) {
      this.roll(speech);
      return true;
    }
    const ms = Math.max(1200, Math.min(12_000, speech.text.length * 50));
    const id = this.add({ who: speech.hero, kind: 'say', text: speech.text });
    this.floor = { speech, id, from: this.now(), until: this.now() + ms };
    const cut = PACE[this.pace].cut;
    // a longer speech: maybe somebody can not wait
    if (speech.text.length > 80 && !speech.roll && speech.why.kind !== 'cut' && this.lastCut !== speech.hero) {
      const other = this.pick([speech.hero], (h) => this.who(h).who.cut);
      if (other && this.chance() < this.who(other).who.cut * cut) {
        const words = speech.text.split(' ');
        const said = words.slice(0, Math.ceil(words.length * 0.5)).join(' ');
        this.plan(other, { kind: 'cut', who: speech.hero, said }, [0, 200]);
      }
    }
    return true;
  }
  /** The one who speaks is done, or somebody fell into the word. */
  private settle(cut: boolean) {
    const f = this.floor!;
    this.floor = null;
    const { speech } = f;
    this.lastCut = cut ? speech.hero : '';
    if (cut) {
      const words = speech.text.split(' ');
      // enough to understand what it was about
      const part = Math.max(0.5, (this.now() - f.from) / (f.until - f.from));
      const count = Math.max(2, Math.floor(words.length * part));
      if (count < words.length) {
        const text =
          words
            .slice(0, count)
            .join(' ')
            .replace(/[\s,.;:–-]+$/, '') + ' –';
        this.s = { ...this.s, messages: this.s.messages.map((m) => (m.id === f.id ? { ...m, text, cut: true } : m)) };
        this.save();
        this.db.rewrite(this.s.run, chat({ id: f.id, at: 0, who: speech.hero, kind: 'say', text, cut: true }));
      }
    }
    this.roll(speech);
    if (this.paused || cut || speech.why.kind === 'cut') return;
    // the others have an opinion as well
    const { chain, react } = PACE[this.pace];
    if (this.chain >= chain) return;
    const named = this.named(speech.text, speech.hero).find((h) => !this.jobs.has(h));
    if (this.chance() > (named ? 0.85 : react)) return;
    this.chain++;
    this.plan(named ?? this.pick([speech.hero]), { kind: 'react', to: speech.hero }, [300, 2500]);
  }

  /** Taps on the die in the app, with the same dice as on a phone. */
  private roll({ hero: name, roll }: Speech) {
    const me = roll && this.active ? this.sees(name).me : null;
    if (!me || !roll) return;
    const { hero, ask } = me;
    const question = this.asked.get(name);
    if (ask && question?.rolled) return; // two answers were on their way
    if (!ask) {
      if (this.now() - (this.eager.get(name) ?? 0) < EAGER_MS) return;
      this.eager.set(name, this.now());
    }
    const wanted = roll.toLowerCase();
    const weapon = hero.weapons.find((w) => w.name.toLowerCase() === wanted);
    const skill = [...Object.keys(hero.skills), ...Object.keys(hero.abilities)].find((k) => k.toLowerCase() === wanted);
    let t: Throw;
    // the big die is the obvious thing to tap when the app asks
    if (ask && (!weapon || ask.skill !== 'Angriff')) t = throwAsked(hero, ask);
    else if (weapon) t = throwWeapon(hero, ask, weapon);
    else if (skill) t = throwSkill(hero, ask, skill);
    else return;
    const { text, ...rest } = t;
    if (question) this.asked.set(name, { ...question, rolled: true });
    if (this.plans.get(name)?.why.kind === 'roll') this.plans.delete(name);
    this.add({ who: name, kind: 'roll', text: `${t.label}: ${text}` });
    this.table.apply({ type: 'phone', roll: { id: randomUUID(), who: name, at: Date.now(), ...rest } });
  }

  // --- the models ---
  private get day() {
    return Math.floor((this.now() / 3_600_000 - 12) / 24); // noon to noon, so that one evening is one day
  }
  private get used(): Record<Provider, number> {
    return this.s.day === this.day ? this.s.used : { claude: 0, codex: 0 };
  }
  private can(): Provider[] {
    for (const [id, c] of this.computers) if (this.now() - c.at > SEEN_MS) this.computers.delete(id);
    return [...new Set([...this.computers.values()].flatMap((c) => c.can))].sort();
  }
  private modelOf(hero: string): Model {
    const own = this.who(hero);
    const can = this.can();
    const free = (p: Provider) => (!can.length || can.includes(p)) && this.used[p] < MAX_DAY[p];
    if (free(own.provider)) return own;
    const other = own.provider === 'claude' ? 'codex' : 'claude';
    return free(other) ? STAND_IN[other] : own;
  }

  private ask(hero: string, why: Why): boolean {
    const now = this.now();
    const { me } = this.sees(hero);
    if (!me) return false;
    if (why.kind === 'roll' && (!me.ask || this.asked.get(hero)?.rolled)) return false;
    // whoever was to be interrupted is done already
    if (why.kind === 'cut' && this.floor?.speech.hero !== why.who) return false;
    const m = this.modelOf(hero);
    if (this.spent(m.provider)) return this.halt('limit');
    const { past } = this;
    const heard = this.heard.get(hero) ?? 0;
    const from = heard < past ? -1 : heard; // some of what this one missed is in a chapter: then the talk starts anew
    const spoken = this.spoken.filter((x) => x.id !== this.floor?.id);
    const tell = (list: Said[]) => (list.length ? list.map(line).join('\n') : '(noch nichts)');
    const book = this.s.book.chapters.map((c) => c.text).join('\n');
    const recent = tell(spoken.filter((x) => x.id > past));
    // the app already asks, but nobody at the table has said so yet
    const task = taskOf(why.kind === 'roll' || this.asked.get(hero)?.told ? me : { ...me, ask: null }, why);
    const to = spoken.at(-1)?.id ?? 0;
    const others = this.table.adventure.heroes.filter((h) => h.name !== hero && !this.table.state.away.includes(h.name));
    this.jobs.set(hero, {
      id: randomUUID(),
      hero,
      provider: m.provider,
      model: m.model,
      talk: `${this.s.run}.${this.seat(hero).cast}`,
      system: systemOf(
        me,
        others.map((h) => `${h.name} (${h.sub})`),
        this.who(hero).who,
      ),
      full: `${book ? `Was früher am Abend war, das Älteste zuerst:\n${book}\n\nDanach am Tisch, Wort für Wort:` : 'Bisher am Tisch:'}\n${recent}\n\n${task}`,
      news: `Seitdem am Tisch:\n${tell(spoken.filter((x) => x.id > Math.max(from, past)))}\n\n${task}`,
      from,
      to,
      why,
      at: now,
      sent: false,
    });
    this.offer();
    return true;
  }

  // --- what players remember ---
  /** The game master starts from the beginning: nothing of what was said before has happened. */
  private forget() {
    this.floor = null; // without the roll that would have come with it
    this.clear();
    this.heard.clear();
    this.asked.clear();
    const run = this.table.evening;
    this.s = { ...this.s, run, asked: [], book: { run, from: this.s.next - 1, chapters: [] } };
    this.add({ who: '', kind: 'info', text: 'Von vorn: Die Spieler wissen nichts mehr von vorher.' });
  }
  /** The last message that is not told word for word any more. */
  private get past() {
    return this.s.book.chapters.at(-1)?.to ?? this.s.book.from;
  }
  /** What was said since this rehearsal began, or began anew. */
  private get spoken() {
    return this.s.messages.filter((m) => m.kind !== 'info' && m.id > this.s.book.from);
  }
  /** The same for the helper that writes for the game master. */
  talk(): string[] | null {
    if (!this.active) return null;
    const { chapters } = this.s.book;
    const each = Math.floor(TALK.chapters / Math.max(1, chapters.length));
    const recent = this.spoken.filter((m) => m.id > this.past).slice(-VERBATIM.messages);
    return [...chapters.map((c) => brief(c.text, each)), ...recent.map((m) => brief(line(m), TALK.message))];
  }
  /** Turns the oldest messages into a chapter as soon as there are too many to repeat them word for word. */
  private takeNotes() {
    if (this.notes || this.now() < this.notesFrom || !this.can().length) return;
    const { chapters } = this.s.book;
    const open = this.spoken.filter((m) => m.id > this.past);
    const size = open.reduce((n, m) => n + m.text.length, 0);
    let merge = 0;
    let text: string;
    let to: number;
    if (open.length > RECENT && (open.length > VERBATIM.messages || size > VERBATIM.chars)) {
      const part = open.slice(0, Math.min(CHAPTER, open.length - RECENT));
      // long texts at the end would make a chapter out of every single message
      if (part.length < RECENT && part.reduce((n, m) => n + m.text.length, 0) < VERBATIM.chars / 2) return;
      text = part.map(line).join('\n');
      to = part.at(-1)!.id;
    } else if (chapters.length > 1 && chapters.reduce((n, c) => n + c.text.length, 0) > BOOK) {
      merge = Math.ceil(chapters.length / 2);
      text = chapters
        .slice(0, merge)
        .map((c) => c.text)
        .join('\n');
      to = chapters[merge - 1]!.to;
    } else return;
    const can = this.can();
    const free = (p: Provider) => can.includes(p) && !this.spent(p);
    const m = STAND_IN[free('claude') || !free('codex') ? 'claude' : 'codex'];
    const full = `${merge ? 'Fasse diese Notizen zusammen' : 'Mitschrift'}:\n${text}`;
    this.notes = {
      ...{ id: randomUUID(), hero: '', provider: m.provider, model: m.model, talk: `${this.s.run}.notes`, system: NOTES },
      ...{ full, news: full, from: -1, to, merge, at: this.now(), sent: false },
    };
    this.offer();
  }
  private closeChapter(job: NotesJob, text: string) {
    const { book } = this.s;
    const chapters = [...(job.merge ? [] : book.chapters), { to: job.to, text }, ...(job.merge ? book.chapters.slice(job.merge) : [])];
    this.s = { ...this.s, book: { ...book, chapters } };
    this.notesFailed = 0;
    this.save();
  }
  /** `asked`: a model had its chance. After the second time the start of every message has to do. */
  private noNotes(asked: boolean) {
    const job = this.notes!;
    this.notes = null;
    if (asked && ++this.notesFailed > 1) {
      if (job.merge) {
        const old = this.s.book.chapters.slice(0, job.merge);
        return this.closeChapter(job, old.map((c) => brief(c.text, Math.floor(CHAPTER_MAX / job.merge))).join('\n'));
      }
      const part = this.spoken.filter((m) => m.id > this.past && m.id <= job.to);
      this.closeChapter(job, part.map((m) => line({ ...m, text: brief(m.text, m.who ? 60 : 140) })).join('\n'));
    } else this.notesFrom = this.now() + NOTES_REST_MS;
  }

  private offer() {
    const n = this.notes;
    const reader = n && !n.sent ? this.waiting.findIndex((w) => w.can.includes(n.provider)) : -1;
    if (n && reader >= 0 && !this.spent(n.provider)) {
      const [w] = this.waiting.splice(reader, 1);
      w!.give(this.handNotes(n));
    }
    for (const job of this.jobs.values()) {
      if (job.sent) continue;
      const i = this.waiting.findIndex((w) => w.can.includes(job.provider));
      if (i < 0) continue;
      const given = this.hand(job);
      if (!given) return;
      const [w] = this.waiting.splice(i, 1);
      w!.give(given);
    }
  }
  private get hour() {
    return this.s.hour.filter((t) => this.now() - t < 3_600_000);
  }
  private spent = (p: Provider) => this.hour.length >= MAX_HOUR || this.used[p] >= MAX_DAY[p];
  /** The nearer the limit of the hour, the less they talk, so that a rehearsal does not end in the middle. */
  private get pace(): Pace {
    const part = this.hour.length / MAX_HOUR;
    return part > 0.75 ? 'calm' : part > 0.5 && this.s.pace === 'wild' ? 'normal' : this.s.pace;
  }
  /** Counted here, where an answer is really asked for; null at the limit. */
  private hand(job: Open): Job | null {
    const other = job.provider === 'claude' ? 'codex' : 'claude';
    if (this.spent(job.provider) && !this.spent(other) && this.can().includes(other)) {
      this.jobs.delete(job.hero);
      this.ask(job.hero, job.why); // the other program takes over
      return null;
    }
    if (this.spent(job.provider)) {
      this.halt('limit');
      return null;
    }
    this.heard.set(job.hero, job.to);
    this.count(job);
    const { why: _, at: __, sent: ___, ...rest } = job;
    return rest;
  }
  private handNotes(job: NotesJob): Job {
    this.count(job);
    const { merge: _, at: __, sent: ___, ...rest } = job;
    return rest;
  }
  private count(job: Open | NotesJob) {
    job.sent = true;
    job.at = this.now();
    const used = { ...this.used };
    used[job.provider]++;
    this.s = { ...this.s, day: this.day, used, hour: [...this.hour, job.at] };
    this.save();
  }

  /** A computer waits for something to do; null after `ms`. */
  next(computer: string, can: Provider[], ms: number, signal?: AbortSignal): Promise<Job | null> {
    const before = this.can().length;
    this.computers.set(computer, { can, at: this.now() });
    if (!before) {
      // whatever the last computer was working on is lost
      for (const j of [...this.jobs.values()]) if (j.sent) this.lose(j);
      if (this.notes?.sent) this.noNotes(false);
      this.again();
    }
    const job = [...this.jobs.values()].find((j) => !j.sent && can.includes(j.provider));
    if (job) return Promise.resolve(this.hand(job));
    const n = this.notes;
    if (n && !n.sent && can.includes(n.provider) && !this.spent(n.provider)) return Promise.resolve(this.handNotes(n));
    return new Promise((done) => {
      const give = (j: Job | null) => {
        clearTimeout(timer);
        this.waiting = this.waiting.filter((w) => w !== entry);
        this.computers.set(computer, { can, at: this.now() });
        done(j);
      };
      const entry = { can, give };
      const timer = setTimeout(() => give(null), ms);
      const hungUp = () => {
        if (!this.waiting.includes(entry)) return; // it got something to do
        give(null);
        this.computers.set(computer, { can, at: this.now() - SEEN_MS + GONE_MS });
      };
      signal?.addEventListener('abort', hungUp, { once: true });
      this.waiting.push(entry);
    });
  }

  answer(id: unknown, raw: { text?: unknown; error?: unknown }): boolean {
    if (this.notes?.sent && this.notes.id === id) {
      const text = typeof raw.text === 'string' ? raw.text.trim() : '';
      // an excuse is no summary
      if (!/^- \S/m.test(text)) this.noNotes(true);
      else {
        this.closeChapter(this.notes, brief(text, CHAPTER_MAX));
        this.notes = null;
      }
      return true;
    }
    const job = [...this.jobs.values()].find((j) => j.id === id && j.sent);
    if (!job) return false; // paused, ended or too late
    this.lose(job);
    const said = typeof raw.text === 'string' ? readAnswer(raw.text, job.hero) : null;
    if (!said) {
      this.heard.delete(job.hero);
      if (++this.failed >= MAX_TROUBLE) this.halt('trouble', String(raw.error ?? 'Die Antworten sind nicht lesbar.').slice(0, 200));
      else this.again();
    } else {
      this.missed.delete(job.hero);
      this.failed = 0;
      const speech: Speech = { hero: job.hero, ...said, why: job.why, at: this.now() };
      if (speech.text || speech.roll) {
        if (job.why.kind === 'cut' && this.floor?.speech.hero === job.why.who) {
          this.settle(true);
          this.queue.unshift(speech);
        } else if (job.why.kind === 'cut') {
          // too late to interrupt, and out of place as an answer
        } else if (job.why.kind === 'roll') this.queue.unshift(speech);
        else this.queue.push(speech);
      }
    }
    this.table.touch();
    return true;
  }

  // --- what the page shows ---
  view(ears: LeadView['ears'], version: string): Omit<RoomView, 'game' | 'helpElsewhere'> {
    const { adventure: adv, state: s } = this.table;
    const now = this.now();
    const f = this.floor;
    const own = this.active
      ? (JSON.parse(this.db.get('practice_before') || 'null') as { adventure: Adventure } | null)?.adventure.title
      : adv.title;
    const { used } = this;
    return {
      active: this.active,
      paused: this.paused,
      trouble: this.trouble,
      pace: this.s.pace,
      saving: this.active && this.pace !== this.s.pace,
      table: this.table.adventureRev,
      own: this.s.own,
      titles: { own: own ?? adv.title, demo: (DEMO ??= demo().title) },
      art: sceneOf(adv, s).art,
      can: this.can(),
      players: this.heroes.flatMap((name) => {
        const hero = adv.heroes.find((h) => h.name === name);
        if (!hero) return [];
        const ask = this.sees(name).me?.ask ?? null;
        return {
          name,
          sub: hero.sub,
          portrait: hero.portrait,
          hp: s.hp[name] ?? hero.hp,
          max: hero.hp,
          model: this.modelOf(name).label,
          character: this.who(name).who.name,
          doing: f?.speech.hero === name ? ('talks' as const) : this.jobs.get(name)?.sent ? ('thinks' as const) : ('' as const),
          ask: ask && !s.rolls.some((r) => r.who === name) ? (ask.weapon ?? ask.skill) : null,
        };
      }),
      faces: this.s.faces,
      messages: this.s.messages.map((m) => (f?.id === m.id ? { ...m, live: { ms: f.until - f.from, gone: now - f.from } } : m)),
      reading: this.active ? this.reading() : null,
      rolled: this.active ? (waitingRoll(adv, s)?.who ?? null) : null,
      used: { ...used, claudeMax: MAX_DAY.claude, codexMax: MAX_DAY.codex },
      ears,
      version,
    };
  }
  /** The text that is on the other page right now, so that nobody has to type it. */
  private reading(): RoomView['reading'] {
    const { adventure: adv, state: s } = this.table;
    const scene = sceneOf(adv, s);
    const a = s.action;
    if (!a) return s.seen[s.scene] ? null : { id: 'open-' + s.scene, text: scene.open.join(' ') };
    const o = outcomeOf(adv, scene, a);
    if (waitingRoll(adv, s)) return null; // the number is there, nothing left to announce
    if (!o && a.foeTurn) return { id: 'foe-' + a.id, text: fill(scene.foe?.call ?? FOE_CALL, adv, scene, a) };
    if (!o) {
      const text = announce(adv, scene, a).filter(Boolean).join(' ');
      return { id: `ask-${a.id}-${a.skill}-${a.mode}-${a.target}`, text, ask: `${a.who}? ${ASK[a.ask % ASK.length]!}` };
    }
    return o && { id: `${a.id}-${a.source}-${a.variant}`, text: [...o.lines, o.question].join(' ') };
  }
}
let DEMO: string | undefined;
const line = (x: Said) => (x.kind === 'roll' ? `(${x.who} würfelt ${x.text})` : `${x.who || 'Leitung'}: ${x.text}`);
const brief = (t: string, max: number) => (t.length > max ? t.slice(0, max).replace(/\s\S*$/, '') + ' …' : t);
const chat = (m: Said): Entry => ({ kind: 'chat', ref: String(m.id), who: m.who, how: m.kind, text: m.text, ...(m.cut && { cut: true }) });
const talked = (list: Said[]) => list.some((m) => m.kind === 'say');

/** What a model wrote, as something a person would say. */
export function readAnswer(text: string, hero: string): { text: string; roll: string | null } | null {
  const from = text.indexOf('{');
  const to = text.lastIndexOf('}');
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text.slice(from, to + 1));
  } catch {
    return null;
  }
  if (typeof o.sagt !== 'string') return null;
  let said = o.sagt.replace(/\s+/g, ' ').trim();
  if (said.toLowerCase().startsWith(hero.toLowerCase() + ':')) said = said.slice(hero.length + 1).trim();
  if (said.length > 400) said = said.slice(0, 400).replace(/\s\S*$/, '') + ' …';
  return { text: said, roll: typeof o.wuerfelt === 'string' && o.wuerfelt.trim() ? o.wuerfelt.trim() : null };
}
