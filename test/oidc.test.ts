import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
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

async function start(t: TestContext, allowed: string[], more: Partial<Config['oidc']> = {}) {
  const { issuer, state } = await provider(t);
  const db = new Db(':memory:');
  const cfg: Config = {
    dist: '/nowhere',
    version: 'test',
    apiKey: 'key',
    setupCode: 'SETUP-CODE',
    publicUrl: 'http://127.0.0.1',
    trustProxy: false,
    modelDir: '',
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
    return { at: res.headers.get('location'), cookie: pick(res, 'rwi_lead') };
  };
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const laptop = async () => {
    const body = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'verbinde_laptop', arguments: {} } };
    const res = (await (await post('/mcp', body, { authorization: 'Bearer key' })).json()) as any;
    return JSON.parse(res.result.content[0].text).status;
  };
  return { db, app, state, get, begin, signIn, post, laptop };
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
  assert.deepEqual(await signIn({ preferred_username: 'bruno' }), { at: no, cookie: '' });
  assert.equal((await signIn({ email: 'mail@example.org' })).at, no, 'an address that nobody confirmed');
  assert.equal((await signIn({ sub: 'NR-7' })).at, no);
  assert.equal((await signIn({ preferred_username: 'mail@example.org' })).at, no, 'a user name is no address');
  assert.equal((await signIn({ preferred_username: 'sub:nr-7' })).at, no);
  assert.equal((await signIn({ sub: 'nr-7' })).at, '/leitung');
  assert.equal((await signIn({ sub: 'nr-8', preferred_username: 'tilda' })).at, no, 'the table belongs to the first account');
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
    assert.deepEqual(await signIn(claims), { at: bad, cookie: '' }, JSON.stringify(claims));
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

test('a table with a code goes to an account only together with this code', async (t) => {
  const { db, app, begin, get, signIn, post } = await start(t, ['*']);
  await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' });
  assert.deepEqual(await signIn(), { at: '/leitung?anmeldung=erst_code', cookie: '' });
  assert.equal(db.get('owner'), null);

  const { to, memo } = await begin();
  const res = await get(`/api/lead/oidc/callback?code=good&state=${to.searchParams.get('state')}`, memo);
  const claim = res.headers
    .getSetCookie()
    .find((c) => c.startsWith('rwi_claim'))!
    .split(';')[0]!;
  assert.equal((await post('/api/lead/login', { code: 'falsch' }, { cookie: claim })).status, 403);
  assert.equal(db.get('owner'), null);
  await post('/api/lead/login', { code: 'geheim' }, { cookie: claim });
  assert.match(db.get('owner')!, /#one$/);
  const token = (await signIn()).cookie.split('=')[1];
  assert.ok(app.auth.who(token));

  // other rules, or none, end the sign-in with an account
  app.auth.accountRules('other');
  assert.equal(app.auth.who(token), null);
});

test('many tries do not reach the provider', async (t) => {
  const { state, get } = await start(t, ['*']);
  for (let i = 0; i < 60; i++) await get('/api/lead/oidc/callback?code=x&state=a', 'rwi_oidc=a.b.c');
  assert.ok(state.tokens <= 40);
  assert.equal((await get('/api/lead/oidc')).status, 429);
});
