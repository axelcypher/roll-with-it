import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { type TestContext, test } from 'node:test';
import { createApp } from '../src/server/app.ts';
import { Limiter, addressKeys } from '../src/server/auth.ts';
import { Broker, PASS_ON_MS } from '../src/server/broker.ts';
import { Db } from '../src/server/db.ts';
import { isPublic, sign, signingKey } from '../src/server/events.ts';
import { Table } from '../src/server/table.ts';

type Json = Record<string, any>;
const SECRET = 'whsec_' + Buffer.alloc(32, 7).toString('base64');

async function start(t: TestContext) {
  const sent: { url: string; id: string; payload: Json }[] = [];
  const hook = { fail: false };
  const db = new Db(':memory:');
  const app = createApp(db, {
    dist: '/nowhere',
    version: 'test',
    apiKey: 'key',
    setupCode: 'SETUP-CODE',
    publicUrl: '',
    trustProxy: false,
    modelDir: '',
    gamesDir: '/nowhere',
    threads: 1,
    eventHelper: 'Bote',
    clientHeader: 'x-mcp-agent',
    send: async (sub, id, payload) => {
      if (hook.fail) throw new Error('down');
      const p = payload as Json;
      sent.push({ url: sub.url, id, payload: p });
      return p.type === 'verification' ? JSON.stringify({ challenge: p.challenge }) : '';
    },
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
    return {
      status: res.status,
      body: (await res.json().catch(() => null)) as Json,
      cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '',
    };
  };
  const first = async (path: string, cookie: string) => {
    const gone = new AbortController();
    const res = await fetch(base + path, { headers: { cookie }, signal: gone.signal });
    if (!res.ok) return { status: res.status, text: '' };
    const { value } = await res.body!.getReader().read();
    gone.abort();
    return { status: 200, text: Buffer.from(value!).toString() };
  };
  const rpc = (method: string, params: object = {}) =>
    post('/mcp', { jsonrpc: '2.0', id: 1, method, params }, { authorization: 'Bearer key', 'x-mcp-agent': 'chatgpt' });
  const lead = async () => (await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' })).cookie;
  return { app, base, post, first, rpc, lead, sent, hook };
}
let n = 0;
const op = (o: object) => ({ key: `key-${++n}-xx`, op: o });
let k = 0;
const step = (o: object) => ({ key: `phone-${++k}`, ...o });
const act = (id = 'act-1') => op({ type: 'act', id, at: Date.now(), who: 'Tilda', text: 'Ich werfe den Topf nach dem Koch' });
const outcome = (word: string, wirkung: string[] = []) => ({
  vorlesen: [word],
  frage: 'Und jetzt?',
  sieht: 'Schnee',
  hoert: 'Stille',
  satz: word,
  wirkung,
  notiz: '',
});
const outcomes = { klappt: outcome('ja', ['vorteil', 'erfunden']), haken: outcome('halb'), scheitert: outcome('nein') };

test('only the setup code opens the game master page, and guessing is stopped', async (t) => {
  const { post, first, lead } = await start(t);
  assert.equal((await post('/api/lead/setup', { setup: 'falsch', code: 'geheim' })).status, 403);
  assert.equal((await post('/api/lead/login', { code: '' })).status, 403);
  const cookie = await lead();
  assert.ok((await first('/api/lead/live', cookie)).text.includes('"rev"'));
  for (let i = 0; i < 7; i++) assert.equal((await post('/api/lead/login', { code: 'x' + i })).status, 403);
  assert.equal((await post('/api/lead/login', { code: 'geheim' })).status, 429, 'even the right code has to wait now');
  assert.equal((await first('/api/lead/live', cookie)).status, 200, 'a device that is signed in goes on');
});

test('a player never gets the game master view or its secrets', async (t) => {
  const { app, post, first, lead } = await start(t);
  const boss = await lead();
  assert.equal((await post('/api/play/join', { code: 'AAAAAA' })).status, 403);
  const { cookie } = await post('/api/play/join', { code: app.auth.joinCode.toLowerCase() });
  assert.ok(cookie.startsWith('rwi_player='));
  await post('/api/lead/op', op({ type: 'note', id: 'note-1', text: 'GEHEIMNIS' }), { cookie: boss });
  await post('/api/lead/op', act(), { cookie: boss });
  await post('/api/play/hero', { name: 'Tilda' }, { cookie });
  const view = (await first('/api/play/live', cookie)).text;
  assert.ok(view.includes('Tilda'));
  const scene = app.table.adventure.scenes[0]!;
  for (const secret of ['GEHEIMNIS', scene.facts[0]![1], scene.price, app.auth.joinCode, scene.open[0]!])
    assert.ok(!view.includes(secret), `the player sees: ${secret}`);
  const stolen = cookie.replace('rwi_player', 'rwi_lead');
  for (const c of [cookie, stolen]) {
    assert.equal((await first('/api/lead/live', c)).status, 401);
    assert.equal((await first('/api/lead/adventure', c)).status, 401);
    assert.equal((await post('/api/lead/op', op({ type: 'reset' }), { cookie: c })).status, 401);
    assert.equal((await post('/api/lead/pairing', {}, { cookie: c })).status, 401);
  }
  assert.equal((await post('/api/lead/op', op({ type: 'reset' }), { cookie: boss, 'sec-fetch-site': 'cross-site' })).status, 403);
  await post('/api/lead/join-code', {}, { cookie: boss });
  assert.equal((await first('/api/play/live', cookie)).status, 401, 'a new code signs the players out');
});

test('a step that is sent twice counts once', async (t) => {
  const { app, post, lead } = await start(t);
  const cookie = await lead();
  const hp = app.table.state.hp.Tilda!;
  const step = op({ type: 'hp', who: 'Tilda', by: -2 });
  await post('/api/lead/op', step, { cookie });
  await post('/api/lead/op', step, { cookie });
  assert.equal(app.table.state.hp.Tilda, hp - 2);
  assert.equal((await post('/api/lead/op', op({ type: 'hp', who: 'Tilda', by: 'viel' }), { cookie })).status, 400);
});

test('a roll from a phone arrives, nonsense does not', async (t) => {
  const { app, post, lead } = await start(t);
  await lead();
  const { cookie } = await post('/api/play/join', { code: app.auth.joinCode });
  assert.equal((await post('/api/play/do', step({ type: 'roll', label: 'Athletik', n: 9 }), { cookie })).status, 409, 'no hero yet');
  await post('/api/play/hero', { name: 'Tilda' }, { cookie });
  assert.equal((await post('/api/play/do', step({ type: 'roll', label: 'Athletik', n: 21 }), { cookie })).status, 400);
  assert.equal((await post('/api/play/do', step({ type: 'roll', label: 'Athletik', n: 9 }), { cookie })).status, 200);
  assert.ok(JSON.stringify(app.table.state).includes('"label":"Athletik","n":9'));
});

test('laptop first, then the event, and only the first good answer counts', async (t) => {
  const { app, post, rpc, lead, sent } = await start(t);
  const cookie = await lead();
  const sub = await rpc('events/subscribe', {
    name: 'tisch.anfrage',
    arguments: {},
    delivery: { mode: 'webhook', url: 'https://bot.example/hook', secret: SECRET },
  });
  assert.match(sub.body.result.id, /^sub_/);
  assert.equal(sent.shift()!.payload.type, 'verification');

  const { body } = await post('/api/lead/pairing', {}, { cookie });
  const { token } = (await post('/api/helper/pair', { code: body.code, name: 'Laptop' })).body;
  assert.equal((await post('/api/helper/pair', { code: body.code })).status, 403, 'the pairing code works once');
  const auth = { authorization: 'Bearer ' + token };
  assert.equal((await post('/api/helper/next', { name: 'X' }, { authorization: 'Bearer nein' })).status, 401);

  const waiting = post('/api/helper/next', { name: 'Claude' }, auth);
  await new Promise((r) => setTimeout(r, 60));
  await post('/api/lead/op', act(), { cookie });
  const { request } = (await waiting).body;
  const { anfrage } = request;
  assert.equal(request.figur.name, 'Tilda');
  assert.equal(sent.length, 0, 'the event helper is not asked at the same time');

  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + PASS_ON_MS + 500 });
  await new Promise((r) => setTimeout(r, 1300));
  assert.equal(sent[0]?.id, anfrage, 'after 20 seconds of silence it goes to the next one');
  assert.equal(sent[0]!.payload.data.anfrage, anfrage);

  const bad = await rpc('tools/call', {
    name: 'antworte',
    arguments: { anfrage, ausgaenge: { ...outcomes, haken: { vorlesen: [] } } },
  });
  assert.equal(bad.body.result.structuredContent.status, 'ungueltig');
  assert.match(bad.body.result.structuredContent.feld, /^ausgaenge\.haken/);
  const good = await rpc('tools/call', { name: 'rollwithit_antworte', arguments: { anfrage, ausgaenge: outcomes } });
  assert.equal(good.body.result.structuredContent.status, 'angenommen');
  const a = app.table.state.action!;
  assert.equal(a.ai.by, 'Bote');
  assert.equal(a.source, 'kit', 'the text on the screen is never swapped by itself');
  assert.equal(a.ai.outcomes!.k.effect!.next!.mode, 1, 'a known effect is taken, an invented one dropped');
  const late = await post('/api/helper/answer', { name: 'Claude', anfrage, ausgaenge: outcomes }, auth);
  assert.equal(late.body.status, 'bereits_beantwortet');

  await post('/api/lead/op', op({ type: 'finish', id: 'act-1', apply: false, note: 'note-2' }), { cookie });
  const over = await rpc('tools/call', { name: 'antworte', arguments: { anfrage, ausgaenge: outcomes } });
  assert.equal(over.body.result.structuredContent.status, 'abgeschlossen');
});

