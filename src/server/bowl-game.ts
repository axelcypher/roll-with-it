/** How a match of Blood Bowl runs: every roll and every question goes through a `Table`, so that a run can be repeated. */
import {
  type At,
  type Bowl,
  type BowlOp,
  COMPASS,
  FACE,
  type Face,
  MARKS,
  type Man,
  type Prompt,
  type Side,
  TEAM,
  WEATHER,
  WEATHER_TEXT,
  type Way,
  at,
  badLineup,
  beside,
  between,
  blitzWay,
  canBlock,
  canSecure,
  carrier,
  catchMod,
  catchable,
  couldScore,
  dicePower,
  dodgeMod,
  far,
  foes,
  free,
  goal,
  has,
  inside,
  isBot,
  lineup,
  loose,
  manOf,
  mirror,
  nameOf,
  need,
  onField,
  other,
  ownHalf,
  passMod,
  pickMod,
  pitchOf,
  power,
  range,
  ready,
  refresh,
  rerollsOf,
  rushNeed,
  safe,
  spot,
  stat,
  team,
  up,
  wayTo,
  ways,
} from '../shared/bowl.ts';
import { Refused } from './web.ts';

export type Question = Omit<Prompt, 'id'> & { bot: string; ms?: number };
export interface Table {
  /** `n` dice; the six faces of a block die come as 1 to 6. */
  roll(n: number, sides: 3 | 6 | 8 | 'block', why: string, by: Side): Promise<number[]>;
  /** Chance that nobody rolls for, from 0 to n - 1. */
  pick(n: number): Promise<number>;
  ask(q: Question): Promise<string>;
  show(p: Omit<Prompt, 'id'>, ms: number): Promise<void>;
  /** The board changed. */
  tick(ms: number): Promise<void>;
}
const ALL_FACES: Face[] = ['down', 'both', 'push', 'push', 'stumble', 'pow'];
const D6 = 6;

type Later = () => Promise<void>;

export class Game {
  b: Bowl;
  private t: Table;
  private halts = true;
  constructor(b: Bowl, t: Table) {
    this.b = b;
    this.t = t;
  }

  private man(id: string, side?: Side): Man {
    const m = manOf(this.b, String(id));
    if (!m || (side && m.side !== side)) throw new Refused(400, 'Diese Figur gibt es nicht.');
    return m;
  }
  log(t: string, kind: '' | 'turn' | 'big' = '', side = this.b.on) {
    this.b.log = [...this.b.log, { t, kind, side }].slice(-300);
  }
  private lose(why: string) {
    if (this.b.over) return;
    this.b.over = why;
    if (this.b.phase === 'play') this.log('Turnover: ' + why, 'big');
  }
  private holds(m: Man) {
    return carrier(this.b) === m;
  }

  // --- what people do ---
  /** Throws Refused before anything has changed, if the rules do not allow it. */
  async play(op: BowlOp) {
    const { b } = this;
    b.trail = [];
    if (op.type === 'toss') return this.toss(op.side);
    if (op.type === 'lineup' || op.type === 'lay' || op.type === 'ready') return this.setUp(op);
    if (op.type === 'endTurn' && b.shift) return this.landKick();
    if (b.phase === 'charge' && ['move', 'stand', 'block', 'blitz', 'done'].includes(op.type)) return this.charge(op);
    if (b.phase !== 'play') throw new Refused(409, 'Das geht gerade nicht.');
    if (op.type === 'endTurn') {
      const c = carrier(b);
      if (b.act) await this.finish(this.man(b.act));
      if (c && c.side === b.on && !b.over && couldScore(b, c)) {
        b.stall = true;
        await this.finish(c);
      }
      if (b.over) return this.settle();
      this.log(`${TEAM[b.on].short} beenden den Zug`);
      return this.nextTurn();
    }
    if (op.type === 'botTurn') return this.botTurn();
    if (op.type === 'td') {
      const c = carrier(b);
      if (!c || !up(c)) throw new Refused(409, 'Erst muss jemand den Ball haben.');
      return this.touchdown(c);
    }
    await this.action(op);
    await this.settle();
  }
  private async action(op: BowlOp) {
    const { b } = this;
    if (!('id' in op) || typeof op.id !== 'string') throw new Refused(400, 'Das kenne ich nicht.');
    const m = this.man(op.id, b.on);
    if (!onField(m) || m.done || m.down === 'stunned') throw new Refused(409, `${nameOf(m)} kann gerade nichts tun.`);
    const no = () => new Refused(409, 'Das geht nach den Regeln gerade nicht.');
    switch (op.type) {
      case 'move': {
        const w = wayTo(b, m, { x: Number(op.x), y: Number(op.y) });
        if (!w) throw no();
        if (await this.begin(m)) await this.walk(m, w);
        return;
      }
      case 'stand':
        if (m.down !== 'prone') throw no();
        if (await this.begin(m)) await this.stand(m);
        return;
      case 'done':
        if (await this.begin(m)) await this.finish(m);
        return;
      case 'secure':
        if (!canSecure(b, m) || !wayTo(b, m, loose(b)!)) throw no();
        if (await this.begin(m)) await this.secure(m);
        return;
      case 'block': {
        const v = this.man(op.to, other(b.on));
        if (!canBlock(m, v) || m.left !== stat(m, 'ma') || m.rush !== 2 || b.act === m.id) throw no();
        if (!(await this.begin(m))) return;
        await this.block(m, v);
        return this.finish(m);
      }
      case 'blitz': {
        const v = this.man(op.to, other(b.on));
        const w = blitzWay(b, m, v);
        if (!w) throw no();
        if (await this.begin(m)) await this.blitz(m, v, w);
        return;
      }
      case 'pass': {
        const to = { x: Number(op.x), y: Number(op.y) };
        if (!this.holds(m) || b.used.pass || (b.blitzed && b.act === m.id) || !inside(b, to) || !range(b, m, to)) throw no();
        if (!(await this.begin(m))) return;
        await this.pass(m, to);
        return this.finish(m);
      }
      case 'hand': {
        const c = this.man(op.to, b.on);
        if (!this.holds(m) || b.used.hand || (b.blitzed && b.act === m.id) || !beside(m, c) || !catchable(c)) throw no();
        if (!(await this.begin(m))) return;
        await this.hand(m, c);
        return this.finish(m);
      }
      case 'foul': {
        const v = this.man(op.to, other(b.on));
        if (b.used.foul || (b.blitzed && b.act === m.id) || !up(m) || !onField(v) || !v.down || !beside(m, v)) throw no();
        if (!(await this.begin(m))) return;
        await this.foul(m, v);
        return this.finish(m);
      }
      default:
        throw new Refused(400, 'Das kenne ich nicht.');
    }
  }
  /** False: the one who was acting before brought the turn to an end. */
  private async begin(m: Man): Promise<boolean> {
    const { b } = this;
    if (b.act === m.id) return true;
    if (b.act) await this.finish(this.man(b.act));
    if (b.over) return false;
    b.stall = b.phase === 'play' && couldScore(b, m);
    b.act = m.id;
    b.blitzed = false;
    m.marks = m.marks.filter((k) => k !== 'gouge' && k !== 'distracted');
    return true;
  }
  /** The end of an activation. Whoever could have scored without dice is in for something from the crowd. */
  private async finish(m: Man) {
    const { b } = this;
    m.done = true;
    if (b.act === m.id) b.act = null;
    const stalls = b.stall && this.holds(m) && up(m) && !b.td && !b.over;
    b.stall = false;
    if (!stalls) return;
    const turn = b.turn[b.on];
    const [w] = await this.t.roll(1, D6, `Stalling: ${nameOf(m)} hätte ohne Wurf punkten können`, m.side);
    const hit = w! >= turn;
    const text = `Ab ${turn} trifft es ihn`;
    await this.t.show({ title: hit ? 'Das Publikum wirft' : 'Das Publikum hält still', dice: [w!], text, by: m.side, who: m.id }, 1300);
    this.log(`Stalling, ${nameOf(m)}: ${w}, ab ${turn} fliegt etwas`);
    if (hit) {
      await this.goDown(m);
      this.lose(`${nameOf(m)} wird vom Publikum getroffen`);
    }
  }

