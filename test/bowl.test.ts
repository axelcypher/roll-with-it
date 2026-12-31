import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { type TestContext, test } from 'node:test';
import { createApp } from '../src/server/app.ts';
import { BowlBoard, place } from '../src/server/bowl.ts';
import { Game, type Question, type Table } from '../src/server/bowl-game.ts';
import { Db } from '../src/server/db.ts';
import {
  type Bowl,
  type BowlOp,
  FACES,
  KINDS,
  type Man,
  type Side,
  badLineup,
  between,
  blitzWay,
  canSecure,
  carrier,
  chance,
  couldScore,
  freshBowl,
  lineup,
  manOf,
  onField,
  pitchOf,
  power,
  range,
  safe,
  stat,
  team,
  wayTo,
  ways,
} from '../src/shared/bowl.ts';

/** A match in the first turn of the Barons, with nobody but these on the pitch. */
function scene(men: Record<string, [number, number, Partial<Man>?]>, more: Partial<Bowl> = {}, size: Bowl['size'] = 'sevens'): Bowl {
  const b = freshBowl(size, '');
  Object.assign(b, { phase: 'play', on: 'b', turn: { b: 1, n: 0 }, ...more });
  for (const [id, [x, y, part]] of Object.entries(men)) Object.assign(manOf(b, id)!, { box: 'field', x, y, ...part });
  return b;
}
/** Dice and answers in the order they are needed. What is not named, fails the test. */
function script(dice: number[], answers: string[] = []) {
  const said: string[] = [];
  const asked: string[] = [];
  const t: Table = {
    roll: async (n, _, why) => {
      said.push(why);
      assert.ok(dice.length >= n, 'no die left for: ' + why);
      return dice.splice(0, n);
    },
    pick: async () => 0,
    ask: async (q: Question) => {
      asked.push(q.title);
      return answers.shift() ?? q.bot;
    },
    show: async () => {},
    tick: async () => {},
  };
  return { t, said, asked, dice };
}
const run = async (b: Bowl, op: BowlOp, dice: number[], answers: string[] = []) => {
  const s = script(dice, answers);
  await new Game(b, s.t).play(op);
  assert.deepEqual(s.dice, [], 'dice are left over');
  return s;
};
const no = { rerolls: { b: 0, n: 0 } };
const [DOWN, BOTH, PUSH, , STUMBLE, POW] = [1, 2, 3, 4, 5, 6];

test('Bowl: ways cost what they cost', () => {
  const b = scene({ b3: [5, 5] });
  const m = manOf(b, 'b3')!;
  assert.equal(stat(m, 'ma'), 5, 'the veteran is a square slower');
  assert.ok(safe(wayTo(b, m, { x: 10, y: 5 })!));
  const far = wayTo(b, m, { x: 12, y: 5 })!;
  assert.deepEqual([far.rushes, chance(far)], [2, 69]);
  assert.equal(wayTo(b, m, { x: 13, y: 5 }), undefined);
  b.weather = 12;
  assert.equal(chance(wayTo(b, m, { x: 12, y: 5 })!), 44);
  m.down = 'prone';
  assert.equal(wayTo(b, m, { x: 7, y: 5 })!.rushes, 0);
  assert.equal(wayTo(b, m, { x: 9, y: 5 })!.rushes, 2);
});

test('Bowl: leaving a marked square needs a dodge, and a jump goes over whoever lies there', () => {
  const b = scene({ b4: [5, 5], n4: [6, 5], n5: [6, 7] });
  const m = manOf(b, 'b4')!;
  assert.deepEqual(wayTo(b, m, { x: 4, y: 5 })!.dodges, [3]);
  assert.deepEqual(wayTo(b, m, { x: 5, y: 6 })!.dodges, [3], 'better around than straight to where two mark it');
  manOf(b, 'n4')!.down = 'prone';
  const row = scene({ b4: [5, 0], n4: [6, 0, { down: 'prone' }], n5: [6, 1, { down: 'stunned' }], b5: [5, 1], b6: [4, 1], b7: [4, 0] });
  const over = wayTo(row, manOf(row, 'b4')!, { x: 7, y: 0 })!;
  assert.deepEqual([over.jumps, over.n, over.path], [[3], 2, [{ x: 7, y: 0, jump: true }]]);
});

test('Bowl: strength, assists and who chooses', () => {
  const b = scene({ b1: [10, 5], b4: [11, 6], n4: [11, 5], n1: [15, 5] });
  const [gral, skel, big] = ['b1', 'n4', 'n1'].map((id) => manOf(b, id)!) as [Man, Man, Man];
  assert.deepEqual([power(b, gral, skel).n, power(b, gral, skel).who, power(b, gral, skel).a], [2, 'b', 5]);
  Object.assign(big, { x: 12, y: 5 });
  // the guardian marks the helper and helps himself, nobody marks him
  assert.deepEqual([power(b, gral, skel).a, power(b, gral, skel).v], [4, 3]);
  Object.assign(big, { x: 10, y: 6 });
  assert.equal(power(b, manOf(b, 'b4')!, big).who, 'n');
  assert.equal(power(scene({ b4: [5, 5], n1: [6, 5] }), manOf(b, 'b4')!, big).n, 2);
});