test('an answer for an older version of the plan is not taken', async (t) => {
  const { app, post, lead } = await start(t);
  const cookie = await lead();
  const { body } = await post('/api/lead/pairing', {}, { cookie });
  const auth = { authorization: 'Bearer ' + (await post('/api/helper/pair', { code: body.code })).body.token };
  const next = async () => (await post('/api/helper/next', { name: 'Claude' }, auth)).body.request;
  const answer = async (anfrage: string) =>
    (await post('/api/helper/answer', { name: 'Claude', anfrage, ausgaenge: outcomes }, auth)).body.status;
  const send = (o: object) => post('/api/lead/op', op(o), { cookie });

  await post('/api/lead/op', act(), { cookie });
  const first = await next();
  const other = app.table.adventure.heroes.find((h) => h.name !== 'Tilda')!.name;
  await send({ type: 'who', who: other });
  const second = await next();
  assert.notEqual(second.anfrage, first.anfrage);
  assert.equal(second.figur.name, other);
  assert.equal(await answer(first.anfrage), 'abgeschlossen');
  assert.equal(await answer(second.anfrage), 'angenommen');
  assert.equal(app.broker.current(), null, 'answered, so nobody else gets it');

  await send({ type: 'adjust', id: 'act-1', patch: { skill: 'Täuschen' } });
  assert.equal(app.table.state.action!.ai.outcomes, undefined);
  assert.equal((await next()).probe, 'Täuschen');
  await send({ type: 'adjust', id: 'act-1', patch: { sure: true } });
  assert.equal(app.broker.current(), null, 'what works without a roll needs no text for three outcomes');
});

