/** HeroQuest online: a board of its own where the app keeps the turns. Players only move their heroes, the DM may do everything. */
import { randomUUID } from 'node:crypto';
import {
  type Fig,
  ITEMS,
  type Quest,
  type QuestOp,
  type QuestView,
  type Scene,
  acts,
  isOpen,
  nameOf,
  openBlow,
  planMoves,
  pub,
  roomAt,
  sides,
  sight,
  squares,
  uncover,
} from '../shared/quest.ts';
import {
  type Online,
  type Wish,
  advance,
  doorsAt,
  everybody,
  newRound,
  onlineOf,
  settled,
  stepsOf,
  targets,
  trapsAt,
  wayTo,
  watchers,
} from '../shared/quest-online.ts';
import { SEARCHES, hiddenAt, roomText } from '../shared/quest-rooms.ts';
import { MAX_DICE } from '../shared/quest-dice.ts';
import type { Db } from './db.ts';
import { type Actor, QuestBoard } from './quest.ts';

type Seat = { who: string; name: string };
type Sq = [number, number];
const DM_ONLY = 'Das macht online der DM.';
const NOT_YOURS = 'Das ist nicht dein Held.';
const MAX_LEFT = 99;
const whole = (v: unknown, min: number, max: number) =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : null;

export class OnlineBoard extends QuestBoard {
  private cost: Partial<Online> | null = null; // goes into the next step, whatever that is

  constructor(db: Db) {
    super(db);
    // photos and helpers belong to the real board
    if (this.q.want !== 'hand') this.save({ want: 'hand' });
  }
  /** Nobody plays here without a DM; who that is, the table knows. */
  override get hasDm() {
    return true;
  }

  // --- who plays whom; apart from the game, so that no step back and no other adventure takes a hero away from somebody ---
  private get seats(): Record<string, Seat> {
    return JSON.parse(this.db.get('heroquest_seats') ?? '{}');
  }
  private seat(a: Actor, id: string, on: boolean, called = ''): boolean | string {
    const { seats } = this;
    const hero = [...this.q.figs, ...this.q.away].find((f) => f.id === id && f.side === 'held');
    if (!hero) return false;
    const now = Object.hasOwn(seats, id) ? seats[id] : undefined;
    if (on) {
      if (a.dm) return 'Helden nehmen sich die Spieler selbst.';
      if (now?.who === a.who) return true;
      if (now) return `${hero.name} spielt schon ${now.name}. Der DM kann ihn frei geben.`;
      seats[id] = { who: a.who, name: called || a.name };
    } else {
      if (!now) return true;
      if (!a.dm && now.who !== a.who) return NOT_YOURS;
      delete seats[id];
    }
    this.db.set('heroquest_seats', JSON.stringify(seats));
    this.db.addStep(a.who, a.name, `${hero.name}: ${on ? `gespielt von ${called || a.name}` : 'wieder frei'}`, '[]');
    this.tell();
    return true;
  }
  protected override page(a: Actor): QuestView {
    const view = super.page(a);
    const all = Object.entries(this.seats).filter(([id]) => [...this.q.figs, ...this.q.away].some((f) => f.id === id));
    return {
      ...view,
      online: onlineOf(this.q),
      // what the monsters are about to do is for the DM
      plan: a.dm ? view.plan : null,
      dms: super.hasDm,
      // what is done is done; only the DM goes back
      undo: a.dm ? view.undo : null,
      saves: a.dm ? view.saves : [],
      table: {
        seats: Object.fromEntries(all.map(([id, s]) => [id, s.name])),
        mine: a.dm ? [] : all.filter(([, s]) => s.who === a.who).map(([id]) => id),
      },
    };
  }

