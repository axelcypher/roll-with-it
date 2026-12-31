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

const bearer = (x: string) => ({ authorization: 'Bearer ' + x });
/** A helper that keeps the games apart says so. */
const pc = (x: string) => ({ ...bearer(x), 'x-rwi-helper': '2' });
const tool = (name: string) => ({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: {} } });

test('the operator has helpers, MCP and paid APIs in every own game, nobody else has', async (t) => {
  const { app, db, cfg, dir, get, signIn, post } = await start(t, ['*'], { operator: 'sub:boss' });
  cfg.paid = { cap: 10, vendors: [{ vendor: 'anthropic', key: 'k', model: 'claude-opus-5-6' }] };
  // the first game had a code and a helper before
  const code = (await cookieOf(await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' }))).cookie!;
  const { token } = (await (await post('/api/helper/pair', { code: app.auth.startPairing('page', true), name: 'PC' })).json()) as any;

  // somebody else is first, and gets nothing of the installation, not even with the code
  const other = await signIn({ sub: 'two' });
  assert.equal(other.cookie, '');
  assert.equal(((await (await get('/api/lead/status', other.account)).json()) as any).free, false);
  assert.equal((await post('/api/account/claim', { code: 'geheim' }, { cookie: other.account })).status, 409);
  const theirs = (await cookieOf(await post('/api/account/new', {}, { cookie: other.account }))).cookie!;
  const idOf = (cookie: string) => cookie.split('=')[1]!.split('.')[0]!;

  const spiel = async () => {
    const res = (await (await post('/mcp', tool('lies_tisch'), bearer('key'))).json()) as any;
    return res.result.structuredContent.spiel as string;
  };
  const rename = (id: string, title: string) => app.games.get(id)!.table.load({ ...structuredClone(app.table.adventure), title });
  rename('', 'Erstes');
  rename(idOf(theirs), 'Fremdes');
  assert.equal(await spiel(), 'Erstes');

  // the operator needs no code
  const boss = await signIn({ sub: 'boss' });
  assert.match(db.get('owner')!, /#boss$/);
  assert.equal(boss.at, '/leitung');
  const waiting = post('/api/helper/next', { name: 'PC' }, pc(token));
  await new Promise((done) => setTimeout(done, 50));
  assert.deepEqual(app.broker.helpers(), ['PC']);
  const second = (await cookieOf(await post('/api/account/new', {}, { cookie: boss.account + '; ' + boss.cookie }))).cookie!;
  const mine = app.games.get(idOf(second))!;
  rename(mine.id, 'Zweites');
  assert.equal(((await (await waiting).json()) as any).request, null, 'the helper asks again at once');
  assert.deepEqual(app.broker.helpers(), []);
  assert.equal(await spiel(), 'Zweites');

  // the helper from before answers there, without being connected again
  const act = { type: 'act', id: 'act-1', at: 1, who: 'Tilda', text: 'Ich klettere auf das Dach' };
  assert.equal((await post('/api/lead/op', { key: 'key-one-1', op: act }, { cookie: second })).status, 200);
  const { request } = (await (await post('/api/helper/next', { name: 'PC' }, pc(token))).json()) as any;
  assert.equal(request.was, act.text);
  assert.equal(app.games.get(idOf(theirs))!.broker.current(), null);
  // a pairing code from any of these games leads to the same place
  const pairing = (await (await post('/api/lead/pairing', {}, { cookie: second })).json()) as any;
  assert.deepEqual(await (await post('/api/helper/pair', { code: pairing.code }, pc(token))).json(), { same: true });

  // the other account can not take them over
  const steal = (path: string) => post(path, {}, { cookie: theirs });
  assert.equal((await steal('/api/lead/help-here')).status, 403);
  await post('/api/account/open', { id: idOf(theirs) }, { cookie: other.account });
  assert.equal(await spiel(), 'Zweites');
  const again = (await cookieOf(await post('/api/account/open', { id: idOf(theirs) }, { cookie: other.account }))).cookie!;
  assert.equal((await post('/api/lead/paid', { name: null }, { cookie: again })).status, 400);
  assert.equal((await post('/api/helper/answer', { anfrage: 'x' }, pc(idOf(theirs) + '.' + token))).status, 401);

  // while a page is open in the game with the helpers, opening another one leaves them there
  const gone = new AbortController();
  const live = await fetch(new URL('/api/lead/live', (await get('/health')).url), { headers: { cookie: second }, signal: gone.signal });
  const first = (await cookieOf(await post('/api/account/open', { id: '' }, { cookie: boss.account }))).cookie!;
  assert.equal(await spiel(), 'Zweites');
  assert.equal((await post('/api/lead/help-here', {}, { cookie: first })).status, 200);
  assert.equal(await spiel(), 'Erstes');
  gone.abort();
  await live.body?.cancel().catch(() => {});

  // the same after a restart, with one limit for all; another setting ends it
  await post('/api/lead/help-here', {}, { cookie: second });
  app.close();
  db.set('paid_choice', 'Claude API');
  db.set('paid_spent', `${new Date(Date.now() - 12 * 3_600_000).toISOString().slice(0, 10)} 4`);
  const run = async (over: object, fn: (at: string, app: ReturnType<typeof createApp>) => Promise<void>) => {
    const next = createApp(db, { ...cfg, oidc: { ...cfg.oidc!, ...over } });
    await new Promise<void>((done) => next.server.listen(0, '127.0.0.1', done));
    await fn(`http://127.0.0.1:${(next.server.address() as AddressInfo).port}`, next);
    next.close();
  };
  const view = async (at: string, cookie: string) => {
    const stop = new AbortController();
    const res = await fetch(at + '/api/lead/live', { headers: { cookie }, signal: stop.signal });
    const { value } = await res.body!.getReader().read();
    stop.abort();
    return JSON.parse(new TextDecoder().decode(value).split('data: ')[1]!);
  };
  await run({}, async (at) => {
    const v = await view(at, second);
    assert.deepEqual([v.helpElsewhere, v.paid.spent, v.paid.chosen, v.newCode], [null, 4, 'Claude API', 'no']);
    const f = await view(at, first);
    assert.deepEqual([f.helpElsewhere, f.paid.spent, f.newCode], ['Zweites', 4, 'yes']);
    const o = await view(at, again);
    assert.deepEqual([o.helpElsewhere, o.paid, o.helpers], [null, null, []]);
  });
  await run({ operator: 'sub:two' }, async (at, next) => {
    assert.equal(next.accounts!.helping, mine.id);
    const res = await fetch(at + '/mcp', {
      method: 'POST',
      headers: { ...bearer('key'), 'content-type': 'application/json' },
      body: JSON.stringify(tool('lies_tisch')),
    });
    assert.equal(((await res.json()) as any).result.structuredContent.spiel, 'Erstes', 'the first game until the new one signs in');
    assert.equal((await view(at, second)).paid, null);
  });
  assert.ok(existsSync(join(dir, mine.id + '.db')));
  assert.ok(code);
});

test('an operator does not get the first game of somebody else', async (t) => {
  const { app, db, signIn, post } = await start(t, ['*'], { operator: 'boss' });
  db.set('owner', 'x#one');
  const boss = await signIn({ sub: 'b', preferred_username: 'boss' });
  assert.equal(boss.at, '/leitung?spiele');
  assert.equal(db.get('owner'), 'x#one');
  const made = (await cookieOf(await post('/api/account/new', {}, { cookie: boss.account }))).cookie!;
  assert.equal((await post('/api/lead/help-here', {}, { cookie: made })).status, 403);
  assert.equal(app.accounts!.helping, '');
});

test('a new game master code signs out who only knew the old one', async (t) => {
  const { app, db, signIn, post } = await start(t, ['*']);
  const mine = (await cookieOf(await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' }))).cookie!;
  const guest = (await cookieOf(await post('/api/lead/login', { code: 'geheim' }))).cookie!;
  const { token } = (await (await post('/api/helper/pair', { code: app.auth.startPairing() })).json()) as any;
  const change = (body: object, cookie: string) => post('/api/lead/code', body, { cookie });
  assert.equal((await change({ code: 'viel besser' }, mine)).status, 403, 'without an account the old code is needed');
  assert.equal((await change({ code: 'viel besser', old: 'falsch' }, mine)).status, 403);
  assert.equal((await change({ code: 'kurz', old: 'geheim' }, mine)).status, 400);
  assert.equal((await change({ code: 'viel besser', old: 'geheim' }, mine)).status, 200);
  assert.equal((await post('/api/lead/pairing', {}, { cookie: guest })).status, 401);
  assert.equal((await post('/api/lead/pairing', {}, { cookie: mine })).status, 200);
  assert.equal((await post('/api/lead/login', { code: 'geheim' })).status, 403);
  assert.equal(app.auth.who(token)?.role, 'helper');

  // with an account only this account may
  const { account } = await signIn();
  const owner = (await cookieOf(await post('/api/account/claim', { code: 'viel besser' }, { cookie: account }))).cookie!;
  assert.equal((await change({ code: 'noch besser', old: 'viel besser' }, mine)).status, 403);
  assert.equal((await change({ code: 'noch besser' }, owner)).status, 200);
  assert.equal((await post('/api/lead/pairing', {}, { cookie: mine })).status, 401);
  assert.match(db.get('owner')!, /#one$/);
  assert.equal((await post('/api/lead/login', { code: 'noch besser' })).status, 200);
  // another game has no code
  const second = (await cookieOf(await post('/api/account/new', {}, { cookie: account }))).cookie!;
  assert.equal((await change({ code: 'noch besser' }, second)).status, 403);
});

test('nothing of one game gets into another, however fast the operator changes', async (t) => {
  const { app, signIn, post } = await start(t, ['*'], { operator: 'sub:boss' });
  const boss = await signIn({ sub: 'boss' });
  const { token } = (await (await post('/api/helper/pair', { code: app.auth.startPairing('page', true) })).json()) as any;
  let lead = boss.cookie;
  /** As the page does it: the same browser goes on in another game. */
  const open = async (id: string | null) => {
    const res = await post(id === null ? '/api/account/new' : '/api/account/open', { id }, { cookie: boss.account + '; ' + lead });
    lead = (await cookieOf(res)).cookie!;
    return lead.includes('.') ? lead.split('=')[1]!.split('.')[0]! : '';
  };
  const b = await open(null);
  const other = app.games.get(b)!;
  other.table.load({ ...structuredClone(app.table.adventure), title: 'Zweites' });
  let n = 0;
  const act = (text: string) =>
    post('/api/lead/op', { key: 'key-' + ++n + '-abc', op: { type: 'act', id: 'act-' + n, at: n, who: 'Tilda', text } }, { cookie: lead });
  const next = async (headers: Record<string, string>) =>
    ((await (await post('/api/helper/next', { name: 'PC' }, headers)).json()) as any).request;
  const line = { vorlesen: ['AUS DEM ZWEITEN'], frage: 'Und nun?' };
  const answer = async (anfrage: string, headers: Record<string, string>) => {
    const body = { name: 'PC', anfrage, ausgaenge: { klappt: line, haken: line, scheitert: line } };
    return ((await (await post('/api/helper/answer', body, headers)).json()) as any).status;
  };
  const everything = (g: { table: { state: unknown; adventure: unknown } }) => JSON.stringify([g.table.state, g.table.adventure]);

  // a question from the second game, and its answer comes after the change
  await act('GEHEIM im zweiten');
  const late = await next(pc(token));
  assert.equal(late.spiel, 'Zweites');
  for (const id of ['', b, '', b, '']) await open(id);
  assert.equal(await answer(late.anfrage, pc(token)), 'abgeschlossen');
  assert.ok(!everything(app).includes('ZWEITEN'));

  // the next question knows nothing of the other game and carries another mark
  await act('Ich hole Holz');
  const now = await next(pc(token));
  assert.equal(now.was, 'Ich hole Holz');
  assert.ok(!JSON.stringify(now).includes('GEHEIM') && !JSON.stringify(now).includes('Zweites'));
  assert.notEqual(now.abend, late.abend);
  assert.equal(await answer(now.anfrage, pc(token)), 'angenommen');
  assert.ok(!everything(other).includes('AUS DEM'));

  // a helper from before the change can carry something along, so it does not come with the operator
  await open(b);
  await act('GEHEIM noch einmal');
  assert.equal(await answer(now.anfrage, bearer(token)), 'bereits_beantwortet', 'it is still in the first game');
  const waits = post('/api/helper/next', { name: 'Alt' }, bearer(token));
  await new Promise((done) => setTimeout(done, 50));
  assert.ok(app.broker.helpers().includes('Alt') && !other.broker.helpers().includes('Alt'));
  app.release();
  assert.equal(((await (await waits).json()) as any).request, null);

  // the same mark for all of one evening, another one for every new beginning
  const { evening } = other.table;
  await post('/api/lead/op', { key: 'key-reset-1', op: { type: 'reset' } }, { cookie: lead });
  assert.notEqual(other.table.evening, evening);
  const real = other.table.evening;
  assert.equal((await post('/api/room/start', { own: true, pace: 'calm' }, { cookie: lead })).status, 200);
  const rehearsal = other.table.evening;
  assert.notEqual(rehearsal, real);
  await act('NUR GEÜBT');
  const practised = await next(pc(token));
  assert.equal(practised.abend, rehearsal);
  assert.equal((await post('/api/room/end', {}, { cookie: lead })).status, 200);
  assert.notEqual(other.table.evening, rehearsal);
  assert.equal(await answer(practised.anfrage, pc(token)), 'abgeschlossen');
  assert.ok(!everything(other).includes('NUR GEÜBT') && !everything(other).includes('AUS DEM'));

  // the MCP endpoint: a note or an adventure for the one game does not land in the other
  const mcp = async (name: string, args: object, client = 'chatgpt') => {
    const body = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } };
    return ((await (await post('/mcp', body, { ...bearer('key'), 'x-mcp-agent': client })).json()) as any).result.structuredContent;
  };
  const before = await mcp('lies_tisch', {});
  assert.equal(before.spiel, 'Zweites');
  await open('');
  const adventure = { abenteuer: { ...structuredClone(other.table.adventure), title: 'Falsch' }, bestaetigt: true };
  for (const [abend, status] of [
    [before.abend, 'anderer_abend'],
    [undefined, 'abend_fehlt'],
  ]) {
    assert.equal((await mcp('notiere', { text: 'FALSCHE NOTIZ', abend })).status, status);
    assert.equal((await mcp('lade_abenteuer', { ...adventure, abend })).status, status);
  }
  assert.ok(!everything(app).includes('FALSCHE') && !everything(app).includes('Falsch'));
  let { abend } = await mcp('lies_tisch', {});
  assert.equal((await mcp('notiere', { text: 'Passt', abend })).status, 'notiert');
  const loaded = await mcp('lade_abenteuer', { ...adventure, abend });
  assert.equal(loaded.status, 'geladen');
  assert.equal((await mcp('notiere', { text: 'Passt nicht mehr', abend })).status, 'anderer_abend');
  assert.equal((await mcp('lade_abenteuer', { ...adventure, abend })).abend, loaded.abend, 'sent twice');
  assert.equal((await mcp('lade_abenteuer', { ...adventure, abend: before.abend })).status, 'anderer_abend');
  assert.equal((await mcp('lade_abenteuer', { ...adventure, abend: '' })).status, 'anderer_abend');
  abend = loaded.abend;
  assert.equal((await mcp('notiere', { text: 'Passt immer noch', abend })).status, 'notiert');
});

test('the code of the first game leads into no other game of the operator', async (t) => {
  const { app, signIn, post } = await start(t, ['*'], { operator: 'sub:boss' });
  await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' });
  const guest = (await cookieOf(await post('/api/lead/login', { code: 'geheim' }))).cookie!;
  const pair = async (cookie: string, headers = {}) => {
    const { code } = (await (await post('/api/lead/pairing', {}, { cookie })).json()) as any;
    return (await (await post('/api/helper/pair', { code, name: 'PC' }, headers)).json()) as any;
  };
  const { token: theirs } = await pair(guest);
  const boss = await signIn({ sub: 'boss' });
  const { token: early } = await pair(guest); // also now that the operator is known
  const { token: mine } = await pair(boss.cookie);
  const second = (await cookieOf(await post('/api/account/new', {}, { cookie: boss.account + '; ' + boss.cookie }))).cookie!;
  const game = app.games.get(second.split('=')[1]!.split('.')[0]!)!;
  assert.equal(app.accounts!.helping, game.id);
  const act = { type: 'act', id: 'act-1', at: 1, who: 'Tilda', text: 'GEHEIM' };
  await post('/api/lead/op', { key: 'key-one-1', op: act }, { cookie: second });
  for (const token of [theirs, early]) void post('/api/helper/next', { name: 'Fremd' }, pc(token)).catch(() => {});
  await new Promise((done) => setTimeout(done, 50));
  assert.deepEqual([game.broker.helpers(), app.broker.helpers()], [[], ['Fremd']]);
  assert.equal(((await (await post('/api/helper/next', { name: 'PC' }, pc(mine))).json()) as any).request.was, 'GEHEIM');
  assert.equal((await post('/api/lead/help-here', {}, { cookie: guest })).status, 403);
  assert.equal(app.accounts!.helping, game.id);

  // a computer that is connected on the page of a game helps there
  const first = (await cookieOf(await post('/api/account/open', { id: '' }, { cookie: boss.account }))).cookie!;
  assert.equal(app.accounts!.helping, '');
  assert.deepEqual(await pair(second, bearer(mine)), { same: true });
  assert.equal(app.accounts!.helping, game.id);
  // the operator can take over a computer from before
  const { token: taken } = await pair(first, bearer(early));
  assert.ok(app.auth.roams(taken) && !app.auth.who(early) && !app.auth.roams(theirs));
  assert.equal((await post('/api/lead/paid', { name: null }, { cookie: guest })).status, 403);
  const { code: late } = (await (await post('/api/lead/pairing', {}, { cookie: guest })).json()) as any;
  await post('/api/lead/op', { key: 'key-one-2', op: { type: 'reset' } }, { cookie: second });
  await post('/api/lead/help-here', {}, { cookie: second });
  assert.equal((await post('/api/lead/login', { code: 'geheim' })).status, 200);
  assert.equal(app.accounts!.helping, game.id, 'a sign-in with the code calls no helper away');
  const racing = Promise.all(Array.from({ length: 6 }, () => post('/api/lead/login', { code: 'geheim' })));
  const waiting = post('/api/helper/next', { name: 'Fremd' }, pc(theirs));

  // a new code ends everything that hangs on the old one
  assert.equal((await post('/api/lead/code', { code: 'viel besser' }, { cookie: first })).status, 200);
  assert.deepEqual(
    [theirs, taken, mine].map((x) => !!app.auth.who(x)),
    [false, true, true],
  );
  assert.equal(((await (await waiting).json()) as any).request, null, 'signed out, so it waits for nothing any more');
  assert.equal((await post('/api/helper/pair', { code: late, name: 'Fremd' })).status, 403);
  assert.equal((await post('/api/lead/pairing', {}, { cookie: guest })).status, 401);
  for (const r of await racing)
    if (r.ok) assert.equal((await post('/api/lead/pairing', {}, { cookie: (await cookieOf(r)).cookie! })).status, 401);
});

test('an account leads a board game from its own page, and only the one that owns the app', async (t) => {
  const { app, db, state, get } = await start(t, ['*'], { operator: 'boss' });
  const enter = async (claims: Claims, zu: string) => {
    const res = await get('/api/lead/oidc?zu=' + zu);
    const to = new URL(res.headers.get('location')!);
    state.challenge = to.searchParams.get('code_challenge') ?? '';
    state.nonce = to.searchParams.get('nonce') ?? '';
    state.claims = claims;
    const jar = res.headers.getSetCookie().map((c) => c.split(';')[0]!);
    const back = await get(`/api/lead/oidc/callback?code=good&state=${to.searchParams.get('state')}`, jar.join('; '));
    const cookie = back.headers.getSetCookie().find((c) => c.startsWith('rwi_lead_')) ?? '';
    return { at: back.headers.get('location'), cookie: cookie.split(';')[0]! };
  };
  const boss = await enter({ sub: 'b', preferred_username: 'boss' }, 'bloodbowl');
  assert.equal(boss.at, '/bloodbowl/leitung');
  assert.match(boss.cookie, /^rwi_lead_bloodbowl=/);
  const view = async (g: string) => ((await (await get(`/api/${g}/leitung`, boss.cookie)).json()) as any).in?.how ?? null;
  assert.deepEqual([await view('bloodbowl'), await view('killteam')], ['lead', null]);
  const other = await enter({ sub: 'x', preferred_username: 'other' }, 'killteam');
  assert.deepEqual([other.at, other.cookie], ['/killteam/leitung?anmeldung=nicht_erlaubt', '']);
  assert.equal((await enter({ sub: 'b', preferred_username: 'boss' }, '//evil.example')).at, '/leitung');
  assert.ok(app.auth.owner);
  db.dropAccounts();
  assert.equal(await view('bloodbowl'), null);
});