  // --- rolls ---
  private offers(m: Man, skill: string, veteran: boolean): [string, string][] {
    const { b } = this;
    const all: [string, string][] = [];
    if (skill) all.push([`${skill} nutzen`, 'skill']);
    if (veteran && m.veteran === 'ready') all.push(['Veteran nutzen', 'veteran']);
    if (rerollsOf(b, m.side) > 0 && b.on === m.side && b.phase !== 'setup')
      all.push([`Team-Re-roll (noch ${rerollsOf(b, m.side)})`, 'team']);
    return all;
  }
  private pay(m: Man, how: string) {
    const { b } = this;
    if (how === 'veteran') {
      m.veteran = 'used';
      this.log(`${nameOf(m)} nutzt seinen Veteran-Wurf`);
    }
    if (how === 'team') {
      if (b.extra[m.side] > 0) b.extra[m.side]--;
      else b.rerolls[m.side]--;
      this.log('Team-Re-roll');
    }
  }
  /** A test with one die that may be rolled again. Gives the die back with it, for what a natural 1 does. */
  private async test(
    m: Man,
    title: string,
    target: number,
    mod = 0,
    more: { skill?: string; veteran?: boolean; why?: string; bot?: string } = {},
  ) {
    const wants = need(target, mod);
    for (let again = false; ; again = true) {
      const [w] = (await this.t.roll(1, D6, `${title}: ${nameOf(m)} braucht ${wants}+`, m.side)) as [number];
      const ok = w === 6 || (w !== 1 && w + mod >= target);
      const text = `${nameOf(m)} brauchte ${wants}+` + (mod && more.why ? `\n${more.why}` : '');
      const show = { title: `${title}: ${ok ? 'geschafft' : 'daneben'}`, dice: [w], text, by: m.side, who: m.id };
      const offers = ok || again ? [] : this.offers(m, more.skill ?? '', !!more.veteran);
      this.log(`${title}, ${nameOf(m)}: ${w}, gebraucht ${wants}+`, '', m.side);
      if (!offers.length) {
        await this.t.show(show, ok ? 800 : 1300);
        return { ok, w };
      }
      const how = await this.t.ask({ ...show, buttons: [...offers, ['So lassen', 'no']], bot: more.bot ?? offers[0]![1] });
      if (how === 'no') return { ok, w };
      this.pay(m, how);
    }
  }
  private minus(mod: number, what: string) {
    return mod ? `${mod} ${what}` : '';
  }

  // --- moving ---
  private async stand(m: Man) {
    if (m.down !== 'prone') return;
    m.down = '';
    m.left -= 3;
    this.log(`${nameOf(m)} steht auf`);
    await this.t.tick(300);
  }
  private async rush(m: Man, why = 'Rennen') {
    if (m.left > 0) {
      m.left--;
      return true;
    }
    m.rush--;
    return (await this.test(m, why, rushNeed(this.b))).ok;
  }
  /** False: he does not get any further. */
  private async walk(m: Man, way: Way): Promise<boolean> {
    const { b } = this;
    await this.stand(m);
    for (const o of way.path) {
      const marked = foes(b, m, m.side).length;
      const go = async () => {
        Object.assign(m, { x: o.x, y: o.y });
        await this.t.tick(150);
      };
      if (o.jump) {
        for (let i = 0; i < 2; i++)
          if (!(await this.rush(m)) && (await this.goDown(m))) return (this.lose(`${nameOf(m)} stürzt beim Rennen`), false);
        const mod = -Math.max(marked, foes(b, o, m.side).length);
        const { ok, w } = await this.test(m, 'Springen', stat(m, 'ag'), mod, { why: this.minus(mod, 'für Gegner daneben') });
        if (ok || w !== 1) await go();
        if (!ok && (await this.goDown(m))) return (this.lose(`${nameOf(m)} stürzt beim Springen`), false);
        if (!ok && w === 1) return false;
      } else {
        const ran = await this.rush(m);
        const mod = dodgeMod(b, o, m.side);
        if (!ran) {
          await go();
          if (await this.goDown(m)) return (this.lose(`${nameOf(m)} stürzt beim Rennen`), false);
        }
        if (marked) {
          const { ok } = await this.test(m, 'Ausweichen', stat(m, 'ag'), mod, { why: this.minus(mod, 'für Gegner am neuen Feld') });
          await go();
          if (!ok && (await this.goDown(m))) return (this.lose(`${nameOf(m)} stürzt beim Ausweichen`), false);
        } else await go();
      }
      const ball = loose(b);
      if (ball && ball.x === m.x && ball.y === m.y && !(await this.pickUp(m))) return false;
      if (this.scored(m)) return true;
    }
    this.log(`${nameOf(m)} läuft nach ${spot(m)}`);
    return true;
  }
  private async pickUp(m: Man): Promise<boolean> {
    const mod = pickMod(this.b, m);
    const skill = has(m, 'Sure Hands') ? 'Sure Hands' : '';
    const { ok } = await this.test(m, 'Ball aufheben', stat(m, 'ag'), mod, { skill, veteran: true, why: `${mod} für Gegner oder Regen` });
    if (ok) return this.take(m);
    await this.bounce(m);
    this.lose('Ball nicht aufgehoben');
    return false;
  }
  private take(m: Man): true {
    this.b.ball = { by: m.id };
    this.log(`${nameOf(m)} hat den Ball`, '', m.side);
    return true;
  }
  private async secure(m: Man) {
    const { b } = this;
    const ball = loose(b)!;
    b.used.secure = true;
    // the last square is not a normal pick-up
    b.ball = { ...ball, air: true };
    const way = ways(b, m).get(ball.x + ',' + ball.y)!;
    const there = await this.walk(m, way);
    b.ball = ball;
    if (!there || !up(m)) {
      if (m.x === ball.x && m.y === ball.y) await this.bounce(m);
      return this.lose('Den Ball nicht erreicht');
    }
    const { ok } = await this.test(m, 'Ball sichern', 2, b.weather === 11 ? -1 : 0, { veteran: true, why: '-1 für Regen' });
    if (ok) this.take(m);
    else {
      await this.bounce(m);
      this.lose('Ball nicht aufgehoben');
    }
    this.scored(m);
    await this.finish(m);
  }
  private scored(m: Man): boolean {
    const { b } = this;
    if (b.phase !== 'play' || !this.holds(m) || !up(m) || m.x !== goal(b, m.side)) return false;
    b.td = m.id;
    return true;
  }

  // --- the ball ---
  private async compass(why: string, by: Side): Promise<[number, number]> {
    return COMPASS[(await this.t.roll(1, 8, why, by))[0]! - 1]!;
  }
  private async bounce(o: At, deep = 0): Promise<void> {
    const from = { x: o.x, y: o.y };
    this.b.ball = from;
    const [dx, dy] = await this.compass('Der Ball springt', this.b.on);
    return this.land({ x: from.x + dx, y: from.y + dy }, { mod: -1, rests: true, from, deep });
  }
  /**
   * The ball comes down here, `from` is the last square of the pitch it passed. A bounce or a throw-in is harder to catch,
   * and only a bounce comes to rest on an empty square.
   */
  private async land(
    o: At,
    { mod = 0, rests = false, from = o, deep = 0 }: { mod?: number; rests?: boolean; from?: At; deep?: number },
  ): Promise<void> {
    const { b } = this;
    if (b.phase !== 'play' && this.outOfKick(o)) return this.touchback();
    if (!inside(b, o)) return this.throwIn(from, deep);
    b.ball = { x: o.x, y: o.y };
    await this.t.tick(260);
    const m = at(b, o.x, o.y);
    if ((!m && rests) || deep > 30) return;
    if (m && catchable(m) && (await this.catches(m, mod))) return;
    return this.bounce(o, deep + 1);
  }
  private async catches(m: Man, mod: number): Promise<boolean> {
    const all = mod + catchMod(this.b, m);
    const skill = has(m, 'Catch') ? 'Catch' : '';
    const { ok } = await this.test(m, 'Fangen', stat(m, 'ag'), all, { skill, veteran: true, why: this.minus(all, 'auf den Wurf') });
    if (!ok) return false;
    this.take(m);
    this.scored(m);
    return true;
  }
  private async throwIn(e: At, deep: number): Promise<void> {
    const { b } = this;
    const { w, h } = pitchOf(b);
    this.log('Ball im Publikum, es wirft ihn zurück');
    const inX = e.x === 0 ? 1 : e.x === w - 1 ? -1 : 0;
    const inY = e.y === 0 ? 1 : e.y === h - 1 ? -1 : 0;
    // away from the edge it left over; from a corner along one side, across or along the other
    const across: [number, number][] =
      inX && inY
        ? [[inX, 0], [inX, inY], [0, inY]] // prettier-ignore
        : inX
          ? [[inX, -1], [inX, 0], [inX, 1]] // prettier-ignore
          : [[-1, inY], [0, inY], [1, inY]]; // prettier-ignore
    const [r] = await this.t.roll(1, 3, 'Einwurf: Richtung (W6 halbiert)', b.on);
    const sevens = b.size === 'sevens';
    const dice = await this.t.roll(sevens ? 1 : 2, D6, sevens ? 'Einwurf: Weite, W6 + 2' : 'Einwurf: Weite, 2W6', b.on);
    // the square at the edge is the first one
    const steps = dice.reduce((s, d) => s + d, 0) + (sevens ? 2 : 0) - 1;
    const [dx, dy] = across[r! - 1]!;
    let [from, to] = [e, e];
    for (let i = 0; i < steps && inside(b, to); i++) [from, to] = [to, { x: to.x + dx, y: to.y + dy }];
    return this.land(to, { mod: -1, from, deep: deep + 1 });
  }