test('Bowl: ranges, interceptions and the sure way to the ball', () => {
  const b = scene({ b2: [5, 5], n4: [8, 5], n5: [8, 8] });
  const m = manOf(b, 'b2')!;
  const name = (x: number, y: number) => range(b, m, { x, y })?.[0];
  assert.deepEqual(
    [name(8, 5), name(8, 6), name(8, 7), name(11, 5), name(15, 5), name(18, 5), name(19, 5)],
    [...['Quick Pass', 'Quick Pass', 'Short Pass', 'Short Pass', 'Long Pass', 'Long Bomb'], undefined],
  );
  assert.deepEqual(between(b, m, { x: 11, y: 5 }).map((e) => e.id), ['n4']); // prettier-ignore
  b.weather = 12;
  assert.equal(name(15, 5), undefined);
  b.ball = { x: 5, y: 8 };
  assert.ok(canSecure(b, m));
  b.ball = { x: 6, y: 7 };
  assert.ok(!canSecure(b, m));
});

test('Bowl: a fall while rushing ends the turn', async () => {
  const b = scene({ b3: [5, 5], n4: [15, 5] }, no);
  await run(b, { type: 'move', id: 'b3', x: 11, y: 5 }, [1, 2, 3]);
  assert.equal(manOf(b, 'b3')!.down, 'prone');
  assert.deepEqual([b.on, b.turn, b.over], ['n', { b: 1, n: 1 }, '']);
});

test('Bowl: re-rolls are offered once and only in the own turn', async () => {
  const b = scene({ b4: [5, 5], n4: [15, 5] });
  const s = await run(b, { type: 'move', id: 'b4', x: 12, y: 5 }, [1, 4]);
  assert.deepEqual(s.asked, ['Rennen: daneben']);
  assert.deepEqual([b.rerolls.b, manOf(b, 'b4')!.x, b.on], [0, 12, 'b']);
});

test('Bowl: a block with two dice, armour, injury and the knight who stays', async () => {
  const b = scene({ b1: [10, 5], n4: [11, 5] }, no);
  const s = await run(b, { type: 'block', id: 'b1', to: 'n4' }, [DOWN, POW, 6, 5, 4, 5], ['pow', '12,5', 'yes']);
  assert.deepEqual([manOf(b, 'n4')!.box, manOf(b, 'b1')!.x, b.on], ['ko', 11, 'b']);
  assert.match(s.said[1]!, /Rüstung: Skeleton Lineman 4 hat 8\+/);
  assert.ok(manOf(b, 'b1')!.done);
});

test('Bowl: thick skull, regeneration and the casualties of Sevens', async () => {
  const hit = async (id: string, injury: number[]) => {
    const b = scene({ b1: [10, 5], [id]: [11, 5] }, no);
    b.men.find((m) => m.id === 'b1')!.kind = 'gral';
    const strong = power(b, manOf(b, 'b1')!, manOf(b, id)!);
    await run(b, { type: 'block', id: 'b1', to: id }, [...Array(strong.n).fill(POW), 6, 6, ...injury], ['pow', '12,5', 'no']);
    return manOf(b, id)!;
  };
  assert.equal((await hit('n4', [4, 4])).down, 'stunned');
  assert.equal((await hit('n4', [4, 5])).box, 'ko');
  assert.equal((await hit('n4', [6, 6, 4])).box, 'reserve');
  assert.equal((await hit('n4', [6, 5, 3])).fate, 'Seriously Hurt');
});

test('Bowl: both down with Wrestle, Block and Steady Footing', async () => {
  const wrestle = scene({ b4: [10, 5], n4: [11, 5] }, { ...no, ball: { by: 'n4' } });
  await run(wrestle, { type: 'block', id: 'b4', to: 'n4' }, [BOTH, 5], ['both', 'yes']);
  assert.deepEqual([manOf(wrestle, 'b4')!.down, manOf(wrestle, 'n4')!.down, wrestle.on], ['prone', 'prone', 'b']);
  const block = scene({ b1: [10, 5], n4: [11, 5] }, no);
  await run(block, { type: 'block', id: 'b1', to: 'n4' }, [BOTH, BOTH, 1, 2], ['both']);
  assert.deepEqual([manOf(block, 'b1')!.down, manOf(block, 'n4')!.down, block.on], ['', 'prone', 'b']);
  const steady = scene({ b1: [10, 5], n4: [11, 5] }, no);
  await run(steady, { type: 'block', id: 'b1', to: 'n4' }, [DOWN, DOWN, 6], ['down']);
  assert.deepEqual([manOf(steady, 'b1')!.down, steady.on], ['', 'b']);
});

