import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { type TestContext, test } from 'node:test';
import { createApp } from '../src/server/app.ts';
import { Db } from '../src/server/db.ts';
import { KINDS, type KindId } from '../src/shared/kill/data.ts';
import {
  type Game,
  type KillView,
  type Op,
  alive,
  apply,
  foesNear,
  fresh,
  goalOf,
  options,
  outcome,
  reachOf,
  readTeam,
  shots,
} from '../src/shared/kill/game.ts';
import { BH, BW, DOORS, HALF, PADS, gx, segDist, solids } from '../src/shared/kill/geo.ts';

const TEAM: KindId[] = ['sergeant', 'gunner', 'demolisher', 'headtaker', 'bombard'];
/** Dice that show what they are told, and then the last number again and again. */
const dice = (...v: number[]) => {
  let i = 0;
  return () => v[Math.min(i++, v.length - 1)]!;
};
/** The same numbers in every run. */
const seeded = (n: number) => () => {
  n = (n * 1103515245 + 12345) % 2147483648;
  return 1 + (Math.floor(n / 65536) % 6);
};
const must = (s: Game, op: Op, die = dice(3)) => assert.equal(apply(s, op, die), null, JSON.stringify(op));
/** Two of the team and one warrior in the room below, everything else is gone. */
function duel(kind: KindId = 'gunner', foe: KindId = 'warrior') {
  const s = fresh([kind, kind === 'sergeant' ? 'gunner' : 'sergeant'], 'app', dice(3));
  const nec = s.figs.find((f) => f.side === 'nec')!;
  s.figs = [s.figs[0]!, s.figs[1]!, nec];
  Object.assign(nec, { kind: foe, w: KINDS[foe].w, r: KINDS[foe].base / 50.8, name: 'Feind' });
  Object.assign(s.figs[0]!, { x: 4, y: 22 });
  Object.assign(s.figs[1]!, { x: 20, y: 22 });
  Object.assign(nec, { x: 8, y: 22, order: 'O' });
  Object.assign(s, { phase: 'kampf', threat: 1, turn: 'dw' });
  return { s, me: s.figs[0]!, pal: s.figs[1]!, foe: nec };
}

test('a new game: the tomb hides in its rooms, away from walls and from each other', () => {
  for (let n = 1; n < 40; n++) {
    const s = fresh(TEAM, 'app', seeded(n));
    const nec = alive(s, 'nec');
    assert.ok(nec.length >= 5 && nec.length <= 9);
    assert.equal(new Set(s.figs.map((f) => f.id)).size, s.figs.length);
    for (const f of nec) assert.ok(f.y + f.r < gx(3) && f.y - f.r > gx(1), `${f.name} ${f.x} ${f.y}`);
    for (const f of s.figs) {
      assert.ok(f.x >= f.r && f.x <= BW - f.r && f.y <= BH - f.r);
      assert.ok(solids(s.open).every((w) => segDist(f.x, f.y, w) >= f.r + HALF - 0.01));
      assert.ok(s.figs.every((g) => g === f || Math.hypot(g.x - f.x, g.y - f.y) > g.r + f.r));
    }
    for (const f of alive(s, 'dw')) assert.ok(f.y - f.r >= gx(5));
  }
});

test('a team is five different ones with one heavy armour at most', () => {
  assert.deepEqual(readTeam(TEAM), TEAM);
  for (const bad of [
    null,
    [],
    TEAM.slice(1),
    [...TEAM.slice(1), 'gunner'],
    [...TEAM.slice(1), 'warrior'],
    [...TEAM.slice(1), 'slayer'],
    [...TEAM.slice(1), 'toString'],
  ])
    assert.equal(typeof readTeam(bad), 'string', JSON.stringify(bad));
});

test('the tomb sleeps until the first noise', () => {
  const s = fresh(TEAM, 'app', seeded(3));
  must(s, { do: 'start' });
  assert.equal(s.cp, 3);
  must(s, { do: 'fight' });
  assert.ok(alive(s, 'nec').every((f) => !f.ready));
  must(s, { do: 'begin', id: s.figs[0]!.id });
  must(s, { do: 'end' });
  assert.equal(s.turn, 'dw');
  must(s, { do: 'threat', by: 1 });
  assert.ok(alive(s, 'nec').every((f) => f.ready));
});