  // --- going down ---
  /** Falls or is knocked down. False: he kept his feet. */
  private async goDown(m: Man): Promise<boolean> {
    const { b } = this;
    if (has(m, 'Steady Footing') && m.side === b.on && (b.act === m.id || b.phase === 'charge')) {
      const { ok } = await this.test(m, 'Steady Footing', 6, 0, { bot: 'no' });
      if (ok) return false;
    }
    m.down = 'prone';
    const lies = loose(b);
    const had = this.holds(m) || (lies?.x === m.x && lies.y === m.y);
    await this.t.tick(260);
    await this.armour(m, 0);
    if (had) await this.bounce(m);
    return true;
  }
  /** Gives back whether a double came up. */
  private async armour(m: Man, plus: number): Promise<boolean> {
    const av = stat(m, 'av');
    const [p, q] = (await this.t.roll(
      2,
      D6,
      `Rüstung: ${nameOf(m)} hat ${av}+${plus ? `, ${plus > 0 ? '+' : ''}${plus} durch Hilfe` : ''}`,
      other(m.side),
    )) as [number, number];
    const broken = p + q + plus >= av;
    const text = `${nameOf(m)}, AV ${av}+\ngewürfelt ${p + q}${plus ? `, ${plus > 0 ? '+' : ''}${plus} durch Hilfe` : ''}`;
    await this.t.show({ title: broken ? 'Rüstung durchbrochen' : 'Rüstung hält', dice: [p, q], text, by: other(m.side), who: m.id }, 1150);
    this.log(`Rüstung ${nameOf(m)}: ${p + q} gegen ${av}+`);
    return (broken && (await this.injury(m))) || p === q;
  }
  private async injury(m: Man, crowd = false): Promise<boolean> {
    const { b } = this;
    const [p, q] = (await this.t.roll(2, D6, `Verletzung: ${nameOf(m)}`, other(m.side))) as [number, number];
    const sum = p + q;
    const thick = has(m, 'Thick Skull') && sum === 8;
    const what = sum <= 7 || thick ? 'Stunned' : sum <= 9 ? 'K. o.' : '';
    let fate = what || { 10: 'Badly Hurt', 11: 'Seriously Hurt', 12: 'Dead' }[sum]!;
    const text = `${nameOf(m)}\nVerletzungswurf ${sum}${thick ? ', Thick Skull' : ''}`;
    if (!what && b.size === 'normal') {
      const c = (await this.t.pick(16)) + 1 + (has(m, 'Decay') ? 1 : 0);
      fate = c <= 8 ? 'Badly Hurt' : c <= 10 ? 'Seriously Hurt' : c <= 12 ? 'Serious Injury' : c <= 14 ? 'Lasting Injury' : 'Dead';
    }
    await this.t.show({ title: fate, dice: [p, q], text, by: other(m.side), who: m.id }, 1250);
    this.log(`${nameOf(m)}: ${fate}`, what ? '' : 'big', other(m.side));
    if (what === 'Stunned') {
      if (crowd) m.box = 'reserve';
      else Object.assign(m, { down: 'stunned', fresh: true });
    } else {
      Object.assign(m, { box: what ? 'ko' : 'out', down: '', marks: [], fate: what ? undefined : fate });
      if (!what && has(m, 'Regeneration')) {
        const [w] = await this.t.roll(1, D6, `Regeneration: ${nameOf(m)} braucht 4+`, m.side);
        const back = w! > 3;
        const title = back ? 'Regeneration klappt' : 'Regeneration misslingt';
        await this.t.show({ title, dice: [w!], text: `${nameOf(m)} brauchte 4+`, by: m.side, who: m.id }, 1100);
        if (back) {
          Object.assign(m, { box: 'reserve', fate: undefined });
          this.log(`${nameOf(m)} setzt sich wieder zusammen`, '', m.side);
        }
      }
    }
    await this.t.tick(0);
    return p === q;
  }