test('Bowl: into the crowd, and the crowd throws the ball back', async () => {
  const b = scene({ b1: [10, 1], n4: [10, 0] }, { ...no, ball: { by: 'n4' } });
  // stunned in the crowd: he waits in the reserve. The ball: straight in, D6 + 2, then a bounce
  await run(b, { type: 'block', id: 'b1', to: 'n4' }, [PUSH, PUSH, 1, 1, 2, 3, 7], ['push', 'no']);
  assert.equal(manOf(b, 'n4')!.box, 'reserve');
  assert.deepEqual(b.ball, { x: 10, y: 5 });
  const chain = scene({ b1: [10, 5], n4: [11, 5], n5: [12, 4], n6: [12, 5], n7: [12, 6] }, no);
  await run(chain, { type: 'block', id: 'b1', to: 'n4' }, [PUSH, PUSH], ['push', '12,5', '13,5', 'yes']);
  assert.deepEqual([manOf(chain, 'n4')!.x, manOf(chain, 'n6')!.x, manOf(chain, 'b1')!.x], [12, 13, 11]);
});

test('Bowl: Dauntless evens it out, Brawler rolls one die again but not in a blitz', async () => {
  const b = scene({ b2: [10, 5], n1: [11, 5] }, no);
  await run(b, { type: 'block', id: 'b2', to: 'n1' }, [3, PUSH], ['push', '12,5', 'no']);
  assert.equal(b.on, 'b');
  const brawl = scene({ n1: [10, 5], b4: [9, 5] }, { ...no, on: 'n' });
  await run(brawl, { type: 'block', id: 'n1', to: 'b4' }, [BOTH, DOWN, PUSH], ['brawler', 'push', '8,5', 'no']);
  const blitz = scene({ n1: [10, 5], b4: [9, 5] }, { ...no, on: 'n' });
  await run(blitz, { type: 'blitz', id: 'n1', to: 'b4' }, [PUSH, PUSH], ['push', '8,5', 'no']);
  assert.ok(blitz.used.blitz && !blitzWay(blitz, manOf(blitz, 'n1')!, manOf(blitz, 'b4')!));
});

test('Bowl: Hit and Run leaves the opponent', async () => {
  const b = scene({ b4: [10, 5], n4: [11, 5] }, no, 'normal');
  assert.equal(manOf(b, 'b4')!.kind, 'faenger');
  await run(b, { type: 'block', id: 'b4', to: 'n4' }, [PUSH], ['push', '12,5', 'yes', '10,5']);
  assert.equal(manOf(b, 'b4')!.x, 10);
});

test('Bowl: a pass is caught, drifts, is fumbled or intercepted', async () => {
  const two = { b2: [5, 5], b4: [8, 5] } as Record<string, [number, number]>;
  const pass = async (men: typeof two, dice: number[], answers: string[] = [], more: Partial<Bowl> = {}) => {
    const b = scene(men, { ...no, ball: { by: 'b2' }, ...more });
    manOf(b, 'b3')!.veteran = 'used';
    await run(b, { type: 'pass', id: 'b2', x: 8, y: 5 }, dice, answers);
    return b;
  };
  const good = await pass(two, [3, 3]);
  assert.deepEqual([carrier(good)?.id, good.on, manOf(good, 'b2')!.done], ['b4', 'b', true]);
  // a natural 1 may be rolled again with Pass, the second one counts
  assert.equal((await pass(two, [1, 1, 7])).on, 'n');
  // a 2 with -1 for the sun is wide, not a fumble: three squares up and into nobody's hands
  assert.deepEqual((await pass(two, [2, 2, 2, 2, 2, 7], [], { weather: 3 })).ball, { x: 8, y: 3 });
  // back onto the catcher: no -1 for a scattered pass
  assert.equal(carrier(await pass(two, [2, 2, 2, 6, 5, 3], [], { weather: 3 }))?.id, 'b4');
  const taken = await pass({ ...two, n4: [6, 5] }, [5, 6], ['6,5']);
  assert.deepEqual([carrier(taken)?.id, taken.on], ['n4', 'n']);
});

test('Bowl: a hand-off, a touchdown, and the scorer kicks', async () => {
  const b = scene({ b2: [15, 5], b4: [16, 5] }, { ...no, ball: { by: 'b2' } });
  await run(b, { type: 'hand', id: 'b2', to: 'b4' }, [3]);
  await run(b, { type: 'move', id: 'b4', x: 19, y: 5 }, []);
  assert.deepEqual([b.score, b.phase, b.setup, b.kicker], [{ b: 1, n: 0 }, 'setup', 'b', 'b']);
});

test('Bowl: a touchdown in the turn of the others costs the next own turn', async () => {
  const b = scene({ b4: [1, 5], n4: [2, 5] }, { ...no, on: 'b', turn: { b: 2, n: 1 }, ball: { by: 'n4' } });
  Object.assign(manOf(b, 'b4')!, { x: 2, y: 6 });
  Object.assign(manOf(b, 'n4')!, { x: 1, y: 5 });
  await run(b, { type: 'block', id: 'b4', to: 'n4' }, [PUSH], ['push', '0,4', 'no']);
  assert.deepEqual([b.score.n, b.turn], [1, { b: 2, n: 2 }]);
});

