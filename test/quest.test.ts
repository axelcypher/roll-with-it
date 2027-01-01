import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { fit, lay, stretch, wallsAt } from '../src/shared/quest-lay.ts';
import { createApp } from '../src/server/app.ts';
import { Db } from '../src/server/db.ts';
import { QuestBoard, readMap } from '../src/server/quest.ts';
import { HEROES, heroOf } from '../src/shared/quest-heroes.ts';
import { ahead, dueNow } from '../src/shared/quest-script.ts';
import { hiddenAt, roomText } from '../src/shared/quest-rooms.ts';
import {
  type Item,
  attacked,
  lastAttack,
  MONSTERS,
  type Quest,
  type QuestView,
  diceOf,
  freshQuest,
  isOpen,
  planMoves,
  pub,
  rankOf,
  roomAt,
  stops,
  strikes,
} from '../src/shared/quest.ts';

type Json = Record<string, any>;
const JPEG = '/9j/4AAQSkZJRgABAQ==';

/** A goblin in the big room in the middle, a hero in the corridor to the left of it. */
const board = (): Quest => {
  const q = freshQuest();
  q.figs[0]!.at = [9, 9];
  q.figs.push({
    id: 'm1',
    side: 'monster',
    name: 'Goblin 1',
    short: 'G1',
    at: [12, 9],
    hp: 1,
    max: 1,
    mind: 1,
    move: 10,
    attack: 2,
    defend: 1,
  });
  return q;
};

test('a monster stays behind walls until a door is open', () => {
  const q = board();
  const goblin = q.figs.at(-1)!;
  assert.ok([...stops(q, goblin).keys()].every((k) => Number(k.split(',')[0]) >= 10));
  assert.equal(planMoves(q, []).moves[0]!.target, null);
  q.doors.push('v:9,9');
  const [move] = planMoves(q, []).moves;
  assert.deepEqual([move!.to, move!.target], [[10, 9], 'h1']);
});

test('a move against the rules is replaced', () => {
  const q = board();
  q.doors.push('v:9,9');
  const ok = planMoves(q, [{ id: 'm1', nach: 'K10', angriff: 'h1', satz: 'Zack' }]);
  assert.deepEqual([ok.fixed, ok.moves[0]!.say], [0, 'Zack']);
  for (const bad of [{ nach: 'J10' }, { nach: 'Z19' }, { nach: 'M10', angriff: 'h1' }, { nach: 'K9', angriff: 'h1' }]) {
    const { moves, fixed } = planMoves(q, [{ id: 'm1', ...bad }]);
    assert.equal(fixed, 1, JSON.stringify(bad));
    assert.equal(moves[0]!.target, 'h1');
  }
});