  // --- blocks ---
  private async blitz(m: Man, v: Man, way: Way) {
    const { b } = this;
    b.used.blitz = true;
    b.blitzed = true;
    if (!(await this.walk(m, way)) || b.over || b.td || !up(m) || !canBlock(m, v)) return;
    if (!(await this.rush(m, 'Rennen für den Blitz')) && (await this.goDown(m))) return this.lose(`${nameOf(m)} stürzt beim Rennen`);
    await this.block(m, v, true);
  }
  private async block(m: Man, v: Man, blitz = false) {
    const { b } = this;
    let k = power(b, m, v);
    if (b.cheer[m.side]) b.cheer[m.side] = false;
    const [own, his] = [stat(m, 'st'), stat(v, 'st')];
    if (has(m, 'Dauntless') && his > own) {
      const [w] = await this.t.roll(1, D6, `Dauntless: ${nameOf(m)} braucht mehr als ${his - own}`, m.side);
      const ok = w! + own > his;
      const text = `${w} + ST ${own} gegen ST ${his}`;
      await this.t.show({ title: ok ? 'Dauntless klappt' : 'Dauntless misslingt', dice: [w!], text, by: m.side, who: m.id }, 1000);
      if (ok) k = { ...k, a: his + k.helpA, ...dicePower(his + k.helpA, k.v, m.side) };
    }
    const face = await this.faces(m, v, k, blitz);
    this.log(`${nameOf(m)} blockt ${nameOf(v)}: ${FACE[face]}`);
    const falls = async () => {
      if (await this.goDown(m)) this.lose(`${nameOf(m)} geht beim Block zu Boden`);
    };
    if (face === 'down') return falls();
    if (face === 'both') {
      for (const p of [m, v]) {
        if (!has(p, 'Wrestle')) continue;
        const text = `${nameOf(p)} hat Wrestle: beide legen sich hin, ohne Rüstungswurf`;
        const buttons: [string, string][] = [['Wrestle nutzen', 'yes'], ['Nein', 'no']]; // prettier-ignore
        // whoever has Block stands anyway
        const bot = has(p === m ? v : m, 'Block') || !has(p, 'Block') ? 'yes' : 'no';
        if ((await this.t.ask({ title: FACE.both, dice: ['both'], text, buttons, by: p.side, who: p.id, bot })) === 'no') continue;
        const c = carrier(b);
        m.down = v.down = 'prone';
        this.log('Wrestle: beide liegen');
        if (c !== m && c !== v) return;
        await this.bounce(c);
        if (c === m) this.lose('Der Ballträger liegt');
        return;
      }
      if (has(m, 'Block') && has(v, 'Block'))
        return this.t.show({ title: 'Beide stehen noch', dice: ['both'], text: 'Beide haben Block', by: m.side }, 1000);
      if (!has(v, 'Block')) await this.goDown(v);
      if (!has(m, 'Block')) await falls();
      return this.hitAndRun(m);
    }
    const was = { x: v.x, y: v.y };
    const later: Later[] = [];
    const moved = await this.push(v, { x: v.x - m.x, y: v.y - m.y }, m.side, later);
    if (moved && !m.marks.includes('rooted')) {
      const text = onField(v) ? `${nameOf(v)} steht jetzt auf ${spot(v)}` : `${nameOf(v)} ist im Publikum gelandet`;
      const buttons: [string, string][] = [['Nachrücken', 'yes'], ['Stehen bleiben', 'no']]; // prettier-ignore
      const q = { title: 'Nachrücken?', dice: [face], text, buttons, by: m.side, who: m.id, bot: 'no' };
      if ((await this.t.ask(q)) === 'yes') {
        Object.assign(m, was);
        this.scored(m);
        await this.t.tick(150);
      }
    }
    for (const f of later) await f();
    if ((face === 'pow' || face === 'stumble') && up(v)) await this.goDown(v);
    else if (onField(v)) this.scored(v);
    await this.hitAndRun(m);
  }
  private async faces(m: Man, v: Man, k: { n: number; who: Side; a: number; v: number }, blitz: boolean): Promise<Face> {
    const why = `Block: ${nameOf(m)} gegen ${nameOf(v)}`;
    const throwAll = async () => (await this.t.roll(k.n, 'block', why, m.side)).map((w) => ALL_FACES[w - 1]!);
    let dice = await throwAll();
    const worth: Record<Face, number> = { down: 0, both: has(m, 'Block') && !has(v, 'Block') ? 3 : 1, push: 2, stumble: 4, pow: 5 };
    const best = () => [...dice].sort((x, y) => (worth[y] - worth[x]) * (k.who === m.side ? 1 : -1))[0]!;
    const text = k.n === 1 ? `${nameOf(m)}, Stärke ${k.a} gegen ${k.v}` : '';
    for (let again = false; ;) {
      const more: [string, string][] = [];
      if (!again && has(m, 'Brawler') && !blitz && dice.includes('both')) more.push(['Brawler: ein Both Down neu', 'brawler']);
      if (!again)
        more.push(
          ...this.offers(
            m,
            '',
            dice.some((f) => f === 'down' || f === 'both'),
          ),
        );
      let pick = '';
      const title = `${TEAM[k.who].short} wählen eine Fläche`;
      if (k.who === m.side)
        pick = await this.t.ask({
          title,
          text,
          dice,
          faces: true,
          buttons: more,
          by: k.who,
          who: m.id,
          bot: worth[best()] < 2 && more[0] ? more[0][1] : best(),
        });
      else {
        // the weaker one may still roll again; then the other side chooses
        if (more.length) {
          const bad = worth[best()] < 2;
          const q = { title: `${k.n} Würfel, ${TEAM[k.who].short} wählen`, dice, text: why.slice(7), by: m.side, who: m.id };
          pick = await this.t.ask({ ...q, buttons: [...more, ['Weiter', 'no']], bot: bad ? more[0]![1] : 'no' });
        }
        if (!pick || pick === 'no') pick = await this.t.ask({ title, dice, faces: true, by: k.who, who: v.id, bot: best() });
      }
      if (pick in FACE) return pick as Face;
      again = true;
      if (pick === 'brawler') {
        const [w] = await this.t.roll(1, 'block', 'Brawler', m.side);
        dice = dice.with(dice.indexOf('both'), ALL_FACES[w! - 1]!);
        this.log(`Brawler, ${nameOf(m)}`);
      } else {
        this.pay(m, pick);
        dice = await throwAll();
      }
    }
  }
  /** Moves whoever is pushed. What needs dice waits in `later`, because following up is decided before. */
  private async push(v: Man, dir: At, by: Side, later: Later[], deep = 0): Promise<boolean> {
    const { b } = this;
    if (v.marks.includes('rooted')) return false;
    const next: [number, number][] =
      dir.x && dir.y
        ? [[dir.x, dir.y], [dir.x, 0], [0, dir.y]] // prettier-ignore
        : dir.x
          ? [[dir.x, 0], [dir.x, 1], [dir.x, -1]] // prettier-ignore
          : [[0, dir.y], [1, dir.y], [-1, dir.y]]; // prettier-ignore
    const all = next.map(([x, y]) => ({ x: v.x + x, y: v.y + y }));
    const empty = all.filter((o) => inside(b, o) && !at(b, o.x, o.y));
    const choose = async (squares: At[]) => {
      if (squares.length === 1) return squares[0]!;
      const text = `${nameOf(v)}: tipp eines der hellen Felder an`;
      const [x, y] = (
        await this.t.ask({ title: 'Wohin schieben?', text, squares, by, who: v.id, bot: `${squares[0]!.x},${squares[0]!.y}` })
      ).split(',');
      return { x: Number(x), y: Number(y) };
    };
    let to: At;
    if (empty.length) to = await choose(empty);
    else if (all.some((o) => !inside(b, o))) {
      const had = this.holds(v);
      const from = { x: v.x, y: v.y };
      this.log(`${nameOf(v)} fliegt ins Publikum`);
      v.box = 'reserve';
      if (had) b.ball = { ...from, air: true };
      later.push(async () => {
        await this.injury(v, true);
        if (had) {
          b.ball = from;
          await this.throwIn(from, 0);
        }
        if (v.side === b.on) this.lose(`${nameOf(v)} ist im Publikum`);
      });
      await this.t.tick(240);
      return true;
    } else {
      to = await choose(all);
      const m = at(b, to.x, to.y)!;
      if (deep > 12 || !(await this.push(m, { x: to.x - v.x, y: to.y - v.y }, by, later, deep + 1))) return false;
      if (onField(m)) this.scored(m);
    }
    Object.assign(v, to);
    await this.t.tick(240);
    const ball = loose(b);
    if (ball && ball.x === v.x && ball.y === v.y) later.push(() => this.bounce(ball));
    return true;
  }
  private async hitAndRun(m: Man) {
    const { b } = this;
    if (!has(m, 'Hit and Run') || !up(m) || b.over || b.td) return;
    const ball = loose(b);
    const squares = COMPASS.map(([x, y]) => ({ x: m.x + x, y: m.y + y })).filter(
      (o) =>
        inside(b, o) &&
        !at(b, o.x, o.y) &&
        !(ball?.x === o.x && ball.y === o.y) &&
        !b.men.some((e) => e.side !== m.side && onField(e) && beside(e, o)),
    );
    if (!squares.length) return;
    const text = `${nameOf(m)} darf ein Feld weg vom Gegner. Tipp ein helles Feld an.`;
    const to = await this.t.ask({ title: 'Hit and Run', text, squares, buttons: [['Bleiben', 'no']], by: m.side, who: m.id, bot: 'no' });
    if (to === 'no') return;
    const [x, y] = to.split(',').map(Number);
    Object.assign(m, { x, y });
    this.scored(m);
    await this.t.tick(200);
  }