test('with the help switched off nobody is asked', async (t) => {
  const { app, post, rpc, lead, sent } = await start(t);
  const cookie = await lead();
  await rpc('events/subscribe', { name: 'tisch.anfrage', delivery: { url: 'https://bot.example/hook', secret: SECRET } });
  sent.length = 0;
  await post('/api/lead/op', op({ type: 'ai', on: false }), { cookie });
  await post('/api/lead/op', act(), { cookie });
  await new Promise((r) => setTimeout(r, 1200));
  assert.equal(sent.length, 0);
  assert.equal(app.broker.current(), null);
  assert.ok(app.table.state.action, 'and the table goes on');
});

test('the MCP endpoint needs the key and lists tools and the event', async (t) => {
  const { post, rpc } = await start(t);
  const ask = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
  assert.equal((await post('/mcp', ask)).status, 401);
  assert.equal((await post('/mcp', ask, { authorization: 'Bearer falsch' })).status, 401);
  const { tools } = (await rpc('tools/list')).body.result;
  assert.ok(tools.some((x: Json) => x.name === 'antworte'));
  assert.equal((await rpc('events/list')).body.result.events[0].name, 'tisch.anfrage');
  assert.equal((await rpc('gibt/es/nicht')).body.error.code, -32601);
  for (const url of ['http://bot.example/', 'https://a:b@bot.example/', 'quatsch'])
    assert.equal((await rpc('events/subscribe', { name: 'tisch.anfrage', delivery: { url, secret: SECRET } })).body.error.code, -32602);
});

