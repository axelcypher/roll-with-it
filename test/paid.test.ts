import assert from 'node:assert/strict';
import { type IncomingMessage, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type TestContext, test } from 'node:test';
import { createApp } from '../src/server/app.ts';
import { PASS_ON_MS } from '../src/server/broker.ts';
import { Db } from '../src/server/db.ts';
import { Paid, type VendorConfig } from '../src/server/paid.ts';

type Json = Record<string, any>;
const outcome = (word: string) => ({ vorlesen: [word], frage: 'Und jetzt?', sieht: 'a', hoert: 'b', satz: word, wirkung: [], notiz: '' });
const good = { klappt: outcome('ja'), haken: outcome('halb'), scheitert: outcome('nein') };
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Stands in for the paid API: counts the calls and answers what the test wants. */
async function start(t: TestContext, cap = 5, both = false, memory = false) {
  const calls: { body: Json; key: string; path: string }[] = [];
  const reply = { status: 200, text: JSON.stringify(good), stop: 'end_turn', out: 1000, cut: false, wait: 0, second: 200 };
  const api = createServer(async (req: IncomingMessage, res) => {
    let text = '';
    for await (const part of req) text += part;
    calls.push({ body: JSON.parse(text), key: String(req.headers.authorization), path: req.url ?? '' });
    if (req.url === '/v1/responses') {
      res.writeHead(reply.second, { 'content-type': 'application/json' });
      const content = [{ type: 'output_text', text: JSON.stringify(good) }];
      return void res.end(
        JSON.stringify({
          status: 'completed',
          usage: { input_tokens: 5000, output_tokens: 1000 },
          output: [{ type: 'reasoning' }, { type: 'message', content }],
        }),
      );
    }
    await wait(reply.wait);
    if (reply.cut) return void res.destroy();
    res.writeHead(reply.status, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify(
        reply.status === 200
          ? {
              id: 'msg_1',
              type: 'message',
              role: 'assistant',
              model: 'claude-opus-5-6',
              content: [{ type: 'text', text: reply.text }],
              stop_reason: reply.stop,
              usage: { input_tokens: 5000, output_tokens: reply.out },
            }
          : { type: 'error', error: { type: 'x', message: 'no' } },
      ),
    );
  });
  await new Promise<void>((done) => api.listen(0, '127.0.0.1', done));
  const db = new Db(':memory:');
  const url = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
  const vendors: VendorConfig[] = [{ vendor: 'anthropic', key: 'paid-key', model: 'claude-opus-5-6', url }];
  if (both) vendors.push({ vendor: 'openai', key: 'other-key', model: 'gpt-6.3-astra', url });
  const paid = { vendors, cap, memory };
  const app = createApp(db, {
    dist: '/nowhere',
    version: 'test',
    apiKey: '',
    setupCode: 'SETUP-CODE',
    publicUrl: '',
    trustProxy: false,
    modelDir: '',
    gamesDir: '/nowhere',
    threads: 1,
    eventHelper: 'Bote',
    clientHeader: 'x',
    paid,
  });
  app.broker.freeOnlyUntil = 0;
  const errors: string[] = [];
  t.mock.method(console, 'error', (...a: unknown[]) => errors.push(a.join(' ')));
  t.after(() => {
    app.close();
    db.close();
    api.close();
  });
  const act = (id: string, who = 'Tilda') =>
    app.table.apply({ type: 'act', id, at: Date.now(), who, text: 'Ich werfe den Topf nach dem Koch' });
  const way = app.broker.pushWays.at(-1) as Paid;
  way.choose('Claude API');
  return { app, db, way, calls, reply, errors, act, paid };
}
const closedPort = async () => {
  const s = createServer();
  await new Promise<void>((done) => s.listen(0, '127.0.0.1', done));
  const { port } = s.address() as AddressInfo;
  await new Promise((done) => s.close(done));
  return `http://127.0.0.1:${port}`;
};
const until = async (ok: () => boolean) => {
  for (let i = 0; i < 80 && !ok(); i++) await wait(50);
  assert.ok(ok());
};

test('with nobody else the paid API answers once, after the plan has settled', async (t) => {
  const { app, act, calls, way } = await start(t);
  act('act-1');
  await wait(300);
  assert.equal(calls.length, 0);
  act('act-2');
  await until(() => app.table.state.action?.ai.status === 'ready');
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.key, 'Bearer paid-key');
  assert.equal(calls[0]!.body.model, 'claude-opus-5-6');
  assert.equal(app.table.state.action?.ai.by, 'Claude API');
  assert.equal(way.state!.spent, 0.044); // 5000 in at 4.4 $ and 1000 out at 22 $ per million
});