async function start(t: TestContext, figures = '') {
  const db = new Db(':memory:');
  const app = createApp(db, {
    ...{ dist: '/nowhere', version: 'test', apiKey: 'key', setupCode: 'SETUP-CODE', publicUrl: '', trustProxy: false, modelDir: '' },
    ...{ figures, gamesDir: '/nowhere', threads: 1, eventHelper: 'Bote', clientHeader: 'x-mcp-agent' },
  });
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
  t.after(() => {
    app.close();
    db.close();
  });
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const post = async (path: string, body: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(base + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as Json, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  const { cookie } = await post('/api/heroquest/join', { code: app.doors.code('heroquest') });
  const state = () => JSON.parse(db.get('heroquest') ?? '{}') as Quest;
  const op = (o: object) => post('/api/heroquest/op', o, { cookie });
  const ask = (o: object) => post('/api/heroquest/ask', o, { cookie });
  const place = async () => {
    await op({ type: 'set', id: 'h1', to: { at: [9, 9] } });
    await op({ type: 'add', side: 'monster', kind: 'Goblin' });
    await op({ type: 'set', id: 'm1', to: { at: [12, 9] } });
    await op({ type: 'door', key: 'v:9,9' });
  };
  return { app, base, post, cookie, state, op, ask, place };
}

test('body points and photos of a round need no AI, and nobody from outside gets in', async (t) => {
  const { base, post, cookie, state, op, ask } = await start(t);
  assert.equal((await post('/api/heroquest/op', { type: 'reset' })).status, 401);
  assert.equal((await fetch(base + '/api/heroquest/live')).status, 401);
  await op({ type: 'hp', id: 'h1', by: -3 });
  assert.equal(state().figs[0]!.hp, 5);
  assert.equal((await ask({ photo: JPEG, when: 'zwischendurch' })).status, 200);
  assert.equal((await ask({ photo: JPEG, when: 'vorher' })).status, 200);
  assert.equal((await ask({ photo: JPEG, when: 'nachher' })).status, 200);
  assert.deepEqual(
    [state().round, state().shots.map((s) => [s.round, s.when])],
    [
      2,
      [
        [1, 'zwischendurch'],
        [1, 'vorher'],
        [1, 'nachher'],
      ],
    ],
  );
  const photo = `${base}/api/heroquest/photo?id=${state().shots[0]!.id}`;
  assert.equal((await fetch(photo)).status, 401);
  assert.deepEqual(Buffer.from(await (await fetch(photo, { headers: { cookie } })).arrayBuffer()), Buffer.from(JPEG, 'base64'));
  assert.equal((await ask({ photo: '<svg>' })).status, 400);
  await op({ type: 'reset' });
  assert.deepEqual([state().figs[0]!.hp, state().round, state().shots.length], [8, 1, 0]);
});

test('without any AI the simple rules move the monsters', async (t) => {
  const { state, op, ask, place } = await start(t);
  await place();
  await op({ type: 'want', want: 'claude' });
  assert.equal((await ask({})).status, 200);
  assert.equal(state().plan!.by, 'einfache Regeln');
  await op({ type: 'accept' });
  assert.deepEqual(state().figs.at(-1)!.at, [10, 9]);
  assert.match(state().log[0]!.zuege[0]!, /greift Barbar an/);
});

test('the helper on the computer gets the question, a photo only if it can read one', async (t) => {
  const { app, post, state, op, ask, place } = await start(t);
  await place();
  await op({ type: 'want', want: 'claude' });
  const token = app.auth.issue('helper', 'PC');
  const auth = { authorization: 'Bearer ' + token };
  const next = (more: object = {}) => post('/api/helper/play/next', { can: ['claude'], ...more }, auth);
  const waiting = next();
  await new Promise((r) => setTimeout(r, 100));
  await ask({});
  await waiting; // was waiting for the practice room and asks again
  const { job } = (await next()).body;
  assert.match(job.full, /"angriff_von":\{"h1":\["K10"\]\}/);
  const text = 'Gern: {"zuege":[{"id":"m1","nach":"K10","angriff":"h1","erst":"ziehen","satz":"Der Goblin springt vor"}]}';
  await post('/api/helper/play/answer', { id: job.id, text }, auth);
  assert.deepEqual([state().ask, state().plan!.by, state().plan!.moves[0]!.target], [null, 'Claude', 'h1']);

  await ask({ photo: JPEG });
  assert.match(state().trouble, /neu verbinden/);
  assert.equal(state().shots.length, 1, 'the photo is kept anyway');
  const seeing = next({ sees: true });
  await new Promise((r) => setTimeout(r, 100));
  await ask({ photo: JPEG });
  await seeing;
  const second = (await next({ sees: true })).body.job;
  assert.equal(second.image, JPEG);
  const seen = {
    figuren: [
      { id: 'm1', feld: null },
      { art: 'Ork', feld: 'L10' },
    ],
    zuege: [{ id: 'neu1', nach: 'K10', angriff: 'h1' }],
  };
  await post('/api/helper/play/answer', { id: second.id, text: JSON.stringify(seen) }, auth);
  assert.deepEqual(
    state()
      .figs.slice(-2)
      .map((f) => f.at),
    [
      [12, 9], // nobody leaves the board because a photo does not show them
      [11, 9],
    ],
  );
  assert.deepEqual(state().unsure, ['m1']);
  assert.deepEqual(
    state().plan!.moves.map((m) => [m.id, m.target]),
    [
      ['m2', 'h1'],
      ['m1', null],
    ],
  );
});

test('the photo and the board also come over MCP', async (t) => {
  const { post, state, op, ask, place } = await start(t);
  const call = async (name: string, args: object) =>
    (
      await post(
        '/mcp',
        { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
        { authorization: 'Bearer key' },
      )
    ).body.result;
  await place();
  await op({ type: 'want', want: 'astra' });
  const waiting = call('heroquest_lies', { warten: true });
  await new Promise((r) => setTimeout(r, 100));
  await ask({ photo: JPEG });
  const { content, structuredContent: seen } = await waiting;
  assert.equal(content[2].data, JPEG);
  assert.equal(
    (await call('heroquest_antworte', { anfrage: seen.anfrage, zuege: [{ id: 'm1', nach: 'M10' }] })).structuredContent.status,
    'angenommen',
  );
  assert.equal(state().plan!.moves.length, 1);
});

test('orks from before the cards get their second point once, the ranger only comes when asked', async (t) => {
  const db = new Db(':memory:');
  const old = freshQuest();
  const ork = { side: 'monster', short: 'O1', at: null, hp: 1, max: 1, mind: 2, move: 8, attack: 3, defend: 2 } as const;
  old.figs.push({ ...ork, id: 'm1', name: 'Ork 1' }, { ...ork, id: 'm2', name: 'Ork 2', attack: 4 });
  db.set('heroquest', JSON.stringify(old));
  const board = new QuestBoard(db);
  t.after(() => {
    board.close();
    db.close();
  });
  assert.deepEqual(
    board.state.figs.map((f) => f.hp),
    [8, 7, 6, 4, 2, 1],
  );
  board.apply({ type: 'add', side: 'held', kind: 'Waldläufer' });
  const { id, hp, mind, attack, defend } = board.state.figs.at(-1)!;
  assert.deepEqual([id, hp, mind, attack, defend], ['h5', 5, 3, 2, 2]);
});

test('heroes: classes join with their values, a game from before knows its heroes, abilities are ticked, undone and rested', (t) => {
  for (const [name, h] of Object.entries(HEROES)) {
    assert.ok(name.length <= 24 && h.values.slice(1).every((v) => Number(v) > 0), name);
    assert.equal(new Set(h.can.map((a) => a.name)).size, h.can.length, name);
  }
  const db = new Db(':memory:');
  db.set('heroquest', JSON.stringify({ ...freshQuest(), round: 4 }));
  const board = new QuestBoard(db);
  t.after(() => {
    board.close();
    db.close();
  });
  const fig = (id: string) => board.state.figs.find((f) => f.id === id)!;
  assert.deepEqual(board.state.figs.map(heroOf), ['Barbar', 'Zwerg', 'Elf', 'Zauberer']);
  board.apply({ type: 'set', id: 'h2', to: { name: 'Eigener Name' } });
  assert.equal(heroOf(fig('h2')), 'Zwerg');
  assert.equal(board.state.round, 4);
  board.apply({ type: 'add', side: 'held', kind: 'Ritter' });
  board.apply({ type: 'set', id: 'h5', to: { name: 'Anderer Name' } });
  const { hp, mind, attack, defend } = fig('h5');
  assert.deepEqual([heroOf(fig('h5')), hp, mind, attack, defend], ['Ritter', 7, 2, 2, 3]);
  const use = (name: string, used = true, id = 'h5') => board.apply({ type: 'ability', id, name, used });
  assert.equal(use('Schildblock'), true);
  assert.equal(use('Schildblock'), true); // two phones at once
  assert.equal(use('Unerschütterlich'), true);
  assert.deepEqual(fig('h5').used, ['Schildblock', 'Unerschütterlich']);
  assert.equal(use('Wiegenlied'), false);
  assert.equal(use(''), false);
  assert.equal(use('Fallen entschärfen', true, 'h2'), false); // always works, nothing to tick
  assert.equal(board.state.rolls.length, 0);
  use('Schildblock', false);
  assert.deepEqual(fig('h5').used, ['Unerschütterlich']);
  use('', false);
  assert.deepEqual(fig('h5').used, []);
  board.apply({ type: 'ability', id: 'h5', name: 'Schildblock', used: true }, ANNA);
  assert.deepEqual(fig('h5').used, ['Schildblock']);
  board.apply({ type: 'undo', id: (board as any).page(ANNA).undo.id }, ANNA);
  assert.deepEqual(fig('h5').used, []);
  use('Schildblock');
  // somebody else in the place of the barbarian is not one
  board.apply({ type: 'drop', id: 'h1' });
  board.apply({ type: 'add', side: 'held', kind: 'Held' });
  assert.equal(heroOf(fig('h1')), '');
  board.apply({ type: 'reset' });
  assert.deepEqual([heroOf(fig('h5')), fig('h5').used], ['Ritter', undefined]);
});

test('a hero sits out and comes back with everything, over a new quest and in a game from before', (t) => {
  const db = new Db(':memory:');
  const { away: _, ...old } = freshQuest();
  db.set('heroquest', JSON.stringify(old));
  const board = new QuestBoard(db);
  t.after(() => {
    board.close();
    db.close();
  });
  const away = (id: string, on: boolean, who = ANNA) => board.apply({ type: 'away', id, on }, who);
  const names = (figs = board.state.figs) => figs.map((f) => f.name);
  board.apply({ type: 'set', id: 'h2', to: { at: [3, 1], gear: 'Axt', spells: [{ name: 'Mut', used: true }] } });
  board.apply({ type: 'gold', id: 'h2', by: 75 });
  board.apply({ type: 'hp', id: 'h2', by: -2 });
  board.apply({ type: 'turn', to: 'h2' });
  assert.equal(away('h2', true), true);
  assert.equal(away('h2', true), true); // two phones at once
  assert.deepEqual([names(), names(board.state.away), board.state.turn], [['Barbar', 'Elf', 'Zauberer'], ['Zwerg'], 'h3']);
  assert.deepEqual(names(pub(board.state).away), ['Zwerg']);
  board.apply({ type: 'undo', id: (board as any).page(ANNA).undo.id }, ANNA);
  assert.deepEqual([names(), board.state.away, board.state.turn], [['Barbar', 'Zwerg', 'Elf', 'Zauberer'], [], 'h2']);
  assert.deepEqual(board.state.figs[1]!.at, [3, 1]);
  away('h2', true);
  board.apply({ type: 'add', side: 'held', kind: 'Ritter' });
  assert.notEqual(board.state.figs.at(-1)!.id, 'h2');
  away('h2', false);
  const { hp, gold, gear, at } = board.state.figs.find((f) => f.id === 'h2')!;
  assert.deepEqual([hp, gold, gear, at], [5, 75, 'Axt', null]);
  away('h2', true);
  board.apply({ type: 'reset' });
  assert.deepEqual(names(board.state.away), ['Zwerg']);
  assert.deepEqual([board.state.away[0]!.hp, board.state.away[0]!.gold, board.state.away[0]!.spells![0]!.used], [7, 75, false]);
  board.apply({ type: 'add', side: 'monster', kind: 'Ork' });
  assert.equal(away(board.state.figs.at(-1)!.id, true), false);
  assert.equal(away('gibtsnicht', false), false);
});

test('a photo without an AI turn only moves figures: hidden ones and whoever was moved by hand meanwhile stay', async (t) => {
  const db = new Db(':memory:');
  const board = new QuestBoard(db);
  t.after(() => {
    board.close();
    db.close();
  });
  const asked = () => board.state.ask?.things;
  const fig = (id: string) => board.state.figs.find((f) => f.id === id)!;
  const set = (id: string, at: [number, number]) => board.apply({ type: 'set', id, to: { at } });
  board.read(JPEG);
  assert.equal(board.state.ask, null); // no helper, nothing happens
  for (const x of [0, 1, 2]) set(`h${x + 1}`, [x, 0]);
  board.apply({ type: 'hp', id: 'h1', by: -3 });
  board.take('pc', ['claude'], true);
  board.read(JPEG);
  const job = board.take('pc', ['claude'], true)!;
  assert.equal(job.image, JPEG);
  set('h2', [5, 0]);
  const figuren = [
    { id: 'h1', raum: 'R1', feld: 'B2', sicher: true },
    { id: 'h2', raum: 'Gang', feld: 'H1', sicher: true },
    { art: 'Ork', raum: 'R1', feld: 'M1', sicher: true },
  ];
  board.answered(job.id, { text: JSON.stringify({ figuren, hinweis: '' }) });
  assert.deepEqual([fig('h1').at, fig('h1').hp, fig('h2').at, fig('h3').at], [[1, 1], 5, [5, 0], [2, 0]]);
  assert.deepEqual([fig('m1').at, board.state.unsure, asked(), board.state.plan], [[12, 0], ['m1'], true, null]);
});

test('a saved game comes back whole, and the one it replaces is kept', async (t) => {
  const { state, op, place, base, cookie } = await start(t);
  await place();
  await op({ type: 'hp', id: 'h1', by: -3 });
  await op({ type: 'round', by: 1 });
  await op({ type: 'save' });
  await op({ type: 'save' });
  const saved = state();
  await op({ type: 'reset' });
  assert.equal(state().figs.length, 4);
  await op({ type: 'load', id: 1 });
  assert.deepEqual([state().figs, state().doors, state().round, state().run], [saved.figs, saved.doors, 2, saved.run]);
  const res = await fetch(base + '/api/heroquest/live', { headers: { cookie } });
  const reader = res.body!.getReader();
  const page = JSON.parse(new TextDecoder().decode((await reader.read()).value).split('data: ')[1]!);
  await reader.cancel();
  assert.deepEqual(
    page.saves.map((s: Json) => [s.why, s.round, s.monsters]),
    [
      ['laden', 1, 0],
      ['hand', 2, 1],
    ],
  );
  assert.equal((await op({ type: 'load', id: 99 })).status, 400);
});

/** A made-up quest: a goblin and a trap in the room at the top left, an ork in the middle. */
const MAP = {
  name: 'Probe',
  monster: [
    { art: 'Goblin', feld: 'C3', kraft: 4, notiz: 'GEHEIM Wache' },
    { art: 'Ork', feld: 'M10' },
  ],
  dinge: [
    { art: 'falle', feld: 'D3', name: 'GEHEIM Grube' },
    { art: 'moebel', feld: 'B2', breit: 2, name: 'Tisch', notiz: 'GEHEIM Schlüssel' },
    { art: 'tuer', kante: 'v:4,1' },
  ],
  tueren: ['v:9,9'],
  gesperrt: ['K9'],
};
const DM = { who: 'dm', name: 'DM', dm: true, lead: false };
const ANNA = { who: 'anna', name: 'Anna', dm: false, lead: false };
const BEN = { who: 'ben', name: 'Ben', dm: false, lead: false };
const table = (t: TestContext) => {
  const db = new Db(':memory:');
  const quest = new QuestBoard(db);
  t.after(() => {
    quest.close();
    db.close();
  });
  return { db, quest, fig: (id: string) => quest.state.figs.find((f) => f.id === id)! };
};

test('people take back their own steps, also when others went on playing', (t) => {
  const { quest, fig } = table(t);
  const last = (a: typeof ANNA) => (quest as any).page(a).undo;
  quest.apply({ type: 'hp', id: 'h1', by: -3 }, ANNA);
  quest.apply({ type: 'hp', id: 'h1', by: -1 }, BEN);
  assert.equal(last(ANNA).text, 'Barbar: −3 Körperkraft');
  assert.equal(quest.apply({ type: 'undo', id: last(BEN).id }, ANNA) === true, false);
  assert.equal(quest.apply({ type: 'undo', id: last(ANNA).id }, ANNA), true);
  assert.deepEqual([fig('h1').hp, last(ANNA)], [7, null]);
  quest.apply({ type: 'set', id: 'h2', to: { at: [1, 1] } }, ANNA);
  quest.apply({ type: 'set', id: 'h2', to: { at: [2, 1] } }, BEN);
  assert.match(String(quest.apply({ type: 'undo', id: last(ANNA).id }, ANNA)), /jemand anders/);
  assert.deepEqual(fig('h2').at, [2, 1]);
  quest.apply({ type: 'drop', id: 'h3' }, BEN);
  quest.apply({ type: 'undo', id: last(BEN).id }, BEN);
  assert.deepEqual(
    quest.state.figs.map((f) => f.id),
    ['h1', 'h2', 'h3', 'h4'],
  );
  quest.apply({ type: 'reset' }, BEN);
  assert.equal(last(BEN), null);
});

test('moves are ticked off one by one, and whoever was moved by hand stays', (t) => {
  const { quest, fig } = table(t);
  quest.apply({ type: 'want', want: 'claude' });
  quest.apply({ type: 'set', id: 'h1', to: { at: [9, 9] } });
  quest.apply({ type: 'door', key: 'v:9,9' });
  quest.apply({ type: 'turn', to: 'h1' });
  for (const at of [
    [12, 9],
    [13, 9],
    [14, 9],
  ] as [number, number][])
    quest.apply({ type: 'add', side: 'monster', kind: 'Goblin', at });
  assert.equal(quest.ask(''), null);
  assert.equal(quest.state.turn, 'monster');
  const plan = quest.state.plan!;
  const [a, b, c] = plan.moves;
  quest.apply({ type: 'done', id: a!.id, plan: 'alt' });
  assert.deepEqual(fig(a!.id).at, a!.from);
  quest.apply({ type: 'done', id: a!.id, plan: plan.id });
  assert.deepEqual(fig(a!.id).at, a!.to);
  quest.apply({ type: 'done', id: a!.id, plan: plan.id });
  assert.deepEqual(fig(a!.id).at, a!.from);
  quest.apply({ type: 'done', id: a!.id, plan: plan.id });
  quest.apply({ type: 'set', id: b!.id, to: { at: [15, 11] } });
  quest.apply({ type: 'done', id: b!.id, plan: plan.id });
  assert.deepEqual([fig(b!.id).at, quest.state.unsure], [[15, 11], [b!.id]]);
  quest.apply({ type: 'done', id: c!.id, plan: plan.id });
  assert.deepEqual([quest.state.plan, quest.state.round, quest.state.turn], [null, 2, 'h1']);
});

test('who sleeps does not move, mercy goes for the strongest', () => {
  const q = board();
  q.doors.push('v:9,9');
  q.figs.at(-1)!.states = ['schläft'];
  assert.deepEqual(planMoves(q, [{ id: 'm1', nach: 'K10', angriff: 'h1' }]).moves[0]!.to, [12, 9]);
  const p = board();
  p.figs[0]!.at = [11, 9];
  p.figs[3]!.at = [13, 9];
  assert.equal(planMoves(p, []).moves[0]!.target, 'h4');
  assert.equal(planMoves({ ...p, level: 'gnädig' }, []).moves[0]!.target, 'h1');
});

test('players, helpers and saved games never tell what the DM keeps hidden', async (t) => {
  const { quest, db } = table(t);
  quest.setPin('x:y');
  const page = (a: typeof ANNA) => (quest as any).page(a);
  const secret = () => {
    const all = JSON.stringify([page(ANNA), quest.view(), (quest as any).known()]);
    const ids = [...quest.state.figs, ...quest.state.items].filter((x) => x.hid).map((x) => x.id);
    assert.ok(ids.length);
    for (const s of ['GEHEIM', 'Probe', '"hid"', ...ids]) assert.ok(!all.includes(s), s);
    return page(ANNA);
  };
  quest.apply({ type: 'mapadd', map: MAP }, DM);
  assert.equal(quest.apply({ type: 'map', id: 1 }, ANNA), false);
  assert.equal(quest.apply({ type: 'map', id: 1 }, DM), true);
  let p = secret();
  assert.deepEqual([p.figs.length, p.items, p.doors, p.blocks, p.saves[0].monsters], [4, [], [], [], 0]);
  const goblin = quest.state.figs.find((f) => f.kind === 'Goblin')!;
  assert.equal(goblin.hp, 4);
  for (const op of [
    { type: 'hp', id: goblin.id, by: -1 },
    { type: 'show', id: goblin.id, on: true },
    { type: 'reveal', at: [2, 2], on: true },
    { type: 'fog', on: false },
    { type: 'load', id: 1 },
    { type: 'reset' },
    { type: 'level', to: 'gnädig' },
    { type: 'door', key: 'v:9,9' },
  ])
    assert.notEqual(quest.apply(op, ANNA), true, op.type);
  // an unknown figure and a hidden one get the same answer
  assert.equal(quest.apply({ type: 'drop', id: goblin.id }, ANNA), quest.apply({ type: 'drop', id: 'gibtsnicht' }, ANNA));
  quest.apply({ type: 'reveal', at: [1, 1], on: true }, DM);
  p = secret();
  assert.deepEqual(
    p.figs.slice(4).map((f: Json) => f.name),
    ['Goblin 1'],
  );
  assert.deepEqual(p.items.map((i: Json) => i.kind).sort(), ['moebel', 'tuer']);
  assert.equal(quest.state.items.find((i) => i.kind === 'falle')!.hid, true);
  // hidden from the AI too, and nothing walks where it is dark
  quest.apply({ type: 'want', want: 'claude' }, ANNA);
  quest.apply({ type: 'set', id: 'h1', to: { at: [3, 3] } }, ANNA);
  assert.equal(quest.ask(''), null);
  assert.deepEqual(
    quest.state.plan!.moves.map((m) => m.id),
    [goblin.id],
  );
  secret();
  quest.apply({ type: 'accept' }, ANNA);
  quest.apply({ type: 'save' }, ANNA);
  assert.match(String(quest.apply({ type: 'load', id: page(ANNA).saves[0].id }, ANNA)), /DM/);
  quest.apply({ type: 'reveal', at: [1, 1], on: false }, DM);
  assert.equal(secret().figs.length, 4);
  assert.deepEqual([page(ANNA).steps, page(ANNA).maps, page(ANNA).dm], [[], [], false]);
  assert.ok(page(DM).steps.length > 5);
  // what was taken back must not bring a hidden figure into sight
  assert.ok(!JSON.stringify(page(ANNA).undo ?? '').includes('Goblin'));
  assert.equal(db.saves().length > 0, true);
});

test('a monster on the photo that the DM had ready close by is this one', (t) => {
  const { quest } = table(t);
  quest.setPin('x:y');
  quest.apply({ type: 'mapadd', map: MAP }, DM);
  quest.apply({ type: 'map', id: 1 }, DM);
  const goblin = quest.state.figs.find((f) => f.kind === 'Goblin')!;
  quest.take('pc', ['claude'], true);
  quest.read(JPEG);
  const job = quest.take('pc', ['claude'], true)!;
  assert.ok(!job.full.includes(goblin.id));
  quest.answered(job.id, {
    text: JSON.stringify({
      figuren: [
        { art: 'Goblin', feld: 'C4' },
        { art: 'Hexer', feld: 'A1' },
      ],
    }),
  });
  const now = quest.state.figs.find((f) => f.id === goblin.id)!;
  assert.deepEqual([now.at, now.hid, now.hp, now.name], [[2, 3], undefined, 4, 'Goblin 1']);
  assert.equal(quest.state.unsure.length, 1);
});

test('the DM has a code of their own, and nobody becomes one unseen', async (t) => {
  const { base, post, cookie, state, op } = await start(t);
  assert.equal((await post('/api/heroquest/dm', { pin: 'geheim' })).status, 401);
  assert.equal((await post('/api/heroquest/dm', { pin: 'abc' }, { cookie })).status, 400);
  const dm = (await post('/api/heroquest/dm', { pin: 'geheim' }, { cookie })).cookie;
  assert.match(dm, /^rwi_dm=/);
  assert.equal((await post('/api/heroquest/dm', { pin: 'falsch' }, { cookie })).status, 403);
  assert.equal((await op({ type: 'fog', on: true })).status, 400);
  const both = { cookie: `${cookie}; ${dm}` };
  assert.equal((await post('/api/heroquest/op', { type: 'fog', on: true }, both)).status, 200);
  const live = async (query: string) => {
    const res = await fetch(base + '/api/heroquest/live' + query, { headers: both });
    const reader = res.body!.getReader();
    const page = JSON.parse(new TextDecoder().decode((await reader.read()).value).split('data: ')[1]!);
    await reader.cancel();
    return page.dm;
  };
  assert.deepEqual([await live(''), await live('?tv')], [true, false]);
  assert.equal((await post('/api/heroquest/dm/out', { reset: true }, { cookie })).status, 403);
  assert.equal((await post('/api/heroquest/dm/out', { reset: true }, both)).status, 200);
  assert.match(state().seen, /zurückgesetzt/);
  assert.equal((await post('/api/heroquest/op', { type: 'fog', on: false }, both)).status, 400);
});

test('a photo is kept once, and kept also when the question is refused', async (t) => {
  const { state, op, ask } = await start(t);
  await ask({ photo: JPEG, when: 'nachher', key: 'a' });
  await ask({ photo: JPEG, when: 'nachher', key: 'a' });
  assert.deepEqual([state().shots.length, state().round], [1, 2]);
  await ask({ photo: JPEG, when: 'nachher', key: 'b' });
  assert.deepEqual([state().shots.map((s) => s.round), state().round], [[1, 1], 2]);
  await op({ type: 'reset' });
  assert.equal((await ask({ photo: JPEG, key: 'c' })).status, 200);
  assert.equal(state().shots.length, 1);
});

test('a camera above the board sends its pictures with a key of its own', async (t) => {
  const { app, base, post, cookie, state, ask } = await start(t);
  const send = (key: string, query = '') =>
    fetch(base + '/api/heroquest/cam' + query, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + key },
      body: Buffer.from(JPEG, 'base64'),
    }).then((r) => r.status);
  assert.equal((await post('/api/heroquest/cam/key', {}, { cookie })).status, 403);
  const lead = 'rwi_lead=' + app.auth.issue('lead');
  const { key } = (await post('/api/heroquest/cam/key', {}, { cookie: lead })).body;
  assert.deepEqual([await send('falsch'), await send(key)], [401, 200]);
  assert.equal(state().shots?.length ?? 0, 0);
  assert.equal((await ask({ cam: true, when: 'vorher' })).status, 200);
  assert.equal(await send(key, '?wann=nachher'), 200);
  assert.deepEqual([state().shots.length, state().round], [2, 2]);
});

test('a photo goes to the helper with the figures of the table and in larger pieces', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'rwi-figures-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'figuren.jpg'), Buffer.from(JPEG, 'base64'));
  writeFileSync(join(dir, 'notes.txt'), 'no picture');
  const { app, post, op, ask, place } = await start(t, dir);
  await place();
  await op({ type: 'want', want: 'claude' });
  const auth = { authorization: 'Bearer ' + app.auth.issue('helper', 'PC') };
  const next = () => post('/api/helper/play/next', { can: ['claude'], sees: true }, auth);
  const waiting = next();
  await new Promise((r) => setTimeout(r, 100));
  assert.equal((await ask({ photo: JPEG, parts: [JPEG] })).status, 400);
  assert.equal((await ask({ photo: JPEG, parts: [JPEG, JPEG, JPEG, 'x'] })).status, 400);
  await ask({ photo: JPEG, parts: [JPEG, JPEG, JPEG, JPEG] });
  await waiting;
  const { job } = (await next()).body;
  assert.equal(job.image, JPEG);
  assert.deepEqual(
    job.more.map((p: { text: string }) => p.text.split(':')[0]),
    ['Bildverzeichnis', ...Array(4).fill('Vergrößerter, überlappender Ausschnitt aus dem Foto vom Brett')],
  );
  assert.ok(job.more.every((p: { data: string }) => p.data === JPEG));
});

