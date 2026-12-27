/** Sign-in of the game master with an account of an OpenID Connect provider: authorization code flow with PKCE. */
import { createHash, randomBytes } from 'node:crypto';
import { same } from './auth.ts';

export interface OidcConfig {
  issuer: string;
  clientId: string;
  clientSecret: string; // empty = public client
  redirect: string; // address of the callback
  allowed: string[]; // "sub:…", user name or confirmed email (with @); "*" = whoever the provider lets in
  operator?: string; // the account whose games use the helpers, keys and MCP endpoint of the installation; written like one in `allowed`
  label: string; // how the button names the provider
}
export interface Person {
  /** Issuer and sub: the only pair that names an account for good. Names and addresses can change hands. */
  id: string;
  operator: boolean;
}
/** What went wrong in the sign-in; `reason` is one of the short words that the page explains. */
export class OidcError extends Error {
  reason: 'abgelaufen' | 'nicht_erlaubt' | 'fehler';
  constructor(reason: OidcError['reason'], message: string) {
    super(message);
    this.reason = reason;
  }
}
type Json = Record<string, unknown>;
type Provider = { issuer: string; authorize: string; token: string; post: boolean };

const TIMEOUT = 10_000;
const LEEWAY = 60; // seconds that two clocks may differ
export const SIGN_IN_MS = 10 * 60_000;
const text = (v: unknown) => (typeof v === 'string' ? v : '');
const lower = (s: string) => s.trim().toLowerCase();
/** Plain http only on this computer: the token is trusted because it comes from the provider itself over TLS. */
const safe = (address: string) => {
  const u = new URL(address);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)))
    throw new Error(`${u.origin} has to use https`);
  return address;
};

export class Oidc {
  readonly label: string;
  private cfg: OidcConfig;
  private provider: Promise<Provider> | null = null;
  constructor(cfg: OidcConfig) {
    if (!cfg.clientId) throw new Error('OIDC_CLIENT_ID is missing');
    if (!cfg.allowed.length) throw new Error('OIDC_ALLOWED is missing: accounts that may sign in, or * for all');
    if (cfg.operator === '*') throw new Error('OIDC_OPERATOR must name one account');
    if (!/^https?:/.test(cfg.redirect)) throw new Error('PUBLIC_URL is missing');
    safe(cfg.issuer);
    safe(cfg.redirect);
    this.cfg = cfg;
    this.label = cfg.label;
  }

  /** Asked once; after a failure again at the next try. */
  private discover(): Promise<Provider> {
    return (this.provider ??= this.look().catch((e) => {
      this.provider = null;
      throw e;
    }));
  }
  private async look(): Promise<Provider> {
    const res = await fetch(this.cfg.issuer.replace(/\/$/, '') + '/.well-known/openid-configuration', {
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) throw new Error(`the provider answers ${res.status}`);
    const d = (await res.json()) as Json;
    if (text(d.issuer).replace(/\/$/, '') !== this.cfg.issuer.replace(/\/$/, '')) throw new Error('the provider names another issuer');
    const ways = d.token_endpoint_auth_methods_supported;
    return {
      issuer: text(d.issuer),
      authorize: safe(text(d.authorization_endpoint)),
      token: safe(text(d.token_endpoint)),
      post: Array.isArray(ways) && !ways.includes('client_secret_basic'),
    };
  }

  /** Where to send the browser, and what it has to bring back in a cookie. */
  async begin(): Promise<{ url: string; memo: string }> {
    const provider = await this.discover().catch((e) => {
      throw new OidcError('fehler', `sign-in: ${e.cause?.code ?? e.message}`);
    });
    const [state, nonce, verifier] = [0, 0, 0].map(() => randomBytes(32).toString('base64url')) as [string, string, string];
    const url = new URL(provider.authorize);
    for (const [k, v] of Object.entries({
      response_type: 'code',
      client_id: this.cfg.clientId,
      redirect_uri: this.cfg.redirect,
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }))
      url.searchParams.set(k, v);
    return { url: url.href, memo: [state, nonce, verifier].join('.') };
  }

  async finish(params: URLSearchParams, memo: string): Promise<Person> {
    const [state, nonce, verifier] = memo.split('.');
    if (!state || !nonce || !verifier || !same(params.get('state') ?? '', state))
      throw new OidcError('abgelaufen', 'sign-in: unknown state');
    if (params.get('error')) {
      const word = params
        .get('error')!
        .slice(0, 60)
        .replace(/[^\w-]/g, '');
      throw new OidcError(word === 'access_denied' ? 'nicht_erlaubt' : 'fehler', `sign-in: the provider says ${word}`);
    }
    let claims: Json;
    let provider: Provider;
    try {
      provider = await this.discover();
      claims = await this.redeem(provider, params.get('code') ?? '', verifier);
    } catch (e) {
      throw new OidcError('fehler', `sign-in: ${e instanceof Error ? ((e.cause as { code?: string })?.code ?? e.message) : e}`);
    }
    const now = Date.now() / 1000;
    const audience = [claims.aud].flat();
    const wrong =
      (claims.iss !== provider.issuer && 'issuer') ||
      (!audience.includes(this.cfg.clientId) && 'audience') ||
      ((audience.length > 1 || claims.azp !== undefined) && claims.azp !== this.cfg.clientId && 'authorized party') ||
      (!(Number(claims.exp) > now - LEEWAY) && 'time') ||
      (!same(text(claims.nonce), nonce) && 'nonce') ||
      (!text(claims.sub) && 'account');
    if (wrong) throw new OidcError('fehler', `sign-in: the token has a wrong ${wrong}`);
    // each kind for itself: whoever may choose a user name must not pass with the address or sub of somebody else
    const name = lower(text(claims.preferred_username));
    const email = claims.email_verified === true ? lower(text(claims.email)) : '';
    const fits = (a: string) =>
      a === '*' ? true : a.startsWith('sub:') ? a === 'sub:' + claims.sub : a.includes('@') ? lower(a) === email : lower(a) === name;
    if (!this.cfg.allowed.some(fits)) throw new OidcError('nicht_erlaubt', 'sign-in: this account is not in OIDC_ALLOWED');
    return { id: `${provider.issuer}#${text(claims.sub)}`, operator: !!this.cfg.operator && fits(this.cfg.operator) };
  }

  /**
   * The claims of the ID token. It comes straight from the provider over TLS, so its signature need not be checked
   * (OpenID Connect Core 3.1.3.7, number 6).
   */
  private async redeem(provider: Provider, code: string, verifier: string): Promise<Json> {
    if (!code) throw new Error('no code');
    const { clientId, clientSecret, redirect } = this.cfg;
    const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier });
    const headers: Record<string, string> = { accept: 'application/json' };
    if (clientSecret && !provider.post)
      headers.authorization = 'Basic ' + Buffer.from([clientId, clientSecret].map(encodeURIComponent).join(':')).toString('base64');
    else {
      body.set('client_id', clientId);
      if (clientSecret) body.set('client_secret', clientSecret);
    }
    const res = await fetch(provider.token, { method: 'POST', headers, body, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) throw new Error(`the provider refuses the code (${res.status})`);
    try {
      const token = text(((await res.json()) as Json).id_token);
      const claims = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString('utf8'));
      if (claims && typeof claims === 'object') return claims;
    } catch {
      // the message of the parser would carry parts of the token into the log
    }
    throw new Error('no readable ID token');
  }
}
