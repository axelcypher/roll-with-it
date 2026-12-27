/** Everything over HTTP: pages, the game master, the players, the helpers and the MCP endpoint. */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { sceneOf, weaponOf } from '../shared/rules.ts';
import type { PhoneRoll } from '../shared/types.ts';
import { type LeadView, MAX_SAY, type Pace, type PlayerView } from '../shared/views.ts';
import { Auth, Limiter, addressKeys, code, same, sha } from './auth.ts';
import { Broker } from './broker.ts';
import type { Db, TokenRow } from './db.ts';
import { Ears, MAX_SECONDS, SAMPLE_RATE } from './ears.ts';
import { Events, type post } from './events.ts';
import { ACTION_SCHEMA, GUIDE, IDEA_SCHEMA } from './guide.ts';
import { Mcp } from './mcp.ts';
import { Oidc, type OidcConfig, OidcError, SIGN_IN_MS } from './oidc.ts';
import { Paid, type PaidConfig } from './paid.ts';
import { readOp } from './ops.ts';
import { PACES, Practice } from './practice.ts';
import { Table } from './table.ts';

export interface Config {
  dist: string;
  version: string;
  apiKey: string; // MCP endpoint; empty = switched off
  setupCode: string;
  publicUrl: string; // for the link and the QR code; empty = the address of the page
  trustProxy: boolean;
  modelDir: string; // empty = no speech recognition
  threads: number;
  eventHelper: string; // how the helper behind the event is called at the table
  clientHeader: string;
  paid?: PaidConfig; // missing = no paid API
  oidc?: OidcConfig; // missing = sign-in with the code only
  send?: typeof post;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};
const HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'permissions-policy': 'microphone=(self), camera=(), geolocation=()',
  'content-security-policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};
const COOKIE_DAYS = 120;
const MAX_STEPS = 40; // of one player in 10 seconds
const MAX_STREAMS = 10; // of one signed-in device
const HELPER = new URL('../../helper/helfer.mjs', import.meta.url);

class Refused extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
type Ctx = { req: IncomingMessage; res: ServerResponse; url: URL; ip: string };