test('what a photo leaves open is settled figure by figure', (t) => {
  const { quest } = table(t);
  const fig = (id: string) => quest.state.figs.find((f) => f.id === id)!;
  quest.take('pc', ['claude'], true);
  quest.read(JPEG);
  const job = quest.take('pc', ['claude'], true)!;
  const figuren = [
    { id: 'h1', feld: 'H11', sicher: false, oder: 'H12' },
    { id: 'h2', feld: 'G16', sicher: true, oder: 'G17' },
    { art: 'Anderes Monster', feld: 'G14', sicher: false },
  ];
  quest.answered(job.id, { text: JSON.stringify({ figuren }) });
  const m = quest.state.figs.at(-1)!.id;
  assert.deepEqual([quest.state.unsure, quest.state.maybe], [['h1', m], { h1: [7, 11] }]);
  assert.ok(!quest.state.seen!.includes('Barbar'));
  // the same square again means: right
  quest.apply({ type: 'set', id: 'h1', to: { at: [7, 10] } });
  assert.deepEqual([quest.state.unsure, pub(quest.state).maybe], [[m], {}]);
  // another kind brings its values and its name, its square is still open
  quest.apply({ type: 'set', id: m, to: { kind: 'Ork' } });
  assert.deepEqual([fig(m).name, fig(m).kind, fig(m).max, quest.state.unsure], ['Ork 1', 'Ork', MONSTERS.Ork![1], [m]]);
  quest.apply({ type: 'set', id: m, to: { kind: 'Einhorn' } });
  assert.equal(fig(m).kind, 'Ork');
});

test('the square where two printed rooms meet belongs to the red one', () => {
  assert.equal(roomAt('vorn', 17, 13), roomAt('vorn', 16, 14));
});

/** Reads a photo with nothing but these things on it. */
const things = (quest: QuestBoard, dinge: object[]) => {
  quest.take('pc', ['claude'], true);
  quest.read(JPEG);
  quest.answered(quest.take('pc', ['claude'], true)!.id, { text: '{"figuren":[]}' });
  const job = quest.take('pc', ['claude'], true)!;
  quest.answered(job.id, { text: JSON.stringify({ dinge }) });
  return job;
};
const PIECES = [
  { art: 'tuer', zwischen: ['J10', 'K10'], offen: true, sicher: true },
  { art: 'tuer', zwischen: ['L12', 'L13'], offen: false, sicher: true },
  { art: 'tuer', zwischen: ['G8', 'G9'], offen: true, sicher: true }, // one square beside the wall
  { art: 'moebel', name: 'Tisch', von: 'M9', bis: 'L8', sicher: true },
  { art: 'falle', von: 'H9', bis: 'H9', sicher: true },
  { art: 'geroell', von: 'J8', bis: 'J8', sicher: true },
  { art: 'Ding aus Gold', von: 'N11', bis: 'N11', sicher: true },
  { art: 'tuer', zwischen: ['M10', 'N10'], offen: true, sicher: true }, // no wall anywhere near
];

test('doors and furniture from a photo stand on the board, once, and stay when a photo does not show them', (t) => {
  const { quest } = table(t);
  const job = things(quest, PIECES);
  assert.ok(job.more!.every((p) => !p.text.startsWith('Bildverzeichnis')));
  const { doors, items, blocks, unsure, ask } = quest.state;
  assert.deepEqual([doors, blocks, ask], [['v:9,9', 'h:6,8'], ['9,7'], null]);
  assert.deepEqual(
    items.map((i) => [i.kind, i.name, i.edge ?? i.at, i.w, i.h]),
    [
      ['tuer', '', 'h:11,11', 1, 1],
      ['moebel', 'Tisch', [11, 7], 2, 2],
      ['falle', '', [7, 8], 1, 1],
      ['unbekannt', '', [13, 10], 1, 1],
    ],
  );
  assert.deepEqual(unsure, ['h:6,8', items[3]!.id]);
  const before = JSON.stringify([doors, items, blocks]);
  things(quest, [...PIECES, { art: 'tuer', zwischen: ['J11', 'K11'], offen: true, sicher: false }]);
  assert.equal(JSON.stringify([quest.state.doors, quest.state.items, quest.state.blocks]), before);
  things(quest, []);
  assert.equal(JSON.stringify([quest.state.doors, quest.state.items, quest.state.blocks]), before);
  // nobody walks through the table, but over the trap
  quest.apply({ type: 'add', side: 'monster', kind: 'Goblin', at: [13, 8] });
  const goblin = quest.state.figs.at(-1)!;
  assert.ok(!stops(quest.state, goblin).has('12,8') && stops(quest.state, goblin).has('14,8'));
});

test('whoever is at the table settles what a photo showed, and what they take away does not come back', (t) => {
  const { quest } = table(t);
  quest.setPin('x:y'); // there is a DM, but these are players
  things(quest, PIECES);
  const [closed, desk, trap, thing] = quest.state.items;
  quest.apply({ type: 'check', id: 'h:6,8', ok: true, shut: true }, ANNA);
  assert.ok(!quest.state.doors.includes('h:6,8') && quest.state.items.some((i) => i.edge === 'h:6,8'));
  assert.equal(quest.apply({ type: 'itemset', id: thing!.id, to: { kind: 'truhe', note: 'x' } }, ANNA), true);
  assert.deepEqual([quest.state.items[3]!.kind, quest.state.items[3]!.note, quest.state.unsure], ['truhe', undefined, []]);
  quest.apply({ type: 'itemdrop', id: trap!.id }, ANNA);
  quest.apply({ type: 'itemdrop', id: closed!.id }, ANNA);
  quest.apply({ type: 'door', key: 'v:9,9' }, ANNA);
  things(quest, PIECES);
  assert.ok(!quest.state.items.some((i) => i.kind === 'falle' || i.edge === 'h:11,11') && !quest.state.doors.includes('v:9,9'));
  assert.equal(pub(quest.state).gone, undefined);
  // what the DM put down themselves is not theirs to change
  quest.apply({ type: 'item', kind: 'treppe', at: [1, 1] }, DM);
  assert.equal(quest.apply({ type: 'itemdrop', id: quest.state.items.at(-1)!.id }, ANNA), false);
  assert.ok(quest.state.items.some((i) => i.id === desk!.id));
});

test('what the DM had ready is shown when the photo shows it, everything else stays hidden', (t) => {
  const { quest } = table(t);
  quest.setPin('x:y');
  const dinge = [
    { art: 'falle', feld: 'H8', name: 'Grube' },
    { art: 'geheimtuer', kante: 'v:9,9' },
    { art: 'geheimtuer', kante: 'h:11,11' },
    { art: 'schatz', feld: 'C3', notiz: '50 Gold' },
  ];
  quest.apply({ type: 'mapadd', map: { name: 'Keller', dinge } }, DM);
  quest.apply({ type: 'map', id: 1 }, DM);
  const job = things(quest, [
    { art: 'falle', von: 'H9', bis: 'H9', sicher: true },
    { art: 'tuer', zwischen: ['J10', 'K10'], offen: true, sicher: true },
  ]);
  assert.ok(!/Grube|C3|geheim/.test(job.full));
  assert.deepEqual(
    pub(quest.state).items.map((i) => [i.kind, i.name, i.edge ?? i.at]),
    [
      ['falle', 'Grube', [7, 7]],
      ['geheimtuer', '', 'v:9,9'],
    ],
  );
  assert.equal(quest.state.items.length, 4);
});

test('an attack counts skulls against the right shields, and one tap takes it back', (t) => {
  const { quest } = table(t);
  const dice = (...sides: number[]) => (quest.die = () => sides.shift() ?? 0);
  const fig = (id: string) => quest.state.figs.find((f) => f.id === id)!;
  const fight = (id: string, to: string, attack: number, defend: number, plan?: string) =>
    quest.apply({ type: 'fight', id, to, attack, defend, plan }, ANNA);
  const guard = () => quest.apply({ type: 'guard', id: quest.state.blow!.id }, ANNA);
  const last = () => quest.state.rolls.at(-1)!;
  quest.apply({ type: 'add', side: 'monster', kind: 'Gargoyle', at: [2, 1] });
  const m = quest.state.figs.at(-1)!.id;
  dice(0, 1, 2, 3, 5, 5); // three skulls against white, black, black: only the black ones help a monster
  assert.equal(fight('h1', m, 3, 3), true);
  assert.deepEqual(
    [fig(m).hp, last().foe, last().by],
    [2, { name: 'Gargoyle 1', side: 'monster', dice: ['weiss', 'schwarz', 'schwarz'], lost: 1, dead: false }, 'Anna'],
  );
  dice(0, 0, 3, 5); // two skulls against white, black: a hero needs the white one
  fight(m, 'h1', 2, 2);
  assert.equal(fig('h1').hp, 8); // nothing happens before the hero has rolled
  guard();
  assert.equal(fig('h1').hp, 7);
  dice(3, 5, 5); // no skull, so nobody defends
  fight(m, 'h1', 3, 2);
  assert.deepEqual([fig('h1').hp, last().foe!.dice], [7, []]);
  dice(0, 0, 0, 0, 0, 0);
  fight('h1', m, 6, 0);
  assert.deepEqual([fig(m).hp, last().foe!.lost, last().foe!.dead], [0, 2, true]);
  assert.equal(fight('h1', m, 3, 3), false); // it is down already
  assert.equal(fight('h1', 'h1', 3, 3), false);
  assert.equal(fight('h1', 'h2', 13, 3), false);
  const undo = quest.state.rolls.length && (quest as unknown as { page: (a: object) => { undo: { id: number } } }).page(ANNA).undo;
  quest.apply({ type: 'undo', id: (undo as { id: number }).id }, ANNA);
  assert.deepEqual([fig(m).hp, last().undone, quest.state.rolls.length], [2, true, 4]);
});

