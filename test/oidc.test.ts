import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { type Config, createApp } from '../src/server/app.ts';
import { Db } from '../src/server/db.ts';

type Claims = Record<string, unknown>;

/** A small provider: every code stands for the claims that the test puts behind it. */
async function provider(t: TestContext) {
  const state = { claims: {} as Claims, down: false, challenge: '', nonce: '', tokens: 0 };
  let issuer = '';
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, issuer);
    const json = (status: number, body: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (state.down) return json(503, {});
    if (url.pathname === '/o/.well-known/openid-configuration')
      return json(200, { issuer, authorization_endpoint: issuer + 'authorize', token_endpoint: issuer + 'token' });
    let body = '';
    for await (const c of req) body += c;
    const p = new URLSearchParams(body);
    state.tokens++;
    const ok =
      req.headers.authorization === 'Basic ' + Buffer.from('client:s%3Acret').toString('base64') &&
      p.get('code') === 'good' &&
      createHash('sha256').update(p.get('code_verifier')!).digest('base64url') === state.challenge;
    if (!ok) return json(400, { error: 'invalid_grant' });
    const claims = { iss: issuer, aud: 'client', exp: Date.now() / 1000 + 60, nonce: state.nonce, sub: 'one', ...state.claims };
    json(200, { id_token: `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x` });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => (server.closeAllConnections(), server.close()));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}/o/`;
  return { issuer, state };
}

async function start(
  t: TestContext,
  allowed: string[],
  more: Partial<Config['oidc']> = {},
  gamesDir = mkdtempSync(join(tmpdir(), 'rwi-test-')),
) {
  const { issuer, state } = await provider(t);
  t.after(() => rmSync(gamesDir, { recursive: true, force: true }));
  const db = new Db(join(gamesDir, 'table.db'));
  const cfg: Config = {
    dist: '/nowhere',
    version: 'test',
    apiKey: 'key',
    setupCode: 'SETUP-CODE',
    publicUrl: 'http://127.0.0.1',
    trustProxy: false,
    modelDir: '',
    gamesDir,
    threads: 1,
    eventHelper: 'Bote',
    clientHeader: 'x-mcp-agent',
    oidc: { issuer, clientId: 'client', clientSecret: 's:cret', redirect: 'http://127.0.0.1/cb', allowed, label: 'Test', ...more },
  };
  const app = createApp(db, cfg);
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
  t.after(() => (app.close(), db.close()));
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const get = (path: string, cookie = '') => fetch(base + path, { redirect: 'manual', headers: { cookie } });
  const pick = (res: Response, name: string) =>
    res.headers
      .getSetCookie()
      .find((c) => c.startsWith(name + '='))
      ?.split(';')[0] ?? '';
  const begin = async () => {
    const res = await get('/api/lead/oidc');
    const to = new URL(res.headers.get('location')!, base);
    state.challenge = to.searchParams.get('code_challenge') ?? '';
    state.nonce = to.searchParams.get('nonce') ?? '';
    return { to, memo: pick(res, 'rwi_oidc') };
  };
  /** The whole way; returns where it ends and the cookie of the game master. */
  const signIn = async (claims: Claims = {}) => {
    const { to, memo } = await begin();
    state.claims = claims;
    const res = await get(`/api/lead/oidc/callback?code=good&state=${to.searchParams.get('state')}`, memo);
    return { at: res.headers.get('location'), cookie: pick(res, 'rwi_lead'), account: pick(res, 'rwi_account') };
  };
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const laptop = async () => {
    const body = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'verbinde_laptop', arguments: {} } };
    const res = (await (await post('/mcp', body, { authorization: 'Bearer key' })).json()) as any;
    return JSON.parse(res.result.content[0].text).status;
  };
  return { dir: gamesDir, cfg, db, app, state, get, begin, signIn, post, laptop };
}

test('an allowed account signs in on a new installation, without any code', async (t) => {
  const { db, state, begin, get, signIn, post, laptop } = await start(t, ['Tilda']);
  assert.equal(await laptop(), 'nicht_eingerichtet');
  const { to, memo } = await begin();
  assert.equal(to.searchParams.get('redirect_uri'), 'http://127.0.0.1/cb');
  assert.equal(to.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(memo);

  const { at, cookie } = await signIn({ preferred_username: 'tilda' });
  assert.equal(at, '/leitung');
  const status = (await (await get('/api/lead/status', cookie)).json()) as any;
  assert.deepEqual([status.in, status.setUp, status.account.label], [true, false, 'Test']);
  assert.match(db.get('owner')!, /#one$/);
  assert.equal(await laptop(), 'bereit');
  assert.equal((await post('/api/lead/pairing', {}, { cookie })).status, 200);

  // the code stays a second way in, and helps when the provider is gone
  state.down = true;
  assert.equal((await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' })).status, 200);
  assert.equal((await post('/api/lead/login', { code: 'geheim' })).status, 200);
  assert.equal(((await (await get('/api/lead/status', cookie)).json()) as any).in, false, 'a new code signs everybody out');
});

test('who is not on the list or is a second account stays outside', async (t) => {
  const { signIn } = await start(t, ['tilda', 'mail@example.org', 'sub:nr-7']);
  const no = '/leitung?anmeldung=nicht_erlaubt';
  assert.deepEqual(await signIn({ preferred_username: 'bruno' }), { at: no, cookie: '', account: '' });
  assert.equal((await signIn({ email: 'mail@example.org' })).at, no, 'an address that nobody confirmed');
  assert.equal((await signIn({ sub: 'NR-7' })).at, no);
  assert.equal((await signIn({ preferred_username: 'mail@example.org' })).at, no, 'a user name is no address');
  assert.equal((await signIn({ preferred_username: 'sub:nr-7' })).at, no);
  assert.equal((await signIn({ sub: 'nr-7' })).at, '/leitung');
  const second = await signIn({ sub: 'nr-8', preferred_username: 'tilda' });
  assert.deepEqual([second.at, second.cookie], ['/leitung?spiele', ''], 'the first game belongs to the first account');
  assert.equal((await signIn({ sub: 'nr-7', email: 'mail@example.org', email_verified: true })).at, '/leitung');
});

test('a forged or stale answer signs nobody in', async (t) => {
  const { state, get, begin, signIn } = await start(t, ['*']);
  const bad = '/leitung?anmeldung=fehler';
  for (const claims of [
    { iss: 'https://example.org/' },
    { aud: 'other' },
    { aud: ['client', 'other'] },
    { azp: 'other' },
    { exp: Date.now() / 1000 - 300 },
    { exp: 'x' },
    { nonce: 'other' },
    { sub: '' },
  ])
    assert.deepEqual(await signIn(claims), { at: bad, cookie: '', account: '' }, JSON.stringify(claims));
  state.claims = {};
  const { to, memo } = await begin();
  const s = to.searchParams.get('state');
  const before = state.tokens;
  const end = async (query: string, cookie: string) => {
    const res = await get('/api/lead/oidc/callback?' + query, cookie);
    assert.ok(!res.headers.getSetCookie().some((c) => c.startsWith('rwi_lead')));
    return res.headers.get('location');
  };
  assert.equal(await end(`code=good&state=${s}`, ''), '/leitung?anmeldung=abgelaufen', 'another browser');
  assert.equal(await end('code=good&state=', 'rwi_oidc=..'), '/leitung?anmeldung=abgelaufen');
  assert.equal(await end(`code=good&state=${s}x`, memo), '/leitung?anmeldung=abgelaufen');
  assert.equal(await end(`error=access_denied&state=${s}`, memo), '/leitung?anmeldung=nicht_erlaubt');
  assert.equal(state.tokens, before, 'nothing of this reached the provider');
  assert.equal(await end(`code=bad&state=${s}`, memo), bad);
});

test('without a list or with an unsafe address the sign-in stays off', async (t) => {
  for (const more of [{ allowed: [] }, { issuer: 'http://example.org/' }, { clientId: '' }]) {
    const { get } = await start(t, ['*'], more);
    assert.equal(((await (await get('/api/lead/status')).json()) as any).account, null);
    assert.equal((await get('/api/lead/oidc')).status, 404);
    assert.equal((await get('/api/lead/oidc/callback')).status, 404);
  }
});

test('a game with a code goes to an account only together with this code', async (t) => {
  const { db, app, get, signIn, post } = await start(t, ['*']);
  const { cookie: lead } = await cookieOf(await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' }));
  assert.ok(lead);
  const { at, cookie, account } = await signIn();
  assert.deepEqual([at, cookie], ['/leitung?spiele', '']);
  assert.equal(db.get('owner'), null);
  assert.equal(((await (await get('/api/lead/status', account)).json()) as any).free, true);
  assert.equal((await post('/api/account/claim', { code: 'geheim' })).status, 401);
  assert.equal((await post('/api/account/claim', { code: 'falsch' }, { cookie: account })).status, 403);
  assert.equal(db.get('owner'), null);
  assert.equal((await post('/api/account/claim', { code: 'geheim' }, { cookie: account })).status, 200);
  assert.match(db.get('owner')!, /#one$/);
  const other = await signIn({ sub: 'two' });
  assert.equal((await post('/api/account/claim', { code: 'geheim' }, { cookie: other.account })).status, 409);

  // other rules, or none, end the sign-in with an account
  const token = (await signIn()).cookie.split('=')[1];
  assert.ok(app.auth.who(token));
  app.auth.accountRules('other');
  assert.equal(app.auth.who(token), null);
});

const cookieOf = async (res: Response) => ({
  cookie: res.headers
    .getSetCookie()
    .find((c) => c.startsWith('rwi_'))
    ?.split(';')[0],
  body: (await res.json().catch(() => null)) as any,
});

test('every account has its own games and nothing of those of others', async (t) => {
  const { app, get, signIn, post, laptop, dir } = await start(t, ['*']);
  const one = await signIn();
  const two = await signIn({ sub: 'two' });
  const made = await cookieOf(await post('/api/account/new', {}, { cookie: two.account }));
  const lead = made.cookie!;
  const id = lead.split('=')[1]!.split('.')[0]!;
  const game = app.games.get(id)!;
  assert.equal(app.games.size, 2);
  const list = async (account: string) =>
    ((await (await get('/api/lead/status', account)).json()) as any).games.map((g: any) => g.id) as string[];
  assert.deepEqual(await list(one.account), ['']);
  assert.deepEqual(await list(two.account), [id]);

  // what happens in one is nowhere in the other
  const act = { type: 'act', id: 'act-1', at: 1, who: 'Tilda', text: 'Ich rufe GEHEIMWORT' };
  assert.equal((await post('/api/lead/op', { key: 'key-one-1', op: act }, { cookie: lead })).status, 200);
  assert.ok(JSON.stringify(game.table.state).includes('GEHEIMWORT'));
  assert.ok(!JSON.stringify(app.table.state).includes('GEHEIMWORT'));
  const adventure = { ...structuredClone(app.table.adventure), title: 'Ein anderes' };
  assert.equal((await post('/api/lead/adventure', adventure, { cookie: lead })).status, 200);
  assert.notEqual(app.table.adventure.title, 'Ein anderes');

  // nobody opens, deletes or steers the game of somebody else
  for (const path of ['open', 'delete']) {
    assert.equal((await post('/api/account/' + path, { id }, { cookie: one.account })).status, 404);
    assert.equal((await post('/api/account/' + path, { id: '' }, { cookie: two.account })).status, 404);
    assert.equal((await post('/api/account/' + path, { id })).status, 401);
    assert.equal((await post('/api/account/' + path, { id }, { cookie: lead.replace('rwi_lead', 'rwi_account') })).status, 401);
  }
  const secret = lead.split('.')[1]!;
  for (const forged of [
    `rwi_lead=${secret}`,
    `rwi_lead=.${secret}`,
    one.cookie.replace('=', `=${id}.`),
    'rwi_lead=' + one.account.split('=')[1],
  ])
    assert.equal((await post('/api/lead/pairing', {}, { cookie: forged })).status, 401, forged);
  assert.equal((await post('/api/lead/pairing', {}, { cookie: lead, 'x-rwi-game': '' })).status, 400, 'an old tab');

  // codes lead into their own game
  const { joinCode } = game.auth;
  assert.notEqual(app.auth.joinCode, game.auth.joinCode);
  const player = (await cookieOf(await post('/api/play/join', { code: game.auth.joinCode }))).cookie!;
  assert.equal((await post('/api/play/hero', { name: 'Tilda' }, { cookie: player })).status, 200);
  assert.equal((await post('/api/play/hero', { name: 'Tilda' }, { cookie: player.replace(id + '.', '') })).status, 401);
  assert.equal((await get('/api/lead/adventure', player.replace('player', 'lead'))).status, 401);
  const { code } = (await (await post('/api/lead/pairing', {}, { cookie: lead })).json()) as any;
  const { token } = (await (await post('/api/helper/pair', { code, name: 'Laptop' })).json()) as any;
  assert.ok(token.startsWith(id + '.'));
  const bearer = (x: string) => ({ authorization: 'Bearer ' + x });
  assert.equal((await post('/api/helper/answer', { anfrage: 'x' }, bearer(token))).status, 200);
  assert.equal((await post('/api/helper/answer', { anfrage: 'x' }, bearer(token.split('.')[1]))).status, 401);

  // the way over the API key stays with the first game
  assert.equal(await laptop(), 'bereit');
  const { body } = await cookieOf(
    await post(
      '/mcp',
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'lies_tisch', arguments: {} } },
      { ...bearer('key'), cookie: lead },
    ),
  );
  assert.ok(!JSON.stringify(body).includes('GEHEIMWORT'));

  // the same computer stays, one of another game moves over with its code
  const pair = async (c: string, x: string) =>
    (await (await post('/api/helper/pair', { code: c, name: 'Laptop' }, bearer(x))).json()) as any;
  assert.deepEqual(await pair(game.auth.startPairing(), token), { same: true });
  assert.ok((await pair(app.auth.startPairing(), token)).token);

  // gone means gone, for everybody in it
  const waiting = post('/api/helper/next', { name: 'Laptop' }, bearer(token));
  await new Promise((done) => setTimeout(done, 50));
  assert.ok(readdirSync(dir).includes(id + '.db'));
  assert.equal((await post('/api/account/delete', { id: '' }, { cookie: one.account })).status, 409);
  assert.equal((await post('/api/account/delete', { id }, { cookie: two.account })).status, 200);
  assert.ok(!existsSync(join(dir, id + '.db')));
  assert.equal((await waiting).status, 200, 'who waits in it is sent away, and the server goes on');
  assert.deepEqual(await list(two.account), []);
  assert.equal((await get('/api/lead/adventure', lead)).status, 401);
  assert.equal(((await (await get('/api/play/status', player)).json()) as any).in, false);
  assert.equal((await post('/api/play/join', { code: joinCode })).status, 403);
});

test('games are there again after a restart, and there is an end to them', async (t) => {
  const { app, db, cfg, signIn, post, dir } = await start(t, ['*']);
  await signIn();
  const { account } = await signIn({ sub: 'two' });
  for (let i = 0; i < 10; i++) assert.equal((await post('/api/account/new', {}, { cookie: account })).status, 200);
  assert.equal((await post('/api/account/new', {}, { cookie: account })).status, 409);
  const [id] = [...app.games.keys()].filter(Boolean);
  const { joinCode } = app.games.get(id!)!.auth;
  assert.ok(!readFileSync(join(dir, 'table.db')).includes(id!), 'an older version still understands the first file');
  app.close();
  const broken = app.accounts!.games().at(-1)!.id;
  writeFileSync(join(dir, broken + '.db'), 'not a database, only text that is longer than a header of one'.repeat(20));
  const again = createApp(db, cfg);
  assert.equal(again.games.size, 10, 'one broken file keeps nobody else out');
  assert.equal(again.games.get(id!)!.auth.joinCode, joinCode);
  await new Promise<void>((done) => again.server.listen(0, '127.0.0.1', done));
  const at = `http://127.0.0.1:${(again.server.address() as AddressInfo).port}`;
  const list = async () => ((await (await fetch(at + '/api/lead/status', { headers: { cookie: account } })).json()) as any).games;
  assert.equal((await list()).find((g: any) => g.id === broken).title, null);
  const gone = await fetch(at + '/api/account/delete', {
    method: 'POST',
    headers: { cookie: account, 'content-type': 'application/json' },
    body: JSON.stringify({ id: broken }),
  });
  assert.equal(gone.status, 200);
  assert.equal((await list()).length, 9);
  again.close();
  // without the sign-in with accounts only the first one is open
  const alone = createApp(db, { ...cfg, oidc: undefined });
  assert.equal(alone.games.size, 1);
  alone.close();
});

test('many tries do not reach the provider', async (t) => {
  const { state, get } = await start(t, ['*']);
  for (let i = 0; i < 60; i++) await get('/api/lead/oidc/callback?code=x&state=a', 'rwi_oidc=a.b.c');
  assert.ok(state.tokens <= 40);
  assert.equal((await get('/api/lead/oidc')).status, 429);
});

test('the account before does not stay signed in on a shared browser', async (t) => {
  const { app, begin, get, state, signIn } = await start(t, ['*']);
  const one = await signIn();
  const { to, memo } = await begin();
  state.claims = { sub: 'two' };
  await get(`/api/lead/oidc/callback?code=good&state=${to.searchParams.get('state')}`, `${memo}; ${one.cookie}`);
  assert.equal(app.auth.who(one.cookie.split('=')[1]), null);
});