test('Bowl: stalling', async () => {
  const b = scene({ b2: [17, 5] }, { ...no, ball: { by: 'b2' }, turn: { b: 3, n: 2 } });
  assert.ok(couldScore(b, manOf(b, 'b2')!));
  await run(b, { type: 'done', id: 'b2' }, [2]);
  assert.equal(b.on, 'b');
  const hit = scene({ b2: [17, 5] }, { ...no, ball: { by: 'b2' }, turn: { b: 3, n: 2 } });
  await run(hit, { type: 'endTurn' }, [3, 1, 1, 2]);
  assert.deepEqual([manOf(hit, 'b2')!.down, hit.on], ['prone', 'n']);
});

test('Bowl: a foul with a double, the referee and a bribe', async () => {
  const men = { b4: [10, 5], n4: [11, 5, { down: 'prone' }] } as Record<string, [number, number, Partial<Man>?]>;
  const off = scene(men, no);
  await run(off, { type: 'foul', id: 'b4', to: 'n4' }, [2, 2, 4], ['yes']);
  assert.deepEqual([manOf(off, 'b4')!.fate, off.on], ['Platzverweis', 'n']);
  const stays = scene(men, no);
  await run(stays, { type: 'foul', id: 'b4', to: 'n4' }, [2, 2, 5], ['yes']);
  assert.deepEqual([manOf(stays, 'b4')!.box, stays.on], ['field', 'n']);
  const paid = scene(men, { ...no, bribes: { b: 1, n: 0 } });
  await run(paid, { type: 'foul', id: 'b4', to: 'n4' }, [2, 2, 2], ['no', 'yes']);
  assert.deepEqual([paid.on, paid.bribes.b], ['b', 0]);
});

test('Bowl: securing the ball takes a 2 and ends the activation', async () => {
  const b = scene({ b4: [5, 5], n4: [15, 5] }, { ...no, ball: { x: 8, y: 5 } });
  await run(b, { type: 'secure', id: 'b4' }, [2]);
  assert.deepEqual([carrier(b)?.id, manOf(b, 'b4')!.done], ['b4', true]);
  await assert.rejects(run(scene({ n1: [5, 5] }, { on: 'n', ball: { x: 6, y: 5 } }), { type: 'secure', id: 'n1' }, []));
});

test('Bowl: whoever is stunned lies on his back for one own turn', async () => {
  const b = scene({ b4: [5, 5], n4: [15, 5, { down: 'stunned', fresh: true }], b5: [6, 1, { down: 'stunned' }] }, no);
  await run(b, { type: 'endTurn' }, []);
  assert.deepEqual([manOf(b, 'b5')!.down, manOf(b, 'n4')!.down], ['prone', 'stunned']);
  await run(b, { type: 'endTurn' }, []);
  assert.equal(manOf(b, 'n4')!.down, 'prone');
});

test('Bowl: the lineup by the rules of both sizes', () => {
  for (const size of ['sevens', 'normal'] as const) {
    const b = freshBowl(size);
    for (const s of ['b', 'n'] as const) {
      lineup(b, s);
      assert.equal(badLineup(b, s), '');
      assert.equal(team(b, s).length, pitchOf(b).max);
    }
  }
  const b = freshBowl('sevens');
  assert.match(badLineup(b, 'b'), /7 Spieler/);
  lineup(b, 'b');
  Object.assign(team(b, 'b')[0]!, { x: 5 });
  assert.match(badLineup(b, 'b'), /direkt an der Linie/);
  lineup(b, 'b');
  Object.assign(team(b, 'b')[6]!, { x: 2, y: 0 });
  assert.match(badLineup(b, 'b'), /Außenzone/);
  Object.assign(team(b, 'b')[6]!, { x: 8, y: 5 });
  assert.match(badLineup(b, 'b'), /hinter der eigenen Linie/);
});

/** Set up, with the kick still to come. */
const kick = (event: number[], rest: number[], answers: string[] = [], size: Bowl['size'] = 'sevens') => {
  const b = freshBowl(size, '');
  Object.assign(b, { phase: 'setup', kicker: 'n', setup: 'b', on: 'n', first: 'b' });
  lineup(b, 'b');
  lineup(b, 'n');
  // one square up, then the event
  const way = size === 'sevens' ? [2, 1, 6] : [2, 1];
  return run(b, { type: 'ready' }, [...way, ...event, ...rest], ['3,5', ...answers]).then((s) => ({ b, s }));
};
test('Bowl: kick-off events', async () => {
  const ref = await kick([1, 1], [7]);
  assert.deepEqual([ref.b.bribes, ref.b.ball, ref.b.on, ref.b.turn], [{ b: 1, n: 1 }, { x: 3, y: 5 }, 'b', { b: 1, n: 0 }]);
  assert.deepEqual((await kick([1, 2], [7])).b.turn, { b: 2, n: 1 });
  const high = await kick([2, 3], [3], ['5,1']);
  assert.deepEqual([carrier(high.b)?.x, carrier(high.b)?.y], [3, 4]);
  const cheer = await kick([3, 3], [5, 2, 7]);
  assert.deepEqual(cheer.b.cheer, { b: true, n: false });
  assert.deepEqual((await kick([3, 4], [2, 2, 7])).b.extra, { b: 1, n: 1 });
  const snack = await kick([5, 6], [2, 5, 4, 7]);
  assert.ok(team(snack.b, 'b').some((m) => m.marks.includes('snack')));
  const riot = await kick([6, 6], [5, 2, 7]);
  assert.equal(team(riot.b, 'n').filter((m) => m.down === 'stunned').length, 1);
  const rain = await kick([4, 4], [5, 6, 7]);
  assert.equal(rain.b.weather, 11);
});

