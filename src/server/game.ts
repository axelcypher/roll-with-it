/** One game: its table, its codes, everybody who sits at it, and the routes that belong to it. Shares no data with another one. */
import { randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import { checkAdventure } from '../shared/adventure.ts';
import { sceneOf, weaponOf } from '../shared/rules.ts';
import type { PhoneRoll } from '../shared/types.ts';
import { type LeadView, MAX_SAY, type Pace, type PlayerView, type RoomView } from '../shared/views.ts';
import type { Config } from './app.ts';
import { Auth, same } from './auth.ts';
import { Broker } from './broker.ts';
import type { Db, TokenRow } from './db.ts';
import { splitAt } from './doors.ts';
import { type Ears, MAX_SECONDS, SAMPLE_RATE } from './ears.ts';
import { Events } from './events.ts';
import { ACTION_SCHEMA, GUIDE, IDEA_SCHEMA } from './guide.ts';
import { Mcp } from './mcp.ts';
import { readOp } from './ops.ts';
import { Paid } from './paid.ts';
import { PACES, Practice } from './practice.ts';
import type { BowlBoard } from './bowl.ts';
import { MAX_ADVENTURE } from './quest-pics.ts';
import type { QuestBoard } from './quest.ts';
import { Table } from './table.ts';
import { type Ctx, HEADERS, type Handler, Refused, body, cookies, json, readJson } from './web.ts';

const MAX_STEPS = 40; // of one player in 10 seconds
const MAX_STREAMS = 10; // of one signed-in device

export type Game = ReturnType<typeof createGame>;

/** What the games of the operator share: helpers, the MCP endpoint with its event, and the paid APIs with their limit. */
export interface House {
  db?: Db; // of the first game; missing = this is the first one
  auth?: Auth;
  /** The MCP endpoint of the game where the helpers are. */
  mcp(): Mcp;
  /** Null: the helpers are in this game. Otherwise the title of the one where they are. */
  helpElsewhere(): string | null;
  /** The HeroQuest board, which has nothing to do with any game. */
  quest?: QuestBoard;
  bowl?: BowlBoard;
}

/** `id` is empty for the first game, the one that every installation has. */
export function createGame(db: Db, cfg: Config, ears: Ears, id = '', accounts = false, house?: House) {
  const table = new Table(db, id);
  const auth = new Auth(db, cfg.setupCode, id);
  const broker = new Broker(table, db);
  const homeDb = house?.db ?? db;
  const homeAuth = house?.auth ?? auth;
  const elsewhere = () => house?.helpElsewhere() ?? null;
  const events = new Events(homeDb, cfg.eventHelper, cfg.send);
  // the answer comes over the MCP endpoint, which leads to one game only
  broker.pushWays.push({
    name: events.name,
    ready: () => elsewhere() === null && events.ready(),
    push: (r) => events.push(r),
  });
  let paid: Paid | null = null;
  try {
    if (cfg.paid)
      paid = new Paid(
        homeDb, // one choice and one limit for all of them
        cfg.paid,
        (name, id, raw) => broker.answer(name, id, raw),
        () => table.touch(),
      );
  } catch (e) {
    console.error('The paid helper stays off:', e instanceof Error ? e.message : e); // the table works without it
  }
  if (paid?.state) broker.pushWays.push(paid);
  const practice = new Practice(table, db, (hero) => playerViewOf(hero));
  broker.talk = () => practice.talk();
  broker.refresh();
  broker.freeOnly = () => practice.active; // a rehearsal never costs money
  const mcp = new Mcp(
    table,
    broker,
    events,
    cfg.version,
    () => (homeAuth.isSetUp || homeAuth.owner ? { url: cfg.publicUrl, code: homeAuth.startPairing('program', true) } : null),
    house?.quest,
  );
  const pace = new Map<string, { from: number; count: number }>();
  const streams = new Map<ServerResponse, { role: 'lead' | 'player'; hash: string; send: () => void; end: () => void }>();

  const need = (ctx: Ctx, role: TokenRow['role']): TokenRow => {
    const token = role === 'helper' ? ctx.req.headers.authorization?.replace(/^Bearer /, '') : cookies(ctx.req)['rwi_' + role];
    const row = auth.who(token) ?? (role === 'helper' ? homeAuth.who(token) : null);
    if (row?.role !== role) throw new Refused(401, role === 'lead' ? 'Bitte mit dem Leitungscode anmelden.' : 'Bitte neu anmelden.');
    return row;
  };
  /** The helpers went to another game while this question was on its way: it asks again at once. */
  const missed = (ctx: Ctx) =>
    elsewhere() !== null &&
    ctx.req.headers['x-rwi-helper'] !== undefined &&
    homeAuth.roams(ctx.req.headers.authorization?.replace(/^Bearer /, ''));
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
  /** Only the first game has a code. Whoever came in with it must not lock out the account that the game belongs to. */
  const newCode = (row: TokenRow): LeadView['newCode'] =>
    id ? 'no' : auth.owner ? (row.name === auth.owner ? 'yes' : 'no') : row.name ? 'no' : 'old';
  /** Somebody who only knows the code of the first game hears nothing about the others. */
  const elsewhereFor = (row: TokenRow) => (row.name ? elsewhere() : elsewhere() && '');
  /** The account of the installation, once there is one: not everybody who knows the code spends its money. */
  const isHome = (row: TokenRow) => !!row.name && (!!house?.auth || row.name === auth.owner);
  const mayPay = (row: TokenRow) => !accounts || !homeAuth.owner || isHome(row);
  const leadView = (row: TokenRow): LeadView => ({
    rev: table.rev,
    adventureRev: table.adventureRev,
    state: table.state,
    steps: table.lastSteps(),
    helpers: broker.helpers(),
    helpElsewhere: elsewhereFor(row),
    newCode: newCode(row),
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
    paid: mayPay(row) ? (paid?.state ?? null) : null,
    version: cfg.version,
    game: id,
    accounts,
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
      evening: table.evening,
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

  /** The body, from somebody who is still signed in when it has arrived. */
  const fresh = async (c: Ctx, max?: number) => {
    const b = await readJson(c.req, max);
    const path = c.url.pathname;
    need(c, path.startsWith('/api/helper/') ? 'helper' : path.startsWith('/api/play/') ? 'player' : 'lead');
    return b;
  };
  // --- routes ---
  const routes: Record<string, Handler> = {
    'GET /api/lead/live': (c) => {
      const row = need(c, 'lead');
      stream(c, 'lead', row.hash, () => leadView(row));
    },
    'GET /api/lead/adventure': (c) => {
      need(c, 'lead');
      json(c.res, 200, { rev: table.adventureRev, adventure: table.adventure });
    },
    'POST /api/lead/adventure': async (c) => {
      need(c, 'lead');
      const raw = await fresh(c, 1024 * 1024);
      // the page has said that the rehearsal ends; a file that cannot be loaded does not end it
      const ends = c.url.searchParams.get('uebung') === 'ende' && practice.active && !('error' in checkAdventure(raw));
      const error = (ends && practice.end()) || table.load(raw);
      if (error) throw new Refused(400, error);
      json(c.res, 200, { rev: table.adventureRev });
    },
    'POST /api/lead/op': async (c) => {
      need(c, 'lead');
      const b = await fresh(c);
      const op = readOp(b.op);
      if (!op || typeof b.key !== 'string' || !/^[\w-]{6,64}$/.test(b.key)) throw new Refused(400, 'Unbekannter Schritt');
      if (b.for !== undefined && b.for !== table.adventureRev) throw new Refused(400, 'Inzwischen ist ein anderes Abenteuer geladen.');
      if ('at' in op) op.at = Date.now(); // rolls from the phones are timed by this clock too
      json(c.res, 200, { rev: table.apply(op, b.key) });
      practice.leadDid();
    },
    // a rehearsal with models as players
    'GET /api/room/live': (c) => {
      const row = need(c, 'lead');
      const view = (): RoomView => ({ ...practice.view(ears.state, cfg.version), game: id, helpElsewhere: elsewhereFor(row) });
      stream(c, 'lead', row.hash, view, practice.watch());
    },
    'GET /api/room/status': (c) => json(c.res, 200, { in: auth.who(cookies(c.req).rwi_lead)?.role === 'lead' }),
    'POST /api/room/start': async (c) => {
      need(c, 'lead');
      const b = await fresh(c);
      if (typeof b.own !== 'boolean' || !PACES.includes(b.pace as Pace)) throw new Refused(400, 'Unbekannter Schritt');
      const phones = [...streams.values()].filter((x) => x.role === 'player').map((x) => auth.nameOf(x.hash));
      const error = practice.start(b.own, b.pace as Pace, phones);
      if (error) throw new Refused(409, error);
      json(c.res, 200, {});
    },
    'POST /api/room/end': async (c) => {
      need(c, 'lead');
      await fresh(c);
      const error = practice.end();
      if (error) throw new Refused(409, error);
      json(c.res, 200, {});
    },
    'POST /api/room/set': async (c) => {
      need(c, 'lead');
      const b = await fresh(c);
      if (PACES.includes(b.pace as Pace)) practice.setPace(b.pace as Pace);
      if (typeof b.paused === 'boolean') practice.pause(b.paused);
      json(c.res, 200, {});
    },
    'POST /api/room/say': async (c) => {
      need(c, 'lead');
      const { text } = await fresh(c);
      if (typeof text !== 'string' || !text.trim() || text.length > MAX_SAY) throw new Refused(400, 'Der Text ist leer oder zu lang.');
      if (!practice.active) throw new Refused(409, 'Gerade läuft keine Übung.');
      practice.say(text.trim());
      json(c.res, 200, {});
    },
    'POST /api/lead/join-code': async (c) => {
      need(c, 'lead');
      await fresh(c);
      auth.newJoinCode(splitAt(homeDb));
      table.touch();
      json(c.res, 200, {});
    },
    'POST /api/lead/paid': async (c) => {
      const row = need(c, 'lead');
      const { name } = await fresh(c);
      if (!mayPay(row)) throw new Refused(403, 'Das entscheidet nur das Konto, dem die App gehört.');
      if (!paid || (name !== null && typeof name !== 'string') || !paid.choose(name)) throw new Refused(400, 'Unbekannter Schritt');
      json(c.res, 200, {});
    },
    'POST /api/lead/pairing': async (c) => {
      const row = need(c, 'lead');
      await fresh(c);
      json(c.res, 200, { code: homeAuth.startPairing('page', isHome(row), id) });
    },
    'POST /api/lead/hear-soon': async (c) => {
      need(c, 'lead');
      await fresh(c);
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
    'GET /api/play/live': (c) => {
      const row = need(c, 'player');
      stream(c, 'player', row.hash, () => playerView(row.hash));
    },
    'GET /api/play/status': (c) => json(c.res, 200, { in: auth.who(cookies(c.req).rwi_player)?.role === 'player' }),
    'POST /api/play/hero': async (c) => {
      const row = need(c, 'player');
      const b = await fresh(c);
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
      const { evening } = table;
      const hero = table.adventure.heroes.find((h) => h.name === row.name);
      if (!hero || practice.heroes.includes(hero.name)) throw new Refused(409, 'Wähl zuerst eine Figur.');
      slowDown(row.hash);
      const b = await fresh(c);
      // the phone says for which evening it was: a roll from the rehearsal can come when the real one is back
      if (evening !== table.evening || (b.evening !== undefined && b.evening !== evening))
        throw new Refused(409, 'Inzwischen hat ein anderer Abend begonnen.');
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
    'GET /api/helper/guide': (c) => {
      need(c, 'helper');
      json(c.res, 200, { guide: GUIDE, action: ACTION_SCHEMA, idea: IDEA_SCHEMA });
    },
    'POST /api/helper/next': async (c) => {
      need(c, 'helper');
      const b = await fresh(c);
      if (missed(c)) return json(c.res, 200, { request: null });
      const gone = new AbortController();
      c.res.on('close', () => gone.abort());
      const r = await broker.next(String(b.name ?? 'Helfer').slice(0, 30), 25_000, gone.signal);
      json(c.res, 200, { request: r?.data ?? null });
    },
    'POST /api/helper/answer': async (c) => {
      need(c, 'helper');
      const b = await fresh(c, 128 * 1024);
      json(c.res, 200, broker.answer(String(b.name ?? 'Helfer').slice(0, 30), b.anfrage, b));
    },

    'POST /api/helper/play/next': async (c) => {
      const row = need(c, 'helper');
      const { can, sees } = await fresh(c);
      if (missed(c)) return json(c.res, 200, { job: null });
      const list = (['claude', 'codex'] as const).filter((p) => Array.isArray(can) && can.includes(p));
      const move = house?.quest?.take(row.hash, list, sees === true) ?? house?.bowl?.take(row.hash, list, sees === true);
      if (move) return json(c.res, 200, { job: move });
      const gone = new AbortController();
      c.res.on('close', () => gone.abort());
      json(c.res, 200, { job: await practice.next(row.hash, list, 25_000, gone.signal) });
    },
    'POST /api/helper/play/answer': async (c) => {
      need(c, 'helper');
      const b = await fresh(c);
      json(c.res, 200, { taken: house?.quest?.answered(b.id, b) || house?.bowl?.answered(b.id, b) || practice.answer(b.id, b) });
    },

    'POST /mcp': async (c) => {
      if (!cfg.apiKey || !same(c.req.headers.authorization ?? '', 'Bearer ' + cfg.apiKey)) {
        return json(c.res, 401, { error: 'unauthorized' }, { 'www-authenticate': 'Bearer' });
      }
      const gone = new AbortController();
      c.res.on('close', () => gone.abort());
      let raw: unknown;
      try {
        raw = JSON.parse((await body(c.req, MAX_ADVENTURE)).toString('utf8'));
      } catch (e) {
        if (e instanceof Refused) throw e;
        return json(c.res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } });
      }
      const client = String(c.req.headers[cfg.clientHeader] ?? '').slice(0, 40);
      const name = client === 'chatgpt' ? cfg.eventHelper : client || 'KI';
      const list = Array.isArray(raw) ? raw.slice(0, 20) : [raw];
      const answers = (await Promise.all(list.map((m) => (house?.mcp() ?? mcp).message(name, m, gone.signal)))).filter((x) => x);
      if (!answers.length) return void c.res.writeHead(202, HEADERS).end();
      json(c.res, 200, Array.isArray(raw) ? answers : answers[0]);
    },
  };

  return {
    id,
    db,
    events,
    table,
    auth,
    broker,
    practice,
    routes,
    mcp,
    newCode,
    /** A page of the game master is open. */
    led: () => [...streams.values()].some((s) => s.role === 'lead'),
    /** The helpers go to another game. */
    wake() {
      broker.wake();
      practice.wake();
      table.touch();
    },
    release() {
      broker.release();
      practice.release();
      table.touch();
    },
    close() {
      broker.stop();
      practice.stop();
      for (const [res, x] of [...streams]) {
        x.end();
        res.end();
      }
    },
  };
}