test('moving: through no wall, not next to an enemy, and once', () => {
  const { s, me } = duel();
  Object.assign(s.figs[2]!, { x: 8, y: 14 });
  must(s, { do: 'begin', id: me.id });
  assert.match(apply(structuredClone(s), { do: 'move', k: 'repo', x: 4, y: 8 }, dice(3))!, /kommt/);
  must(s, { do: 'move', k: 'repo', x: 7, y: 22 });
  assert.ok(Math.hypot(me.x - 7, me.y - 22) < 0.4);
  assert.equal(s.act!.ap, 2);
  assert.equal(options(s, me).find((o) => o.k === 'repo')!.why, 'schon gemacht');
  assert.ok(apply(structuredClone(s), { do: 'move', k: 'repo', x: 5, y: 22 }, dice(3)));
  const near = duel();
  must(near.s, { do: 'begin', id: near.me.id });
  const R = reachOf(near.s, near.me, 'repo');
  const to = goalOf(near.s, near.me, 'repo', R, 6.2, 22); // the closest place that is allowed, or none
  assert.ok(typeof to === 'string' || !foesNear(near.s, { ...near.me, x: to.x, y: to.y }).length);
  assert.equal(typeof goalOf(near.s, near.me, 'charge', reachOf(near.s, near.me, 'charge'), 6.2, 22), 'object');
});

test('a teleport pad leads to the other one from the second turning point on', () => {
  const { s, me, pal } = duel();
  Object.assign(s.figs[2]!, { x: 2, y: 2 });
  [me.x, me.y] = PADS[0]!;
  [pal.x, pal.y] = PADS[1]!;
  must(s, { do: 'begin', id: me.id });
  const to = { do: 'move', k: 'repo', x: PADS[1]![0], y: PADS[1]![1] };
  assert.ok(apply(structuredClone(s), to, dice(3)));
  s.tp = 2;
  must(s, to);
  assert.deepEqual([me.x, me.y, pal.x, pal.y], [...PADS[1]!, ...PADS[0]!]);
});

test('shooting: order, rolls, damage, threat, and what a hot gun does', () => {
  const { s, me, foe } = duel();
  must(s, { do: 'begin', id: me.id });
  assert.equal(options(s, me).find((o) => o.k === 'shoot')!.why, 'nur mit Offensivbefehl');
  must(s, { do: 'order', order: 'O' });
  assert.equal(shots(s, me).length, 1);
  must(s, { do: 'deed', k: 'shoot', at: foe.id });
  must(s, { do: 'weapon', i: 1 }); // overcharged: critical from 5, piercing 1
  s.dice!.cover = false;
  must(s, { do: 'roll' }, dice(5, 3, 1, 1, 1));
  must(s, { do: 'roll' }, dice(4, 1));
  assert.deepEqual([s.dice!.def.length, outcome(s, s.dice!).dmg], [2, 6]);
  must(s, { do: 'settle' }, dice(2));
  assert.equal(foe.w, 3);
  assert.equal(me.w, KINDS.gunner.w - 4);
  assert.deepEqual([s.threat, s.act!.ap, s.dice], [2, 2, null]);
  // a plasma shot after another one costs two
  must(s, { do: 'deed', k: 'shoot', at: foe.id });
  must(s, { do: 'roll' }, dice(1));
  must(s, { do: 'roll' }, dice(1));
  must(s, { do: 'settle' });
  assert.equal(s.act!.ap, 0);
});

test('real dice can be put in, and one can be rolled anew for a command point', () => {
  const { s, me, foe } = duel();
  must(s, { do: 'begin', id: me.id });
  must(s, { do: 'order', order: 'O' });
  must(s, { do: 'deed', k: 'shoot', at: foe.id });
  must(s, { do: 'roll' }, dice(1));
  must(s, { do: 'die', of: 'a', i: 0 });
  assert.deepEqual(s.dice!.atk, [2, 1, 1, 1, 1]);
  const cp = s.cp;
  must(s, { do: 'reroll' }, dice(6));
  assert.ok(s.dice!.atk.includes(6));
  assert.equal(s.cp, cp - 1);
  assert.ok(apply(structuredClone(s), { do: 'reroll' }, dice(6)));
});

test('special rules of the weapons and of who is hit', () => {
  const { s, me, foe } = duel('breacher');
  Object.assign(foe, { x: 5.9 });
  me.order = 'O';
  s.dice = {
    t: 'shoot',
    a: me.id,
    b: foe.id,
    wi: 3,
    wj: 0,
    ws: [3],
    cover: false,
    dark: false,
    d: 1,
    st: 1,
    atk: [6, 1, 1, 1],
    def: [],
    turn: 'a',
    say: [],
  };
  must(s, { do: 'roll' }, dice(6)); // piercing 2 leaves one die
  assert.equal(s.dice!.def.length, 1);
  assert.equal(outcome(s, s.dice!).dmg, 3); // blocked, but what melts through stays
  const t = duel('aegis');
  t.s.dice = {
    t: 'shoot',
    a: t.foe.id,
    b: t.me.id,
    wi: 0,
    wj: 0,
    ws: [0],
    cover: false,
    dark: false,
    d: 3,
    st: 1,
    atk: [6, 5, 5, 5],
    def: [],
    turn: 'a',
    say: [],
  };
  must(t.s, { do: 'roll' }, dice(1));
  assert.equal(t.s.dice!.def.length, 3);
});