test('Bowl: before the ball comes down some may still move', async () => {
  const { b } = await kick([1, 3], [1]);
  assert.deepEqual([b.phase, b.shift?.side, b.shift?.left], ['shift', 'n', 2]);
  const m = team(b, 'n').find((x) => x.y === 3)!;
  await run(b, { type: 'lay', id: m.id, x: m.x - 1, y: 3 }, []);
  await assert.rejects(run(b, { type: 'lay', id: m.id, x: m.x - 1, y: 3 }, []));
  await run(b, { type: 'endTurn' }, [7]);
  assert.deepEqual([b.phase, b.on, b.shift, b.turn.b], ['play', 'b', null, 1]);
  const rush = await kick([4, 6], [1]);
  assert.equal(rush.b.phase, 'charge');
  const r = team(rush.b, 'n').find((x) => x.y === 3)!;
  await run(rush.b, { type: 'move', id: r.id, x: r.x - 2, y: 3 }, []);
  assert.equal(rush.b.shift!.left, 1);
  await assert.rejects(run(rush.b, { type: 'pass', id: r.id, x: 3, y: 3 }, []));
  await run(rush.b, { type: 'endTurn' }, [7]);
  assert.equal(rush.b.phase, 'play');
});

test('Bowl: a kick that leaves the pitch goes to a player', async () => {
  const b = freshBowl('sevens', '');
  Object.assign(b, { phase: 'setup', kicker: 'n', setup: 'b', on: 'n' });
  lineup(b, 'b');
  lineup(b, 'n');
  await run(b, { type: 'ready' }, [4, 6, 6, 1, 1], ['3,5', '3,6']);
  assert.deepEqual([carrier(b)?.x, b.on], [3, 'b']);
});

// --- the board on the server ---
const board = (db = new Db(':memory:')) => ({ db, bowl: new BowlBoard(db, 0) });
const settled = async (bowl: BowlBoard) => {
  for (let i = 0; i < 2000 && bowl.view().busy && !bowl.view().ask; i++) await new Promise((r) => setImmediate(r));
  return bowl.view();
};
/** Any answer that the open question takes. */
const anyAnswer = (bowl: BowlBoard, n: () => number) => {
  const p = bowl.view().ask!;
  const all = [
    ...(p.roll
      ? [Array.from({ length: p.roll.n }, () => 1 + Math.floor(n() * (p.roll!.sides === 'block' ? 6 : (p.roll!.sides as number)))).join()]
      : []),
    ...(p.faces ? p.dice!.map(String) : []),
    ...(p.squares ?? []).map((o) => `${o.x},${o.y}`),
    ...(p.roll ? [] : (p.buttons ?? []).map(([, v]) => v)),
  ];
  return bowl.apply({ type: 'answer', id: p.id, value: all[Math.floor(n() * all.length)]! });
};
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** What has to be true at any time, whatever happens. */
const sound = (b: Bowl) => {
  const on = b.men.filter(onField);
  assert.equal(new Set(on.map((m) => m.x + ',' + m.y)).size, on.length, 'two on one square');
  for (const m of on) assert.ok(m.x >= 0 && m.y >= 0 && m.x < pitchOf(b).w && m.y < pitchOf(b).h, 'off the pitch');
  if (b.ball && 'by' in b.ball) assert.ok(onField(carrier(b)!) && !carrier(b)!.down, 'the ball lies with somebody who cannot hold it');
  if (b.phase === 'play') {
    assert.ok(b.ball, 'the ball is gone');
    if ('x' in b.ball!) assert.ok(b.ball.x >= 0 && b.ball.x < pitchOf(b).w && b.ball.y >= 0 && b.ball.y < pitchOf(b).h && !b.ball.air);
  }
  assert.ok(b.turn.b <= pitchOf(b).turns && b.turn.n <= pitchOf(b).turns, 'too many turns');
  assert.ok(b.rerolls.b >= 0 && b.rerolls.n >= 0 && !b.over && !b.td);
};

test('Bowl: whole matches by the machine alone', async () => {
  for (const size of ['sevens', 'normal'] as const)
    for (let i = 0; i < (size === 'sevens' ? 12 : 4); i++) {
      const { db, bowl } = board();
      await bowl.apply({ type: 'new', size, bot: 'bn', virtual: true });
      await bowl.apply({ type: 'toss', side: '' });
      let steps = 0;
      for (let v = await settled(bowl); v.b.phase !== 'over'; v = await settled(bowl)) {
        assert.ok(steps++ < 60, 'the match does not end');
        assert.equal(v.trouble, '');
        sound(v.b);
        await bowl.apply({ type: 'botTurn' });
      }
      bowl.close();
      db.close();
    }
});

