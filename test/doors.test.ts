import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { type TestContext, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { createApp } from '../src/server/app.ts';
import { sha } from '../src/server/auth.ts';
import { Db } from '../src/server/db.ts';
import { BOARDS } from '../src/shared/doors.ts';

async function start(t: TestContext, db = new Db(':memory:')) {
  const app = createApp(db, {
    ...{ dist: '/nowhere', version: 'test', apiKey: 'key', setupCode: 'SETUP-CODE', publicUrl: '', trustProxy: false, modelDir: '' },
    ...{ gamesDir: '/nowhere', threads: 1, eventHelper: 'Bote', clientHeader: 'x-mcp-agent' },
  });
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const get = async (path: string, cookie = '') => (await (await fetch(base + path, { headers: { cookie } })).json()) as any;
  const post = async (path: string, body: unknown, cookie = '') => {
    const headers = { 'content-type': 'application/json', cookie };
    const res = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as any, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  /** Where this cookie gets in: the table and the three boards. */
  const open = async (cookie: string) => {
    const all = await Promise.all(['play', ...BOARDS].map(async (g) => ((await get(`/api/${g}/status`, cookie)).in ? g : '')));
    return all.filter(Boolean).join(' ');
  };
  const lead = async (g: string, cookie: string) => (await get(`/api/${g}/leitung`, cookie)).in;
  return { app, db, get, post, open, lead };
}

test('every game has its own join code, which opens nothing else', async (t) => {
  const { app, post, open } = await start(t);
  const codes = [app.auth.joinCode, ...BOARDS.map((g) => app.doors.code(g))];
  assert.equal(new Set(codes).size, 4);
  for (const g of BOARDS) {
    const { cookie } = await post(`/api/${g}/join`, { code: app.doors.code(g).toLowerCase() });
    assert.equal(await open(cookie), g);
  }
  assert.equal(await open((await post('/api/play/join', { code: app.auth.joinCode })).cookie), 'play');
  const no = await post('/api/killteam/join', { code: app.doors.code('heroquest') });
  assert.deepEqual([no.status, no.body.error], [403, 'Dieser Code gehört zu HeroQuest.']);
  const table = await post('/api/killteam/join', { code: app.auth.joinCode });
  assert.deepEqual([table.status, table.body.error], [403, 'Dieser Code gehört zu Dungeons & Dragons.']);
  assert.equal((await post('/api/play/join', { code: app.doors.code('bloodbowl') })).body.error, 'Dieser Code gehört zu Blood Bowl.');
});

test('a new join code signs out the players of this game only', async (t) => {
  const { app, post, open } = await start(t);
  const boss = (await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' })).cookie;
  const player: Record<string, string> = {};
  for (const g of BOARDS) player[g] = (await post(`/api/${g}/join`, { code: app.doors.code(g) })).cookie;
  assert.equal((await post('/api/heroquest/leitung/join-code', {}, player.heroquest)).status, 401);
  const old = app.doors.code('heroquest');
  assert.equal((await post('/api/heroquest/leitung/join-code', {}, boss)).status, 200);
  assert.notEqual(app.doors.code('heroquest'), old);
  assert.equal((await post('/api/lead/join-code', {}, boss)).status, 200);
  assert.deepEqual(
    [await open(player.heroquest!), await open(player.killteam!), await open(player.bloodbowl!)],
    ['', 'killteam', 'bloodbowl'],
  );
});

test('a game is led from its own page, with the code of the app or one for this game only', async (t) => {
  const { app, post, open, lead } = await start(t);
  const boss = (await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' })).cookie;
  assert.equal((await post('/api/killteam/leitung/login', { code: 'falsch' })).status, 403);
  const mine = (await post('/api/killteam/leitung/login', { code: 'geheim' })).cookie;
  assert.deepEqual([await open(mine), (await lead('killteam', mine)).how, await lead('heroquest', mine)], ['killteam', 'lead', null]);

  assert.equal((await post('/api/heroquest/leitung/code', { code: 'kurz' }, boss)).status, 400);
  assert.equal((await post('/api/heroquest/leitung/code', { code: 'nur heroquest' }, boss)).status, 200);
  assert.equal((await post('/api/killteam/leitung/login', { code: 'nur heroquest' })).status, 403);
  assert.equal((await post('/api/lead/login', { code: 'nur heroquest' })).status, 403);
  const host = (await post('/api/heroquest/leitung/login', { code: 'nur heroquest' })).cookie;
  assert.deepEqual([await open(host), (await lead('heroquest', host)).how], ['heroquest', 'host']);
  // under another name the sign-in is worth nothing
  const token = host.split('=')[1];
  for (const name of ['rwi_lead', 'rwi_player', 'rwi_lead_killteam', 'rwi_player_heroquest'])
    assert.equal(await open(`${name}=${token}`), '');
  assert.equal((await post('/api/heroquest/leitung/join-code', {}, host)).status, 200);
  // a helper reads the secrets of the role-playing game
  assert.equal((await post('/api/heroquest/leitung/pairing', {}, host)).status, 403);
  assert.equal((await post('/api/heroquest/leitung/code', { code: 'uebernommen' }, host)).status, 403);
  const { code } = (await post('/api/heroquest/leitung/pairing', {}, boss)).body;
  assert.equal((await post('/api/helper/pair', { code })).status, 200);

  // the code of the app changes: whoever came in with the old one is out, the own code stays
  assert.equal((await post('/api/lead/code', { old: 'geheim', code: 'viel besser' }, boss)).status, 200);
  assert.deepEqual([await open(mine), await open(host), (await lead('killteam', boss)).how], ['', 'heroquest', 'lead']);
  await post('/api/heroquest/leitung/code', { code: '' }, boss);
  assert.equal(await open(host), '');
  assert.equal((await post('/api/heroquest/leitung/login', { code: 'nur heroquest' })).status, 403);

  // signing out of one game leaves the others alone
  const out = (await post('/api/killteam/leitung/logout', {}, boss)).cookie;
  assert.equal(await open(`${boss}; ${out}`), 'heroquest bloodbowl');
  assert.ok(app.doors.hasOwn('heroquest') === false);
});

test('codes and sign-ins from before go on opening everything, until a game gets a new code', async (t) => {
  const db = new Db(':memory:');
  t.after(() => db.close());
  db.set('join', 'ALTALT');
  db.addToken(sha('old-player'), 'player');
  db.addToken(sha('old-lead'), 'lead');
  await sleep(5);
  const { app, post, open } = await start(t, db);
  const player = 'rwi_player=old-player';
  const boss = 'rwi_lead=old-lead';
  assert.equal(app.auth.joinCode, 'ALTALT');
  assert.equal(await open(player), 'play heroquest killteam bloodbowl');
  assert.equal(await open(boss), 'heroquest killteam bloodbowl');
  assert.equal(await open((await post('/api/heroquest/join', { code: 'altalt' })).cookie), 'heroquest');
  assert.equal(await open((await post('/api/play/join', { code: 'ALTALT' })).cookie), 'play', 'from now on only the table');

  await post('/api/killteam/leitung/join-code', {}, boss);
  assert.equal(await open(player), 'play heroquest bloodbowl');
  assert.equal((await post('/api/killteam/join', { code: 'ALTALT' })).status, 403);

  // the table gets a new code, the boards do not notice
  await post('/api/lead/join-code', {}, boss);
  assert.equal(await open(player), 'heroquest bloodbowl');
  assert.equal((await post('/api/bloodbowl/join', { code: 'ALTALT' })).status, 200);

  const again = await start(t, db);
  assert.equal(await again.open(player), 'heroquest bloodbowl', 'also after a restart');
  assert.equal(again.app.doors.code('killteam'), app.doors.code('killteam'));
});
