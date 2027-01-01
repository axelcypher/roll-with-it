import assert from 'node:assert/strict';
import { request } from 'node:http';
import { type AddressInfo, connect } from 'node:net';
import { type TestContext, test } from 'node:test';
import { createApp } from '../src/server/app.ts';
import { Db } from '../src/server/db.ts';
import { resolve } from 'node:path';

const HOST = 'play.example.org';
type Answer = { status: number; text: string; cookie: string };

async function home(t: TestContext, guestUrl = `https://${HOST}`) {
  const db = new Db(':memory:');
  const app = createApp(db, {
    ...{ dist: resolve('dist'), version: 't', apiKey: 'KEY', setupCode: 'SETUP-CODE', publicUrl: '', trustProxy: false, modelDir: '' },
    ...{ threads: 1, eventHelper: '', clientHeader: 'x', gamesDir: '', guestUrl },
  });
  await new Promise<void>((done) => app.guestServer.listen(0, '127.0.0.1', done));
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
  t.after(
    () => (
      app.guestServer.closeAllConnections(),
      app.guestServer.close(),
      app.server.closeAllConnections(),
      app.server.close(),
      app.close(),
      db.close()
    ),
  );
  const port = (app.guestServer.address() as AddressInfo).port;
  /** From outside; `fetch` would not let a test choose the host. */
  const out = (method: string, path: string, more: { body?: unknown; cookie?: string; host?: string; headers?: object } = {}) =>
    new Promise<Answer>((done, fail) => {
      const body = more.body === undefined ? undefined : JSON.stringify(more.body);
      const req = request(
        {
          ...{ port, method, path, host: '127.0.0.1' },
          headers: {
            host: more.host ?? HOST,
            ...(more.cookie ? { cookie: more.cookie } : {}),
            ...(body ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } : {}),
            ...more.headers,
          },
        },
        (res) => {
          let text = '';
          res.on('data', (d) => (text += d));
          res.on('end', () => done({ status: res.statusCode!, text, cookie: String(res.headers['set-cookie']?.[0] ?? '') }));
        },
      );
      req.on('error', fail);
      req.end(body);
    });
  const come = async (link: string) => {
    const secret = link.split('#')[1]!;
    const r = await out('POST', '/api/heroquest/online/kommen', { body: { secret } });
    return { ...r, jar: r.cookie.split(';')[0]! };
  };
  const inside = async (jar: string) => JSON.parse((await out('GET', '/api/heroquest/online/status', { cookie: jar })).text).in;
  return { app, out, come, inside, at: `http://127.0.0.1:${(app.server.address() as AddressInfo).port}` };
}

test('from outside there is nothing but the page of the players', async (t) => {
  const { app, out, come } = await home(t);
  app.guests.evening(true);
  const { jar } = await come(app.guests.invite('h1', 'Anna'));
  for (const path of [
    ...[
      '/',
      '/index.html',
      '/leitung',
      '/leitung.html',
      '/karten',
      '/heroquest',
      '/heroquest/leitung',
      '/killteam',
      '/helfer.mjs',
      '/mcp',
      '/health',
    ],
    ...[
      '/api/karten',
      '/api/heroquest/status',
      '/api/heroquest/live',
      '/api/heroquest/photo?id=1',
      '/api/lead/state',
      '/api/play/live',
      '/api/doors',
    ],
    ...['/assets/../leitung.html', '/assets/%2e%2e/index.html', '/heroquest.html', '//heroquest/online/op'],
  ])
    assert.equal((await out('GET', path, { cookie: jar })).status, 404, path);
  for (const path of [
    ...[
      '/mcp',
      '/api/heroquest/op',
      '/api/heroquest/dm',
      '/api/heroquest/cam',
      '/api/heroquest/ask',
      '/api/helper/pair',
      '/api/lead/login',
    ],
    ...[
      '/api/play/join',
      '/api/karten/save',
      '/api/heroquest/online/abend',
      '/api/heroquest/online/einladen',
      '/api/heroquest/online/bild',
    ],
  ])
    assert.equal((await out('POST', path, { cookie: jar, body: { on: true, pin: '1234' } })).status, 404, path);
  assert.equal((await out('GET', '/api/heroquest/online/status', { host: 'other.example.org' })).status, 404);
});