test('Bowl: two people who try everything, with real dice', async () => {
  let ends = 0;
  for (let i = 1; i <= 10; i++) {
    const n = seeded(i * 7919);
    const { db, bowl } = board();
    await bowl.apply({ type: 'new', size: i % 5 ? 'sevens' : 'normal', bot: '', virtual: false });
    await bowl.apply({ type: 'toss', side: 'b' });
    for (let k = 0; k < 900; k++) {
      const v = await settled(bowl);
      assert.equal(v.trouble, '');
      if (v.ask) {
        if (n() < 0.03) await bowl.apply({ type: 'undo' });
        else await anyAnswer(bowl, n);
        continue;
      }
      const { b } = v;
      sound(b);
      if (b.phase === 'over') break;
      const some = <T>(all: T[]) => all[Math.floor(n() * all.length)];
      const m = some(b.men.filter((x) => x.side === (b.shift?.side ?? b.on) && onField(x)));
      const foe = m && some(b.men.filter((x) => x.side !== m.side && onField(x) && Math.hypot(x.x - m.x, x.y - m.y) < 2));
      const to = m && some([...ways(b, m).values()]);
      const mate = m && some(b.men.filter((x) => x.side === m.side && x !== m && onField(x)));
      const ops =
        b.phase === 'setup'
          ? [{ type: 'lineup' }, { type: 'ready' }]
          : [
              m && to && { type: 'move', id: m.id, x: to.x, y: to.y },
              m && foe && { type: some(['block', 'blitz', 'foul'] as const)!, id: m.id, to: foe.id },
              m && mate && { type: 'pass', id: m.id, x: mate.x, y: mate.y },
              m && mate && { type: 'hand', id: m.id, to: mate.id },
              m && { type: some(['secure', 'stand', 'done'] as const)!, id: m.id },
              m && { type: 'lay', id: m.id, x: m.x + 1, y: m.y },
              n() < 0.25 && ({ type: 'endTurn' } as const),
            ].map((o) => o || null);
      const op = some<unknown>(ops) as BowlOp | null;
      if (!op) continue;
      await bowl.apply(op).catch((e: { status?: number; message: string }) => assert.ok(e.status, e.message));
    }
    if (bowl.view().b.score.b + bowl.view().b.score.n + bowl.view().b.half > 1) ends++;
    bowl.close();
    db.close();
  }
  assert.ok(ends > 0, 'nothing ever happened');
});

test('Bowl: typed dice, taking one back, and going on after a restart', async () => {
  const { db, bowl } = board();
  const put = async (b: Bowl) => db.set('bloodbowl', JSON.stringify({ b, run: null }));
  await put({ ...scene({ b4: [5, 5], n4: [15, 5] }), virtual: false });
  bowl.close();
  const one = new BowlBoard(db, 0);
  await one.apply({ type: 'move', id: 'b4', x: 13, y: 5 });
  await settled(one);
  const ask = () => one.view().ask!;
  assert.deepEqual([ask().roll, ask().by], [{ n: 1, sides: 6 }, 'b']);
  await assert.rejects(one.apply({ type: 'answer', id: ask().id, value: '7' }));
  await assert.rejects(one.apply({ type: 'answer', id: ask().id - 1, value: '3' }));
  await one.apply({ type: 'answer', id: ask().id, value: '4' });
  await settled(one);
  await assert.rejects(one.apply({ type: 'endTurn' }), /läuft noch/);
  assert.ok(ask().roll, 'the second rush');
  one.close();
  // the app starts anew: the first rush stands, the second is still open
  const two = new BowlBoard(db, 0);
  let v = await settled(two);
  assert.deepEqual([v.b.men.find((m) => m.id === 'b4')!.x, v.ask?.roll?.n], [12, 1]);
  await two.apply({ type: 'answer', id: v.ask!.id, value: '1' });
  v = await settled(two);
  assert.equal(v.ask!.title, 'Rennen: daneben');
  await two.apply({ type: 'undo' });
  v = await settled(two);
  assert.ok(v.ask!.roll, 'the wrong die is typed again');
  await two.apply({ type: 'answer', id: v.ask!.id, value: '5' });
  v = await settled(two);
  assert.deepEqual([v.busy, v.b.men.find((m) => m.id === 'b4')!.x], [false, 13]);
  await two.apply({ type: 'undo' });
  assert.equal(two.view().b.men.find((m) => m.id === 'b4')!.x, 5);
  await assert.rejects(two.apply({ type: 'undo' }));
  two.close();
  db.close();
});

