import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { type TestContext, test } from 'node:test';
import { createApp } from '../src/server/app.ts';
import { Db } from '../src/server/db.ts';
import { QuestBoard } from '../src/server/quest.ts';
import { type Quest, freshQuest, planMoves, stops } from '../src/shared/quest.ts';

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

async function start(t: TestContext) {
  const db = new Db(':memory:');
  const app = createApp(db, {
    ...{ dist: '/nowhere', version: 'test', apiKey: 'key', setupCode: 'SETUP-CODE', publicUrl: '', trustProxy: false, modelDir: '' },
    ...{ gamesDir: '/nowhere', threads: 1, eventHelper: 'Bote', clientHeader: 'x-mcp-agent' },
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
  const { cookie } = await post('/api/play/join', { code: app.auth.joinCode });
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
  assert.equal((await ask({ photo: JPEG, when: 'vorher' })).status, 200);
  assert.equal((await ask({ photo: JPEG, when: 'nachher' })).status, 200);
  assert.deepEqual(
    [state().round, state().shots.map((s) => [s.round, s.when])],
    [
      2,
      [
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
    [null, [11, 9]],
  );
  assert.deepEqual(
    state().plan!.moves.map((m) => [m.id, m.target]),
    [['m2', 'h1']],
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
  assert.equal(content[1].data, JPEG);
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