test('events only go to public addresses and are signed like Standard Webhooks', () => {
  for (const ip of [
    '127.0.0.1',
    '10.1.2.3',
    '192.168.1.1',
    '172.20.0.1',
    '169.254.1.1',
    '100.64.0.1',
    '::1',
    'fe80::1',
    'fd00::1',
    '::ffff:10.0.0.1',
  ])
    assert.equal(isPublic(ip), false, ip);
  for (const ip of ['1.1.1.1', '2606:4700::1111']) assert.equal(isPublic(ip), true, ip);
  // example from the Standard Webhooks specification
  const key = signingKey('whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw');
  assert.equal(
    sign([key], 'msg_p5jXN8AQM9LWM0D4loKWxJek', '1614265330', '{"test": 2432232314}'),
    'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=',
  );
});

test('a mistyped join code does not lock out the game master in the same network', async (t) => {
  const { app, post, lead } = await start(t);
  await lead();
  for (let i = 0; i < 9; i++) await post('/api/play/join', { code: 'FALSCH' });
  assert.equal((await post('/api/play/join', { code: app.auth.joinCode })).status, 429);
  assert.equal((await post('/api/lead/login', { code: 'geheim' })).status, 200);
  assert.deepEqual(addressKeys('::ffff:10.0.0.1'), addressKeys('10.0.0.1'));
  assert.deepEqual(addressKeys('2001:db8:0:1::5'), ['2001:db8:0:1:0:0:0:5', '2001:db8:0:1/64']);
  assert.equal(addressKeys('2001:db8:0:1::5')[1], addressKeys('2001:db8::1:aaaa:bbbb:cccc:dddd')[1]);
  assert.notEqual(addressKeys('2001:db8:0:1::5')[1], addressKeys('2001:db8:0:2::5')[1]);
  // one device in an IPv6 network is stopped, the others are not, and changing the address does not help forever
  const few = new Limiter(8);
  for (let n = 0; n < 8; n++) few.fail(addressKeys('2001:db8::1'));
  assert.ok(few.blocked(addressKeys('2001:db8::1')));
  assert.ok(!few.blocked(addressKeys('2001:db8::2')));
  for (let n = 0; n < 88; n++) few.fail(addressKeys('2001:db8::' + (n + 16)));
  assert.ok(few.blocked(addressKeys('2001:db8::2')));
});