test('a fight goes back and forth until nobody has a hit left', () => {
  const { s, me, foe } = duel('demolisher');
  Object.assign(foe, { x: 5.6 });
  must(s, { do: 'begin', id: me.id });
  must(s, { do: 'deed', k: 'fight', at: foe.id });
  must(s, { do: 'roll' }, dice(4, 4, 1, 1, 1, 6, 4, 4));
  must(s, { do: 'blows' });
  must(s, { do: 'blow' }); // 6 on it, it strikes back with 4, one less against this hammer
  assert.deepEqual([foe.w, me.w], [3, 12]);
  must(s, { do: 'blow' });
  assert.ok(foe.out && s.dice!.end);
  must(s, { do: 'fought' });
  assert.deepEqual([s.dice, s.act!.ap, s.threat], [null, 2, 2]);
});

test('a macrocyte bursts next to whoever brings it down', () => {
  const { s, me, foe } = duel('gunner', 'macro');
  foe.x = 7;
  foe.w = 1;
  must(s, { do: 'begin', id: me.id });
  must(s, { do: 'order', order: 'O' });
  must(s, { do: 'deed', k: 'shoot', at: foe.id });
  must(s, { do: 'roll' }, dice(6));
  must(s, { do: 'roll' }, dice(1));
  must(s, { do: 'settle' }, dice(6));
  assert.ok(foe.out);
  assert.equal(me.w, KINDS.gunner.w - 3);
});

test('the transponder: found, carried out, won; and lost without a team', () => {
  const { s, me, foe } = duel();
  foe.out = true;
  Object.assign(s.marks[0]!, { x: 5.2, y: 22 });
  must(s, { do: 'begin', id: me.id });
  must(s, { do: 'deed', k: 'pick' }, dice(6)); // 3, more than the two others
  assert.ok(s.found);
  assert.equal(s.marks[0]!.by, me.id);
  must(s, { do: 'move', k: 'repo', x: 4, y: BH - me.r });
  assert.equal(s.phase, 'sieg');
  const l = duel();
  l.pal.out = true;
  l.me.w = 1;
  must(l.s, { do: 'wound', id: l.me.id, by: -1 });
  assert.equal(l.s.phase, 'verloren');
  must(l.s, { do: 'wound', id: l.me.id, by: 1 });
  assert.equal(l.s.phase, 'kampf');
});

test('odd steps are refused and never break the game', () => {
  const s = fresh(TEAM, 'app', seeded(5));
  for (const bad of [
    { do: 'x' },
    { do: 'begin', id: 'f1' },
    { do: 'place', id: 'f1', x: 'a', y: 1 },
    { do: 'place', id: 'f1', x: 3, y: 3 },
    { do: 'roll' },
    { do: 'move', k: 'repo', x: 1, y: 1 },
    { do: 'die', of: 'a', i: 0 },
    { do: 'settle' },
    { do: 'tomb' },
    { do: 'ploy', i: 0 },
    { do: 'hatch', id: 'constructor' },
    { do: 'drop', id: 'f1' },
  ])
    assert.equal(typeof apply(structuredClone(s), bad, dice(3)), 'string', JSON.stringify(bad));
});