test('Bowl: what is wrong is refused, and changes by hand are kept', async () => {
  const { db, bowl } = board();
  for (const op of [
    { type: 'new', size: 'riesig', bot: '', virtual: true },
    { type: 'new', size: 'sevens', bot: 'x', virtual: true },
    { type: 'toss', side: 'x' },
    { type: 'move', id: 'b1', x: 1, y: 1 },
    { type: 'put', id: 'zz', x: 1, y: 1 },
    { type: 'put', id: 'b1', x: 1.5, y: 1 },
    { type: 'put', id: 'b1', x: 99, y: 1 },
    { type: 'mark', id: 'b1', mark: 'constructor' },
    { type: 'count', what: 'men', side: 'b', by: 1 },
    { type: 'nonsense' },
  ])
    await assert.rejects(bowl.apply(op as never), (e: { status?: number }) => !!e.status, JSON.stringify(op));
  await bowl.apply({ type: 'put', id: 'b4', x: 3, y: 3 });
  await bowl.apply({ type: 'ball', x: 3, y: 3 });
  assert.deepEqual(bowl.view().b.ball, { by: 'b4' });
  await bowl.apply({ type: 'mark', id: 'b4', mark: 'prone' });
  assert.deepEqual(bowl.view().b.ball, { x: 3, y: 3 });
  await bowl.apply({ type: 'count', what: 'score', side: 'n', by: 1 });
  await bowl.apply({ type: 'box', id: 'b4', box: 'ko' });
  assert.deepEqual([bowl.view().b.score.n, bowl.view().b.men.find((m) => m.id === 'b4')!.box], [1, 'ko']);
  bowl.close();
  const again = new BowlBoard(db, 0);
  assert.equal(again.view().b.score.n, 1);
  again.close();
  db.close();
});

test('Bowl: a photo moves figures, and doubts stay visible', () => {
  const b = scene({ b1: [5, 5], b4: [6, 6], n4: [8, 8, { down: 'stunned' }], n5: [9, 9] }, { ball: { by: 'b1' } });
  const raw = {
    figuren: [
      { id: 'b1', feld: 'G6', lage: 'steht', sicher: true },
      { id: 'b4', feld: 'F5', lage: 'liegt', sicher: false },
      { id: 'n4', feld: 'I9', lage: 'liegt', sicher: true },
      { id: 'n9', feld: 'A1' },
      { id: 'b5', feld: 'Z99' },
      null,
    ],
    ball: 'b1',
    hinweis: 'x',
  };
  place(b, raw as never, 'Claude');
  assert.deepEqual([manOf(b, 'b1')!.x, manOf(b, 'b4')!.down, manOf(b, 'n4')!.down], [6, 'prone', 'stunned']);
  assert.deepEqual(b.unsure.sort(), ['b4', 'n5']);
  assert.equal(b.trail.length, 2);
});

test('Bowl: the photo goes to a helper and back', async () => {
  const { db, bowl } = board();
  await bowl.apply({ type: 'put', id: 'b4', x: 3, y: 3 });
  assert.throws(() => bowl.read('/9j/AA', []), /Helfer/);
  assert.equal(bowl.take('pc', ['claude'], true), null);
  bowl.read('/9j/AA', []);
  assert.ok(bowl.view().reading);
  assert.equal(bowl.take('pc', ['codex'], true), null);
  const job = bowl.take('pc', ['claude'], true)!;
  assert.match(job.system, /20 Felder lang und 11 Felder breit/);
  assert.equal(bowl.answered('hq-1', {}), false);
  assert.ok(bowl.answered(job.id, { text: 'Hier: {"figuren":[{"id":"b4","feld":"E5","lage":"steht","sicher":true}],"ball":null}' }));
  assert.deepEqual([bowl.view().b.men.find((m) => m.id === 'b4')!.x, bowl.view().reading], [4, false]);
  bowl.read('/9j/AA', []);
  const late = bowl.take('pc', ['claude'], true)!;
  await bowl.apply({ type: 'put', id: 'b4', x: 7, y: 7 });
  bowl.answered(late.id, { text: '{"figuren":[]}' });
  assert.match(bowl.view().trouble, /ging inzwischen weiter/);
  bowl.close();
  db.close();
});

test('Bowl: no more than the budget', () => {
  const cost: Record<string, number> = {
    ...{ squire: 50, werfer: 80, faenger: 90, gral: 100, skelett: 40, twerfer: 65, tblitzer: 85, waechter: 115 },
  };
  for (const [size, budget, reroll] of [
    ['sevens', 600, 100],
    ['normal', 1000, 60],
  ] as const) {
    const b = freshBowl(size);
    for (const s of ['b', 'n'] as Side[]) {
      const men = b.men.filter((m) => m.side === s);
      assert.ok(men.reduce((n, m) => n + cost[m.kind]!, 0) + b.most[s] * reroll <= budget);
      if (size === 'sevens') assert.ok(men.length <= 11 && men.filter((m) => !KINDS[m.kind].line).length <= 4);
    }
  }
  assert.equal(FACES.filter((f) => f === 'push').length, 2);
  assert.equal(STUMBLE, 5);
});