  // --- the turns ---
  protected override step(a: Actor, what: string, next: Partial<Quest>) {
    const { q } = this;
    let to: Quest = { ...q, ...next };
    if (q.turn && q.turn !== 'monster' && !to.figs.some((f) => f.id === q.turn)) {
      // whoever was on is gone or sits out
      const rest = onlineOf(q);
      const on = advance({
        ...to,
        turn: q.turn,
        online: {
          ...rest,
          queue: rest.queue.filter((id) => to.figs.some((f) => f.id === id) || id === 'monster'),
          wishes: rest.wishes.filter((w) => to.figs.some((f) => f.id === w.hero)),
        },
      });
      to = { ...to, ...on };
    } else {
      to.online = settled(q, to);
      // whoever is next may have fallen in this very step; somebody asleep is on only because the DM said so
      const on = to.figs.find((f) => f.id === to.turn);
      if (on && to.turn !== q.turn && !on.hp) to = { ...to, ...advance(to) };
    }
    const more = this.cost;
    this.cost = null;
    if (more) to.online = { ...onlineOf(to), ...more };
    super.step(a, what, { ...next, turn: to.turn, round: to.round, online: to.online });
  }
  protected override nextRound(): Partial<Quest> {
    return newRound(this.q);
  }
  protected override after(): Partial<Quest> {
    return this.q.turn === 'monster' ? advance(this.q) : {};
  }
  private name(id: string) {
    return id === 'monster' ? 'Monster' : (this.q.figs.find((f) => f.id === id)?.name ?? '');
  }
  private next(a: Actor) {
    const { q } = this;
    // a fresh start, or the one after
    const to = q.turn ? advance(q) : { ...newRound(q), round: q.round };
    const said = to.turn ? `Am Zug: ${this.name(to.turn)}` : 'Niemand kann mehr etwas tun';
    this.step(a, to.round !== undefined && to.round !== q.round ? `Runde ${to.round}, ${said}` : said, { ...to, plan: null });
  }
  private wish(hero: Fig, text: string, more: Partial<Wish> = {}): Wish[] {
    const wish: Wish = { id: randomUUID().slice(0, 8), hero: hero.id, text, ...(hero.at && { at: hero.at }), ...more };
    return [...onlineOf(this.q).wishes, wish].slice(-20);
  }

  override apply(raw: unknown, by: Actor): boolean | string {
    this.cost = null;
    // everybody reads the name that the player chose with the hero
    const a = by.dm ? by : { ...by, name: Object.values(this.seats).find((s) => s.who === by.who)?.name ?? by.name };
    const op = raw as QuestOp;
    if (op?.type === 'seat')
      return (
        typeof op.id === 'string' &&
        this.seat(a, op.id, op.on === true, (typeof op.name === 'string' ? op.name : '').replace(/\s+/g, ' ').trim().slice(0, 20).trim())
      );
    return a.dm ? this.lead(op, a) : this.play(op, a);
  }

  /** What the DM does: everything that goes at the table, and the order of the turns. */
  private lead(op: QuestOp, a: Actor): boolean | string {
    const { q } = this;
    const now = onlineOf(q);
    const set = (what: string, to: Partial<Online>) => (this.step(a, what, { online: { ...now, ...to } }), true);
    switch (op?.type) {
      case 'want':
        return 'Online spielst du die Monster selbst oder nimmst den Vorschlag der App.';
      case 'turn':
        if (op.to !== 'next') return super.apply(op, a);
        this.next(a);
        return true;
      case 'round':
        if (q.turn || op.by !== 1) return super.apply(op, a);
        this.next(a); // nobody has begun, so this is still the first round
        return true;
      case 'fight': {
        const foe = q.figs.find((f) => f.id === op.to);
        if (foe?.side === 'held' && q.figs.some((f) => f.id === op.id && f.hid))
          return 'Die Spieler sehen dieses Monster noch nicht. Deck es auf, dann kann es angreifen.';
        return super.apply(op, a);
      }
      case 'suggest':
        this.step(a, 'Vorschlag für die Monster', { plan: this.plan('einfache Regeln', planMoves(pub(q), []).moves) });
        return true;
      case 'pause':
      case 'free': {
        if (typeof op.on !== 'boolean') return false;
        if (op.on === now[op.type]) return true;
        const said =
          op.type === 'pause' ? ['Pause', 'Es geht weiter'] : ['Die Zugregeln gelten gerade nicht', 'Die Zugregeln gelten wieder'];
        return set(said[op.on ? 0 : 1]!, { [op.type]: op.on });
      }
      case 'order': {
        const all = everybody(q);
        if (!Array.isArray(op.queue) || op.queue.length > all.length || new Set(op.queue).size !== op.queue.length) return false;
        if (!op.queue.every((id) => all.includes(id)) || !q.turn) return false;
        const said = `Reihenfolge: ${op.queue.map((id) => this.name(id)).join(', ') || 'niemand mehr in dieser Runde'}`;
        if (op.always !== true) return set(said, { queue: op.queue });
        // those of the list change places among themselves, everybody else stays where they are
        const line = [...op.queue];
        const order = all.map((id) => (op.queue.includes(id) ? line.shift()! : id));
        return set(`${said}, auch in den nächsten Runden`, { queue: op.queue, order });
      }
      case 'grant': {
        if (op.what === 'zug') {
          const hero = q.figs.find((f) => f.id === op.id && acts(f));
          if (!hero || !q.turn) return false;
          return set(`${hero.name} bekommt noch einen Zug`, { queue: [hero.id, ...now.queue.filter((id) => id !== hero.id)] });
        }
        const on = q.figs.find((f) => f.id === q.turn);
        const n = whole(op.n ?? 1, -12, 12);
        if (!on || !n) return 'Gerade ist kein Held am Zug.';
        if (op.what === 'aktion')
          return set(`${on.name}: ${n > 0 ? 'eine Aktion mehr' : 'eine Aktion weniger'}`, { acts: Math.max(0, Math.min(9, now.acts + n)) });
        if (op.what !== 'felder') return false;
        if (!now.rolled && !now.walked) {
          const extra = Math.max(-12, Math.min(MAX_LEFT, (now.extra ?? 0) + n));
          const how = extra < 0 ? `${-extra} weniger` : `${extra} mehr`;
          return set(`${on.name}: ${how} als gewürfelt`, { extra: extra || undefined });
        }
        const left = Math.max(0, Math.min(MAX_LEFT, now.left + n));
        return set(`${on.name}: ${left} Felder übrig`, { left });
      }
      case 'wishdone': {
        const wish = now.wishes.find((w) => w.id === op.id);
        if (!wish) return true;
        const wishes = now.wishes.filter((w) => w !== wish);
        const back = op.back === true;
        const what = `${this.name(wish.hero)} ${wish.text}: ${back ? 'geht nicht' : 'erledigt'}`;
        const spells = (f: Fig) => f.spells?.map((s, i) => (i === wish.spell ? { ...s, used: false } : s));
        this.step(a, what, {
          online: { ...now, wishes, ...(back && wish.act ? { acts: now.acts + 1, left: now.left + (wish.left ?? 0) } : {}) },
          ...(back && wish.spell !== undefined ? { figs: q.figs.map((f) => (f.id === wish.hero ? { ...f, spells: spells(f) } : f)) } : {}),
        });
        return true;
      }
    }
    return super.apply(op, a);
  }