  // --- passing and the rest ---
  private async pass(m: Man, target: At) {
    const { b } = this;
    b.used.pass = true;
    const [name] = range(b, m, target)!;
    const mod = passMod(b, m, target);
    const pa = stat(m, 'pa');
    let result: 'ok' | 'wide' | 'fumble';
    for (let again = false; ; again = true) {
      const [w] = (await this.t.roll(1, D6, `${name}: ${nameOf(m)} braucht ${need(pa, mod)}+`, m.side)) as [number];
      result = w === 6 || (w !== 1 && w + mod >= pa) ? 'ok' : w === 1 || w + mod < 1 ? 'fumble' : 'wide';
      const title = `${name}: ${{ ok: 'genau', wide: 'ungenau', fumble: 'Fumble' }[result]}`;
      const show = { title, dice: [w], text: `${nameOf(m)} brauchte ${need(pa, mod)}+`, by: m.side, who: m.id };
      this.log(`${title}, ${w}`);
      const offers = result === 'ok' || again ? [] : this.offers(m, has(m, 'Pass') ? 'Pass' : '', true);
      if (!offers.length) {
        await this.t.show(show, 1100);
        break;
      }
      const how = await this.t.ask({ ...show, buttons: [...offers, ['So lassen', 'no']], bot: offers[0]![1] });
      if (how === 'no') break;
      this.pay(m, how);
    }
    if (result === 'fumble') {
      await this.bounce(m);
      return this.lose('Fumble beim Pass');
    }
    let [from, to] = [target, target];
    if (result === 'wide')
      for (let i = 1; i <= 3; i++) {
        const [dx, dy] = await this.compass(`Der Pass driftet ab, Wurf ${i} von 3`, m.side);
        from = to;
        to = { x: to.x + dx, y: to.y + dy };
        if (!inside(b, to)) break;
      }
    if (await this.intercepted(m, to, result === 'ok' ? -3 : -2)) return this.lose('Der Pass wurde abgefangen');
    await this.land(to, { from });
    this.keeps(m.side, 'Pass nicht gefangen');
  }
  private async intercepted(m: Man, to: At, mod: number): Promise<boolean> {
    const { b } = this;
    const under = between(b, m, to).filter((e) => e.x !== to.x || e.y !== to.y);
    if (!under.length) return false;
    const by = other(m.side);
    const modOf = (e: Man) => mod + dodgeMod(b, e, e.side) + (b.weather === 11 ? -1 : 0);
    const best = [...under].sort((p, q) => need(stat(p, 'ag'), modOf(p)) - need(stat(q, 'ag'), modOf(q)))[0]!;
    const text = 'Tipp an, wer es versucht. Am Tisch entscheidet das Lineal, ob er wirklich darunter steht.';
    const q = { title: 'Abfangen?', text, squares: under.map(({ x, y }) => ({ x, y })), by, bot: `${best.x},${best.y}` };
    const pick = await this.t.ask({ ...q, buttons: [['Niemand', 'no']] });
    if (pick === 'no') return false;
    const [x, y] = pick.split(',').map(Number);
    const e = at(b, x!, y!)!;
    const all = modOf(e);
    const { ok } = await this.test(e, 'Abfangen', stat(e, 'ag'), all, { why: this.minus(all, 'auf den Wurf') });
    if (ok) {
      this.take(e);
      this.scored(e);
    }
    return ok;
  }
  private keeps(side: Side, why: string) {
    const c = carrier(this.b);
    if (!c) this.lose(why);
    else if (c.side !== side) this.lose('Der Gegner hat den Ball');
  }
  private async hand(m: Man, c: Man) {
    const { b } = this;
    b.used.hand = true;
    b.ball = { x: c.x, y: c.y };
    if (!(await this.catches(c, 0))) await this.bounce(c);
    this.keeps(m.side, 'Übergabe nicht gefangen');
  }
  private async foul(m: Man, v: Man) {
    const { b } = this;
    b.used.foul = true;
    const cheer = b.cheer[m.side];
    b.cheer[m.side] = false;
    const k = power(b, m, v);
    b.cheer[m.side] = cheer;
    this.log(`${nameOf(m)} foult ${nameOf(v)}`);
    const seen = await this.armour(v, k.helpA - k.helpV);
    if (!seen) return;
    const sevens = b.size === 'sevens';
    const stay = sevens ? 5 : 6;
    let off = true;
    if (!b.mute[m.side]) {
      const buttons: [string, string][] = [['Mit dem Schiri streiten', 'yes'], ['Hinnehmen', 'no']]; // prettier-ignore
      const text = `Der Schiri sah den Pasch. ${nameOf(m)} soll vom Platz.\nAuf ${stay}+ darf er bleiben, der Zug endet trotzdem.`;
      if ((await this.t.ask({ title: 'Platzverweis', text, buttons, by: m.side, who: m.id, warn: true, bot: 'yes' })) === 'yes') {
        const [w] = await this.t.roll(1, D6, `Streit mit dem Schiri: ${stay}+`, m.side);
        off = w! < stay;
        if (!sevens && w === 1) b.mute[m.side] = true;
        const say = off
          ? b.mute[m.side]
            ? 'Er bleibt dabei, und ihr dürft nicht mehr streiten'
            : 'Er bleibt dabei'
          : 'Der Spieler darf bleiben';
        await this.t.show(
          { title: off ? 'Der Schiri bleibt hart' : 'Der Schiri gibt nach', dice: [w!], text: say, by: m.side, who: m.id },
          1300,
        );
        this.log(`Streit mit dem Schiri: ${w}, ${say}`);
      }
    }
    if (off && b.bribes[m.side] > 0) {
      const buttons: [string, string][] = [['Bestechung nutzen', 'yes'], ['Nein', 'no']]; // prettier-ignore
      const text = 'Auf 2+ bleibt er auf dem Platz, und der Zug geht weiter.';
      if ((await this.t.ask({ title: 'Bestechung?', text, buttons, by: m.side, who: m.id, bot: 'yes' })) === 'yes') {
        b.bribes[m.side]--;
        const [w] = await this.t.roll(1, D6, 'Bestechung: 2+', m.side);
        await this.t.show(
          { title: w! > 1 ? 'Der Schiri schaut weg' : 'Der Schiri steckt es ein und bleibt hart', dice: [w!], by: m.side },
          1200,
        );
        this.log(`Bestechung: ${w}`);
        if (w! > 1) return;
      }
    }
    if (off) {
      const had = this.holds(m);
      Object.assign(m, { box: 'out', fate: 'Platzverweis', marks: [], down: '' });
      if (had) await this.bounce(m);
    }
    this.lose(off ? `${nameOf(m)} fliegt vom Platz` : 'Der Schiri hat das Foul gesehen');
  }