export function createApp(db: Db, cfg: Config) {
  const table = new Table(db);
  const auth = new Auth(db, cfg.setupCode);
  const broker = new Broker(table, db);
  const events = new Events(db, cfg.eventHelper, cfg.send);
  broker.pushWays.push(events);
  let paid: Paid | null = null;
  try {
    if (cfg.paid)
      paid = new Paid(
        db,
        cfg.paid,
        (name, id, raw) => broker.answer(name, id, raw),
        () => table.touch(),
      );
  } catch (e) {
    console.error('The paid helper stays off:', e instanceof Error ? e.message : e); // the table works without it
  }
  if (paid?.state) broker.pushWays.push(paid);
  const practice = new Practice(table, db, (hero) => playerViewOf(hero));
  broker.freeOnly = () => practice.active; // a rehearsal never costs money
  let oidc: Oidc | null = null;
  try {
    if (cfg.oidc) oidc = new Oidc(cfg.oidc);
  } catch (e) {
    console.error('The sign-in with an account stays off:', e instanceof Error ? e.message : e); // the code still works
  }
  auth.accountRules(oidc && cfg.oidc ? sha([cfg.oidc.issuer, cfg.oidc.clientId, ...cfg.oidc.allowed].join('\n')) : '');
  const mcp = new Mcp(table, broker, events, cfg.version, () =>
    auth.isSetUp || auth.owner ? { url: cfg.publicUrl, code: auth.startPairing('program') } : null,
  );
  const ears = new Ears(cfg.modelDir, cfg.threads, () => table.touch());
  // counted apart: a player who mistypes the join code must not lock out the game master in the same network
  const wrong = { lead: new Limiter(), setup: new Limiter(), join: new Limiter(8, 600), pair: new Limiter(), oidc: new Limiter(40) };
  const pace = new Map<string, { from: number; count: number }>();
  const streams = new Map<ServerResponse, { role: 'lead' | 'player'; hash: string; send: () => void; end: () => void }>();

  // --- small helpers ---
  const json = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string | string[]> = {}) => {
    res.writeHead(status, { ...HEADERS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
    res.end(JSON.stringify(body));
  };
  const body = async (req: IncomingMessage, max: number): Promise<Buffer> => {
    const parts: Buffer[] = [];
    let size = 0;
    for await (const chunk of req as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size > max) throw new Refused(413, 'Zu groß');
      parts.push(chunk);
    }
    return Buffer.concat(parts);
  };
  const readJson = async (req: IncomingMessage, max = 64 * 1024): Promise<Record<string, unknown>> => {
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new Refused(415, 'JSON erwartet');
    try {
      const v = JSON.parse((await body(req, max)).toString('utf8'));
      if (v && typeof v === 'object' && !Array.isArray(v)) return v;
    } catch (e) {
      if (e instanceof Refused) throw e;
    }
    throw new Refused(400, 'Das ist kein gültiges JSON');
  };
  const cookies = (req: IncomingMessage) =>
    Object.fromEntries((req.headers.cookie ?? '').split(/; */).map((c) => c.split('=') as [string, string]));
  const https = cfg.publicUrl.startsWith('https:');
  /** The way over an account always ends at PUBLIC_URL, so there `tls` is known. */
  const setCookie = (ctx: Ctx, name: string, value: string, days = COOKIE_DAYS, tls = false) => {
    const secure = tls || (cfg.trustProxy && ctx.req.headers['x-forwarded-proto'] === 'https') ? '; Secure' : '';
    return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.round(days * 86_400)}${secure}`;
  };
  const need = (ctx: Ctx, role: TokenRow['role']): TokenRow => {
    const token = role === 'helper' ? ctx.req.headers.authorization?.replace(/^Bearer /, '') : cookies(ctx.req)['rwi_' + role];
    const row = auth.who(token);
    if (row?.role !== role) throw new Refused(401, role === 'lead' ? 'Bitte mit dem Leitungscode anmelden.' : 'Bitte neu anmelden.');
    return row;
  };
  const guess = async (ctx: Ctx, what: keyof typeof wrong, right: () => boolean | Promise<boolean>, message: string) => {
    // a device that signed in before counts for itself, so nobody else at home can use up its tries
    const known = what === 'lead' ? auth.who(cookies(ctx.req).rwi_known) : null;
    const address: [string, string] = known?.role === 'known' ? [known.hash, known.hash] : addressKeys(ctx.ip);
    if (wrong[what].blocked(address)) throw new Refused(429, 'Zu viele Fehlversuche. Bitte fünf Minuten warten.');
    // counted before the answer is known, so that many tries at the same moment do not slip through
    const undo = wrong[what].fail(address);
    if (await right()) return undo();
    throw new Refused(403, message);
  };
  /** Accounts that wait for the code: only who knows it may give a table that is in use to an account. */
  const claims = new Map<string, { id: string; until: number }>();
  const MEMO = https ? '__Host-rwi_oidc' : 'rwi_oidc'; // with the prefix no neighbour below the same domain can set it
  const signIn = (c: Ctx, name = '') => {
    const known = auth.who(cookies(c.req).rwi_known)?.role === 'known';
    const cookie = [setCookie(c, 'rwi_lead', auth.issue('lead', name), COOKIE_DAYS, !!name && https)];
    const claim = claims.get(cookies(c.req).rwi_claim ?? '');
    if (!name && claim && claim.until > Date.now()) auth.claim(claim.id);
    if (!known) cookie.push(setCookie(c, 'rwi_known', auth.issue('known')));
    return cookie;
  };
  const go = (res: ServerResponse, to: string, cookie: string[]) =>
    res.writeHead(303, { ...HEADERS, location: to, 'cache-control': 'no-store', 'set-cookie': cookie }).end();
  /** No phone needs more than a few steps per second. */
  const slowDown = (hash: string) => {
    const now = Date.now();
    const p = pace.get(hash);
    if (!p || now - p.from > 10_000) {
      if (pace.size > 500) pace.clear();
      pace.set(hash, { from: now, count: 1 });
    } else if (++p.count > MAX_STEPS) throw new Refused(429, 'Das war zu schnell hintereinander. Kurz warten.');
  };

  // --- what each side may see ---
  const leadView = (): LeadView => ({
    rev: table.rev,
    adventureRev: table.adventureRev,
    state: table.state,
    steps: table.lastSteps(),
    helpers: broker.helpers(),
    times: db.times(),
    players: [
      ...new Set(
        [...streams.values()]
          .filter((s) => s.role === 'player')
          .map((s) => auth.nameOf(s.hash))
          .filter(Boolean),
      ),
      ...practice.heroes,
    ],
    join: { code: auth.joinCode, url: cfg.publicUrl },
    ears: ears.state,
    paid: paid?.state ?? null,
    version: cfg.version,
    practice: practice.active,
  });
  const playerView = (hash: string): PlayerView =>
    playerViewOf(practice.heroes.includes(auth.nameOf(hash)) ? '' : auth.nameOf(hash), [
      ...practice.heroes,
      ...[...streams.values()].filter((x) => x.role === 'player' && x.hash !== hash).map((x) => auth.nameOf(x.hash)),
    ]);
  const playerViewOf = (name: string, taken: string[] = []): PlayerView => {
    const { adventure: adv, state: s } = table;
    const hero = adv.heroes.find((h) => h.name === name);
    const a = s.action;
    const asked = hero && a && !a.foeTurn && !a.sure && a.die == null && a.who === hero.name && sceneOf(adv, s);
    return {
      rev: table.rev,
      art: adv.playerArt ?? 'village',
      heroes: adv.heroes.map((h) => ({ name: h.name, sub: h.sub, portrait: h.portrait, taken: taken.includes(h.name) })),
      me: hero
        ? {
            hero,
            hp: s.hp[hero.name] ?? hero.hp,
            uses: Object.fromEntries(hero.talents.map((t) => [t.name, s.uses[hero.name + '|' + t.name] ?? 0])),
            ask: asked ? { id: a.id, skill: a.skill, mode: a.mode, weapon: weaponOf(hero, a)?.name ?? null } : null,
          }
        : null,
    };
  };
  const stream = (ctx: Ctx, role: 'lead' | 'player', hash: string, view: () => unknown, over = () => {}) => {
    const { res } = ctx;
    res.writeHead(200, { ...HEADERS, 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
    let last = '';
    let open = true;
    const write = (text: string) => {
      if (open && !res.destroyed && !res.writableEnded) res.write(text);
    };
    const end = () => {
      if (!open) return;
      open = false;
      clearInterval(beat);
      streams.delete(res);
      over();
      if (role === 'player') table.touch();
    };
    const send = () => {
      if (!open) return;
      if (!db.token(hash)) {
        write('event: bye\ndata: {}\n\n');
        end();
        res.end();
        setTimeout(() => res.destroy(), 1000).unref(); // a page that does not hang up by itself
        return;
      }
      const text = JSON.stringify(view());
      if (text === last) return;
      if (res.writableLength > 4_000_000) return res.destroy(); // reads nothing any more, and may come back
      last = text;
      write(`data: ${text}\n\n`);
    };
    // an event, not a comment, so that the page notices when it stops
    const beat = setInterval(() => write('event: beat\ndata: {}\n\n'), 15_000);
    res.on('error', end);
    res.on('close', end);
    const own = [...streams].filter(([, x]) => x.hash === hash);
    for (const [old] of own.slice(0, Math.max(0, own.length - MAX_STREAMS + 1))) old.destroy();
    streams.set(res, { role, hash, send, end });
    send();
    if (role === 'player') table.touch();
  };
  table.watch(() => {
    for (const s of [...streams.values()]) s.send();
  });

  // --- routes ---
  type Handler = (ctx: Ctx) => Promise<unknown> | unknown;
  const routes: Record<string, Handler> = {
    'GET /health': (c) => json(c.res, 200, { status: 'ok', version: cfg.version }),
    'GET /helfer.mjs': async (c) => {
      c.res.writeHead(200, { ...HEADERS, 'content-type': TYPES['.mjs']!, 'cache-control': 'no-cache' });
      c.res.end(await readFile(HELPER));
    },

    // game master
    'GET /api/lead/status': (c) => {
      const row = auth.who(cookies(c.req).rwi_lead);
      json(c.res, 200, {
        setUp: auth.isSetUp,
        in: row?.role === 'lead',
        account: oidc && { label: oidc.label, url: cfg.publicUrl + '/api/lead/oidc' },
      });
    },
    'POST /api/lead/setup': async (c) => {
      const b = await readJson(c.req);
      await guess(c, 'setup', () => auth.isSetup(b.setup), 'Der Einrichtungscode stimmt nicht.');
      const secret = String(b.code ?? '');
      if (secret.length < 6 || secret.length > 100) throw new Refused(400, 'Der Leitungscode braucht mindestens 6 Zeichen.');
      await auth.setLead(secret);
      json(c.res, 200, {}, { 'set-cookie': signIn(c) });
      table.touch();
    },
    'POST /api/lead/login': async (c) => {
      const b = await readJson(c.req);
      await guess(c, 'lead', () => auth.isLead(String(b.code ?? '').slice(0, 100)), 'Der Leitungscode stimmt nicht.');
      json(c.res, 200, {}, { 'set-cookie': signIn(c) });
    },
    'GET /api/lead/oidc': async (c) => {
      if (!oidc) throw new Refused(404, 'Nicht gefunden');
      if (wrong.oidc.blocked(addressKeys(c.ip))) throw new Refused(429, 'Zu viele Versuche. Bitte fünf Minuten warten.');
      wrong.oidc.fail(addressKeys(c.ip));
      try {
        const { url, memo } = await oidc.begin();
        go(c.res, url, [setCookie(c, MEMO, memo, SIGN_IN_MS / 86_400_000, https)]);
      } catch (e) {
        console.error(e instanceof Error ? e.message : e);
        go(c.res, '/leitung?anmeldung=fehler', []);
      }
    },
    'GET /api/lead/oidc/callback': async (c) => {
      if (!oidc) throw new Refused(404, 'Nicht gefunden');
      const used = setCookie(c, MEMO, '', 0, https);
      try {
        if (wrong.oidc.blocked(addressKeys(c.ip))) throw new OidcError('fehler', 'sign-in: too many tries');
        const undo = wrong.oidc.fail(addressKeys(c.ip));
        const { id } = await oidc.finish(c.url.searchParams, cookies(c.req)[MEMO] ?? '');
        undo();
        if (auth.isSetUp && !auth.owner && auth.who(cookies(c.req).rwi_lead)?.role !== 'lead') {
          for (const [k, v] of claims) if (v.until < Date.now() || claims.size > 100) claims.delete(k);
          const key = code(24);
          claims.set(key, { id, until: Date.now() + SIGN_IN_MS });
          return go(c.res, '/leitung?anmeldung=erst_code', [used, setCookie(c, 'rwi_claim', key, SIGN_IN_MS / 86_400_000, https)]);
        }
        // the table belongs to the first account; a list that is too wide must not open its secrets to others
        if (!auth.claim(id)) throw new OidcError('nicht_erlaubt', 'sign-in: the table belongs to another account');
        go(c.res, '/leitung', [used, ...signIn(c, id)]);
      } catch (e) {
        console.error(e instanceof Error ? e.message : e);
        go(c.res, '/leitung?anmeldung=' + (e instanceof OidcError ? e.reason : 'fehler'), [used]);
      }
    },
    'POST /api/lead/logout': async (c) => {
      const row = need(c, 'lead');
      await readJson(c.req);
      db.dropToken(row.hash);
      json(c.res, 200, {}, { 'set-cookie': setCookie(c, 'rwi_lead', '', 0) });
    },
    'GET /api/lead/live': (c) => stream(c, 'lead', need(c, 'lead').hash, leadView),
    'GET /api/lead/adventure': (c) => {
      need(c, 'lead');
      json(c.res, 200, { rev: table.adventureRev, adventure: table.adventure });
    },
    'POST /api/lead/adventure': async (c) => {
      need(c, 'lead');
      const error = table.load(await readJson(c.req, 1024 * 1024));
      if (error) throw new Refused(400, error);
      json(c.res, 200, { rev: table.adventureRev });
    },
    'POST /api/lead/op': async (c) => {
      need(c, 'lead');
      const b = await readJson(c.req);
      const op = readOp(b.op);
      if (!op || typeof b.key !== 'string' || !/^[\w-]{6,64}$/.test(b.key)) throw new Refused(400, 'Unbekannter Schritt');
      if (b.for !== undefined && b.for !== table.adventureRev) throw new Refused(400, 'Inzwischen ist ein anderes Abenteuer geladen.');
      if ('at' in op) op.at = Date.now(); // rolls from the phones are timed by this clock too
      json(c.res, 200, { rev: table.apply(op, b.key) });
      practice.leadDid();
    },
    // a rehearsal with models as players
    'GET /api/room/live': (c) => {
      const { hash } = need(c, 'lead');
      stream(c, 'lead', hash, () => practice.view(ears.state, cfg.version), practice.watch());
    },
    'GET /api/room/status': (c) => json(c.res, 200, { in: auth.who(cookies(c.req).rwi_lead)?.role === 'lead' }),
    'POST /api/room/start': async (c) => {
      need(c, 'lead');
      const b = await readJson(c.req);
      if (typeof b.own !== 'boolean' || !PACES.includes(b.pace as Pace)) throw new Refused(400, 'Unbekannter Schritt');
      const phones = [...streams.values()].filter((x) => x.role === 'player').map((x) => auth.nameOf(x.hash));
      const error = practice.start(b.own, b.pace as Pace, phones);
      if (error) throw new Refused(409, error);
      json(c.res, 200, {});
    },
    'POST /api/room/end': async (c) => {
      need(c, 'lead');
      await readJson(c.req);
      const error = practice.end();
      if (error) throw new Refused(409, error);
      json(c.res, 200, {});
    },
    'POST /api/room/set': async (c) => {
      need(c, 'lead');
      const b = await readJson(c.req);
      if (PACES.includes(b.pace as Pace)) practice.setPace(b.pace as Pace);
      if (typeof b.paused === 'boolean') practice.pause(b.paused);
      json(c.res, 200, {});
    },
    'POST /api/room/say': async (c) => {
      need(c, 'lead');
      const { text } = await readJson(c.req);
      if (typeof text !== 'string' || !text.trim() || text.length > MAX_SAY) throw new Refused(400, 'Der Text ist leer oder zu lang.');
      if (!practice.active) throw new Refused(409, 'Gerade läuft keine Übung.');
      practice.say(text.trim());
      json(c.res, 200, {});
    },
    'POST /api/lead/join-code': async (c) => {
      need(c, 'lead');
      await readJson(c.req);
      auth.newJoinCode();
      table.touch();
      json(c.res, 200, {});
    },
    'POST /api/lead/paid': async (c) => {
      need(c, 'lead');
      const { name } = await readJson(c.req);
      if (!paid || (name !== null && typeof name !== 'string') || !paid.choose(name)) throw new Refused(400, 'Unbekannter Schritt');
      json(c.res, 200, {});
    },
    'POST /api/lead/pairing': async (c) => {
      need(c, 'lead');
      await readJson(c.req);
      json(c.res, 200, { code: auth.startPairing() });
    },
    'POST /api/lead/hear-soon': async (c) => {
      need(c, 'lead');
      await readJson(c.req);
      ears.warm().catch(() => {});
      json(c.res, 202, {});
    },
    'POST /api/lead/hear': async (c) => {
      need(c, 'lead');
      if (c.req.headers['content-type'] !== 'application/octet-stream') throw new Refused(415, 'Ton erwartet');
      const pcm = await body(c.req, (MAX_SECONDS + 2) * SAMPLE_RATE * 2);
      if (pcm.length < SAMPLE_RATE / 2) return json(c.res, 200, { text: '' });
      const from = Date.now();
      try {
        const text = await ears.hear(pcm);
        json(c.res, 200, { text, ms: Date.now() - from });
      } catch (e) {
        throw new Refused(503, e instanceof Error ? e.message : 'Die Spracherkennung ist ausgefallen.');
      }
    },

    // players
    'POST /api/play/join': async (c) => {
      const b = await readJson(c.req);
      await guess(c, 'join', () => auth.isJoin(b.code), 'Diesen Beitrittscode gibt es nicht.');
      json(c.res, 200, {}, { 'set-cookie': setCookie(c, 'rwi_player', auth.issue('player')) });
    },
    'GET /api/play/live': (c) => {
      const row = need(c, 'player');
      stream(c, 'player', row.hash, () => playerView(row.hash));
    },
    'GET /api/play/status': (c) => json(c.res, 200, { in: auth.who(cookies(c.req).rwi_player)?.role === 'player' }),
    'POST /api/play/hero': async (c) => {
      const row = need(c, 'player');
      const b = await readJson(c.req);
      slowDown(row.hash);
      const name = b.name === null ? '' : String(b.name);
      if (name && !table.adventure.heroes.some((h) => h.name === name)) throw new Refused(400, 'Diese Figur gibt es nicht.');
      if (practice.heroes.includes(name)) throw new Refused(409, 'Diese Figur spielt gerade eine KI.');
      db.nameToken(row.hash, name);
      table.touch();
      json(c.res, 200, {});
    },
    'POST /api/play/do': async (c) => {
      const row = need(c, 'player');
      const hero = table.adventure.heroes.find((h) => h.name === row.name);
      if (!hero || practice.heroes.includes(hero.name)) throw new Refused(409, 'Wähl zuerst eine Figur.');
      slowDown(row.hash);
      const b = await readJson(c.req);
      if (typeof b.key !== 'string' || !/^[\w-]{6,64}$/.test(b.key)) throw new Refused(400, 'Unbekannter Schritt');
      const key = row.hash.slice(0, 12) + '.' + b.key;
      const num = (v: unknown, min: number, max: number) =>
        Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : null;
      if (b.type === 'hp') {
        const by = num(b.by, -1, 1);
        if (by) table.apply({ type: 'hp', who: hero.name, by }, key);
      } else if (b.type === 'use') {
        const used = num(b.used, 0, 12);
        if (used != null) table.apply({ type: 'use', who: hero.name, talent: String(b.talent), used }, key);
      } else if (b.type === 'roll') {
        const n = num(b.n, 1, 20);
        if (n == null) throw new Refused(400, 'Unbekannter Wurf');
        const both =
          Array.isArray(b.both) && b.both.length === 2 && b.both.every((x) => num(x, 1, 20) != null)
            ? (b.both as [number, number])
            : undefined;
        const roll: PhoneRoll = {
          id: randomUUID(),
          who: hero.name,
          label: String(b.label ?? '').slice(0, 60),
          n,
          both,
          damage: num(b.damage, 0, 200) ?? undefined,
          at: Date.now(),
        };
        table.apply({ type: 'phone', roll }, key);
      } else throw new Refused(400, 'Unbekannter Schritt');
      json(c.res, 200, {});
    },

    // helpers on a computer of the game master
    'POST /api/helper/pair': async (c) => {
      const b = await readJson(c.req);
      await guess(c, 'pair', () => auth.pair(b.code), 'Der Kopplungscode stimmt nicht oder ist abgelaufen.');
      json(c.res, 200, { token: auth.issue('helper', String(b.name ?? 'Helfer').slice(0, 30)) });
    },
    'GET /api/helper/guide': (c) => {
      need(c, 'helper');
      json(c.res, 200, { guide: GUIDE, action: ACTION_SCHEMA, idea: IDEA_SCHEMA });
    },
    'POST /api/helper/next': async (c) => {
      need(c, 'helper');
      const b = await readJson(c.req);
      const gone = new AbortController();
      c.res.on('close', () => gone.abort());
      const r = await broker.next(String(b.name ?? 'Helfer').slice(0, 30), 25_000, gone.signal);
      json(c.res, 200, { request: r?.data ?? null });
    },
    'POST /api/helper/answer': async (c) => {
      need(c, 'helper');
      const b = await readJson(c.req, 128 * 1024);
      json(c.res, 200, broker.answer(String(b.name ?? 'Helfer').slice(0, 30), b.anfrage, b));
    },

    'POST /api/helper/play/next': async (c) => {
      const row = need(c, 'helper');
      const { can } = await readJson(c.req);
      const list = (['claude', 'codex'] as const).filter((p) => Array.isArray(can) && can.includes(p));
      const gone = new AbortController();
      c.res.on('close', () => gone.abort());
      json(c.res, 200, { job: await practice.next(row.hash, list, 25_000, gone.signal) });
    },
    'POST /api/helper/play/answer': async (c) => {
      need(c, 'helper');
      const b = await readJson(c.req);
      json(c.res, 200, { taken: practice.answer(b.id, b) });
    },

    'POST /mcp': async (c) => {
      if (!cfg.apiKey || !same(c.req.headers.authorization ?? '', 'Bearer ' + cfg.apiKey)) {
        return json(c.res, 401, { error: 'unauthorized' }, { 'www-authenticate': 'Bearer' });
      }
      const gone = new AbortController();
      c.res.on('close', () => gone.abort());
      let raw: unknown;
      try {
        raw = JSON.parse((await body(c.req, 1024 * 1024)).toString('utf8'));
      } catch (e) {
        if (e instanceof Refused) throw e;
        return json(c.res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } });
      }
      const client = String(c.req.headers[cfg.clientHeader] ?? '').slice(0, 40);
      const name = client === 'chatgpt' ? cfg.eventHelper : client || 'KI';
      const list = Array.isArray(raw) ? raw.slice(0, 20) : [raw];
      const answers = (await Promise.all(list.map((m) => mcp.message(name, m, gone.signal)))).filter((x) => x);
      if (!answers.length) return void c.res.writeHead(202, HEADERS).end();
      json(c.res, 200, Array.isArray(raw) ? answers : answers[0]);
    },
  };

  const file = async (c: Ctx) => {
    const path =
      c.url.pathname === '/'
        ? '/index.html'
        : /^\/(leitung|uebung)\/?$/.test(c.url.pathname)
          ? c.url.pathname.replace(/\/?$/, '.html')
          : c.url.pathname;
    let name: string;
    try {
      name = decodeURIComponent(path);
    } catch {
      throw new Refused(400, 'Unbekannte Adresse');
    }
    const full = normalize(join(cfg.dist, name));
    const type = TYPES[extname(full)];
    if (!full.startsWith(cfg.dist + sep) || !type || !existsSync(full)) throw new Refused(404, 'Nicht gefunden');
    const content = await readFile(full);
    const cache = path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
    c.res.writeHead(200, { ...HEADERS, 'content-type': type, 'cache-control': cache });
    c.res.end(c.req.method === 'HEAD' ? undefined : content);
  };

  const server = createServer(async (req, res) => {
    try {
      if (!URL.canParse(req.url ?? '/', 'http://localhost')) throw new Refused(400, 'Unbekannte Adresse');
      const url = new URL(req.url ?? '/', 'http://localhost');
      const forwarded = cfg.trustProxy
        ? String(req.headers['x-forwarded-for'] ?? '')
            .split(',')
            .pop()!
            .trim()
        : '';
      const ctx: Ctx = { req, res, url, ip: forwarded || req.socket.remoteAddress || '?' };
      const method = req.method ?? 'GET';
      const route = routes[`${method} ${url.pathname}`];
      if (route) {
        // another website must not be able to act with the cookie of this one
        const site = req.headers['sec-fetch-site'];
        if (method === 'POST' && url.pathname.startsWith('/api/') && (site === 'cross-site' || site === 'same-site'))
          throw new Refused(403, 'Von dieser Seite aus nicht erlaubt');
        await route(ctx);
      } else if (method === 'GET' || method === 'HEAD') await file(ctx);
      else res.writeHead(405, { ...HEADERS, allow: 'GET, POST' }).end();
    } catch (e) {
      const status = e instanceof Refused ? e.status : 500;
      if (status === 500) console.error(req.method, req.url?.split('?')[0], e);
      if (!res.headersSent) json(res, status, { error: e instanceof Refused ? e.message : 'Da ist etwas schiefgegangen.' });
      else res.end();
    }
  });
  server.keepAliveTimeout = 65_000;

  return {
    server,
    table,
    auth,
    broker,
    practice,
    ears,
    close() {
      broker.stop();
      practice.stop();
      ears.stop();
      for (const [res, x] of [...streams]) {
        x.end();
        res.end();
      }
      server.close();
      server.closeAllConnections();
    },
  };
}