  /** What a player does. Whatever is not named here belongs to the DM. */
  private play(op: QuestOp, a: Actor): boolean | string {
    const { q } = this;
    const now = onlineOf(q);
    const { seats } = this;
    const own = (id: unknown) => typeof id === 'string' && Object.hasOwn(seats, id) && seats[id]!.who === a.who;
    if (op?.type === 'ping') return super.apply({ type: 'ping', at: op.at, as: own(op.as) ? op.as : undefined }, a);
    if (now.pause) return 'Gerade ist Pause.';
    if (op?.type === 'guard') {
      const blow = openBlow(q);
      if (!blow || blow.id !== op.id) return true;
      return own(blow.to) ? super.apply({ type: 'guard', id: op.id }, a) : NOT_YOURS;
    }
    if (op?.type === 'spend' || op?.type === 'give') {
      const hero = q.figs.find((f) => f.bag?.some((g) => g.id === op.id));
      if (!hero) return 'Das ist nicht mehr da.';
      if (!own(hero.id)) return NOT_YOURS;
      if (op.type === 'spend') return super.apply({ type: 'spend', id: op.id }, a);
      if (q.turn !== hero.id && !now.free) return 'Weitergeben geht nur in deinem Zug.';
      return q.figs.some((f) => f.id === op.to && f.side === 'held') ? super.apply({ type: 'give', id: op.id, to: op.to }, a) : DM_ONLY;
    }
    const may = ['roll', 'ability', 'stride', 'walk', 'open', 'fight', 'seek', 'cast', 'disarm', 'end'];
    if (!may.includes(op?.type) || !('id' in op)) return DM_ONLY;
    const hero = q.figs.find((f) => f.id === op.id && f.side === 'held');
    if (!hero || !own(hero.id)) return NOT_YOURS;
    // dice that count for nothing, for whatever the DM asks somebody to roll
    if (op.type === 'roll') return super.apply({ type: 'roll', n: op.n, red: op.red === true, id: hero.id }, a);
    if (op.type === 'ability') return op.used === true ? super.apply(op, a) : DM_ONLY;

    if (!hero.hp && op.type !== 'end') return `${hero.name} ist gefallen.`;
    if (q.turn !== hero.id && !(now.free && op.type !== 'end'))
      return q.turn
        ? `Gerade ist ${q.turn === 'monster' ? 'der DM mit den Monstern' : this.name(q.turn)} am Zug.`
        : 'Das Spiel hat noch nicht begonnen.';
    if (openBlow(q)) return openBlow(pub(q)) ? `Erst wehrt ${openBlow(q)!.name} ab.` : 'Gleich geht es weiter, der DM ist noch dran.';
    if (op.type === 'end') {
      if (now.wishes.length) return 'Erst entscheidet der DM, was offen ist.';
      this.next(a);
      return true;
    }
    if (op.type === 'stride') {
      if (now.rolled) return true;
      if (now.walked || now.free) return 'Deine Bewegung ist vorbei.';
      const more = now.extra ?? 0;
      // somebody hired has a fixed number of squares
      if (hero.move) return this.online(a, `${hero.name} hat ${hero.move} Felder`, { rolled: true, left: Math.max(0, hero.move + more) });
      const dice = [this.die() + 1, this.die() + 1];
      this.step(a, `${hero.name} würfelt ${dice[0]! + dice[1]!} Felder`, {
        rolls: this.rolled(a, { who: hero.name, red: dice }),
        online: { ...now, rolled: true, dice, left: Math.max(0, dice[0]! + dice[1]! + more) },
      });
      return true;
    }
    if (!hero.at) return `${hero.name} steht noch nicht auf dem Brett.`;
    // what the players do not see must not show in what is refused, either
    const view = pub(q);
    const at = hero.at;
    if (op.type === 'walk') return this.walkTo(a, hero, op.to, view);
    if (op.type === 'open') return this.openDoor(a, hero, op.key, view);

    // from here on it takes the action
    if (now.acts < 1 && !now.free) return 'Deine Aktion ist schon verbraucht.';
    const took: Partial<Wish> = now.free ? {} : { act: true, ...(now.walked && now.left ? { left: now.left } : {}) };
    const spent: Partial<Online> = now.free ? {} : { acts: now.acts - 1, ...(now.walked ? { left: 0 } : {}) };
    if (op.type === 'fight') {
      const foe = targets(view, hero).find((m) => m.id === op.to);
      if (!foe) return 'Dieses Monster erreichst du von hier nicht.';
      this.cost = spent;
      const done = super.apply(
        {
          type: 'fight',
          id: hero.id,
          to: foe.id,
          attack: Math.max(1, Math.min(MAX_DICE, hero.attack)),
          defend: Math.min(MAX_DICE, foe.defend),
          after: op.after,
        },
        a,
      );
      this.cost = null;
      return done;
    }
    const room = roomAt(q.board, ...at) >= 0;
    if (op.type === 'seek') {
      if (!Object.hasOwn(SEARCHES, op.what)) return false;
      if (watchers(view, at).length) return 'Solange hier Monster stehen, könnt ihr nicht suchen.';
      const [name, , said] = SEARCHES[op.what];
      if (op.what === 'schaetze') {
        if (!room) return 'Schätze sucht ihr nur in Räumen.';
        return this.online(a, `${hero.name} sucht nach Schätzen`, {
          ...spent,
          wishes: this.wish(hero, 'sucht nach Schätzen', took),
        });
      }
      const ids = new Set(
        hiddenAt(q, at)
          .items.filter((i) => i.of === op.what)
          .map((i) => i.id),
      );
      const words = roomText(q, at).search[op.what];
      this.step(a, `${hero.name} sucht nach ${name}: ${ids.size || 'nichts'} entdeckt`, {
        items: q.items.map((i) => (ids.has(i.id) ? { ...i, hid: undefined } : i)),
        online: { ...now, ...spent },
        scene: this.scene({
          ...{ title: ids.size ? `${name} entdeckt` : `Keine ${name} entdeckt`, look: ids.size ? 'licht' : 'dunkel', hero: hero.id },
          text: (ids.size ? words?.find : words?.none) || said[ids.size ? 'find' : 'none'],
        } as Omit<Scene, 'id'>),
      });
      return true;
    }
    if (op.type === 'cast') {
      const spell = hero.spells?.find((s) => s.name === op.name && !s.used);
      if (!spell) return 'Diesen Zauber hast du nicht mehr.';
      const spells = hero.spells!.map((s) => (s === spell ? { ...s, used: true } : s));
      this.step(a, `${hero.name} zaubert: ${spell.name}`, {
        figs: q.figs.map((f) => (f === hero ? { ...f, spells } : f)),
        online: { ...now, ...spent, wishes: this.wish(hero, `zaubert: ${spell.name}`, { ...took, spell: hero.spells!.indexOf(spell) }) },
      });
      return true;
    }
    if (op.type === 'disarm') {
      const trap = trapsAt(view, hero).find((i) => i.id === op.trap);
      if (!trap) return 'Hier ist keine Falle, die du erreichst.';
      const text = `will die Falle auf ${nameOf(trap.at)} entschärfen`;
      return this.online(a, `${hero.name} ${text}`, { ...spent, wishes: this.wish(hero, text, { ...took, at: trap.at }) });
    }
    return false;
  }
  private online(a: Actor, what: string, to: Partial<Online>): true {
    this.step(a, what, { online: { ...onlineOf(this.q), ...to } });
    return true;
  }