test('nobody but the players rolls for a hero', (t) => {
  const { quest } = table(t);
  quest.setPin('x:y');
  quest.die = () => 0;
  const fig = (id: string) => quest.state.figs.find((f) => f.id === id)!;
  quest.apply({ type: 'set', id: 'h1', to: { at: [1, 1] } }, DM);
  quest.apply({ type: 'add', side: 'monster', kind: 'Gargoyle', at: [2, 1] }, DM);
  const m = quest.state.figs.at(-1)!.id;
  quest.apply({ type: 'show', id: m, on: true }, DM);
  const no = (op: object) => assert.match(String(quest.apply(op, DM)), /würfeln selbst/);
  const hit = { type: 'fight', id: m, to: 'h1', attack: 3, defend: 2 };
  // the DM may not roll the attack of a hero, only type in what the real dice show
  no({ type: 'roll', n: 2, id: 'h1' });
  no({ type: 'fight', id: 'h1', to: m, attack: 3, defend: 2 });
  assert.equal(quest.state.rolls.length, 0);
  for (const skulls of [-1, 13, 1.5, 'x'])
    assert.equal(quest.apply({ type: 'fight', id: 'h1', to: m, attack: 3, defend: 2, skulls }, DM), false);
  quest.die = () => 5; // the monster still defends with the dice of the app
  quest.apply({ type: 'fight', id: 'h1', to: m, attack: 3, defend: 2, skulls: 3 }, DM);
  assert.deepEqual([fig(m).max - fig(m).hp, quest.state.rolls.at(-1)!.foe!.dice], [1, ['schwarz', 'schwarz']]);
  // the defence waits, everybody sees it, and no other attack comes in between
  quest.die = () => 0;
  assert.equal(quest.apply(hit, DM), true);
  const { blow } = quest.state;
  assert.deepEqual([blow!.white.length, fig('h1').hp, pub(quest.state).blow, quest.state.rolls.length], [3, 8, blow, 1]);
  assert.match(String(quest.apply(hit, DM)), /Erst wehrt Barbar ab/);
  no({ type: 'guard', id: blow!.id });
  quest.apply({ type: 'guard', id: blow!.id, shields: 1 }, DM);
  assert.deepEqual([fig('h1').hp, quest.state.blow, quest.state.rolls.at(-1)!.foe!.dice], [6, null, ['weiss']]);
  quest.apply({ type: 'guard', id: blow!.id, shields: 0 }, DM); // a second tap
  assert.equal(fig('h1').hp, 6);
  // taking it back asks for the shields again, once more takes back the attack
  const undo = () => quest.apply({ type: 'undo', id: view(quest, DM).undo!.id }, DM);
  undo();
  assert.deepEqual([fig('h1').hp, quest.state.blow?.id], [8, blow!.id]);
  undo();
  assert.equal(quest.state.blow, null);
  // a player who taps rolls, also the defence
  quest.apply(hit, DM);
  quest.die = () => 3;
  quest.apply({ type: 'guard', id: quest.state.blow!.id }, ANNA);
  assert.deepEqual([fig('h1').hp, quest.state.rolls.at(-1)!.foe!.dice], [7, ['weiss', 'weiss']]);
  // a hidden monster gives nothing away, and a hero who is down blocks nobody
  quest.die = () => 0;
  quest.apply({ type: 'show', id: m, on: false }, DM);
  quest.apply(hit, DM);
  assert.equal(pub(quest.state).blow, null);
  quest.apply({ type: 'guard', id: quest.state.blow!.id }, ANNA);
  assert.equal(fig('h1').hp, 7);
  quest.apply({ type: 'hp', id: 'h1', by: -8 }, DM);
  assert.equal(quest.apply({ ...hit, to: 'h2' }, DM), true);
});

test('monsters block with one side of six, over many real rolls', (t) => {
  const { quest } = table(t);
  quest.apply({ type: 'add', side: 'monster', kind: 'Gargoyle', at: [2, 1] }, DM);
  const m = quest.state.figs.at(-1)!.id;
  (quest as any).save({ figs: quest.state.figs.map((f) => (f.id === m ? { ...f, hp: 1e6, max: 1e6 } : f)) });
  let [dice, black] = [0, 0];
  for (let i = 0; i < 3000; i++) {
    quest.apply({ type: 'fight', id: 'h1', to: m, attack: 3, defend: 4, skulls: 3 }, DM);
    const { foe } = quest.state.rolls.at(-1)!;
    const n = foe!.dice.filter((d) => d === 'schwarz').length;
    assert.equal(foe!.lost, Math.max(0, 3 - n));
    [dice, black] = [dice + foe!.dice.length, black + n];
  }
  assert.equal(dice, 12_000);
  assert.ok(Math.abs(black / dice - 1 / 6) < 0.025);
});

test('the DM may favour one side with the dice of the app, and nobody else learns of it', (t) => {
  const { quest } = table(t);
  quest.setPin('x:y');
  assert.equal(quest.apply({ type: 'luck', to: 'held' }, ANNA), false);
  assert.equal(quest.apply({ type: 'luck', to: 'toString' }, DM), false);
  const rate = (good: string, side: string) => {
    const dice: string[] = (quest as any).white(60_000, good, side);
    return dice.filter((d) => d === good).length / dice.length;
  };
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.015, `${a} is not ${b}`);
  const all = () => [rate('kopf', 'held'), rate('weiss', 'held'), rate('kopf', 'monster'), rate('schwarz', 'monster')];
  for (const [luck, want] of [
    ['normal', [1 / 2, 1 / 3, 1 / 2, 1 / 6]],
    ['monster', [3 / 8, 2 / 9, 5 / 8, 17 / 72]],
    ['held', [5 / 8, 4 / 9, 3 / 8, 7 / 72]],
  ] as const) {
    if (luck !== 'normal') assert.equal(quest.apply({ type: 'luck', to: luck }, DM), true);
    all().forEach((r, i) => near(r, want[i]!));
  }
  // real dice stay as they are typed in, and free dice stay fair
  quest.apply({ type: 'add', side: 'monster', kind: 'Gargoyle', at: [2, 1] }, DM);
  const m = quest.state.figs.at(-1)!.id;
  quest.apply({ type: 'fight', id: 'h1', to: m, attack: 3, defend: 2, skulls: 1 }, DM);
  assert.deepEqual(quest.state.rolls.at(-1)!.white, ['kopf']);
  near((quest as any).white(60_000).filter((d: string) => d === 'kopf').length / 60_000, 1 / 2);
  // the players see neither the setting nor the step
  assert.equal(view(quest, DM).luck, 'held');
  assert.equal(view(quest, ANNA).luck, 'normal');
  assert.doesNotMatch(JSON.stringify([view(quest, ANNA), pub(quest.state), quest.view()]), /Vorteil|"luck":"held"/);
  quest.apply({ type: 'reset' }, DM);
  assert.equal(quest.state.luck, 'held');
});

test('a monster with values of its own stands out, for the players until the DM hides it', (t) => {
  const { quest } = table(t);
  quest.setPin('x:y');
  const add = (kind: string) => (quest.apply({ type: 'add', side: 'monster', kind, at: [2, 1] }, DM), quest.state.figs.at(-1)!.id);
  const id = add('Ork');
  const rank = () =>
    rankOf(
      quest.state,
      quest.state.figs.find((f) => f.id === id)!,
    );
  const set = (to: object, a = DM) => quest.apply({ type: 'set', id, to }, a);
  assert.equal(rank(), '');
  // the set for five gives an ork two points: neither the old nor the new one is special
  quest.apply({ type: 'rules', to: 'Fünf Helden' }, DM);
  assert.equal(rank(), '');
  add('Ork');
  const other = quest.state.figs.at(-1)!;
  assert.deepEqual([other.max, rankOf(quest.state, other)], [2, '']);
  // damage is no value of its own, a changed value is
  quest.apply({ type: 'hp', id: other.id, by: -1 }, DM);
  assert.equal(rankOf(quest.state, quest.state.figs.at(-1)!), '');
  set({ attack: 4 });
  assert.equal(rank(), 'mini');
  set({ max: 4 });
  assert.equal(rank(), 'boss');
  quest.apply({ type: 'hp', id, by: -3 }, DM);
  assert.equal(rank(), 'boss');
  const page = (a: typeof ANNA): QuestView => (quest as any).page(a);
  const told = () => page(ANNA).figs.find((f) => f.id === id)?.rank;
  assert.deepEqual([told(), page(ANNA).figs.filter((f) => f.rank).length], ['boss', 1]);
  // the DM has the last word, nobody else does
  set({ rank: '' });
  assert.equal(rank(), '');
  set({ rank: 'boss' }, ANNA);
  set({ rank: 'toString' });
  assert.equal(rank(), '');
  set({ rank: 'mini' });
  assert.equal(rank(), 'mini');
  assert.equal(told(), 'mini');
  assert.equal(quest.apply({ type: 'plain', on: true }, ANNA), false);
  assert.equal(quest.apply({ type: 'plain', on: true }, DM), true);
  assert.doesNotMatch(JSON.stringify([pub(quest.state), page(ANNA), quest.view()]), /"rank"|"plain"|Miniboss|Ringe/);
  assert.equal(rank(), 'mini');
  quest.apply({ type: 'plain', on: false }, DM);
  // who is covered stays covered
  quest.apply({ type: 'show', id, on: false }, DM);
  assert.doesNotMatch(JSON.stringify(page(ANNA)), /"rank"/);
  quest.apply({ type: 'show', id, on: true }, DM);
  set({ rank: null });
  assert.equal(rank(), 'boss');
  assert.equal(
    rankOf(
      quest.state,
      quest.state.figs.find((f) => f.id === 'h1')!,
    ),
    '',
  );
});

test('dice without a fight touch nothing, and what the DM rolls for hidden monsters stays with the DM', (t) => {
  const { quest } = table(t);
  quest.setPin('x:y');
  quest.die = () => 5;
  const before = JSON.stringify(quest.state.figs);
  assert.equal(quest.apply({ type: 'roll', n: 2, red: true, id: 'h1' }, ANNA), true);
  assert.deepEqual([quest.state.rolls[0]!.red, quest.state.rolls[0]!.who], [[6, 6], 'Barbar']);
  for (const n of [0, 13, 1.5]) assert.equal(quest.apply({ type: 'roll', n }, ANNA), false);
  assert.equal(JSON.stringify(quest.state.figs), before);
  quest.apply({ type: 'add', side: 'monster', kind: 'Ork', at: [2, 1] }, DM);
  const m = quest.state.figs.at(-1)!.id;
  quest.apply({ type: 'show', id: m, on: false }, DM);
  assert.equal(quest.apply({ type: 'fight', id: 'h1', to: m, attack: 3, defend: 2 }, ANNA), false);
  assert.equal(quest.apply({ type: 'fight', id: m, to: 'h1', attack: 3, defend: 2 }, DM), true);
  quest.apply({ type: 'guard', id: quest.state.blow?.id, shields: 0 }, DM);
  assert.deepEqual([quest.state.rolls.length, pub(quest.state).rolls.length], [2, 1]);
  for (let i = 0; i < 50; i++) quest.apply({ type: 'roll', n: 1 }, ANNA);
  assert.equal(quest.state.rolls.length, 40);
});

test("rules count for new monsters only, can be taken back, and sets of one's own are kept", (t) => {
  const { quest } = table(t);
  const view = (a: typeof ANNA): QuestView => (quest as any).page(a);
  const ork = () => (quest.apply({ type: 'add', side: 'monster', kind: 'Ork' }), quest.state.figs.at(-1)!.max);
  assert.equal(ork(), 1);
  quest.apply({ type: 'rules', to: 'Fünf Helden' }, ANNA);
  assert.deepEqual([ork(), quest.state.figs.find((f) => f.kind === 'Ork')!.max], [2, 1]);
  quest.apply({ type: 'drop', id: quest.state.figs.at(-1)!.id }, ANNA);
  const mine = { name: 'Hart', values: { Ork: { hp: 3, attack: 3 }, Quatsch: { hp: 9 } }, extra: 9, boss: 2, gold: 1.5 };
  assert.match(String(quest.apply({ type: 'rulesave', rules: { ...mine, name: 'original' } })), /bleibt/);
  assert.equal(quest.apply({ type: 'rulesave', rules: mine }), true);
  assert.equal(quest.state.rules.name, 'Fünf Helden');
  quest.apply({ type: 'rules', to: 'Hart' }, ANNA);
  assert.deepEqual(quest.state.rules, { name: 'Hart', values: { Ork: { hp: 3 } }, extra: 0, boss: 2, gold: 1.5 });
  quest.apply({ type: 'undo', id: view(ANNA).undo!.id }, ANNA);
  assert.equal(quest.state.rules.name, 'Fünf Helden');
  quest.apply({ type: 'reset' });
  assert.equal(quest.state.rules.name, 'Fünf Helden');
  quest.setPin('x:y');
  quest.apply({ type: 'rules', to: 'Hart' }, DM);
  for (const op of [
    { type: 'rules', to: 'Original' },
    { type: 'rulesave', rules: mine },
  ])
    assert.equal(quest.apply(op, ANNA), false);
  assert.deepEqual([view(ANNA).rules.name, view(ANNA).rules.values, view(ANNA).presets], ['Hart', {}, []]);
  assert.equal(view(DM).presets.length, 3);
});

test('rolling the attack of a planned move also makes the move', (t) => {
  const { quest } = table(t);
  quest.die = () => 0;
  quest.apply({ type: 'set', id: 'h1', to: { at: [1, 1] } });
  quest.apply({ type: 'add', side: 'monster', kind: 'Goblin', at: [4, 1] });
  const m = quest.state.figs.at(-1)!.id;
  quest.apply({ type: 'want', want: 'claude' });
  quest.ask(''); // nobody is there, so the simple rules answer
  const plan = quest.state.plan!;
  assert.equal(plan.moves[0]!.target, 'h1');
  quest.apply({ type: 'fight', id: m, to: 'h1', attack: 2, defend: 0, plan: plan.id }, ANNA);
  const { figs, round } = quest.state;
  assert.deepEqual([figs.at(-1)!.at, figs[0]!.hp, quest.state.plan, round], [plan.moves[0]!.to, 6, null, 2]);
  assert.match(quest.view().kaempfe[0]!, /^Runde 1: Goblin 1 greift Barbar an: 2 Treffer, 0 abgewehrt/);
});