/** Plays with whatever is allowed, as somebody would who taps at random. */
function play(seed: number) {
  const die = seeded(seed);
  let n = seed;
  const pick = <T>(L: T[]): T => L[(n = (n * 48271) % 2147483647) % L.length]!;
  const s = fresh(TEAM, 'app', die);
  const go = (op: Op) => {
    const no = apply(s, op, die);
    assert.equal(no, null, `seed ${seed}: ${JSON.stringify(op)} ${no}`);
  };
  go({ do: 'start' });
  let steps = 0;
  while (s.phase !== 'sieg' && s.phase !== 'verloren' && steps++ < 900) {
    const D = s.dice;
    for (const f of s.figs) assert.ok(Number.isFinite(f.x) && Number.isFinite(f.y) && f.w >= 0 && !!f.out === !f.w);
    if (s.phase === 'strategie') go({ do: 'fight' });
    else if (s.phase === 'ende') go({ do: 'next' });
    else if (D?.t === 'shoot') go(D.st === 2 ? { do: 'settle' } : { do: 'roll' });
    else if (D) {
      if (!D.st) go({ do: 'roll' });
      else if (D.st === 1) go({ do: 'blows' });
      else if (D.end) go({ do: 'fought' });
      else {
        const mine = (D.turn === 'a' ? D.A : D.B)!.filter((x) => x.g && !x.u);
        go({ do: 'blow', crit: mine.some((x) => x.g === 2) });
      }
    } else if (s.npo) go({ do: 'tombgo' });
    else if (s.turn === 'nec') go({ do: 'tomb' });
    else if (!s.act) {
      const L = alive(s, 'dw').filter((f) => (s.counter ? !f.countered : f.ready));
      go(L.length && !(s.counter && die() > 3) ? { do: 'begin', id: pick(L).id } : { do: 'skip' });
      if (s.act && !s.counter) go({ do: 'order', order: die() > 2 ? 'O' : 'D' });
    } else {
      const f = s.figs.find((q) => q.id === s.act!.id)!;
      const L = options(s, f).filter((o) => !o.why);
      const o = L.length ? pick(L) : null;
      if (!o) go({ do: 'end' });
      else if (o.k === 'shoot') go({ do: 'deed', k: 'shoot', at: pick(shots(s, f)).e.id });
      else if (o.k === 'fight') go({ do: 'deed', k: 'fight', at: pick(foesNear(s, f)).id });
      else if (o.k === 'repo' || o.k === 'dash' || o.k === 'charge' || o.k === 'fallback') {
        const R = reachOf(s, f, o.k);
        const to = Array.from({ length: 60 }, () => R.at((n = (n * 48271) % 2147483647) % R.N)).find(
          ([x, y]) => typeof goalOf(s, f, o.k as 'repo', R, x, y) !== 'string',
        );
        go(to ? { do: 'move', k: o.k, x: to[0], y: to[1] } : { do: 'end' });
      } else go({ do: 'deed', k: o.k });
    }
  }
  return s;
}
test('whole games at random come to an end', () => {
  const ends = Array.from({ length: 2 }, (_, i) => play(Number(process.env.SEED ?? 1) + i));
  assert.ok(
    ends.every((s) => s.phase === 'sieg' || s.phase === 'verloren'),
    ends.map((s) => `${s.phase} ${s.tp}`).join(', '),
  );
  assert.ok(ends.every((s) => alive(s, 'nec').length <= 10 && s.cp >= 0 && s.threat <= 15));
  assert.ok(DOORS.length > 0);
});

async function start(t: TestContext, db = new Db(':memory:')) {
  const app = createApp(db, {
    ...{ dist: '/nowhere', version: 'test', apiKey: 'key', setupCode: 'SETUP-CODE', publicUrl: '', trustProxy: false, modelDir: '' },
    ...{ figures: '', gamesDir: '/nowhere', threads: 1, eventHelper: 'Bote', clientHeader: 'x-mcp-agent' },
  });
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const post = async (path: string, body: unknown, cookie = '') => {
    const res = await fetch(base + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(body),
    });
    return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  const { cookie } = await post('/api/play/join', { code: app.auth.joinCode });
  const view = async (): Promise<KillView> => {
    const res = await fetch(base + '/api/killteam/live', { headers: { cookie } });
    const reader = res.body!.getReader();
    let text = '';
    while (!text.includes('\n\n')) text += new TextDecoder().decode((await reader.read()).value);
    await reader.cancel();
    return JSON.parse(text.slice(6));
  };
  const op = async (o: object) => (await post('/api/killteam/op', { rev: (await view()).rev, ...o }, cookie)).status;
  return { db, base, post, view, op };
}
test('the server keeps every step, takes them back and opens old games again', async (t) => {
  const { db, base, post, view, op } = await start(t);
  t.after(() => db.close());
  assert.equal((await fetch(base + '/api/killteam/live')).status, 401);
  assert.equal((await post('/api/killteam/op', { do: 'new', rev: 0, team: TEAM })).status, 401);
  assert.equal(await op({ do: 'start' }), 400);
  assert.equal(await op({ do: 'new', team: TEAM.slice(1) }), 400);
  assert.equal(await op({ do: 'new', team: TEAM }), 200);
  const first = await view();
  assert.deepEqual([first.game!.phase, first.back, first.run], ['aufbau', false, 1]);
  assert.equal(await op({ do: 'undo' }), 400);
  assert.equal(await op({ do: 'start' }), 200);
  assert.equal(await op({ do: 'fight', rev: first.rev }), 409);
  assert.equal(await op({ do: 'fight' }), 200);
  assert.equal(await op({ do: 'undo' }), 200);
  assert.equal((await view()).game!.phase, 'strategie');
  assert.equal(await op({ do: 'new', team: TEAM, deck: 'echt' }), 200);
  const again = await start(t, db); // the server starts anew
  const now = await again.view();
  assert.deepEqual([now.run, now.game!.deck, now.games.map((g) => g.run)], [2, 'echt', [2, 1]]);
  assert.equal(await again.op({ do: 'open', run: 7 }), 404);
  assert.equal(await again.op({ do: 'open', run: 1 }), 200);
  assert.equal((await again.view()).game!.phase, 'strategie');
});