  /** Square by square, because something may turn up on the way. */
  private walkTo(a: Actor, hero: Fig, raw: unknown, view: Quest): boolean | string {
    const { q } = this;
    const now = onlineOf(q);
    const [x, y] = Array.isArray(raw) ? raw : [];
    if (whole(x, 0, 25) === null || whole(y, 0, 18) === null) return false;
    const way = wayTo(view, hero, [x, y], stepsOf(q));
    if (!way) return now.left || now.free ? `Bis ${nameOf([x, y])} kommst du nicht.` : 'Du hast keine Felder mehr.';
    if (!way.length) return true;
    const held = new Set(q.figs.filter((f) => f !== hero && f.side === 'held' && f.at && f.hp > 0).map((f) => f.at!.join()));
    const filled = new Set([
      ...q.figs.filter((f) => f.hid && f.at && f.hp > 0).map((f) => f.at!.join()),
      ...q.items.filter((i) => i.hid && !i.edge && ITEMS[i.kind]![2]).flatMap((i) => squares(i).map((s) => s.join())),
    ]);
    const open = (k: Quest) => k.figs.filter((f) => f.side === 'monster' && !f.hid).length;
    let next = q;
    let at = hero.at!;
    let steps = 0;
    let last = { at, steps }; // where nobody else stands
    let why = '';
    let gauges = q.gauges;
    let trapped = false;
    for (const s of way) {
      if (filled.has(s.join())) {
        why = 'kommt nicht weiter';
        ({ at, steps } = last);
        break;
      }
      at = s;
      steps++;
      const free = !held.has(s.join());
      if (free) last = { at, steps };
      const before = open(next);
      const dark = sight(q.board, s).filter((o) => !isOpen(next, o));
      if (dark.length) next = uncover(next, dark, true);
      // somebody already stands there and nothing happened
      const trap = free && next.items.find((i) => i.kind === 'falle' && i.hid && !i.used && squares(i).some((o) => o.join() === s.join()));
      if (trap) {
        gauges = this.counted(trap, 1);
        next = { ...next, items: next.items.map((i) => (i === trap ? { ...i, used: true, hid: undefined } : i)) };
        why = `tritt auf ${nameOf(s)} in eine Falle`;
        trapped = true;
        break;
      }
      if (open(next) > before && free) break;
    }
    if (!steps && !why) return true;
    const moved = { ...next, figs: next.figs.map((f) => (f.id === hero.id ? { ...f, at } : f)) };
    this.step(a, `${hero.name}: ${nameOf(hero.at!)} nach ${nameOf(at)}${why ? `, ${why}` : ''}`, {
      ...{ figs: moved.figs, items: moved.items, open: moved.open, gauges },
      online: {
        ...now,
        // without the order nobody uses up the turn of somebody else
        ...(now.free ? {} : { walked: now.walked || steps > 0, left: trapped ? 0 : now.left - steps }),
        wishes: why ? this.wish({ ...hero, at }, why) : now.wishes,
      },
      ...(trapped ? { scene: this.scene({ title: 'Eine Falle!', text: `${hero.name} ${why}.`, look: 'beben', hero: hero.id }) } : {}),
    });
    return true;
  }
  /** Opening a door is no action, and whoever opens it sees what is behind. */
  private openDoor(a: Actor, hero: Fig, key: unknown, view: Quest): boolean | string {
    const { q } = this;
    const door = doorsAt(view, hero).find((d) => d.key === key);
    if (!door) return 'Du musst direkt an der Tür stehen.';
    const where = sides(door.key).map(nameOf).join('/');
    // what the DM wrote at a door may say that it is locked
    if (door.shut && q.items.some((i) => i.edge === door.key && i.note)) {
      const text = `will die Tür ${where} öffnen`;
      if (onlineOf(q).wishes.some((w) => w.hero === hero.id && w.text === text)) return true;
      return this.online(a, `${hero.name} ${text}`, { wishes: this.wish(hero, text, { at: door.to }) });
    }
    const next = { ...q, ...(door.shut ? this.doored(q, door.key, 'offen') : {}) };
    const dark = sight(q.board, door.to).filter((s: Sq) => !isOpen(next, s));
    const { figs, items, open } = dark.length ? uncover(next, dark, true) : next;
    this.step(a, `${hero.name} ${door.shut ? 'öffnet die Tür' : 'sieht durch die Tür'} ${where}`, {
      ...{ doors: next.doors, unsure: next.unsure, figs, items, open },
    });
    return true;
  }
}