test('archers shoot at whoever they see, others also hit across a corner, and walls stop both', () => {
  const q = freshQuest();
  const put = (kind: string, at: [number, number]) => {
    const [short, hp, mind, move, attack, defend] = MONSTERS[kind]!;
    const f = { id: 'm' + q.figs.length, side: 'monster' as const, kind, name: kind, short, at, hp, max: hp, mind, move, attack, defend };
    q.figs.push(f);
    return f;
  };
  q.figs[0]!.at = [1, 1];
  const bow = put('Ork-Bogenschütze', [4, 3]);
  const knife = put('Assassine', [2, 2]);
  const goblin = put('Goblin', [1, 3]);
  assert.deepEqual([strikes(q, bow, [4, 2], [1, 1]), strikes(q, bow, [4, 1], [1, 1])], [true, true]);
  assert.equal(strikes(q, bow, [4, 4], [1, 1]), false); // another room
  assert.equal(strikes(q, bow, [3, 3], [1, 1]), false); // the other one stands in the way
  assert.deepEqual([diceOf(q, bow, [4, 1], [1, 1]), diceOf(q, bow, [2, 1], [1, 1])], [3, 1]);
  assert.deepEqual([strikes(q, knife, [2, 2], [1, 1]), strikes(q, goblin, [2, 2], [1, 1])], [true, false]);
  assert.equal(strikes(q, knife, [0, 0], [1, 1]), false); // through the corner of a room
  const { moves } = planMoves(q, []);
  const shot = moves.find((m) => m.id === bow.id)!;
  assert.equal(shot.target, 'h1');
  assert.equal(diceOf(q, bow, shot.to, [1, 1]), 3);
});

test('monsters of other boxes have their values, and a photo offers them only when they play', (t) => {
  const { quest } = table(t);
  const guide = () => (quest as any).photoGuide() as string;
  assert.ok(!guide().includes('Riesenwolf') && guide().includes('Abscheulichkeit'));
  quest.apply({ type: 'add', side: 'monster', kind: 'Riesenwolf', at: [2, 2] });
  assert.ok(guide().includes('Riesenwolf'));
  const wolf = quest.state.figs.at(-1)!;
  assert.deepEqual([wolf.name, wolf.hp, wolf.mind, wolf.move, wolf.attack, wolf.defend], ['Riesenwolf 1', 5, 1, 9, 6, 3]);
  quest.apply({ type: 'add', side: 'held', kind: 'Hellebardier' });
  const helper = quest.state.figs.at(-1)!;
  assert.deepEqual([helper.side, helper.kind, helper.max, helper.attack, helper.defend], ['held', 'Hellebardier', 2, 3, 3]);
  const shorts = Object.values(MONSTERS).map(([short]) => short);
  assert.equal(new Set(shorts).size, shorts.length);
});

test('the other side of the board: its own rooms, one step back brings everything back, and a photo of it changes nothing', (t) => {
  const { quest, fig } = table(t);
  quest.apply({ type: 'set', id: 'h1', to: { at: [2, 1] } });
  quest.apply({ type: 'door', key: 'v:4,2' });
  assert.equal(quest.apply({ type: 'board', to: 'hoehle' }, ANNA), true);
  assert.deepEqual([quest.state.board, quest.state.doors, fig('h1').at], ['hoehle', [], null]);
  assert.equal(roomAt('hoehle', 25, 13), roomAt('hoehle', 19, 5));
  assert.equal(quest.apply({ type: 'door', key: 'v:18,6' }), true); // into the largest cave
  assert.equal(quest.apply({ type: 'door', key: 'v:8,2' }), true);
  assert.equal(quest.apply({ type: 'door', key: 'v:4,3' }), false);
  quest.apply({ type: 'undo', id: (quest as any).page(ANNA).undo?.id }, ANNA);
  assert.deepEqual([quest.state.board, fig('h1').at], ['vorn', [2, 1]]);
  quest.take('pc', ['claude'], true);
  quest.read('photo');
  const id = quest.state.ask!.id;
  quest.answer('Claude', id, { seite: 'Höhle', figuren: [{ id: 'h1', feld: 'F9', sicher: true }] });
  assert.deepEqual([fig('h1').at, quest.state.flip, quest.state.ask], [[2, 1], 'hoehle', null]);
  assert.match(quest.state.trouble, /Höhle/);
  quest.apply({ type: 'board', to: 'hoehle' }, ANNA); // the same photo is read again, now with the right rooms
  assert.deepEqual([quest.state.flip, quest.state.trouble, quest.state.ask?.only], [undefined, '', true]);
  assert.equal(quest.take('pc', ['claude'], true)?.image, 'photo');
  assert.equal(readMap({ name: 'K', brett: 'hoehle', tueren: ['v:18,6'] }) instanceof Object, true);
  assert.equal(typeof readMap({ name: 'K', tueren: ['v:18,6'] }), 'string');
});

const TOBI = { who: 'dm:x', name: 'DM', dm: true, lead: false };
/** What the page of somebody shows. */
const view = (quest: QuestBoard, a: object): QuestView => (quest as any).page(a);

test('an unsure photo or something else beside it uncovers nothing the DM has ready', (t) => {
  const { quest } = table(t);
  quest.setPin('x');
  quest.apply({ type: 'fog', on: true }, TOBI);
  quest.apply({ type: 'item', kind: 'falle', at: [3, 2], name: 'Grube' }, TOBI);
  quest.apply({ type: 'item', kind: 'schatz', at: [3, 4] }, TOBI);
  quest.apply({ type: 'add', side: 'monster', kind: 'Goblin', at: [2, 2] }, TOBI);
  quest.take('pc', ['claude'], true);
  quest.read('photo');
  quest.answer('Claude', quest.state.ask!.id, {
    seite: 'Vorderseite',
    figuren: [{ id: 'neu', art: 'Goblin', feld: 'C2', raum: 'R1', sicher: false }],
  });
  quest.answer('Claude', quest.state.ask!.id, {
    dinge: [
      { art: 'unbekannt', von: 'C3', bis: 'C3', sicher: true },
      { art: 'truhe', von: 'D5', bis: 'D5', sicher: true },
    ],
  });
  assert.ok(quest.state.items.filter((i) => i.kind === 'falle' || i.kind === 'schatz').every((i) => i.hid));
  assert.equal(quest.state.figs.filter((f) => f.kind === 'Goblin' && f.hid).length, 1);
});

test('whoever is covered leaves the plan, and nobody else sees or takes back a step of the DM', (t) => {
  const { quest } = table(t);
  quest.setPin('x');
  quest.apply({ type: 'add', side: 'monster', kind: 'Goblin', at: [3, 2] }, TOBI);
  const id = quest.state.figs.at(-1)!.id;
  (quest as any).save({
    plan: { id: 'p', by: 'x', moves: [{ id, from: [3, 2], to: [2, 2], first: 'ziehen', target: null, say: '' }], note: '', tell: '' },
  });
  quest.apply({ type: 'show', id, on: false }, TOBI);
  assert.deepEqual(quest.state.plan?.moves, []);
  quest.apply({ type: 'accept' }, ANNA);
  assert.ok(!JSON.stringify(quest.state.log).includes('Goblin'));
  assert.deepEqual(quest.state.figs.at(-1)!.at, [3, 2]);
  assert.ok(!view(quest, { ...TOBI, who: 'x', dm: false }).undo?.text.includes('Goblin'));
});

test('a thing the DM moves under cover is covered, and a new monster does not tell secret rules', (t) => {
  const { quest } = table(t);
  quest.apply({ type: 'rulesave', rules: { ...quest.state.rules, name: 'Geheim', values: { Goblin: { hp: 9 } } } }, TOBI);
  quest.apply({ type: 'rules', to: 'Geheim' }, TOBI);
  quest.setPin('x');
  quest.apply({ type: 'fog', on: true }, TOBI);
  quest.apply({ type: 'reveal', at: [2, 2], on: true }, TOBI);
  quest.apply({ type: 'item', kind: 'truhe', at: [2, 2] }, TOBI);
  assert.equal(pub(quest.state).items.length, 1);
  quest.apply({ type: 'itemset', id: quest.state.items[0]!.id, to: { at: [12, 9] } }, TOBI);
  assert.equal(pub(quest.state).items.length, 0);
  quest.apply({ type: 'add', side: 'monster', kind: 'Goblin' }, ANNA);
  assert.equal(quest.state.figs.at(-1)!.max, MONSTERS.Goblin![1]);
  quest.apply({ type: 'add', side: 'monster', kind: 'Goblin' }, TOBI);
  assert.equal(quest.state.figs.at(-1)!.max, 9);
  assert.equal(quest.apply({ type: 'add', side: 'monster', kind: ['Goblin'] }, TOBI), false);
  assert.equal(quest.apply({ type: 'block', key: '09,9' }, TOBI), false);
});

test('a new game keeps nothing the photos of the old one taught, and an old one no other rules', (t) => {
  const { quest } = table(t);
  (quest as any).save({ gone: ['truhe:2,2'], flip: 'hoehle', maybe: { h1: [1, 1] } });
  quest.apply({ type: 'save' }, ANNA);
  quest.apply({ type: 'reset' }, ANNA);
  assert.deepEqual([quest.state.gone, quest.state.flip, quest.state.maybe], [[], undefined, {}]);
  quest.apply({ type: 'rules', to: 'Fünf Helden' }, TOBI);
  quest.setPin('x');
  assert.equal(quest.apply({ type: 'load', id: 1 }, ANNA), true);
  assert.equal(quest.state.rules.name, 'Fünf Helden');
});

test('steps of one side of the board are not taken back on the other', (t) => {
  const { quest, fig } = table(t);
  const undo = (a: object) => quest.apply({ type: 'undo', id: view(quest, a).undo?.id ?? 0 } as any, a as any);
  const BEN = { who: 'ben', name: 'Ben', dm: false, lead: false };
  quest.apply({ type: 'door', key: 'v:4,2' }, ANNA);
  quest.apply({ type: 'set', id: 'h1', to: { at: [2, 1] } }, ANNA);
  quest.apply({ type: 'board', to: 'hoehle' }, BEN);
  assert.equal(view(quest, ANNA).undo, null);
  quest.apply({ type: 'door', key: 'v:18,6' }, ANNA);
  quest.apply({ type: 'set', id: 'h1', to: { at: [20, 8] } }, ANNA);
  assert.equal(undo(BEN), true);
  assert.deepEqual([quest.state.board, quest.state.doors, fig('h1').at], ['vorn', ['v:4,2'], [2, 1]]);
  assert.equal(undo(ANNA), true); // her step from before, not the one in the caves
  assert.equal(fig('h1').at, null);
});

test('taking back a lower maximum brings the points back', (t) => {
  const { quest, fig } = table(t);
  const { hp } = fig('h1');
  quest.apply({ type: 'set', id: 'h1', to: { max: 5 } }, ANNA);
  quest.apply({ type: 'undo', id: view(quest, ANNA).undo!.id }, ANNA);
  assert.deepEqual([fig('h1').hp, fig('h1').max], [hp, hp]);
});

test('a monster that attacks twice ends its move after the second attack', (t) => {
  const { quest } = table(t);
  quest.apply({ type: 'add', side: 'monster', kind: 'Polarkriegsbär', at: [3, 2] }, ANNA);
  const id = quest.state.figs.at(-1)!.id;
  quest.die = () => 5;
  const move = { id, from: [3, 2], to: [3, 2], first: 'angreifen', target: 'h1', say: '' };
  (quest as any).save({ plan: { id: 'p', by: 'x', moves: [move], note: '', tell: '' } });
  const fight = () => quest.apply({ type: 'fight', id, to: 'h1', attack: 2, defend: 0, plan: 'p' }, ANNA);
  fight();
  assert.deepEqual([quest.state.round, quest.state.plan?.moves[0]!.hit], [1, true]);
  fight();
  assert.deepEqual([quest.state.round, quest.state.plan], [2, null]);
});

test('the DM puts a door into a wall, opens, shuts and removes it with one step each', (t) => {
  const { quest } = table(t);
  const key = 'v:9,9';
  const to = (to: 'offen' | 'zu' | 'geheim' | 'weg') => quest.apply({ type: 'door', key, to }, TOBI);
  const now = () => [quest.state.doors, quest.state.items.map((i) => [i.kind, !!i.hid])];
  assert.equal(quest.apply({ type: 'door', key, to: 'offen' }, ANNA), false);
  assert.equal(to('geheim'), true);
  assert.deepEqual(now(), [[], [['geheimtuer', true]]]);
  to('offen'); // found: from now on everybody knows it
  assert.deepEqual(now(), [[key], [['geheimtuer', false]]]);
  to('zu');
  assert.deepEqual(now(), [[], [['geheimtuer', false]]]);
  to('weg');
  assert.deepEqual([now(), quest.state.gone], [[[], []], [key]]);
  to('zu');
  assert.deepEqual([now(), quest.state.gone], [[[], [['tuer', false]]], []]);
  quest.apply({ type: 'fog', on: true }, TOBI);
  to('offen');
  assert.equal(pub(quest.state).doors.length, 0);
});

test('the DM skips a move, and a plan ends when nobody has anything left to do', (t) => {
  const { quest } = table(t);
  quest.die = () => 0;
  quest.apply({ type: 'set', id: 'h1', to: { at: [1, 1] } });
  for (const x of [3, 4]) quest.apply({ type: 'add', side: 'monster', kind: 'Goblin', at: [x, 1] });
  const [a, b] = quest.state.figs.slice(-2).map((f) => f.id) as [string, string];
  quest.apply({ type: 'want', want: 'claude' });
  quest.ask('');
  const plan = quest.state.plan!.id;
  quest.apply({ type: 'done', id: a, plan, stay: true }, TOBI);
  assert.deepEqual([quest.state.figs.find((f) => f.id === a)!.at, quest.state.plan!.moves[0]!.skip], [[3, 1], true]);
  quest.apply({ type: 'done', id: a, plan }, TOBI); // back in the list, and nobody moved
  assert.deepEqual([quest.state.figs.find((f) => f.id === a)!.at, quest.state.plan!.moves[0]!.done], [[3, 1], false]);
  quest.apply({ type: 'done', id: a, plan, stay: true }, TOBI);
  quest.apply({ type: 'hp', id: b, by: -1 }, TOBI);
  assert.ok(quest.state.plan); // taking a point away never ends the round by itself
  quest.apply({ type: 'accept', plan }, TOBI);
  assert.deepEqual([quest.state.plan, quest.state.round, quest.state.log.at(-1)!.zuege.length], [null, 2, 1]);
});