test('what happened before is not paid for, unless somebody wants that', async (t) => {
  for (const memory of [false, true]) {
    const { app, act, calls } = await start(t, 5, false, memory);
    app.table.apply({ type: 'note', id: 'n-1', text: 'Tilda schuldet Finn eine Ziege' });
    act('act-1');
    await until(() => calls.length === 1);
    assert.equal(JSON.parse(calls[0]!.body.messages[0].content).verlauf !== undefined, memory);
  }
});

test('a connected helper comes first, the paid API only after its silence', async (t) => {
  const { app, act, calls } = await start(t);
  const got = app.broker.next('Laptop', 60_000);
  act('act-1');
  const r = (await got)!;
  await wait(2500);
  assert.equal(calls.length, 0);
  r.askedAt -= PASS_ON_MS;
  await until(() => calls.length === 1);
});

test('a failed event does not skip a laptop that is only busy', async (t) => {
  const { app, act, calls } = await start(t);
  app.broker.see('Laptop');
  app.broker.pushWays.unshift({ name: 'Bote2', ready: () => true, push: () => Promise.reject(new Error('down')) });
  act('act-1');
  await wait(6000);
  assert.equal(calls.length, 0);
});

test('with many silent helpers the paid API still gets its turn in time', async (t) => {
  const { app, act, calls } = await start(t);
  const got = app.broker.next('Laptop 1', 60_000);
  void app.broker.next('Laptop 2', 60_000);
  void app.broker.next('Laptop 3', 60_000);
  act('act-1');
  (await got)!.at -= 36_000;
  await until(() => calls.length === 1);
});

test('the limit of the evening holds, also after a restart', async (t) => {
  const { app, db, act, calls, way, paid } = await start(t, 0.3);
  act('act-1');
  await until(() => way.state!.spent === 0.044);
  db.set('paid_spent', db.get('paid_spent')!.split(' ')[0] + ' 0.2');
  assert.equal(way.ready(), false);
  assert.equal(
    new Paid(
      db,
      paid,
      () => ({ status: 'angenommen' }),
      () => {},
    ).state?.full,
    true,
  );
  act('act-2');
  await wait(2700);
  assert.equal(calls.length, 1);
  assert.notEqual(app.table.state.action?.ai.status, 'wait');
  db.set('paid_spent', '2020-01-01 0.2');
  assert.equal(way.ready(), true); // another evening
});

test('two calls at the same moment do not get past the limit together', async (t) => {
  const { app, act, calls, way } = await start(t, 0.2);
  act('act-1');
  const r = app.broker.current()!;
  await Promise.allSettled([way.push(r), way.push(r), way.push(r)]);
  assert.equal(calls.length, 1);
});

test('an empty credit is silent, costs nothing and is not asked again and again', async (t) => {
  const { app, act, calls, reply, way, errors } = await start(t);
  reply.status = 400;
  act('act-1');
  await until(() => !!way.state?.trouble);
  assert.equal(way.state!.spent, 0);
  act('act-2');
  await wait(2700);
  assert.equal(calls.length, 1);
  assert.deepEqual(app.broker.helpers(), []);
  assert.ok(errors.length && !errors.join().includes('paid-key') && !errors.join().includes('Topf'));
});

test('a call without an answer stays booked, and a useless answer changes nothing', async (t) => {
  const { app, act, reply, way, calls } = await start(t);
  reply.cut = true;
  act('act-1');
  await until(() => calls.length === 1);
  await wait(100);
  assert.ok(way.state!.spent > 0.12);
  const before = way.state!.spent;
  assert.notEqual(app.table.state.action?.ai.status, 'wait');
  assert.equal(way.state?.trouble, true);
  (way as unknown as { vendors: { restUntil: number }[] }).vendors[0]!.restUntil = 0;
  reply.cut = false;
  reply.stop = 'max_tokens';
  act('act-2');
  await until(() => Math.abs(way.state!.spent - before - 0.044) < 0.00001);
  assert.equal(app.table.state.action?.ai.outcomes, undefined);
});