test('Bowl: only whoever is at the table gets in, and an unfinished match wakes up again', async (t: TestContext) => {
  const app = createApp(new Db(':memory:'), {
    ...{ dist: '/nowhere', version: 'test', apiKey: 'key', setupCode: 'SETUP-CODE', publicUrl: '', trustProxy: false, modelDir: '' },
    ...{ figures: '', gamesDir: '/nowhere', threads: 1, eventHelper: 'Bote', clientHeader: 'x-mcp-agent' },
  });
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const post = (path: string, body: unknown, cookie = '') =>
    fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
  const step = { type: 'new', size: 'sevens', bot: 'n', virtual: true };
  assert.equal((await post('/api/bloodbowl/op', step)).status, 401);
  assert.equal((await post('/api/bloodbowl/photo', { photo: '/9j/AA==' })).status, 401);
  assert.equal((await fetch(base + '/api/bloodbowl/live')).status, 401);
  assert.deepEqual(await (await fetch(base + '/api/bloodbowl/status')).json(), { in: false });
  const cookie = (await post('/api/bloodbowl/join', { code: app.doors.code('bloodbowl') })).headers.get('set-cookie')!.split(';')[0]!;
  assert.equal((await post('/api/bloodbowl/op', step, cookie)).status, 200);
  assert.equal((await post('/api/bloodbowl/op', { type: 'move', id: 'b1', x: 1, y: 1 }, cookie)).status, 409);
  assert.equal((await post('/api/bloodbowl/op', null, cookie)).status, 400);
  assert.equal((await post('/api/bloodbowl/photo', { photo: 'x' }, cookie)).status, 400);
  assert.equal((await post('/api/bloodbowl/photo', { photo: '/9j/AA==' }, cookie)).status, 409, 'no helper');
});

test('Bowl: an own player in the crowd ends the turn, and following up comes before the dice', async () => {
  const b = scene({ b1: [5, 2], n4: [5, 1], b4: [4, 0], b5: [5, 0], b6: [6, 0] }, no);
  const s = await run(b, { type: 'block', id: 'b1', to: 'n4' }, [PUSH, PUSH, PUSH, 1, 1], ['push', '5,0', 'yes']);
  assert.deepEqual([manOf(b, 'b5')!.box, manOf(b, 'n4')!.y, manOf(b, 'b1')!.y, b.on], ['reserve', 0, 1, 'n']);
  const last = await run(scene({ b1: [5, 1], n4: [5, 0] }, no), { type: 'block', id: 'b1', to: 'n4' }, [PUSH, PUSH, 1, 1], ['push', 'no']);
  assert.ok(last.asked.includes('Nachrücken?') && s.said.at(-1)!.startsWith('Verletzung'));
});

test('Bowl: a ball never lies under somebody who stands', async () => {
  // it bounces to where the blocker followed up, and he drops it
  const b = scene({ b1: [5, 5], n4: [6, 5] }, { ...no, ball: { x: 7, y: 5 } });
  await run(b, { type: 'block', id: 'b1', to: 'n4' }, [PUSH, PUSH, 4, 1, 2], ['push', '7,5', 'yes']);
  assert.deepEqual([manOf(b, 'b1')!.x, b.ball], [6, { x: 6, y: 4 }]);
  // he falls on it while he wants to secure it
  const c = scene({ b1: [3, 3], n4: [15, 9] }, { ...no, ball: { x: 11, y: 3 } });
  await run(c, { type: 'secure', id: 'b1' }, [1, 1, 1, 1, 2]);
  assert.deepEqual([manOf(c, 'b1')!.x, c.ball, c.on], [11, { x: 11, y: 2 }, 'n']);
});

test('Bowl: the board counts a double tap once and keeps the ball in standing hands', async () => {
  const { db, bowl } = board();
  db.set(
    'bloodbowl',
    JSON.stringify({ b: { ...scene({ b4: [5, 5], b5: [7, 7, { down: 'prone' }], n4: [15, 5] }), virtual: false }, run: null }),
  );
  bowl.close();
  let one = new BowlBoard(db, 0);
  const { n } = one.view();
  await one.apply({ type: 'endTurn', n } as BowlOp);
  await one.apply({ type: 'endTurn', n } as BowlOp);
  assert.equal(one.view().b.on, 'n');
  const back = one.view().n;
  await one.apply({ type: 'undo', n: back } as BowlOp);
  await one.apply({ type: 'undo', n: back } as BowlOp);
  assert.equal(one.view().b.on, 'b');
  await one.apply({ type: 'ball', x: 5, y: 5 });
  await one.apply({ type: 'swap', id: 'b4', to: 'b5' });
  assert.deepEqual(one.view().b.ball, { x: 7, y: 7 }, 'b4 lies there now');
  await one.apply({ type: 'put', id: 'b5', x: 6, y: 7 });
  await one.apply({ type: 'ball', x: 6, y: 7 });
  await assert.rejects(one.apply({ type: 'pass', id: 'b5', x: 7.5, y: 5.25 }));
  // a step that waits for its very first die is still there after a restart
  await one.apply({ type: 'move', id: 'b5', x: 13, y: 7 });
  assert.ok((await settled(one)).ask?.roll);
  one.close();
  one = new BowlBoard(db, 0);
  assert.ok((await settled(one)).ask?.roll);
  await one.apply({ type: 'undo' });
  // counted by hand, with a new kick-off
  await one.apply({ type: 'td' });
  await settled(one);
  await one.apply({ type: 'answer', id: one.view().ask!.id, value: 'ok' });
  const v = await settled(one);
  assert.deepEqual([v.b.score.b, v.b.phase], [1, 'setup']);
  one.close();
  db.close();
});