test('the door is shut until the DM opens it, and a link ends when the DM says so', async (t) => {
  const { app, out, come, inside } = await home(t);
  const link = app.guests.invite('h1', 'Anna');
  assert.match(link, /^https:\/\/play\.example\.org\/heroquest\/online#[\w-]{43}$/);
  assert.equal((await out('GET', '/heroquest/online')).status, 503);
  assert.equal((await come(link)).status, 404);
  app.guests.evening(true);
  const first = await come(link);
  assert.match(first.cookie, /^__Host-rwi_gast=.+; Path=\/; Secure; HttpOnly; SameSite=Strict/);
  assert.equal(await inside(first.jar), true);
  assert.equal((await come(link.replace(/.{4}$/, 'AAAA'))).status, 403);
  // a new link for the same hero ends the old one
  const second = await come(app.guests.invite('h1', 'Anna'));
  assert.deepEqual([await inside(first.jar), await inside(second.jar)], [false, true]);
  app.guests.evening(false);
  assert.equal((await out('GET', '/api/heroquest/online/karten', { cookie: second.jar })).status, 404);
  app.guests.evening(true);
  assert.equal(await inside(second.jar), true);
  app.guests.revoke(JSON.parse(app.guests.db.get('heroquest_invites')!)[0].id);
  assert.equal(await inside(second.jar), false);
  assert.equal((await out('GET', '/api/heroquest/online/live', { cookie: second.jar })).status, 401);
  assert.doesNotMatch(app.guests.db.get('heroquest_invites')!, /Anna/);
});

test('a guest plays one hero and can do nothing of the DM', async (t) => {
  const { app, out, come } = await home(t);
  app.guests.evening(true);
  const { jar } = await come(app.guests.invite('h1', 'Anna'));
  const op = async (body: unknown, headers = {}) => out('POST', '/api/heroquest/online/op', { cookie: jar, body, headers });
  for (const type of [
    'seat',
    'set',
    'map',
    'reveal',
    'grant',
    'shop',
    'deal',
    'cardset',
    'undo',
    'toString',
    '__proto__',
    undefined,
    ['roll'],
  ])
    assert.equal((await op({ type, id: 'h1', on: true })).status, 400, String(type));
  assert.equal((await op({ type: 'roll', id: 'h1', n: 2 })).status, 200);
  assert.match((await op({ type: 'roll', id: 'h2', n: 2 })).text, /nicht dein Held/);
  assert.equal((await op({ type: 'roll', id: 'h1', n: 2 }, { 'sec-fetch-site': 'same-site' })).status, 403);
  assert.equal((await op({ type: 'roll', id: 'h1', n: 2, fill: 'x'.repeat(5000) })).status, 413);
  // the cookies of the house mean nothing here
  assert.equal((await out('GET', '/api/heroquest/online/karten', { cookie: 'rwi_dm=x; rwi_lead=y' })).status, 401);
  let last = 200;
  for (let i = 0; i < 45; i++) last = (await op({ type: 'roll', id: 'h1', n: 1 })).status;
  assert.equal(last, 429);
});

test('without an address from outside there are no invitations', async (t) => {
  const { app, at } = await home(t, '');
  assert.throws(() => app.guests.invite('h1', 'Anna'), /Adresse von außen/);
  app.guests.evening(true);
  assert.equal(app.guests.until, 0);
  // and at home only the DM may ask
  const r = await fetch(at + '/api/heroquest/online/abend', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"on":true}',
  });
  assert.equal(r.status, 401);
});