test('furniture lies at a wall, stays in its room and grows only where there is room', (t) => {
  const { quest } = table(t);
  const q = quest.state;
  const box = lay(q, { w: 3, h: 1 }, [2, 1])!; // the first room goes from B2 to E4
  assert.deepEqual([box.at[1], box.w, box.h], [1, 3, 1]);
  quest.apply({ type: 'item', kind: 'moebel', name: 'Schrank', ...box }, TOBI);
  const i = quest.state.items[0] as Item;
  assert.deepEqual([i.w, i.h, i.name], [3, 1, 'Schrank']);
  const big = stretch(quest.state, i, true, true, [20, 20]);
  assert.deepEqual([big.at, big.at[0] + big.w, big.at[1] + big.h], [i.at, 5, 4]);
  quest.apply({ type: 'add', side: 'monster', kind: 'Goblin', at: [i.at[0], 3] }, TOBI);
  assert.equal(stretch(quest.state, i, true, true, [20, 20]).h, 2);
  assert.equal(fit(quest.state, i, { at: [12, 17], w: 6, h: 6 }), null);
  assert.deepEqual(wallsAt(q, 9.9, 9.5)[0]!.key, 'v:9,9');
});

test('what the DM hid by hand stays hidden while it is turned, and nothing sticks out of the board', (t) => {
  const { quest } = table(t);
  quest.apply({ type: 'fog', on: true }, TOBI);
  quest.apply({ type: 'reveal', at: [2, 2], on: true }, TOBI);
  quest.apply({ type: 'item', kind: 'moebel', name: 'Tisch', at: [1, 1], w: 2, h: 1 }, TOBI);
  const id = quest.state.items[0]!.id;
  assert.equal(pub(quest.state).items.length, 1);
  quest.apply({ type: 'show', id, on: false }, TOBI);
  quest.apply({ type: 'itemset', id, to: { at: [1, 1], w: 1, h: 2 } }, TOBI);
  assert.equal(pub(quest.state).items.length, 0);
  assert.equal(quest.apply({ type: 'item', kind: 'moebel', at: [25, 3], w: 2, h: 1 }, TOBI), false);
  quest.apply({ type: 'itemset', id, to: { at: [25, 18], w: 3, h: 2 } }, TOBI);
  assert.deepEqual(quest.state.items[0]!.at, [23, 17]);
});

test('the turn goes on to the next hero when the one before fell', (t) => {
  const { quest } = table(t);
  const [a, b] = quest.state.figs.filter((f) => f.side === 'held').map((f) => f.id) as [string, string];
  quest.apply({ type: 'turn', to: a }, TOBI);
  quest.apply({ type: 'hp', id: a, by: -20 }, TOBI);
  quest.apply({ type: 'turn', to: 'next' }, TOBI);
  assert.equal(quest.state.turn, b);
});

/** A display that goes on every round, and events of every kind. */
const SCRIPT = {
  ...MAP,
  anzeigen: [
    { id: 'flut', name: 'Wasserstand', von: 6, je_runde: 1, alle: true },
    { id: 'gift', name: 'GEHEIM Gift', von: 3 },
  ],
  ereignisse: [
    { id: 'auftrag', name: 'GEHEIM Auftrag', wann: { start: true }, text: 'GEHEIM Erster Absatz.\n\nZweiter.' },
    { id: 'kammer', name: 'GEHEIM Kammer', wann: { aufgedeckt: 'B2' }, text: 'GEHEIM Es riecht.' },
    {
      ...{ id: 'welle', name: 'GEHEIM Welle', wann: { anzeige: 'flut', ab: 2 }, jede: 1 },
      monster: [
        { art: 'Skelett', feld: 'M1', anzahl: 1, mehr: 1, hoechstens: 3, wenn: { offen: 'v:9,9' } },
        { art: 'Zombie', feld: 'M1', wenn: { zu: 'v:9,9' } },
      ],
    },
    {
      ...{ id: 'riss', name: 'GEHEIM Riss', hinweis: 'GEHEIM' },
      ...{ werte: [{ name: 'Goblin', abwehr: 0, kraft_dazu: 2 }], tueren: [{ kante: 'v:9,9', zu: true }], gesperrt: ['A3'], frei: ['K9'] },
      ...{ aufdecken: ['A1'], anzeigen: [{ id: 'gift', um: 2, alle: true }] },
    },
  ],
};

test('an adventure says what is wrong with its events', () => {
  assert.equal(typeof readMap(SCRIPT), 'object');
  const event = (e: Json) => readMap({ ...MAP, ereignisse: [{ id: 'a', name: 'A', ...e }] });
  for (const [bad, why] of [
    [{ wann: { anzeige: 'x', ab: 1 } }, /Anzeige „x“/],
    [{ wann: { rnude: 1 } }, /rnude/],
    [{ wann: { nach: 'b' } }, /„b“/],
    [{ monster: [{ art: 'Hase', feld: 'A1' }] }, /Hase/],
    [{ monster: [{ art: 'Ork' }] }, /Feld/],
    [{ tueren: [{ kante: 'v:1,1' }] }, /Kante/],
    [{ jede: 2 }, /jede/],
    [{ name: '' }, /name/],
    [{ monster: [null] }, /Objekte/],
  ] as const)
    assert.match(String(event(bad)), why);
});

test('events are due when their time comes, happen once the DM says so, and one step back undoes them', (t) => {
  const { quest } = table(t);
  const names = () => dueNow(quest.state).map((e) => e.id);
  const undo = () => quest.apply({ type: 'undo', id: (quest as any).page(DM).undo.id }, DM);
  const count = (kind: string) => quest.state.figs.filter((f) => f.kind === kind && f.hp > 0).length;
  quest.apply({ type: 'mapadd', map: SCRIPT }, DM);
  quest.apply({ type: 'map', id: 1 }, DM);
  assert.deepEqual(names(), ['auftrag']);
  assert.match(quest.state.script[0]!.text, /Absatz\.\n\nZweiter/);
  quest.apply({ type: 'event', id: 'auftrag' }, DM);
  assert.deepEqual(names(), []);
  quest.apply({ type: 'reveal', at: [1, 1], on: true }, DM);
  assert.deepEqual(names(), ['kammer']);
  quest.apply({ type: 'event', id: 'kammer', skip: true }, DM);
  assert.deepEqual([names(), ahead(quest.state)[0]!.left], [[], 2]);

  for (let n = 0; n < 2; n++) quest.apply({ type: 'round', by: 1 }, DM);
  assert.deepEqual(names(), ['welle']);
  quest.apply({ type: 'event', id: 'welle' }, DM);
  assert.deepEqual([names(), count('Skelett'), count('Zombie')], [[], 1, 0]);
  undo();
  assert.deepEqual([names(), count('Skelett')], [['welle'], 0]);
  quest.apply({ type: 'event', id: 'welle' }, DM);
  // an extra stroke by hand brings the next wave at once: one more than before, on squares of their own
  quest.apply({ type: 'gauge', id: 'flut', by: 1 }, DM);
  assert.deepEqual(names(), ['welle']);
  quest.apply({ type: 'event', id: 'welle' }, DM);
  assert.equal(count('Skelett'), 3);
  const at = quest.state.figs.filter((f) => f.kind === 'Skelett').map((f) => f.at!.join());
  assert.equal(new Set(at).size, 3);
  assert.ok(at.every((s) => roomAt('vorn', ...(s.split(',').map(Number) as [number, number])) < 0));
  // no more than three at once, unless the DM wants it
  quest.apply({ type: 'round', by: 1 }, DM);
  quest.apply({ type: 'event', id: 'welle' }, DM);
  assert.equal(count('Skelett'), 3);
  quest.apply({ type: 'event', id: 'welle', counts: [1, 0] }, DM);
  assert.equal(count('Skelett'), 4);

  const before = structuredClone(quest.state);
  quest.apply({ type: 'event', id: 'riss' }, DM);
  const q = quest.state;
  const goblin = q.figs.find((f) => f.kind === 'Goblin')!;
  assert.deepEqual([goblin.hp, goblin.max, goblin.defend], [6, 6, before.figs.find((f) => f.id === goblin.id)!.defend && 0]);
  assert.deepEqual([q.doors, q.blocks, isOpen(q, [0, 0])], [[], ['0,2'], true]);
  assert.equal(q.gauges.find((g) => g.id === 'gift')!.all, true);
  undo();
  for (const key of ['figs', 'doors', 'blocks', 'items', 'open', 'gauges', 'fired'] as const)
    assert.deepEqual(quest.state[key], before[key], key);
});

test('players get the displays meant for them and nothing else of a script', (t) => {
  const { quest } = table(t);
  quest.setPin('x:y');
  const page = (a: typeof ANNA) => (quest as any).page(a);
  quest.apply({ type: 'mapadd', map: SCRIPT }, DM);
  quest.apply({ type: 'map', id: 1 }, DM);
  quest.apply({ type: 'fog', on: false }, DM);
  for (let n = 0; n < 2; n++) quest.apply({ type: 'round', by: 1 }, ANNA);
  quest.apply({ type: 'event', id: 'welle' }, DM);
  const all = JSON.stringify([page(ANNA), quest.view()]);
  for (const s of ['GEHEIM', 'welle', '"from"', 'auftrag']) assert.ok(!all.includes(s), s);
  assert.deepEqual(
    page(ANNA).gauges.map((g: Json) => g.id),
    ['flut'],
  );
  for (const op of [{ type: 'event', id: 'auftrag' }, { type: 'gauge', id: 'flut', by: 1 }, { type: 'script', id: 1 }, { type: 'reset' }])
    assert.notEqual(quest.apply(op, ANNA), true, op.type);
  quest.apply({ type: 'gauge', id: 'flut', all: false }, DM);
  assert.deepEqual(page(ANNA).gauges, []);
});

test('texts and events come into a game under way without asking for what is over', (t) => {
  const { quest } = table(t);
  quest.apply({ type: 'mapadd', map: MAP }, DM);
  quest.apply({ type: 'map', id: 1 }, DM);
  quest.apply({ type: 'hp', id: 'h1', by: -3 }, DM);
  for (let n = 0; n < 3; n++) quest.apply({ type: 'round', by: 1 }, DM);
  assert.match(String(quest.apply({ type: 'script', id: 1 }, DM)), /keine/);
  quest.apply({ type: 'mapadd', map: SCRIPT }, DM);
  const { figs } = quest.state;
  assert.equal(quest.apply({ type: 'script', id: 2 }, DM), true);
  assert.deepEqual([quest.state.figs, dueNow(quest.state).length], [figs, 0]);
  quest.apply({ type: 'round', by: 1 }, DM);
  assert.deepEqual(
    dueNow(quest.state).map((e) => e.id),
    ['welle'],
  );
});

test('chests open, traps go off, chains fall: everybody sees it, displays count along, and one step back undoes it', (t) => {
  const { quest } = table(t);
  const map = {
    name: 'Probe',
    anzeigen: [{ id: 'ketten', name: 'Ketten', von: 2, alle: true }],
    dinge: [
      { art: 'truhe', feld: 'B2' },
      { art: 'falle', feld: 'D3', name: 'Fallgrube' },
      { art: 'moebel', feld: 'B4', name: 'Alte Glocke' },
      { art: 'ding', feld: 'B4', name: 'Kette', anzeige: 'ketten' },
      { art: 'ding', feld: 'B4', name: 'Kette links', anzeige: 'ketten' },
    ],
    ereignisse: [{ id: 'auf', name: 'Auf', wann: { benutzt: 'B2' }, text: 'Leer.' }],
  };
  assert.match(String(readMap({ ...map, anzeigen: [] })), /Anzeige „ketten“/);
  quest.apply({ type: 'mapadd', map }, DM);
  quest.apply({ type: 'map', id: 1 }, DM);
  quest.apply({ type: 'reveal', at: [1, 1], on: true }, DM);
  const id = (name: string) => quest.state.items.find((i) => i.kind === name || i.name === name)!.id;
  const ketten = () => pub(quest.state).gauges[0]!.base;
  const undo = () => quest.apply({ type: 'undo', id: (quest as any).page(DM).undo.id }, DM);
  assert.ok(!pub(quest.state).items.some((i) => i.kind === 'falle'));
  assert.notEqual(quest.apply({ type: 'use', id: id('truhe'), on: true }, ANNA), true);
  quest.apply({ type: 'use', id: id('truhe'), on: true }, DM);
  assert.equal(pub(quest.state).items.find((i) => i.kind === 'truhe')!.used, true);
  assert.deepEqual(
    dueNow(quest.state).map((e) => e.id),
    ['auf'],
  );
  quest.apply({ type: 'use', id: id('falle'), on: true }, DM);
  assert.equal(pub(quest.state).items.find((i) => i.kind === 'falle')!.used, true);
  // covered and uncovered again it is still there, unlike one that nobody found
  for (const on of [false, true]) quest.apply({ type: 'reveal', at: [1, 1], on }, DM);
  assert.ok(pub(quest.state).items.some((i) => i.kind === 'falle'));
  quest.apply({ type: 'use', id: id('Kette'), on: true }, DM);
  assert.equal(ketten(), 1);
  quest.apply({ type: 'itemdrop', id: id('Kette') }, DM);
  assert.equal(ketten(), 1);
  quest.apply({ type: 'itemdrop', id: id('Kette links') }, DM);
  assert.equal(ketten(), 2);
  undo();
  assert.deepEqual([ketten(), !!id('Kette links')], [1, true]);
  assert.ok(!JSON.stringify(pub(quest.state)).includes('"counts"'));
});