  // --- turns and drives ---
  /** After every action: a touchdown, a turnover, or the turn goes on. */
  private async settle() {
    const { b } = this;
    if (b.td) return this.touchdown(this.man(b.td));
    if (b.over) {
      const why = b.over;
      const next = TEAM[other(b.on)].short;
      const text = why + '. Der Zug ist sofort vorbei.';
      const buttons: [string, string][] = [[`Weiter mit ${next}`, 'ok']];
      await this.t.ask({ title: 'Turnover', shout: 'Turnover!', dice: ['down'], warn: true, text, buttons, by: b.on, bot: 'ok', ms: 1900 });
      return this.nextTurn();
    }
    const m = b.act ? this.man(b.act) : null;
    if (m && !onField(m)) b.act = null;
  }
  private async touchdown(m: Man) {
    const { b } = this;
    const { side } = m;
    b.td = null;
    b.over = '';
    b.score[side]++;
    this.log(`Touchdown durch ${nameOf(m)}`, 'big', side);
    // scoring in the turn of the others costs the next own one
    if (side !== b.on) {
      this.log(`${TEAM[side].short} setzen dafür ihren nächsten Zug aus`, '', side);
      b.turn[side] = Math.min(pitchOf(b).turns, b.turn[side] + 1);
    }
    const text = `${nameOf(m)} trifft für die ${TEAM[side].short}. Es steht ${b.score.b}\u00a0:\u00a0${b.score.n}.`;
    const end = this.halfIsOver();
    const buttons: [string, string][] = [[end ? (b.half === 1 ? 'Zur Halbzeit' : 'Abpfiff') : 'Neuer Anstoß', 'ok']];
    await this.t.ask({ title: 'Touchdown!', shout: 'Touchdown!', who: m.id, text, buttons, by: side, bot: 'ok', ms: 2200 });
    this.closeTurn();
    if (end) return this.endHalf();
    await this.endDrive();
    return this.startDrive(side);
  }
  private halfIsOver() {
    const { turn } = this.b;
    const { turns } = pitchOf(this.b);
    return turn.b >= turns && turn.n >= turns;
  }
  private closeTurn() {
    const { b } = this;
    for (const m of b.men) if (m.side === b.on && m.down === 'stunned' && !m.fresh) m.down = 'prone';
    b.cheer[b.on] = false;
    Object.assign(b, { over: '', act: null, used: {}, blitzed: false, stall: false });
  }
  private async nextTurn() {
    this.closeTurn();
    if (this.halfIsOver()) return this.endHalf();
    const next = other(this.b.on);
    this.startTurn(this.b.turn[next] < pitchOf(this.b).turns ? next : this.b.on);
  }
  private startTurn(side: Side) {
    const { b } = this;
    b.on = side;
    b.phase = 'play';
    b.turn[side]++;
    for (const m of b.men) {
      if (m.side !== side) continue;
      refresh(m);
      m.fresh = false;
    }
    this.log(`${TEAM[side].short}, Zug ${b.turn[side]}`, 'turn', side);
  }
  private async endHalf() {
    const { b } = this;
    if (b.half === 1) {
      await this.endDrive();
      Object.assign(b, { half: 2, turn: { b: 0, n: 0 }, rerolls: { ...b.most } });
      this.log('Halbzeit. Alle Re-rolls sind wieder da', 'big');
      return this.startDrive(b.first);
    }
    b.phase = 'over';
    const text = `Endstand ${b.score.b}\u00a0:\u00a0${b.score.n}`;
    this.log(text, 'big');
    const lead = b.score.b === b.score.n ? '' : ` Die ${TEAM[b.score.b > b.score.n ? 'b' : 'n'].name} gewinnen.`;
    await this.t.ask({
      title: 'Abpfiff',
      shout: 'Abpfiff!',
      text: text + '.' + lead,
      buttons: [['Fertig', 'ok']],
      by: b.on,
      bot: 'ok',
      ms: 3000,
    });
  }
  private async endDrive() {
    const { b } = this;
    for (const m of b.men) delete m.hot;
    if (b.weather === 2) {
      const [n] = await this.t.roll(1, 3, 'Hitze: So viele setzen je Team aus (W6 halbiert)', b.on);
      const out: string[] = [];
      for (const side of ['b', 'n'] as const) {
        const left = team(b, side);
        for (let i = 0; i < n! && left.length; i++) {
          const [m] = left.splice(await this.t.pick(left.length), 1);
          m!.hot = true;
          out.push(nameOf(m!));
        }
      }
      if (out.length) this.log(`Hitze: ${out.join(', ')} setzen aus`);
    }
    const lines: string[] = [];
    for (const m of b.men.filter((p) => p.box === 'ko')) {
      const [w] = await this.t.roll(1, D6, `Aufwachen: ${nameOf(m)} braucht 4+`, m.side);
      if (w! > 3) m.box = 'reserve';
      lines.push(`${nameOf(m)}: ${w}, ${w! > 3 ? 'wieder da' : 'bleibt k. o.'}`);
    }
    if (lines.length) {
      this.log(lines.join('. '));
      await this.t.show({ title: 'Wer wacht auf?', text: lines.join('\n') + '\n4+ holt sie in die Reserve', by: b.on }, 1900);
    }
    for (const m of b.men) {
      if (onField(m)) m.box = 'reserve';
      Object.assign(m, { down: '', fresh: false, marks: [], done: false });
      refresh(m);
    }
    Object.assign(b, { extra: { b: 0, n: 0 }, cheer: { b: false, n: false }, ball: null, act: null, shift: null, unsure: [] });
  }
  /** Both sides set up, the kicking one first. */
  private async startDrive(kicker: Side) {
    const { b } = this;
    Object.assign(b, { kicker, phase: 'setup', setup: kicker, on: kicker });
    this.log(`Aufstellung: ${TEAM[kicker].short} treten den Ball`, 'turn', kicker);
    return this.botSetUp();
  }
  private async botSetUp(): Promise<void> {
    const { b } = this;
    if (!b.setup || !isBot(b, b.setup)) return;
    lineup(b, b.setup);
    await this.t.tick(600);
    return this.setUpDone();
  }
  private async setUpDone(): Promise<void> {
    const { b } = this;
    this.log(`${TEAM[b.setup!].short} stehen`, '', b.setup!);
    if (b.setup === b.kicker) {
      b.setup = other(b.kicker);
      return this.botSetUp();
    }
    b.setup = null;
    return this.kickOff();
  }
  private async setUp(op: BowlOp) {
    const { b } = this;
    if (b.phase === 'shift' && op.type === 'lay') return this.shiftOne(op);
    if (b.phase !== 'setup' || !b.setup) throw new Refused(409, 'Gerade stellt niemand auf.');
    if (op.type === 'lineup') return lineup(b, b.setup);
    if (op.type === 'ready') {
      const bad = badLineup(b, b.setup);
      if (bad) throw new Refused(409, bad);
      return this.setUpDone();
    }
    if (op.type !== 'lay') return;
    const m = this.man(op.id, b.setup);
    if (!ready(b, b.setup).includes(m)) throw new Refused(409, `${nameOf(m)} kann diesen Drive nicht spielen.`);
    if (op.x === undefined) return void (m.box = 'reserve');
    this.layAt(m, { x: Number(op.x), y: Number(op.y) });
  }
  private layAt(m: Man, o: At) {
    const { b } = this;
    if (!Number.isInteger(o.x) || !Number.isInteger(o.y) || !ownHalf(b, m.side, o)) throw new Refused(409, 'Nur hinter der eigenen Linie.');
    const there = at(b, o.x, o.y);
    if (there && there !== m) {
      if (there.side !== m.side) throw new Refused(409, 'Da steht schon jemand.');
      if (onField(m)) Object.assign(there, { x: m.x, y: m.y });
      else there.box = 'reserve';
    }
    Object.assign(m, { box: 'field', x: o.x, y: o.y });
  }