test('without a network nothing is charged, and it rests', async (t) => {
  const { app, act, way, paid, db } = await start(t);
  const alone = new Paid(
    db,
    { ...paid, vendors: [{ ...paid.vendors[0]!, url: await closedPort() }] },
    () => ({ status: 'angenommen' }),
    () => {},
  );
  act('act-1');
  await assert.rejects(alone.push(app.broker.current()!));
  assert.equal(way.state!.spent, 0);
  assert.equal(alone.state?.trouble, true);
});

test('nothing is paid for a plan that was rolled or left the table', async (t) => {
  const { app, act, calls } = await start(t);
  act('act-1');
  app.table.apply({ type: 'roll', id: 'act-1', n: 12 });
  assert.equal(app.table.state.action?.die, 12);
  await wait(2700);
  act('act-2');
  assert.equal(app.table.load(structuredClone(app.table.adventure)), null);
  await wait(2700);
  assert.equal(calls.length, 0);
});

test('after a start the free helpers get their time first', async (t) => {
  const { app, act, calls } = await start(t);
  app.broker.freeOnlyUntil = Date.now() + 60_000;
  act('act-1');
  await wait(2700);
  assert.equal(calls.length, 0);
});

test('one call at a time, and then only the newest plan', async (t) => {
  const { app, act, calls, reply } = await start(t);
  reply.wait = 4000;
  act('act-1');
  await until(() => calls.length === 1);
  act('act-2');
  await wait(1800);
  act('act-3');
  await wait(1200);
  assert.equal(calls.length, 1);
  reply.wait = 0;
  await until(() => app.table.state.action?.ai.status === 'ready');
  assert.equal(calls.length, 2);
});

test('switched off means no call', async (t) => {
  const { app, act, calls, way } = await start(t);
  way.choose(null);
  assert.deepEqual(app.broker.helpers(), []);
  act('act-1');
  await wait(2700);
  assert.equal(calls.length, 0);
});

test('only the chosen API is asked, at first none, and never the other one instead', async (t) => {
  const { app, act, calls, reply, way, db } = await start(t, 5, true);
  db.unset('paid_choice');
  assert.equal(way.state!.chosen, null);
  assert.equal(way.ready(), false);
  assert.equal(way.choose('Something'), false);
  way.choose('OpenAI API');
  act('act-1');
  await until(() => app.table.state.action?.ai.status === 'ready');
  const last = calls.at(-1)!;
  assert.equal(last.path, '/v1/responses');
  assert.equal(last.key, 'Bearer other-key');
  assert.equal(last.body.model, 'gpt-6.3-astra');
  assert.ok(!JSON.stringify(last.body.text).includes('maxLength'));
  assert.equal(app.table.state.action?.ai.by, 'OpenAI API');
  assert.equal(way.state!.spent, 0.099); // 5000 in at 11 $ and 1000 out at 44 $
  reply.second = 402;
  act('act-2');
  await until(() => way.state!.trouble);
  await wait(1500);
  assert.equal(calls.length, 2);
  assert.notEqual(app.table.state.action?.ai.status, 'wait');
  way.choose('Claude API');
  assert.equal(way.state!.trouble, false);
});

test('a player can not choose, the game master can', async (t) => {
  const { app, way } = await start(t);
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const post = (path: string, body: object, cookie = '') =>
    fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
  assert.equal((await post('/api/lead/paid', { name: null })).status, 401);
  const cookie = (await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' })).headers.get('set-cookie')!.split(';')[0]!;
  assert.equal((await post('/api/lead/paid', { name: 'x' }, cookie)).status, 400);
  assert.equal((await post('/api/lead/paid', { name: null }, cookie)).status, 200);
  assert.equal(way.state!.chosen, null);
});

test('a wrong setting switches off only what it belongs to', (t) => {
  t.mock.method(console, 'error', () => {});
  const db = new Db(':memory:');
  const make = (model: string, key: string, cap = 5) =>
    new Paid(
      db,
      { vendors: [{ vendor: 'openai', key, model }], cap },
      () => ({ status: 'angenommen' }),
      () => {},
    );
  assert.equal(make('gpt-6.2-something', 'k').state, null);
  assert.equal(make('gpt-6.3-astra', '<no value>').state, null);
  assert.deepEqual(make('gpt-6.3-astra', 'k').state?.offers, [{ name: 'OpenAI API', from: 7, to: 10 }]);
  assert.throws(() => make('gpt-6.3-astra', 'k', Number.NaN));
  db.close();
});