test('the DM hands out what an adventure brought, heroes pass it on, put it down and use it up', (t) => {
  const { quest } = table(t);
  const map = {
    name: 'Probe',
    anzeigen: [{ id: 'tor', name: 'Torschlüssel', von: 1 }],
    gegenstaende: [
      { name: 'Torschlüssel', notiz: 'GEHEIM', feld: 'B2', anzeige: 'tor', nur_hier: true },
      { name: 'Heiltrank', text: 'Heilt.', anzahl: 2, heilt: 4 },
    ],
    ereignisse: [{ id: 'x', name: 'GEHEIM', zeigen: { titel: 'Ein Beben', bild: 'Säule', wirkung: 'beben' } }],
  };
  quest.apply({ type: 'mapadd', map }, DM);
  quest.apply({ type: 'map', id: 1 }, DM);
  const undo = () => quest.apply({ type: 'undo', id: (quest as any).page(DM).undo.id }, DM);
  const [key, potion] = quest.state.loot.map((g) => g.id) as [string, string];
  const hero = (id: string) => quest.state.figs.find((f) => f.id === id)!;
  assert.deepEqual(pub(quest.state).loot, []);
  assert.notEqual(quest.apply({ type: 'give', id: key, to: 'h1' }, ANNA), true);
  quest.apply({ type: 'give', id: key, to: 'h1' }, DM);
  assert.deepEqual([quest.state.scene!.title, quest.state.scene!.hero, quest.state.gauges[0]!.base], ['Torschlüssel', 'h1', 1]);
  assert.equal(pub(quest.state).figs[0]!.bag![0]!.name, 'Torschlüssel');
  assert.ok(!JSON.stringify(pub(quest.state)).includes('GEHEIM'));
  undo();
  assert.deepEqual([quest.state.scene, quest.state.loot.length, quest.state.gauges[0]!.base, hero('h1').bag ?? []], [null, 2, 0, []]);
  quest.apply({ type: 'give', id: key, to: 'h1' }, DM);
  // everybody at the table passes on; a display counts only the first time
  assert.equal(quest.apply({ type: 'give', id: key, to: 'h2' }, ANNA), true);
  assert.deepEqual([hero('h1').bag, hero('h2').bag!.length, quest.state.gauges[0]!.base], [[], 1, 1]);
  assert.match(String(quest.apply({ type: 'give', id: key, to: 'feld' }, ANNA)), /Feld/);
  quest.apply({ type: 'set', id: 'h2', to: { at: [2, 2] } }, DM);
  quest.apply({ type: 'give', id: key, to: 'feld' }, ANNA);
  assert.deepEqual([hero('h2').bag, quest.state.items.at(-1)!.at], [[], [2, 2]]);
  quest.apply({ type: 'give', id: key, to: 'h3' }, DM);
  assert.deepEqual([hero('h3').bag!.length, quest.state.items.length], [1, 0]);

  quest.apply({ type: 'give', id: potion, to: 'h3' }, DM);
  quest.apply({ type: 'hp', id: 'h3', by: -5 }, DM);
  quest.apply({ type: 'spend', id: potion }, ANNA);
  assert.deepEqual([hero('h3').hp, hero('h3').bag![1]!.n], [5, 1]);
  quest.apply({ type: 'good', to: 'h3', name: 'Heiltrank', text: 'Heilt.', heal: 4 }, ANNA);
  assert.equal(hero('h3').bag![1]!.n, 2);
  // handing over takes one of several
  quest.apply({ type: 'give', id: potion, to: 'h4' }, ANNA);
  assert.deepEqual([hero('h3').bag![1]!.n, hero('h4').bag![0]!.n], [1, 1]);
  assert.notEqual(quest.apply({ type: 'good', to: '', name: 'Seil' }, ANNA), true);
  quest.apply({ type: 'set', id: 'h3', to: { gear: 'Seil' } }, ANNA);

  quest.apply({ type: 'event', id: 'x' }, DM);
  assert.deepEqual([pub(quest.state).scene!.title, pub(quest.state).scene!.look], ['Ein Beben', 'beben']);
  // the next quest: a potion stays, the key of this one goes
  quest.apply({ type: 'map', id: 1 }, DM);
  assert.deepEqual([hero('h3').bag!.map((g) => g.name), hero('h3').gear, quest.state.scene], [['Heiltrank'], 'Seil', null]);
});

test('somebody looks around: what the DM picked comes to light together, one step back hides it, players learn nothing before', (t) => {
  const { quest } = table(t);
  const map = {
    name: 'Probe',
    dinge: [
      { art: 'falle', feld: 'B2', notiz: 'GEHEIM' },
      { art: 'geheimtuer', kante: 'v:4,2' },
      { art: 'truhe', feld: 'C2' },
      { art: 'notiz', feld: 'B3', notiz: 'GEHEIM' },
    ],
    gegenstaende: [{ name: 'Seil', feld: 'C2' }],
    raeume: [
      { fallen: { fund: 'GEHEIM überall', leer: 'nichts' } },
      { feld: 'D3', name: 'Kammer', aufdecken: 'GEHEIM', fallen: { fund: 'Ein Draht.' }, besonderes: [{ name: 'Brunnen', leer: 'leer' }] },
    ],
  };
  quest.apply({ type: 'mapadd', map }, DM);
  quest.apply({ type: 'map', id: 1 }, DM);
  const undo = () => quest.apply({ type: 'undo', id: (quest as any).page(DM).undo.id }, DM);
  const at: [number, number] = [1, 1];
  const text = roomText(quest.state, at);
  // what a room leaves open comes from the texts for everywhere, and then from the page
  assert.deepEqual([text.name, text.search.fallen], ['Kammer', { find: 'Ein Draht.', none: 'nichts' }]);
  assert.ok(text.search.schaetze!.none);
  assert.deepEqual(pub(quest.state).rooms, []);
  assert.ok(!JSON.stringify(pub(quest.state)).includes('GEHEIM'));

  const { items, goods } = hiddenAt(quest.state, at);
  // the chest shows by itself together with the room, a note never does
  assert.deepEqual([items.map((i) => i.of), goods.length], [['fallen', 'geheimtueren'], 1]);
  const ids = items.map((i) => i.id);
  const seen = () => pub(quest.state).items.map((i) => i.kind);
  assert.notEqual(quest.apply({ type: 'search', at, ids, what: ['fallen'], room: true }, ANNA), true);
  assert.deepEqual(seen(), []);
  quest.apply({ type: 'search', at, ids: [ids[0]!], what: ['fallen'], room: true }, DM);
  assert.deepEqual(seen(), ['falle', 'truhe']);
  undo();
  assert.deepEqual([seen(), quest.state.open.includes('1')], [[], false]);
  quest.apply({ type: 'reveal', at, on: true }, DM);
  assert.deepEqual(seen(), ['truhe']);
  const trap = quest.state.items.find((i) => i.kind === 'notiz')!.id;
  quest.apply({ type: 'search', at, ids: [...ids, trap], what: ['fallen', 'geheimtueren'] }, DM);
  assert.deepEqual(seen(), ['falle', 'geheimtuer', 'truhe']);
  assert.match(quest.state.items[0]!.note!, /GEHEIM/);
  undo();
  assert.deepEqual(seen(), ['truhe']);
  // somewhere else nothing turns up
  assert.deepEqual(hiddenAt(quest.state, [20, 14]).items, []);
  assert.match(String(readMap({ ...map, raeume: [{ feld: 'B2', falen: {} }] })), /falen/);
});

test('the DM renames an adventure, says how long it takes, throws it away and fetches it back, the game goes on', (t) => {
  const { quest } = table(t);
  const map = { name: 'Eins', monster: [{ art: 'Ork', feld: 'B2' }] };
  const list = () => (quest as any).page(DM).maps.map((m: any) => [m.name, m.minutes, m.by, m.gone]);
  quest.apply({ type: 'mapadd', map }, DM);
  quest.apply({ type: 'mapadd', map: { ...map, name: 'Zwei', dauer: 90 } }, DM);
  assert.deepEqual(list(), [
    ['Eins', 30, 'app', false],
    ['Zwei', 90, 'text', false],
  ]);
  quest.apply({ type: 'map', id: 1 }, DM);
  const before = JSON.stringify(quest.state);
  assert.notEqual(quest.apply({ type: 'mapset', id: 1, gone: true }, ANNA), true);
  assert.match(String(quest.apply({ type: 'mapset', id: 1, name: 'Zwei' }, DM)), /schon/);
  quest.apply({ type: 'mapset', id: 1, name: 'Drei', minutes: 45 }, DM);
  quest.apply({ type: 'mapset', id: 2, gone: true }, DM);
  assert.deepEqual(list(), [
    ['Drei', 45, 'dm', false],
    ['Zwei', 90, 'text', true],
  ]);
  assert.equal(JSON.stringify(quest.state), before);
  quest.apply({ type: 'mapset', id: 2, gone: false }, DM);
  quest.apply({ type: 'mapset', id: 1, minutes: null }, DM);
  // the old name is free again, and one that comes in after the other was thrown away is there
  quest.apply({ type: 'mapset', id: 2, gone: true }, DM);
  quest.apply({ type: 'mapadd', map: { ...map, name: 'Zwei' } }, DM);
  quest.apply({ type: 'mapadd', map }, DM);
  assert.deepEqual(list(), [
    ['Drei', 30, 'app', false],
    ['Eins', 30, 'app', false],
    ['Zwei', 30, 'app', false],
  ]);
  quest.apply({ type: 'map', id: 1 }, DM);
  assert.match((quest as any).page(DM).steps[0].text, /Drei/);
});

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('pictures: nobody but the DM learns of them until one is shown, and its address ends with it', async (t) => {
  const { base, post, cookie, state } = await start(t);
  const dm = (await post('/api/heroquest/dm', { pin: 'geheim' }, { cookie })).cookie;
  const both = `${cookie}; ${dm}`;
  const op = (o: object) => post('/api/heroquest/op', o, { cookie: both });
  const put = (who: string, data: Buffer) =>
    fetch(`${base}/api/heroquest/bild?name=GEHEIM`, { method: 'POST', body: new Uint8Array(data), headers: { cookie: who } });
  const get = async (query: string, who = cookie) =>
    (await fetch(`${base}/api/heroquest/bild?${query}`, { headers: { cookie: who } })).status;
  const live = async (query: string, who: string) => {
    const res = await fetch(base + '/api/heroquest/live' + query, { headers: { cookie: who } });
    const reader = res.body!.getReader();
    const text = new TextDecoder().decode((await reader.read()).value);
    await reader.cancel();
    return text;
  };
  assert.deepEqual([(await put(cookie, PNG)).status, (await put(both, Buffer.from('<svg/>'))).status], [403, 400]);
  assert.equal((await put(both, PNG)).status, 200);
  assert.equal((await put(both, PNG)).status, 400); // the same one twice
  const { id, file } = state().pics[0]!;
  const secret = async () => {
    // the big screen counts as a player, also in the browser of the DM
    for (const page of [await live('', cookie), await live('?tv', both)])
      for (const s of ['GEHEIM', id, file]) assert.ok(!page.includes(s), s);
  };
  await secret();
  assert.deepEqual([await get(`id=${id}`), await get(`id=${id}`, both), await get('key='), await get('key=x')], [404, 200, 404, 404]);
  assert.equal((await post('/api/heroquest/op', { type: 'picshow', id }, { cookie })).status, 400);
  await op({ type: 'picshow', id });
  const { key } = state().shown!;
  assert.ok((await live('?tv', both)).includes(key));
  await secret();
  assert.deepEqual([await get(`key=${key}`), await get(`key=${key}`, '')], [200, 401]);
  await op({ type: 'picshow', id: '' });
  assert.equal(await get(`key=${key}`), 404);
});

test('an adventure brings its pictures, those put in by hand stay, and a game from before goes on', (t) => {
  const { quest, db } = table(t);
  const bilder = [{ name: 'GEHEIM Eins', notiz: 'GEHEIM wann', daten: `data:image/png;base64,${PNG.toString('base64')}` }];
  const add = (map: object) => quest.apply({ type: 'mapadd', map }, DM);
  assert.match(String(add({ ...MAP, bilder: [{ name: 'x', daten: 'PHN2Zy8+' }] })), /bilder 1/);
  assert.match(String(add({ ...MAP, bilder: [{ name: 'x' }] })), /bilder 1/);
  assert.equal(add({ ...MAP, bilder }), true);
  assert.ok(!db.map(1)!.json.includes('base64')); // the list stays small
  const names = () => quest.state.pics.map((p) => p.name);
  const own = Buffer.concat([PNG, Buffer.from('x')]);
  assert.equal(quest.addPic(DM, 'Eigenes', own), null);
  quest.apply({ type: 'script', id: 1 }, DM);
  assert.deepEqual(names(), ['Eigenes', 'GEHEIM Eins']);
  quest.apply({ type: 'undo', id: db.steps(1)[0]!.id }, DM);
  assert.deepEqual(names(), ['Eigenes']);
  quest.apply({ type: 'map', id: 1 }, DM);
  assert.deepEqual(names(), ['GEHEIM Eins', 'Eigenes']);
  const { id } = quest.state.pics[0]!;
  quest.apply({ type: 'picshow', id }, DM);
  assert.ok(!JSON.stringify([quest.view(), (quest as any).page(ANNA)]).includes('GEHEIM'));
  // others go on playing, the picture stays; taking it out takes it off the screen
  quest.apply({ type: 'hp', id: 'h1', by: -1 }, ANNA);
  assert.equal(quest.state.shown?.id, id);
  quest.apply({ type: 'picdrop', id }, DM);
  assert.deepEqual([names(), quest.state.shown], [['Eigenes'], null]);
  quest.apply({ type: 'undo', id: db.steps(1)[0]!.id }, DM);
  assert.deepEqual(names(), ['GEHEIM Eins', 'Eigenes']);
  quest.apply({ type: 'reset' }, DM);
  assert.deepEqual([names(), quest.state.shown], [['Eigenes'], null]);
  // saved by a version without pictures
  const { pics: _, shown: __, ...before } = quest.state;
  db.set('heroquest', JSON.stringify(before));
  const later = new QuestBoard(db);
  t.after(() => later.close());
  assert.deepEqual([later.state.pics, later.state.shown, later.state.figs.length], [[], null, before.figs.length]);
});