  // --- the kick-off ---
  private async toss(side: Side | '') {
    const { b } = this;
    if (b.phase !== 'toss') throw new Refused(409, 'Das Spiel läuft schon.');
    if (side !== '' && side !== 'b' && side !== 'n') throw new Refused(400, 'Dieses Team gibt es nicht.');
    b.first = side || ((await this.t.pick(2)) ? 'b' : 'n');
    this.log(`${TEAM[b.first].short} bekommen den ersten Ball`, '', b.first);
    await this.newWeather(b.first);
    return this.startDrive(other(b.first));
  }
  private async newWeather(by: Side) {
    const { b } = this;
    const dice = await this.t.roll(2, D6, 'Wetter', by);
    b.weather = dice[0]! + dice[1]!;
    this.log(`Wetter: ${WEATHER(b.weather)}`);
    await this.t.show({ title: WEATHER(b.weather), dice, text: WEATHER_TEXT[b.weather] ?? 'Keine Wirkung', by }, 1500);
  }
  /** Left the pitch or came down on the side of those who kicked. */
  private outOfKick(o: At) {
    const { b } = this;
    return !inside(b, o) || mirror(b, b.kicker, o.x) < pitchOf(b).lines[0]!;
  }
  private async kickOff() {
    const { b } = this;
    const { h, w } = pitchOf(b);
    const { kicker } = b;
    const receiver = other(kicker);
    const x = mirror(b, receiver, Math.floor(pitchOf(b).lines[0]! / 2));
    const middle = `${x},${(h - 1) / 2}`;
    const squares: At[] = [];
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) if (ownHalf(b, receiver, { x: i, y: j })) squares.push({ x: i, y: j });
    const text = 'Tipp das Feld an, auf das der Ball soll.';
    const buttons: [string, string][] = [['In die Mitte', middle]];
    const aim = (await this.t.ask({ title: `${TEAM[kicker].short} treten`, text, squares, buttons, by: kicker, bot: middle }))
      .split(',')
      .map(Number);
    const [dx, dy] = await this.compass('Anstoß: Richtung', kicker);
    const sevens = b.size === 'sevens';
    const dice = await this.t.roll(sevens ? 2 : 1, D6, sevens ? 'Anstoß: Weite, der kleinere Wurf zählt' : 'Anstoß: Weite', kicker);
    const n = Math.min(...dice);
    const o = { x: aim[0]! + dx * n, y: aim[1]! + dy * n };
    b.ball = { ...o, air: true };
    this.log(
      `Anstoß der ${TEAM[kicker].short}${inside(b, o) ? `: Der Ball fliegt Richtung ${spot(o)}` : ', der Ball fliegt vom Feld'}`,
      '',
      kicker,
    );
    await this.t.show(
      { title: 'Anstoß', dice, text: inside(b, o) ? `Der Ball fliegt Richtung ${spot(o)}` : 'Der Ball fliegt vom Feld', by: kicker },
      1200,
    );
    if (await this.kickEvent(kicker, receiver)) return this.landKick();
  }
  /** False: somebody still has to move, the ball stays in the air. */
  private async kickEvent(kicker: Side, receiver: Side): Promise<boolean> {
    const { b } = this;
    const sevens = b.size === 'sevens';
    const dice = await this.t.roll(2, D6, 'Ereignis beim Anstoß', kicker);
    const sum = dice[0]! + dice[1]!;
    const say = async (title: string, text: string) => {
      this.log(`${title}: ${text.replaceAll('\n', ' ')}`, '', kicker);
      await this.t.show({ title, dice, text, by: kicker }, 1900);
    };
    const some = async (side: Side, how: 'step' | 'lay' | 'charge', title: string, what: string) => {
      const n = (await this.t.roll(1, 3, `${title}: Wie viele? (W6 halbiert)`, side))[0]! + (sevens ? 1 : 3);
      await say(title, `Bis zu ${n} freie Spieler der ${TEAM[side].short} ${what}`);
      if (!team(b, side).some((m) => free(b, m))) return true;
      b.shift = { side, left: n, how, moved: [] };
      b.on = side;
      b.phase = how === 'charge' ? 'charge' : 'shift';
      for (const m of team(b, side)) refresh(m);
      if (!isBot(b, side)) return false;
      await this.botShift();
      return true;
    };
    /** Who rolled more, or both. */
    const duel = async (why: string) => {
      const [p] = await this.t.roll(1, D6, `${why}: Barons`, 'b');
      const [q] = await this.t.roll(1, D6, `${why}: Nightmares`, 'n');
      const high = (['b', 'n'] as const).filter((s) => (s === 'b' ? p! >= q! : q! >= p!));
      return { high, low: (['b', 'n'] as const).filter((s) => p === q || !high.includes(s)), text: `Barons ${p}, Nightmares ${q}` };
    };
    const names = (all: readonly Side[]) => all.map((s) => TEAM[s].short).join(' und ');
    switch (sum) {
      case 2:
        for (const s of ['b', 'n'] as const) b.bribes[s]++;
        await say('Get the Ref', 'Beide Teams bekommen eine Bestechung.');
        return true;
      case 3: {
        const { turns } = pitchOf(b);
        const back = b.turn[kicker] >= turns - (sevens ? 1 : 2);
        for (const s of ['b', 'n'] as const) b.turn[s] = Math.min(turns, Math.max(0, b.turn[s] + (back ? -1 : 1)));
        await say('Time-out', back ? 'Beide Zugzähler gehen eins zurück.' : 'Beide Zugzähler gehen eins vor.');
        return true;
      }
      case 4:
        return sevens
          ? some(kicker, 'step', 'Alert Defence', 'dürfen ein Feld gehen')
          : some(kicker, 'lay', 'Solid Defence', 'dürfen neu aufgestellt werden');
      case 5: {
        await say('High Kick', 'Ein freier Spieler darf unter den Ball laufen.');
        const o = b.ball as At;
        const fits = inside(b, o) && !at(b, o.x, o.y) && (!sevens || ownHalf(b, receiver, o)) && !this.outOfKick(o);
        const can = team(b, receiver).filter((m) => free(b, m));
        if (!fits || !can.length) return true;
        const best = [...can].sort((p, q) => stat(p, 'ag') - stat(q, 'ag') || Number(has(q, 'Catch')) - Number(has(p, 'Catch')))[0]!;
        const squares = can.map((m) => ({ x: m.x, y: m.y }));
        const q = { title: 'High Kick', text: `Wer läuft nach ${spot(o)}?`, squares, by: receiver, bot: `${best.x},${best.y}` };
        const pick = await this.t.ask({ ...q, buttons: [['Niemand', 'no']] });
        if (pick === 'no') return true;
        const [x, y] = pick.split(',').map(Number);
        Object.assign(at(b, x!, y!)!, { x: o.x, y: o.y });
        await this.t.tick(200);
        return true;
      }
      case 6: {
        const { high, text } = await duel('Cheering Fans');
        for (const s of high) b.cheer[s] = true;
        await say('Cheering Fans', `${text}\n${names(high)}: Hilfe beim ersten Block im nächsten Zug`);
        return true;
      }
      case 7: {
        const { high, text } = await duel('Brilliant Coaching');
        for (const s of high) b.extra[s]++;
        await say('Brilliant Coaching', `${text}\n${names(high)}: ein Team-Re-roll mehr für diesen Drive`);
        return true;
      }
      case 8: {
        await say('Changing Weather', 'Das Wetter wird neu gewürfelt.');
        await this.newWeather(kicker);
        if (b.weather < 4 || b.weather > 10) return true;
        for (let i = 1; i <= 3; i++) {
          const [dx, dy] = await this.compass(`Der Ball treibt ab, Wurf ${i} von 3`, kicker);
          const o = b.ball as At;
          b.ball = { x: o.x + dx, y: o.y + dy, air: true };
          await this.t.tick(200);
        }
        return true;
      }
      case 9:
        return some(receiver, 'step', 'Quick Snap', 'dürfen ein Feld gehen');
      case 10:
        return some(kicker, 'charge', 'Charge!', 'dürfen loslaufen, einer davon als Blitz');
      case 11: {
        const { low, text } = await duel('Dodgy Snack');
        const lines = [text];
        for (const s of low) {
          const all = team(b, s);
          if (!all.length) continue;
          const m = all[await this.t.pick(all.length)]!;
          const [w] = await this.t.roll(1, D6, `Dodgy Snack: ${nameOf(m)}`, s);
          if (w === 1) m.box = 'reserve';
          else m.marks = [...m.marks, 'snack'];
          lines.push(`${nameOf(m)}: ${w}, ${w === 1 ? 'verpasst den Drive' : 'MA und AV um 1 schlechter'}`);
        }
        await say('Dodgy Snack', lines.join('\n'));
        return true;
      }
      default: {
        const { low, text } = await duel('Pitch Invasion');
        const lines = [text];
        for (const s of low) {
          const n = sevens ? 1 : (await this.t.roll(1, 3, `Pitch Invasion: Wie viele der ${TEAM[s].short}? (W6 halbiert)`, s))[0]!;
          const all = team(b, s);
          for (let i = 0; i < n && all.length; i++) {
            const [m] = all.splice(await this.t.pick(all.length), 1);
            Object.assign(m!, { down: 'stunned', fresh: true });
            lines.push(`${nameOf(m!)} ist Stunned`);
          }
        }
        await say('Pitch Invasion', lines.join('\n'));
        return true;
      }
    }
  }
  /** One of the players who may still move before the ball comes down. */
  private async shiftOne(op: BowlOp & { type: 'lay' }) {
    const { b } = this;
    const s = b.shift!;
    const m = this.man(op.id, s.side);
    const o = { x: Number(op.x), y: Number(op.y) };
    const seen = s.moved.includes(m.id);
    if (!onField(m) || (!seen && (!s.left || !free(b, m)))) throw new Refused(409, `${nameOf(m)} darf sich jetzt nicht bewegen.`);
    if (s.how === 'step') {
      if (seen || !inside(b, o) || !beside(m, o) || at(b, o.x, o.y)) throw new Refused(409, 'Nur ein Feld weit auf ein leeres Feld.');
      Object.assign(m, o);
    } else {
      const there = at(b, o.x, o.y);
      if (there && there !== m) throw new Refused(409, 'Da steht schon jemand.');
      this.layAt(m, o);
    }
    if (!seen) {
      s.moved = [...s.moved, m.id];
      s.left--;
    }
  }
  private async charge(op: BowlOp) {
    const { b } = this;
    const s = b.shift!;
    const { id } = op as { id: string };
    const m = this.man(id, s.side);
    const fresh = !s.moved.includes(m.id);
    if (fresh && (!s.left || !free(b, m))) throw new Refused(409, `${nameOf(m)} darf jetzt nicht loslaufen.`);
    if (op.type === 'block') throw new Refused(409, 'Jetzt geht nur Laufen und ein Blitz.');
    await this.action(op);
    if (fresh) {
      s.moved = [...s.moved, m.id];
      s.left--;
    }
    if (b.over) {
      this.log('Der Ansturm ist vorbei: ' + b.over);
      return this.landKick();
    }
  }
  /** Everybody has moved: the ball comes down and the first turn begins. */
  private async landKick(): Promise<void> {
    const { b } = this;
    if (b.shift?.how === 'lay') {
      const bad = badLineup(b, b.shift.side);
      if (bad) throw new Refused(409, bad);
    }
    Object.assign(b, { shift: null, over: '', act: null, used: {}, blitzed: false, phase: 'setup', on: b.kicker });
    for (const m of b.men) refresh(m);
    const o = b.ball as At;
    if (this.outOfKick(o)) await this.touchback();
    else await this.land({ x: o.x, y: o.y }, {});
    if (this.halfIsOver()) return this.endHalf();
    const receiver = other(b.kicker);
    this.startTurn(b.turn[receiver] < pitchOf(b).turns ? receiver : b.kicker);
  }
  private async touchback() {
    const { b } = this;
    const side = other(b.kicker);
    const can = team(b, side).filter(catchable);
    this.log('Touchback', '', side);
    if (!can.length) {
      const y = (pitchOf(b).h - 1) / 2;
      let x = 1;
      while (at(b, mirror(b, side, x), y)) x++;
      const bot = `${mirror(b, side, x)},${y}`;
      const squares: At[] = [];
      for (let i = 0; i < pitchOf(b).w; i++)
        for (let j = 0; j < pitchOf(b).h; j++) if (ownHalf(b, side, { x: i, y: j }) && !at(b, i, j)) squares.push({ x: i, y: j });
      const text = 'Niemand steht. Tipp ein freies Feld der eigenen Hälfte an.';
      const [i, j] = (await this.t.ask({ title: 'Touchback', text, squares, by: side, bot })).split(',').map(Number);
      b.ball = { x: i!, y: j! };
      return;
    }
    const best = [...can].sort((p, q) => Number(p.kind === 'gral') - Number(q.kind === 'gral') || stat(p, 'pa') - stat(q, 'pa'))[0]!;
    const squares = can.map((m) => ({ x: m.x, y: m.y }));
    const pick = await this.t.ask({ title: 'Touchback', text: 'Wer bekommt den Ball?', squares, by: side, bot: `${best.x},${best.y}` });
    const [x, y] = pick.split(',').map(Number);
    this.take(at(b, x!, y!)!);
  }

  // --- a side that plays by itself: simple, but by the rules ---
  private async botShift() {
    const { b } = this;
    const s = b.shift!;
    const ahead = s.side === 'b' ? 1 : -1;
    const ball = b.ball as At;
    for (const m of [...team(b, s.side)].sort((p, q) => far(p, ball) - far(q, ball))) {
      if (!s.left || b.over || !up(m) || !free(b, m)) continue;
      if (s.how === 'step') {
        const o = { x: m.x + ahead, y: m.y };
        if (!inside(b, o) || at(b, o.x, o.y)) continue;
        Object.assign(m, o);
        s.left--;
        await this.t.tick(200);
      } else if (s.how === 'charge') {
        const w = [...ways(b, m).values()].filter(safe).sort((p, q) => far(p, ball) - far(q, ball) || p.n - q.n)[0];
        if (!w || far(w, ball) >= far(m, ball)) continue;
        s.left--;
        if (await this.begin(m)) await this.walk(m, w);
        await this.finish(m);
      }
    }
  }
  private places() {
    return new Map(this.b.men.map((m) => [m.id, { box: m.box, x: m.x, y: m.y, down: m.down }]));
  }
  /** With real figures somebody has to move them: the bot waits until they stand. */
  private async halt(was: ReturnType<Game['places']>, ball: string) {
    const { b } = this;
    const lines: string[] = [];
    b.trail = [];
    for (const m of b.men) {
      const o = was.get(m.id)!;
      if (o.box === m.box && o.x === m.x && o.y === m.y && o.down === m.down) continue;
      const went = onField(m) && o.box === 'field' && (o.x !== m.x || o.y !== m.y);
      if (went) b.trail.push([o.x, o.y, m.x, m.y]);
      const state = m.down === o.down ? '' : m.down ? `, ${MARKS[m.down]![0]}` : ', steht auf';
      const box = { ko: 'in die K.-o.-Box', out: 'zu den Verletzten', reserve: 'in die Reserve', field: '' }[m.box];
      lines.push(`${nameOf(m)}: ${onField(m) ? (went ? `${spot(o)} nach ${spot(m)}` : spot(m)) + state : box}`);
    }
    if (JSON.stringify(b.ball) !== ball) {
      const c = carrier(b);
      lines.push(c ? `Ball: ${nameOf(c)}` : b.ball ? `Ball auf ${spot(b.ball as At)}` : '');
    }
    if (!lines.length || !this.halts) return;
    const person = other(b.on);
    if (isBot(b, person)) return;
    const text = lines.filter(Boolean).join('\n');
    const buttons: [string, string][] = [['Steht', 'ok'], ['Ohne Halt', 'go']]; // prettier-ignore
    if ((await this.t.ask({ title: 'Stell am Tisch um', text, buttons, by: person, bot: 'ok' })) === 'go') this.halts = false;
    b.trail = [];
  }
  private async botTurn() {
    const { b } = this;
    const side = b.on;
    const on = () => !b.over && !b.td;
    this.halts = true;
    const left = () => team(b, side).filter((m) => !m.done && m.down !== 'stunned');
    const act = async (m: Man, op: BowlOp) => {
      const was = this.places();
      const ball = JSON.stringify(b.ball);
      await this.action(op);
      if (!b.over && !b.td && up(m) && !m.done) await this.finish(m);
      m.done = true;
      await this.halt(was, ball);
    };
    // good blocks first
    for (const m of left()) {
      if (!on()) break;
      if (!up(m) || this.holds(m) || m.left !== stat(m, 'ma')) continue;
      const [hit] = team(b, other(side))
        .filter((v) => canBlock(m, v))
        .map((v) => ({ v, k: power(b, m, v) }))
        .filter(({ k }) => k.who === side && (k.n > 1 || has(m, 'Block')))
        .sort((p, q) => Number(this.holds(q.v)) - Number(this.holds(p.v)) || q.k.n - p.k.n);
      if (hit) await act(m, { type: 'block', id: m.id, to: hit.v.id });
    }
    const go = async (m: Man, w?: Way) => {
      if (w?.path.length) await act(m, { type: 'move', id: m.id, x: w.x, y: w.y });
    };
    // the ball
    const ball = loose(b);
    if (on() && ball) {
      const sure = left()
        .filter((m) => canSecure(b, m))
        .map((m) => ({ m, w: ways({ ...b, ball: null }, m).get(ball.x + ',' + ball.y) }))
        .filter((e) => e.w && safe(e.w))
        .sort((p, q) => p.w!.n - q.w!.n)[0];
      const near = left()
        .map((m) => ({ m, w: wayTo(b, m, ball) }))
        .filter((e) => e.w)
        .sort((p, q) => p.w!.cost - q.w!.cost)[0];
      if (sure) await act(sure.m, { type: 'secure', id: sure.m.id });
      else if (near && Math.exp(-near.w!.cost) > 0.45) await go(near.m, near.w);
    }
    // whoever carries it for the others
    const theirs = carrier(b);
    if (on() && theirs && theirs.side !== side) {
      const [hit] = left()
        .map((m) => ({ m, w: blitzWay(b, m, theirs) }))
        .filter((e) => e.w && Math.exp(-e.w.cost) > 0.6)
        .map((e) => ({ ...e, k: power(b, e.m, theirs, e.w!) }))
        .filter(({ k }) => k.who === side)
        .sort((p, q) => q.k.n - p.k.n || p.w!.cost - q.w!.cost);
      if (hit) await act(hit.m, { type: 'blitz', id: hit.m.id, to: theirs.id });
    }
    const c = carrier(b);
    const end = goal(b, side);
    if (on() && c?.side === side && !c.done) {
      const to = (o: At) => Math.abs(o.x - end);
      const [w] = [...ways(b, c).values()]
        .filter((v) => Math.exp(-v.cost) > (v.x === end ? 0.4 : 0.88) && to(v) < to(c))
        .sort((p, q) => to(p) - to(q) || p.cost - q.cost);
      await go(c, w);
    }
    // the others close up to the ball
    for (const m of left()) {
      if (!on()) break;
      if (this.holds(m) || m.done) continue;
      const o = carrier(b) ?? (b.ball as At | null);
      if (!o) break;
      const [w] = [...ways(b, m).values()].filter((v) => safe(v) && !v.pick).sort((p, q) => far(p, o) - far(q, o) || p.n - q.n);
      if (w && far(w, o) < far(m, o)) await go(m, w);
      else if (m.down === 'prone') await act(m, { type: 'stand', id: m.id });
    }
    if (!on()) return this.settle();
    const mine = carrier(b);
    if (mine?.side === side && couldScore(b, mine))
      await go(
        mine,
        [...ways(b, mine).values()].find((w) => w.x === end && safe(w)),
      );
    if (!on()) return this.settle();
    b.act = null;
    this.log(`${TEAM[side].short} beenden den Zug`);
    return this.nextTurn();
  }
}