test('a hostile guest gets no texts of the DM and cannot push others out', async (t) => {
  const { app, out, come } = await home(t);
  app.guests.evening(true);
  const { jar } = await come(app.guests.invite('h1', 'Anna'));
  const send = async (body: unknown) => out('POST', '/api/heroquest/online/op', { cookie: jar, body });
  const dm = { who: 'dm:x', name: 'DM', dm: true, lead: false };
  const board = app.guests['board'];
  const lead = (op: object) => board.apply(op, dm);
  lead({ type: 'set', id: 'h1', to: { at: [11, 9] } });
  lead({ type: 'turn', to: 'h1' });
  for (const what of [['schaetze'], ['fallen'], { toString: 1 }, null, 7])
    assert.equal((await send({ type: 'seek', id: 'h1', what })).status, 400, JSON.stringify(what));

  lead({ type: 'free', on: true });
  const ben = { who: 'gast:b', name: 'Ben', dm: false, lead: false, hero: 'h2' };
  board.reserve('h2', ben.who, 'Ben');
  board.apply({ type: 'roll', id: 'h2', n: 1 }, ben);
  for (let i = 0; i < 20; i++) await send({ type: 'roll', id: 'h1', n: 1 });
  assert.deepEqual(new Set(board.state.rolls.map((r) => r.by)), new Set(['Anna', 'Ben']));
  const said = [];
  for (let i = 0; i < 7; i++) said.push((await send({ type: 'seek', id: 'h1', what: 'schaetze' })).status);
  assert.deepEqual(said, [200, 200, 200, 200, 200, 400, 400]);
});

test('whoever does not read what comes is let go', async (t) => {
  const { app, come } = await home(t);
  app.guests.evening(true);
  const { jar } = await come(app.guests.invite('h1', 'Anna'));
  const board = app.guests['board'];
  const port = (app.guestServer.address() as AddressInfo).port;
  const open = connect(port, '127.0.0.1');
  t.after(() => open.destroy());
  open.on('error', () => {});
  open.pause();
  open.write(`GET /api/heroquest/online/live HTTP/1.1\r\nhost: ${HOST}\r\ncookie: ${jar}\r\n\r\n`);
  while (!board['streams'].size) await new Promise((r) => setTimeout(r, 10));
  const [res] = board['streams'].keys();
  let n = 0;
  while (board['streams'].size && n++ < 5000) {
    board.tell();
    await new Promise((r) => setImmediate(r));
  }
  assert.ok(n < 5000 && res!.destroyed);
});

test('pictures are counted before they are read, and a changed one is sent anew', async (t) => {
  const { app, out, come } = await home(t);
  app.guests.evening(true);
  const { jar } = await come(app.guests.invite('h1', 'Anna'));
  const board = app.guests['board'];
  let read = 0;
  let data = Buffer.from('one');
  board.pic = () => (read++, { type: 'image/png', data });
  const look = () => out('GET', '/api/heroquest/online/bild?key=k', { cookie: jar });
  assert.equal((await look()).text, 'one');
  data = Buffer.from('two');
  assert.equal((await look()).text, 'two');
  let last = 200;
  for (let i = 0; i < 210 && last === 200; i++) last = (await look()).status;
  assert.equal(last, 429);
  assert.equal(read, 200);
  app.guests.evening(false);
  assert.equal(app.guests['kept'].size, 0);
  assert.equal(app.guests['ops'].looks.size, 0);
});

test('wrong links leave one line in the log, without the link', async (t) => {
  const { app, out } = await home(t);
  app.guests.evening(true);
  const said = t.mock.method(console, 'warn', () => {});
  const secret = 'x'.repeat(43);
  for (let i = 0; i < 5; i++) assert.equal((await out('POST', '/api/heroquest/online/kommen', { body: { secret } })).status, 403);
  assert.equal(said.mock.callCount(), 1);
  assert.ok(!String(said.mock.calls[0]!.arguments[0]).includes(secret));
});