test('fetching the texts of an adventure gives new words to things, wherever they are, and changes nothing else', (t) => {
  const { quest } = table(t);
  const good = (name: string, more = {}) => ({ name, ...more });
  const map = (gegenstaende: unknown[]) => ({ name: 'Eins', monster: [{ art: 'Ork', feld: 'B2' }], gegenstaende });
  quest.apply(
    {
      type: 'mapadd',
      map: map([good('Horn', { text: 'alt', anzahl: 2 }), good('Ring', { text: 'alt', feld: 'C3' }), good('Seil', { text: 'bleibt' })]),
    },
    DM,
  );
  quest.apply({ type: 'map', id: 1 }, DM);
  const [horn, ring] = quest.state.loot;
  const hero = quest.state.figs.find((f) => f.side === 'held')!;
  quest.apply({ type: 'give', id: horn!.id, to: hero.id }, DM);
  const before = quest.state;
  quest.apply(
    {
      type: 'mapadd',
      map: map([
        good('Horn', { text: 'neu', notiz: 'geheim' }),
        good('Ring', { notiz: 'verflucht', feld: 'C3' }),
        good('Seil'),
        good('Neues', { text: 'x' }),
      ]),
    },
    DM,
  );
  assert.equal(quest.apply({ type: 'script', id: 2 }, DM), true);
  const bag = quest.state.figs.find((f) => f.id === hero.id)!.bag!;
  assert.deepEqual(bag, [{ ...before.figs.find((f) => f.id === hero.id)!.bag![0], text: 'neu', note: 'geheim' }]);
  assert.equal(bag[0]!.n, 2);
  const { text: _, ...bare } = ring!;
  assert.deepEqual(quest.state.loot, [{ ...bare, note: 'verflucht' }, before.loot[1]]);
  assert.ok(!JSON.stringify(pub(quest.state)).match(/geheim|verflucht/));
  assert.equal(quest.apply({ type: 'undo', id: (quest as any).page(DM).undo.id }, DM), true);
  assert.deepEqual(quest.state.figs, before.figs);
  assert.deepEqual(quest.state.loot, before.loot);
});

test('every attack happens once, and a plan goes on when somebody falls, moves or is in the way', (t) => {
  const make = (...moves: [from: [number, number], to: [number, number], target: string | null][]) => {
    const { quest } = table(t);
    quest.die = () => 0;
    quest.apply({ type: 'set', id: 'h1', to: { at: [1, 1] } }, ANNA);
    const ids = moves.map(([at]) => {
      quest.apply({ type: 'add', side: 'monster', kind: 'Gargoyle', at }, ANNA);
      return quest.state.figs.at(-1)!.id;
    });
    const all = moves.map(([from, to, target], i) => ({ id: ids[i]!, from, to, first: 'ziehen' as const, target, say: '' }));
    if (all.length) (quest as any).save({ plan: { id: 'p', by: 'x', moves: all, note: '', tell: '', round: quest.state.round } });
    const fight = (id: string, to: string, more = {}) =>
      quest.apply({ type: 'fight', id, to, attack: 1, defend: 1, plan: 'p', ...more }, ANNA);
    const guard = () => quest.apply({ type: 'guard', id: quest.state.blow!.id, shields: 0 }, ANNA);
    return { quest, ids, fight, guard, fig: (id: string) => quest.state.figs.find((f) => f.id === id)! };
  };
  const at = (x: number, y: number): [number, number] => [x, y];

  // a second tap names the attack before the first one
  let g = make([at(2, 1), at(2, 1), null]);
  const [m] = g.ids as [string];
  const tap = (after = lastAttack(g.quest.state.rolls, 'h1')) => g.fight('h1', m, { plan: undefined, after, defend: 0 });
  assert.equal(attacked(g.quest.state, 'h1'), false);
  tap('');
  assert.equal(tap(''), true);
  assert.deepEqual([g.quest.state.rolls.length, g.fig(m).hp, attacked(g.quest.state, 'h1')], [1, 2, true]);
  tap();
  assert.equal(g.quest.state.rolls.length, 2);

  // moved by hand and attacked without the plan: its move is used up, and it stays where it was put
  g = make([at(5, 1), at(2, 1), 'h1'], [at(9, 9), at(10, 9), null]);
  g.quest.apply({ type: 'set', id: g.ids[0], to: { at: [1, 2] } }, ANNA);
  g.fight(g.ids[0]!, 'h1', { plan: undefined });
  g.guard();
  assert.deepEqual([g.quest.state.plan!.moves[0]!.done, g.fig(g.ids[0]!).at, g.quest.state.unsure], [true, [1, 2], []]);
  assert.equal(typeof g.fight(g.ids[0]!, 'h1'), 'string');

  // the square is taken, and from where it stands nobody is in reach
  g = make([at(2, 1), at(1, 2), 'h1'], [at(5, 1), at(2, 1), 'h1']);
  assert.match(String(g.fight(g.ids[1]!, 'h1')), /C2/);
  assert.deepEqual([g.quest.state.blow, g.fig(g.ids[1]!).at], [null, [5, 1]]);

  // the target falls: the other monster looks for the next hero
  g = make([at(2, 1), at(2, 1), 'h1'], [at(1, 2), at(1, 2), 'h1']);
  g.quest.apply({ type: 'set', id: 'h2', to: { at: [2, 2] } }, ANNA);
  g.quest.apply({ type: 'hp', id: 'h1', by: 1 - g.fig('h1').hp }, ANNA);
  g.fight(g.ids[0]!, 'h1');
  g.guard();
  assert.deepEqual([g.fig('h1').hp, g.quest.state.plan!.moves.find((x) => x.id === g.ids[1])!.target], [0, 'h2']);

  // the round was counted up by hand while the monsters were still on
  g = make([at(2, 1), at(2, 1), 'h1']);
  g.quest.apply({ type: 'round', by: 1 }, ANNA);
  g.fight(g.ids[0]!, 'h1');
  g.guard();
  assert.deepEqual([g.quest.state.round, g.quest.state.plan], [2, null]);
});

test('the heroes keep their order over a break, and who misses a turn is passed over', (t) => {
  const { quest } = table(t);
  const away = (id: string, on: boolean) => quest.apply({ type: 'away', id, on }, ANNA);
  const order = () => quest.state.figs.filter((f) => f.side === 'held').map((f) => f.id);
  const before = order();
  for (const [a, b] of [
    ['h2', 'h3'],
    ['h3', 'h2'],
    ['h4', 'h3'],
  ] as const) {
    (away(a, true), away(b, true), away(a, false), away(b, false));
    assert.deepEqual(order(), before);
  }
  assert.ok(quest.state.figs.every((f) => !('later' in f)));
  quest.apply({ type: 'set', id: 'h2', to: { states: ['setzt aus'] } }, ANNA);
  quest.apply({ type: 'turn', to: 'h1' }, ANNA);
  quest.apply({ type: 'turn', to: 'next' }, ANNA);
  assert.equal(quest.state.turn, 'h3');
});

test('the whole course of a game comes over MCP, in parts, and only there', async (t) => {
  const { post, base, cookie, op, place, state } = await start(t);
  const call = async (args: object, key = 'Bearer key') =>
    await post(
      '/mcp',
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'heroquest_verlauf', arguments: args } },
      { authorization: key },
    );
  const ask = async (args: object) => (await call(args)).body.result.structuredContent as Json;
  assert.equal((await call({}, 'Bearer wrong')).status, 401);
  assert.deepEqual(await ask({}), { spiele: [] });

  await place();
  await op({ type: 'hp', id: 'h1', by: -3 });
  await op({ type: 'round', by: 1 });
  await op({ type: 'hp', id: 'm1', by: -1 });
  const live = await (await fetch(base + '/api/heroquest/live', { headers: { cookie } })).body!.getReader().read();
  const undo = JSON.parse(/^data: (.*)$/m.exec(new TextDecoder().decode(live.value))![1]!).undo.id;
  await op({ type: 'undo', id: undo });
  const before = state();
  await op({ type: 'reset' });
  await op({ type: 'hp', id: 'h1', by: -1 });
  assert.deepEqual(before.figs.at(-1)!.hp, 1);

  const { spiele } = await ask({});
  assert.deepEqual(
    spiele.map((s: Json) => [s.titel, s.schritte]),
    [
      ['Vor dem ersten Abenteuer', 7],
      ['Neues Abenteuer', 2],
    ],
  );
  const old = await ask({ spiel: spiele[0].spiel });
  const said = old.schritte.map((s: Json) => [s.runde, ...s.aenderungen, ...(s.zurueckgenommen ? ['zurück'] : [])]);
  // the goblin is gone from the board by now, its name is not
  assert.deepEqual(said, [
    [1, 'Barbar: Feld nichts → J10'],
    [1, 'Goblin 1 dazu'],
    [1, 'Goblin 1: Feld nichts → M10'],
    [1, 'Tür J10/K10 offen'],
    [1, 'Barbar: Kraft 8 → 5'],
    [1, 'Runde 1 → 2'],
    [2, 'Goblin 1: Kraft 1 → 0', 'zurück'],
  ]);
  assert.equal(old.weiter, null);
  assert.equal(old.endstand.runde, 2);
  assert.deepEqual(
    old.endstand.figuren.filter((f: Json) => f.feld).map((f: Json) => [f.name, f.feld, f.kraft]),
    [
      ['Barbar', 'J10', 5],
      ['Goblin 1', 'M10', 1],
    ],
  );
  const now = await ask({ spiel: spiele[1].spiel });
  assert.deepEqual([now.endstand.runde, now.endstand.figuren[0].kraft], [1, 7]);
  assert.equal((await ask({ spiel: 999 })).status, 'unbekannt');
});

test('a long game comes in parts that fit together, with events, displays and covered figures', (t) => {
  const { quest: board } = table(t);
  board.apply({ type: 'mapadd', map: SCRIPT }, DM);
  board.apply({ type: 'map', id: 1 }, DM);
  board.apply({ type: 'event', id: 'riss' }, DM);
  for (let i = 0; i < 400; i++) board.apply({ type: 'hp', id: 'h1', by: i % 2 ? 1 : -1 }, DM);
  const [{ spiel, schritte }] = (board.story({}) as Json).spiele;
  const all: Json[] = [];
  let parts = 0;
  for (let ab: number | null = 0; ab !== null; parts++) {
    const part = board.story({ spiel, ab }) as Json;
    assert.ok(JSON.stringify(part).length < 50_000);
    assert.equal('endstand' in part, part.weiter === null);
    all.push(...part.schritte);
    ab = part.weiter;
  }
  assert.ok(parts > 1);
  assert.equal(new Set(all.map((s) => s.id)).size, schritte);
  assert.equal(all.length, schritte);
  const { aenderungen } = all[1]!;
  for (const c of [
    'Goblin: Kraft 4 → 6',
    'Tür J10/K10 zu',
    'A3 gesperrt',
    'Anzeige GEHEIM Gift: 0 → 2',
    'Ereignis „GEHEIM Riss“ ausgelöst (1. Mal)',
  ])
    assert.ok(aenderungen.includes(c), c);
  const goblin = (figs: Json[]) => figs.filter((f) => f.name === 'Goblin').map((f) => [f.feld, f.kraft, f.verteidigung, f.verdeckt]);
  assert.deepEqual(goblin((board.story({ spiel }) as Json).anfang.figuren), [['C3', 4, 1, true]]);
  const last = board.story({ spiel, ab: all.at(-1)!.id }) as Json;
  assert.equal('anfang' in last, false);
  assert.deepEqual(goblin(last.endstand.figuren), [['C3', 6, 0, true]]);
});

test('a monster that takes the number of one who is gone keeps its own name', (t) => {
  const { quest: board } = table(t);
  board.apply({ type: 'add', side: 'monster', kind: 'Goblin' }, DM);
  const id = board.state.figs.at(-1)!.id;
  board.apply({ type: 'drop', id }, DM);
  board.apply({ type: 'add', side: 'monster', kind: 'Ork' }, DM);
  assert.equal(board.state.figs.at(-1)!.id, id);
  board.apply({ type: 'set', id, to: { name: 'Häuptling' } }, DM);
  const { anfang, schritte } = board.story({ spiel: 0 }) as Json;
  assert.equal(anfang.figuren.filter((f: Json) => f.seite === 'monster').length, 0);
  assert.deepEqual(
    schritte.map((s: Json) => s.aenderungen),
    [['Goblin 1 dazu'], ['Goblin 1 weg'], ['Ork 1 dazu'], ['Ork 1: Name Ork 1 → Häuptling']],
  );
});

test('everybody points at a square, and a mark of the DM in the dark stays with the DM', async (t) => {
  const { base, post, cookie, state, op } = await start(t);
  const dm = (await post('/api/heroquest/dm', { pin: 'geheim' }, { cookie })).cookie;
  const both = `${cookie}; ${dm}`;
  const asDm = (o: object) => post('/api/heroquest/op', o, { cookie: both });
  await asDm({ type: 'fog', on: true });
  await asDm({ type: 'reveal', at: [9, 9], on: true, one: true });
  const listen = async (query: string, who: string) => {
    const res = await fetch(base + '/api/heroquest/live' + query, { headers: { cookie: who } });
    const reader = res.body!.getReader();
    const got = { text: '' };
    void (async () => {
      const words = new TextDecoder();
      for (let r = await reader.read(); !r.done; r = await reader.read()) got.text += words.decode(r.value);
    })().catch(() => {});
    t.after(() => reader.cancel().catch(() => {}));
    return () => [...got.text.matchAll(/^event: ping\ndata: (.*)$/gm)].map((m) => JSON.parse(m[1]!) as Json);
  };
  const [player, screen, master] = [await listen('', cookie), await listen('?tv', both), await listen('', both)];
  const before = JSON.stringify(state());
  const wait = (ms: number) => new Promise((go) => setTimeout(go, ms));

  assert.equal((await asDm({ type: 'ping', at: [9, 9] })).status, 200);
  assert.equal((await op({ type: 'ping', at: [20, 3], as: 'h1' })).status, 200); // covered, but a player only guesses
  assert.equal((await op({ type: 'ping', at: [21, 3] })).status, 200); // too fast: nobody sees it
  await wait(550);
  assert.equal((await asDm({ type: 'ping', at: [12, 9] })).status, 200); // in the dark
  await wait(50);
  const squares = (all: Json[]) => all.map((p) => p.at.join());
  for (const page of [player, screen]) assert.deepEqual(squares(page()), ['9,9', '20,3']);
  assert.deepEqual(squares(master()), ['9,9', '20,3', '12,9']);
  assert.deepEqual(
    master().map((p) => [p.by, !!p.covered]),
    [
      ['DM', false],
      ['Barbar', false],
      ['DM', true],
    ],
  );

  for (const at of [[26, 0], [0, 19], [1.5, 2], 'J10', null]) assert.equal((await op({ type: 'ping', at })).status, 400);
  assert.equal((await post('/api/heroquest/op', { type: 'ping', at: [9, 9] })).status, 401);
  assert.equal(JSON.stringify(state()), before);
});