test('signing the players out while they watch leaves the server running', async (t) => {
  const { app, base, post, lead } = await start(t);
  const boss = await lead();
  const { cookie } = await post('/api/play/join', { code: app.auth.joinCode });
  const watching = fetch(base + '/api/play/live', { headers: { cookie } }).then((r) => r.text());
  await new Promise((r) => setTimeout(r, 80));
  await post('/api/lead/join-code', {}, { cookie: boss });
  assert.match(await watching, /event: bye/);
  await post('/api/lead/op', op({ type: 'hp', who: 'Tilda', by: -1 }), { cookie: boss });
  assert.equal((await fetch(base + '/health')).status, 200);
});

test('a device that signed in before can not be locked out by others in the same network', async (t) => {
  const { base, post, lead } = await start(t);
  await lead();
  const login = await fetch(base + '/api/lead/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code: 'geheim' }),
  });
  const known = login.headers
    .getSetCookie()
    .find((c) => c.startsWith('rwi_known='))!
    .split(';')[0]!;
  for (let i = 0; i < 9; i++) await post('/api/lead/login', { code: 'falsch' + i });
  assert.equal((await post('/api/lead/login', { code: 'geheim' })).status, 429);
  assert.equal((await post('/api/lead/login', { code: 'geheim' }, { cookie: known })).status, 200);
  assert.equal((await fetch(base + '/%')).status, 400);
});

test('after a restart a request that was under way is asked again', () => {
  const db = new Db(':memory:');
  const table = new Table(db);
  table.apply({ type: 'act', id: 'act-1', at: Date.now(), who: 'Tilda', text: 'Ich hebe den Topf hoch' });
  table.apply({ type: 'aiWait', id: 'act-1', by: 'Claude' });
  const broker = new Broker(new Table(db), db);
  assert.equal(broker.current()?.about, 'act-1');
  broker.stop();
  table.apply({ type: 'act', id: 'act-2', at: 1, who: 'Tilda', text: 'Ich hebe den Topf hoch' });
  table.apply({ type: 'aiWait', id: 'act-2', by: 'Claude' });
  const later = new Broker(new Table(db), db);
  assert.equal(later.current(), null); // that plan is from another evening
  later.stop();
  db.close();
});

test('a phone can not flood the table, and its repeated step counts once', async (t) => {
  const { app, post, lead } = await start(t);
  await lead();
  const { cookie } = await post('/api/play/join', { code: app.auth.joinCode });
  await post('/api/play/hero', { name: 'Tilda' }, { cookie });
  const hp = app.table.state.hp.Tilda!;
  const once = step({ type: 'hp', by: -1 });
  for (let i = 0; i < 2; i++) await post('/api/play/do', once, { cookie });
  assert.equal(app.table.state.hp.Tilda, hp - 1);
  const all = await Promise.all(
    Array.from({ length: 50 }, () => post('/api/play/do', step({ type: 'roll', label: 'W20', n: 3 }), { cookie })),
  );
  assert.ok(all.some((r) => r.status === 429));
});

test('a step counts once across a restart, and what is not on disk did not happen', () => {
  const db = new Db(':memory:');
  const before = new Table(db);
  const start = before.state.hp.Tilda!;
  before.apply({ type: 'hp', who: 'Tilda', by: -1 }, 'step-1');
  const after = new Table(db);
  after.apply({ type: 'hp', who: 'Tilda', by: -1 }, 'step-1');
  assert.equal(after.state.hp.Tilda, start - 1);
  db.setAll = () => {
    throw new Error('disk full');
  };
  assert.throws(() => after.apply({ type: 'hp', who: 'Tilda', by: -1 }, 'step-2'));
  assert.equal(after.state.hp.Tilda, start - 1);
  db.close();
});

test('a restart is no new adventure: pages that wait with steps keep them', () => {
  const db = new Db(':memory:');
  const before = new Table(db);
  before.apply({ type: 'note', id: 'note-1', text: 'x' });
  const after = new Table(db);
  assert.equal(after.adventureRev, before.adventureRev);
  assert.ok(after.rev > before.rev);
  db.close();
});
