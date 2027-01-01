/** Everything over HTTP: pages, signing in, and to which game a request belongs. */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import type { Entry } from '../shared/views.ts';
import { Accounts } from './accounts.ts';
import { type Auth, Limiter, addressKeys, hashed, same, sha } from './auth.ts';
import { BOARD_NAMES, BOARDS, type Board } from '../shared/doors.ts';
import { cardRoutes } from './cards.ts';
import { Doors, doorRoutes, splitDoors } from './doors.ts';
import { type Db, OnlineDb } from './db.ts';
import { Ears } from './ears.ts';
import { Guests } from './guests.ts';
import type { post } from './events.ts';
import { type Game, createGame } from './game.ts';
import { BowlBoard, bowlRoutes } from './bowl.ts';
import { KillTable, killRoutes } from './kill.ts';
import { Oidc, type OidcConfig, OidcError, SIGN_IN_MS } from './oidc.ts';
import type { PaidConfig } from './paid.ts';
import { type Actor, PARTS, QuestBoard } from './quest.ts';
import { OnlineBoard } from './quest-online.ts';
import { MAX_ADVENTURE, MAX_PIC } from './quest-pics.ts';
import { type Ctx, HEADERS, type Handler, Refused, body, cookies, json, readJson } from './web.ts';

export interface Config {
  dist: string;
  version: string;
  apiKey: string; // MCP endpoint; empty = switched off
  setupCode: string;
  publicUrl: string; // for the link and the QR code; empty = the address of the page
  trustProxy: boolean;
  modelDir: string; // empty = no speech recognition
  figures?: string; // directory with photos of the figures for HeroQuest
  threads: number;
  eventHelper: string; // how the helper behind the event is called at the table
  clientHeader: string;
  paid?: PaidConfig; // missing = no paid API
  oidc?: OidcConfig; // missing = sign-in with the code only
  onlineFile?: string; // HeroQuest online; without one it is gone with the process
  guestUrl?: string; // where friends reach HeroQuest online from outside; empty = nobody does
  gamesDir: string; // where the games of the accounts lie; used with `oidc` only
  send?: typeof post;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};
const COOKIE_DAYS = 120;
const HELPER = new URL('../../helper/helfer.mjs', import.meta.url);
/** Which cookie or header says who somebody is, and so in which game. */
const lead = (c: Ctx) => cookies(c.req).rwi_lead;
const TOKEN: [path: RegExp, token: (c: Ctx) => string | undefined][] = [
  [/^\/api\/(lead|room)\//, lead],
  [/^\/api\/play\//, (c) => cookies(c.req).rwi_player],
  [/^\/api\/helper\//, (c) => c.req.headers.authorization?.replace(/^Bearer /, '')],
];

/** The photos of the figures or, named dinge….jpg, of doors and furniture; read again every time, so that a new one counts at once. */
function figures(dir = '', things = false): string[] {
  if (!dir) return [];
  try {
    const names = readdirSync(dir).filter((n) => /\.jpe?g$/i.test(n) && /^dinge/i.test(n) === things);
    return names
      .sort()
      .slice(0, 4)
      .map((n) => readFileSync(join(dir, n)).toString('base64'));
  } catch (e) {
    console.error('The photos of the figures cannot be read:', e instanceof Error ? e.message : e);
    return [];
  }
}

export function createApp(db: Db, cfg: Config) {
  let oidc: Oidc | null = null;
  let accounts: Accounts | null = null;
  try {
    if (cfg.oidc) oidc = new Oidc(cfg.oidc);
    if (oidc) accounts = new Accounts(cfg.gamesDir);
  } catch (e) {
    oidc = null;
    console.error('The sign-in with an account stays off:', e instanceof Error ? e.message : e); // the code still works
  }
  const games = new Map<string, Game>();
  const ears = new Ears(cfg.modelDir, cfg.threads, () => games.forEach((g) => g.table.touch()));
  const operatorRule = cfg.oidc?.operator ? sha([cfg.oidc.issuer, cfg.oidc.clientId, cfg.oidc.operator].join('\n')) : '';
  const operator = () => accounts?.operator(operatorRule) ?? null;
  const ownerOf = (id: string) => accounts?.games().find((r) => r.id === id)?.owner;
  /** Where the helpers and the MCP endpoint of the installation lead: always to a game of the operator, else to the first one. */
  const helped = (): Game => {
    const account = operator();
    const id = accounts?.helping ?? '';
    return (account && ownerOf(id) === account && games.get(id)) || main;
  };
  const mcp = () => helped().mcp;
  const helpElsewhere = (id: string) => () => (helped().id === id ? null : helped().table.adventure.title);
  /**
   * The game that every installation has. The API key, the event, the paid APIs and the helpers that were connected in it
   * belong to it alone, or to all games of the operator when OIDC_OPERATOR names one.
   */
  splitDoors(db, () => {
    const mine = (accounts?.games() ?? []).filter((x) => x.owner === operator());
    const codes = mine.flatMap(({ id }) => {
      try {
        const own = accounts!.db(id);
        const code = own.get('join');
        own.close();
        return code ?? [];
      } catch {
        return []; // a file that can not be read opens nothing
      }
    });
    return [db.get('join')!, ...codes];
  });
  const quest = new QuestBoard(db);
  const onlineDb = new OnlineDb(cfg.onlineFile ?? ':memory:', db);
  const online = new OnlineBoard(onlineDb);
  const guests = new Guests(onlineDb, online, cfg.guestUrl ?? '');
  const kill = new KillTable(db);
  const bowl = new BowlBoard(db);
  const main = createGame(db, cfg, ears, '', !!accounts, { mcp, helpElsewhere: helpElsewhere(''), quest, bowl });
  const doors = new Doors(db, main.auth);
  const owns = (account: string) => account === main.auth.owner || account === operator();
  quest.figures = (things) => figures(cfg.figures, things);
  quest.events = main.events;
  quest.wake = bowl.wake = () => helped().practice.wake();
  games.set('', main);
  const rules = oidc && cfg.oidc ? sha([cfg.oidc.issuer, cfg.oidc.clientId, ...cfg.oidc.allowed].join('\n')) : '';
  main.auth.accountRules(rules);
  const open = (id: string) => {
    const account = operator();
    const game =
      account && ownerOf(id) === account
        ? createGame(accounts!.db(id), { ...cfg, apiKey: '', setupCode: '' }, ears, id, true, {
            db,
            auth: main.auth,
            mcp,
            helpElsewhere: helpElsewhere(id),
            quest,
            bowl,
          })
        : createGame(accounts!.db(id), { ...cfg, apiKey: '', setupCode: '', paid: undefined }, ears, id, true);
    game.auth.accountRules(rules);
    games.set(id, game);
    return game;
  };
  accounts?.auth.accountRules(rules);
  for (const { id } of accounts?.games() ?? [])
    try {
      open(id);
    } catch (e) {
      console.error(`The game ${id} stays closed:`, e instanceof Error ? e.message : e); // the others go on
    }

  const helpIn = (game: Game) => {
    const before = helped();
    if (!accounts || before === game) return;
    accounts.helping = game.id;
    if (helped() === before) return; // not one of the operator
    before.release();
    game.table.touch();
  };
  /** Says whether the account is the operator from now on, and gives what it has the means of the installation. */
  const welcome = (account: string): boolean => {
    if (operator() === account) return main.auth.claim(account);
    // a name can change hands: the first game stays with the account that has it
    if (!main.auth.claim(account)) {
      console.error('OIDC_OPERATOR names an account, but the first game belongs to another one');
      return false;
    }
    const all = operator();
    accounts!.setOperator(operatorRule, account);
    for (const { id, owner } of accounts!.games()) {
      const game = games.get(id);
      if (!game || (owner !== account && owner !== all)) continue;
      game.close();
      game.db.close();
      open(id); // with other rights
    }
    main.table.touch();
    return true;
  };

  // counted apart: a player who mistypes the join code must not lock out the game master in the same network
  const wrong = {
    lead: new Limiter(),
    setup: new Limiter(),
    join: new Limiter(8, 600),
    pair: new Limiter(),
    dm: new Limiter(),
    oidc: new Limiter(40),
  };

  // --- small helpers ---
  const https = cfg.publicUrl.startsWith('https:');
  /** The way over an account always ends at PUBLIC_URL, so there `tls` is known. */
  const setCookie = (ctx: Ctx, name: string, value: string, days = COOKIE_DAYS, tls = false) => {
    const secure = tls || (cfg.trustProxy && ctx.req.headers['x-forwarded-proto'] === 'https') ? '; Secure' : '';
    return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.round(days * 86_400)}${secure}`;
  };
  const guess = async (ctx: Ctx, what: keyof typeof wrong, right: () => boolean | Promise<boolean>, message: string) => {
    // a device that signed in before counts for itself, so nobody else at home can use up its tries
    const known = what === 'lead' ? main.auth.who(cookies(ctx.req).rwi_known) : null;
    const address: [string, string] = known?.role === 'known' ? [known.hash, known.hash] : addressKeys(ctx.ip);
    if (wrong[what].blocked(address)) throw new Refused(429, 'Zu viele Fehlversuche. Bitte fünf Minuten warten.');
    // counted before the answer is known, so that many tries at the same moment do not slip through
    const undo = wrong[what].fail(address);
    if (await right()) return undo();
    throw new Refused(403, message);
  };
  const MEMO = https ? '__Host-rwi_oidc' : 'rwi_oidc'; // with the prefix no neighbour below the same domain can set it
  /** A token names its game before the dot; the game itself decides whether the token is good. */
  const gameOf = (token = '') => games.get(token.includes('.') ? token.split('.')[0]! : '') ?? main;
  const leads = (c: Ctx) => {
    const game = gameOf(lead(c));
    const row = game.auth.who(lead(c));
    return row?.role === 'lead' ? { game, row } : null;
  };
  /** Pages that still show the game hear it at once. */
  const leave = ({ game, row }: NonNullable<ReturnType<typeof leads>>) => {
    game.db.dropToken(row.hash);
    game.table.touch();
  };
  /** Nobody who is signed out may get the next request because it was already waiting. */
  const wake = () => {
    for (const g of new Set([main, helped()])) g.wake();
  };
  /** Whoever comes in here has just proven that this game is theirs. */
  const enter = (c: Ctx, game: Game, account = '') => {
    const before = leads(c);
    if (before) leave(before); // one game per browser: another tab must not go on in the old one
    // the helpers come along, but a game opened by mistake must not take them away from the table where somebody plays
    if ((operator() ? account === operator() : game === main) && !helped().led()) helpIn(game);
    return setCookie(c, 'rwi_lead', game.auth.issue('lead', account), COOKIE_DAYS, !!account && https);
  };
  const byCode = (c: Ctx) => {
    const known = main.auth.who(cookies(c.req).rwi_known)?.role === 'known';
    return [enter(c, main), ...(known ? [] : [setCookie(c, 'rwi_known', main.auth.issue('known'))])];
  };
  const boardOf = (name: unknown): Board | undefined => BOARDS.find((g) => g === name);
  const go = (c: Ctx, to: string, cookie: string[]) =>
    c.res.writeHead(303, { ...HEADERS, location: to, 'cache-control': 'no-store', 'set-cookie': cookie }).end();

  // --- accounts and their games ---
  const accountOf = (c: Ctx) => accounts?.who(cookies(c.req).rwi_account) ?? null;
  const needAccount = (c: Ctx) => {
    const account = accountOf(c);
    if (!accounts || !account) throw new Refused(401, 'Bitte mit deinem Konto anmelden.');
    return { account, accounts };
  };
  /** All games of an account, and nothing about those of others. */
  const gamesOf = (account: string): Game[] => [
    ...(main.auth.owner === account ? [main] : []),
    ...accounts!.games(account).flatMap(({ id }) => games.get(id) ?? []),
  ];
  const ownGame = async (c: Ctx) => {
    const { account } = needAccount(c);
    const { id } = await readJson(c.req);
    const game = gamesOf(account).find((g) => g.id === id);
    if (!game) throw new Refused(404, 'Dieses Spiel gibt es nicht.');
    return { account, game };
  };

  /** The board games belong to the first game and those of the operator. */
  const boardLead = (c: Ctx) => {
    const now = leads(c);
    return now && (now.game === main || (!!operator() && ownerOf(now.game.id) === operator())) ? now.row : null;
  };
  const boardPlayer = (g: Board, c: Ctx) => {
    const token = cookies(c.req).rwi_player;
    const game = gameOf(token);
    if (game !== main && (!operator() || ownerOf(game.id) !== operator())) return null;
    const row = game.auth.who(token);
    return doors.fromBefore(g, row) ? row : null;
  };
  /** Everybody who sits at the board of this game, as game master or as player; asked again before every step. */
  const quester =
    (g: Board) =>
    (c: Ctx): (() => Actor | null) | null => {
      const jar = cookies(c.req);
      // the big screen in the room never shows what is hidden, also when the DM opened it
      const dm = g !== 'heroquest' || c.url.searchParams.has('tv') || !jar.rwi_dm ? '' : sha(jar.rwi_dm);
      const may = (): Actor | null => {
        const lead = doors.leads(g, jar) ?? (doors.isOut(g, jar) ? null : boardLead(c));
        const player = lead ? null : (doors.plays(g, jar) ?? boardPlayer(g, c));
        const row = lead ?? player;
        if (!row) return null;
        const isDm = !!dm && quest.isDm(dm);
        const name = isDm ? 'DM' : lead ? 'Spielleitung' : player!.name || 'Spieler';
        // steps of the DM are nobody else's, not even on the big screen of the same person
        return { who: (isDm ? 'dm:' : '') + row.hash, name, dm: isDm, lead: !!lead };
      };
      return may() && may;
    };
  const needer = (g: Board) => (c: Ctx) => {
    const may = quester(g)(c);
    if (!may) throw new Refused(401, 'Bitte mit dem Beitrittscode anmelden.');
    return may;
  };
  const needQuester = needer('heroquest');
  const isMoment = (v: unknown): v is 'vorher' | 'nachher' | 'zwischendurch' => v === 'vorher' || v === 'nachher' || v === 'zwischendurch';
  const isJpeg = (v: unknown): v is string => typeof v === 'string' && /^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(v);

  /** What the board at the table and the one online have in common. */
  const boardRoutes = (path: string, board: QuestBoard): Record<string, Handler> => ({
    [`GET ${path}/status`]: (c) => json(c.res, 200, { in: !!quester('heroquest')(c) }),
    [`GET ${path}/live`]: (c) => board.stream(c.res, needQuester(c)),
    [`POST ${path}/op`]: async (c) => {
      const may = needQuester(c);
      const op = await readJson(c.req, may()?.dm ? MAX_ADVENTURE : 256 * 1024);
      const actor = may();
      if (!actor) throw new Refused(401, 'Bitte neu anmelden.');
      const done = board.apply(op, actor);
      if (done !== true) throw new Refused(400, done || 'Das ging nicht.');
      json(c.res, 200, {});
    },
    // pictures for the big screen: with ?key= whoever sits here gets the one that is shown, everything else only the DM
    [`GET ${path}/bild`]: (c) => {
      const actor = needQuester(c)();
      const [key, id] = [c.url.searchParams.get('key'), c.url.searchParams.get('id')];
      const p = key ? board.pic({ key }) : actor?.dm ? board.pic({ id }) : null;
      if (!p) throw new Refused(404, 'Dieses Bild gibt es nicht.');
      c.res.writeHead(200, { ...HEADERS, 'content-type': p.type, 'cache-control': key ? 'no-store' : 'private, max-age=86400' });
      c.res.end(p.data);
    },
    [`POST ${path}/bild`]: async (c) => {
      const may = needQuester(c);
      if (!may()?.dm) throw new Refused(403, 'Das kann nur der DM.');
      const data = await body(c.req, MAX_PIC);
      const actor = may();
      if (!actor?.dm) throw new Refused(401, 'Bitte neu anmelden.');
      const why = board.addPic(actor, c.url.searchParams.get('name'), data);
      if (why) throw new Refused(400, why);
      json(c.res, 200, {});
    },
  });

  // --- routes ---
  const routes: Record<string, Handler> = {
    'GET /health': (c) => json(c.res, 200, { status: 'ok', version: cfg.version }),
    'GET /helfer.mjs': async (c) => {
      c.res.writeHead(200, { ...HEADERS, 'content-type': TYPES['.mjs']!, 'cache-control': 'no-cache' });
      c.res.end(await readFile(HELPER));
    },

    // HeroQuest
    'POST /api/heroquest/ask': async (c) => {
      const may = needQuester(c);
      const { photo: sent = '', parts = [], when, key, cam } = await readJson(c.req, 16 * 1024 * 1024);
      if (!may()) throw new Refused(401, 'Bitte neu anmelden.');
      const photo = cam === true ? quest.camera : sent;
      if (cam === true && !photo) throw new Refused(409, 'Von der Kamera ist noch kein Bild da.');
      if (photo !== '' && !isJpeg(photo)) throw new Refused(400, 'Das ist kein JPEG.');
      if (!Array.isArray(parts) || ![0, PARTS.length].includes(parts.length) || !parts.every(isJpeg))
        throw new Refused(400, 'Die Ausschnitte sind keine JPEGs.');
      const pieces = cam === true ? [] : parts;
      if (photo && quest.arrived(key)) return json(c.res, 200, {});
      if (photo && isMoment(when)) {
        quest.keep(photo, when);
        quest.read(photo, pieces);
        return json(c.res, 200, {});
      }
      const why = quest.ask(photo, pieces);
      if (why) throw new Refused(409, why);
      json(c.res, 200, {});
    },
    // the DM signs in apart from Roll with It: whoever leads there may be a player here
    'POST /api/heroquest/dm': async (c) => {
      const may = needQuester(c);
      const pin = String((await readJson(c.req)).pin ?? '').trim();
      const old = quest.pin;
      if (old) {
        const [salt, hash] = old.split(':') as [string, string];
        await guess(c, 'dm', async () => same(await hashed(pin, salt), hash), 'Das ist nicht der Code des DM.');
      } else {
        if (pin.length < 4 || pin.length > 60) throw new Refused(400, 'Der Code braucht mindestens vier Zeichen.');
        const salt = randomBytes(16).toString('hex');
        const hash = await hashed(pin, salt);
        if (quest.pin) throw new Refused(409, 'Gerade hat schon jemand anders einen Code gesetzt.');
        quest.setPin(`${salt}:${hash}`);
      }
      if (!may() || (old && quest.pin !== old)) throw new Refused(401, 'Bitte neu anmelden.');
      const token = randomBytes(32).toString('base64url');
      quest.addDm(sha(token));
      c.res.setHeader('set-cookie', setCookie(c, 'rwi_dm', token));
      json(c.res, 200, {});
    },
    /** Out: this browser is a player again. Reset: nobody is the DM, for when the code is forgotten; everybody is told. */
    'POST /api/heroquest/dm/out': async (c) => {
      const actor = needQuester(c)();
      if ((await readJson(c.req)).reset === true) {
        if (!actor?.dm && !actor?.lead) throw new Refused(403, 'Das kann nur der DM oder die Spielleitung.');
        quest.dropDm(actor.name);
      }
      c.res.setHeader('set-cookie', setCookie(c, 'rwi_dm', '', 0));
      json(c.res, 200, {});
    },
    /** A camera above the board gets a key of its own, that can do nothing but send pictures. */
    'POST /api/heroquest/cam/key': (c) => {
      const actor = needQuester(c)();
      if (!actor?.dm && !actor?.lead) throw new Refused(403, 'Das kann nur der DM oder die Spielleitung.');
      const key = randomBytes(24).toString('base64url');
      db.set('heroquest_cam', sha(key));
      json(c.res, 200, { key });
    },
    'POST /api/heroquest/cam': async (c) => {
      const key = /^Bearer (\S+)$/.exec(c.req.headers.authorization ?? '')?.[1] ?? '';
      const right = db.get('heroquest_cam');
      if (!right || !key || !same(sha(key), right)) throw new Refused(401, 'Der Schlüssel der Kamera stimmt nicht.');
      const photo = (await body(c.req, 4 * 1024 * 1024)).toString('base64');
      if (!isJpeg(photo)) throw new Refused(400, 'Das ist kein JPEG.');
      quest.setCam(photo);
      const when = c.url.searchParams.get('wann');
      if (isMoment(when)) {
        quest.keep(photo, when);
        quest.read(photo);
      } else if (when === 'zug') {
        const why = quest.ask(photo);
        if (why) throw new Refused(409, why);
      }
      json(c.res, 200, {});
    },

    'GET /api/heroquest/photo': (c) => {
      needQuester(c);
      const jpeg = quest.jpeg(Number(c.url.searchParams.get('id')));
      if (!jpeg) throw new Refused(404, 'Dieses Foto gibt es nicht.');
      c.res.writeHead(200, { ...HEADERS, 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400' }).end(jpeg);
    },

    ...boardRoutes('/api/heroquest', quest),
    // the game that is played online; who the DM is counts for both
    ...boardRoutes('/api/heroquest/online', online),
    ...guests.routes(needQuester),
    // the cards of the game online: a player only gets those that lie open
    'GET /api/heroquest/online/karten': (c) => json(c.res, 200, online.hand(needQuester(c)()!)),
    'GET /api/heroquest/online/karten/picture': (c) => {
      const p = online.cardPicture(needQuester(c)()!, c.url.searchParams.get('id'));
      if (!p) throw new Refused(404, 'Dieses Bild gibt es nicht.');
      c.res.writeHead(200, { ...HEADERS, 'content-type': p.type, 'cache-control': 'private, max-age=86400' }).end(p.data);
    },

    // cards of one's own, for the same people as the board
    ...cardRoutes(db, needQuester, () => online.tell()),
    ...killRoutes(kill, quester('killteam'), needer('killteam')),
    ...bowlRoutes(bowl, quester('bloodbowl'), needer('bloodbowl')),
    ...doorRoutes({
      ...{ doors, db, auth: main.auth, url: cfg.publicUrl, version: cfg.version, cookie: setCookie, guess, names: BOARD_NAMES },
      account: oidc && { label: oidc.label, url: cfg.publicUrl + '/api/lead/oidc' },
      leader: (g, c) => {
        const jar = cookies(c.req);
        const own = doors.leads(g, jar);
        if (own) return own;
        const row = doors.isOut(g, jar) ? null : boardLead(c);
        if (row) return { how: 'lead', name: row.name, hash: row.hash };
        return quester(g)(c)?.()?.dm ? { how: 'dm' } : null;
      },
      owns,
      helper: { heroquest: () => quest.helped, bloodbowl: () => bowl.helped },
      isTableCode: (code) => [...games.values()].some((x) => x.auth.isJoin(code)),
    }),

    // game master
    'GET /api/lead/status': (c) => {
      const account = accountOf(c);
      const entry: Entry = {
        setUp: main.auth.isSetUp,
        in: !!leads(c),
        account: oidc && { label: oidc.label, url: cfg.publicUrl + '/api/lead/oidc' },
        games: account
          ? [...(main.auth.owner === account ? [{ id: '', created: null }] : []), ...accounts!.games(account)].map(({ id, created }) => ({
              id,
              title: games.get(id)?.table.adventure.title ?? null,
              created,
              open: leads(c)?.game.id === id,
            }))
          : null,
        free: !!account && !operatorRule && main.auth.isSetUp && !main.auth.owner,
      };
      json(c.res, 200, entry);
    },
    'POST /api/lead/setup': async (c) => {
      const b = await readJson(c.req);
      await guess(c, 'setup', () => main.auth.isSetup(b.setup), 'Der Einrichtungscode stimmt nicht.');
      const secret = String(b.code ?? '');
      if (secret.length < 6 || secret.length > 100) throw new Refused(400, 'Der Leitungscode braucht mindestens 6 Zeichen.');
      await main.auth.setLead(secret);
      wake();
      json(c.res, 200, {}, { 'set-cookie': byCode(c) });
    },
    'POST /api/lead/login': async (c) => {
      const b = await readJson(c.req);
      await guess(c, 'lead', () => main.auth.isLead(String(b.code ?? '').slice(0, 100)), 'Der Leitungscode stimmt nicht.');
      json(c.res, 200, {}, { 'set-cookie': byCode(c) });
    },
    /** Unlike the setup code it leaves the account, the helpers and the players of the game alone. */
    'POST /api/lead/code': async (c) => {
      const b = await readJson(c.req);
      const now = leads(c);
      if (!now) throw new Refused(401, 'Bitte neu anmelden.');
      const may = now.game.newCode(now.row);
      if (may === 'no') throw new Refused(403, 'Den Leitungscode ändert nur das Konto, dem das Spiel gehört.');
      const secret = String(b.code ?? '');
      if (secret.length < 8 || secret.length > 100) throw new Refused(400, 'Der neue Leitungscode braucht mindestens 8 Zeichen.');
      if (may === 'old')
        await guess(c, 'lead', () => main.auth.isLead(String(b.old ?? '').slice(0, 100)), 'Der bisherige Leitungscode stimmt nicht.');
      const still = () => !!db.token(now.row.hash) && main.newCode(now.row) === may; // somebody else can have been faster
      if (!(await main.auth.changeLead(secret, now.row.hash, still))) throw new Refused(409, 'Inzwischen gilt schon ein anderer Code.');
      json(c.res, 200, {});
      wake();
    },
    /** The helpers of the operator are in one game at a time. */
    'POST /api/lead/help-here': async (c) => {
      await readJson(c.req);
      const now = leads(c);
      if (!now) throw new Refused(401, 'Bitte neu anmelden.');
      const account = operator();
      if ((account && now.row.name !== account) || (now.game !== main && !account))
        throw new Refused(403, 'Das geht in diesem Spiel nicht.');
      helpIn(now.game);
      json(c.res, 200, {});
    },
    'GET /api/lead/oidc': async (c) => {
      if (!oidc) throw new Refused(404, 'Nicht gefunden');
      const board = boardOf(c.url.searchParams.get('zu'));
      if (wrong.oidc.blocked(addressKeys(c.ip))) throw new Refused(429, 'Zu viele Versuche. Bitte fünf Minuten warten.');
      wrong.oidc.fail(addressKeys(c.ip));
      try {
        const { url, memo } = await oidc.begin();
        go(c, url, [
          setCookie(c, MEMO, memo, SIGN_IN_MS / 86_400_000, https),
          setCookie(c, 'rwi_zu', board ?? '', board ? SIGN_IN_MS / 86_400_000 : 0, https),
        ]);
      } catch (e) {
        console.error(e instanceof Error ? e.message : e);
        go(c, (board ? `/${board}` : '') + '/leitung?anmeldung=fehler', []);
      }
    },
    'GET /api/lead/oidc/callback': async (c) => {
      if (!oidc) throw new Refused(404, 'Nicht gefunden');
      const used = setCookie(c, MEMO, '', 0, https);
      const board = boardOf(cookies(c.req).rwi_zu);
      const zu = setCookie(c, 'rwi_zu', '', 0, https);
      try {
        if (wrong.oidc.blocked(addressKeys(c.ip))) throw new OidcError('fehler', 'sign-in: too many tries');
        const undo = wrong.oidc.fail(addressKeys(c.ip));
        const { id, operator: named } = await oidc.finish(c.url.searchParams, cookies(c.req)[MEMO] ?? '');
        undo();
        if (named) welcome(id);
        // without a named operator the first game goes to the first account, but one that is in use only to somebody who is in it already
        if (!operatorRule && !main.auth.owner && (!main.auth.isSetUp || leads(c)?.game === main)) main.auth.claim(id);
        if (board) {
          if (!owns(id)) throw new OidcError('nicht_erlaubt', 'sign-in: the board games belong to another account');
          const token = main.auth.issue(`lead:${board}`, id);
          return go(c, `/${board}/leitung`, [used, zu, setCookie(c, 'rwi_lead_' + board, token, COOKIE_DAYS, https)]);
        }
        const mine = gamesOf(id);
        const cookie = [used, setCookie(c, 'rwi_account', accounts!.issue(id), COOKIE_DAYS, https)];
        // on a shared browser nobody goes on in the game of the account before
        const before = leads(c);
        if (before && before.row.name && !mine.includes(before.game)) {
          leave(before);
          cookie.push(setCookie(c, 'rwi_lead', '', 0));
        }
        if (mine.length === 1) go(c, '/leitung', [...cookie, enter(c, mine[0]!, id)]);
        else go(c, '/leitung?spiele', cookie);
      } catch (e) {
        console.error(e instanceof Error ? e.message : e);
        go(c, (board ? `/${board}` : '') + '/leitung?anmeldung=' + (e instanceof OidcError ? e.reason : 'fehler'), [used, zu]);
      }
    },
    'POST /api/lead/logout': async (c) => {
      await readJson(c.req);
      const now = leads(c);
      if (now) leave(now);
      accounts?.leave(cookies(c.req).rwi_account);
      json(c.res, 200, {}, { 'set-cookie': [setCookie(c, 'rwi_lead', '', 0), setCookie(c, 'rwi_account', '', 0)] });
    },

    // games of an account
    'POST /api/account/open': async (c) => {
      const { account, game } = await ownGame(c);
      json(c.res, 200, {}, { 'set-cookie': enter(c, game, account) });
    },
    'POST /api/account/new': async (c) => {
      const { account, accounts } = needAccount(c);
      await readJson(c.req);
      const refused = accounts.full(account);
      if (refused) throw new Refused(409, refused);
      const id = accounts.add(account);
      let game: Game;
      try {
        game = open(id);
      } catch (e) {
        accounts.remove(id);
        throw e;
      }
      json(c.res, 200, {}, { 'set-cookie': enter(c, game, account) });
    },
    'POST /api/account/delete': async (c) => {
      const { account, accounts } = needAccount(c);
      const { id } = await readJson(c.req);
      if (id === '' && main.auth.owner === account) throw new Refused(409, 'Dieses Spiel gehört fest zur Installation.');
      const row = accounts.games(account).find((r) => r.id === id);
      if (!row) throw new Refused(404, 'Dieses Spiel gibt es nicht.');
      const game = games.get(row.id); // missing when its file can not be read
      games.delete(row.id);
      game?.close();
      game?.db.close();
      accounts.remove(row.id);
      json(c.res, 200, {});
    },
    /** The first game had a code before there were accounts: whoever knows it takes it along. */
    'POST /api/account/claim': async (c) => {
      const { account } = needAccount(c);
      const b = await readJson(c.req);
      if (operatorRule) throw new Refused(409, 'Dieses Spiel gehört dem Betreiber der App.');
      if (main.auth.owner) throw new Refused(409, 'Dieses Spiel gehört schon zu einem Konto.');
      await guess(c, 'lead', () => main.auth.isLead(String(b.code ?? '').slice(0, 100)), 'Der Leitungscode stimmt nicht.');
      if (!main.auth.claim(account)) throw new Refused(409, 'Dieses Spiel gehört schon zu einem Konto.');
      json(c.res, 200, {}, { 'set-cookie': enter(c, main, account) });
    },

    // a code leads into the game that it belongs to
    'POST /api/play/join': async (c) => {
      const b = await readJson(c.req);
      let game: Game | undefined;
      const other = doors.whose(b.code);
      await guess(
        c,
        'join',
        () => !!(game = [...games.values()].find((g) => g.auth.isJoin(b.code))),
        other ? `Dieser Code gehört zu ${BOARD_NAMES[other]}.` : 'Diesen Beitrittscode gibt es nicht.',
      );
      json(c.res, 200, {}, { 'set-cookie': setCookie(c, 'rwi_player', game!.auth.issue('player')) });
    },
    'POST /api/helper/pair': async (c) => {
      const b = await readJson(c.req);
      let game: Game | undefined;
      let by: ReturnType<Auth['pair']> = null;
      await guess(
        c,
        'pair',
        () => !!(game = [...games.values()].find((g) => (by = g.auth.pair(b.code)))),
        'Der Kopplungscode stimmt nicht oder ist abgelaufen.',
      );
      const { roams, game: from } = by!;
      // a computer that already helps in this game keeps its sign-in, and its helper goes on undisturbed
      const now = c.req.headers.authorization?.replace(/^Bearer /, '');
      // (one that may go further from now on gets a new one: somebody else may have connected it, and still know the old one)
      const same = game!.auth.who(now)?.role === 'helper' && (!roams || !operator() || game!.auth.roams(now));
      const token = same ? now! : game!.auth.issue('helper', String(b.name ?? 'Helfer').slice(0, 30));
      if (roams && !same) {
        game!.auth.letRoam(token);
        if (now) game!.db.dropToken(sha(now));
        wake();
      }
      // whoever connects a computer on the page of a game wants it there, unless somebody plays elsewhere
      const there = roams && from !== undefined && games.get(from);
      if (there && !helped().led()) helpIn(there);
      json(c.res, 200, same ? { same } : { token });
    },
  };
  /** What is not above belongs to one game. */
  const routeOf = (c: Ctx, name: string): Handler | undefined => {
    const meant = c.req.headers['x-rwi-game'];
    const other = () => new Refused(400, 'In diesem Browser ist inzwischen ein anderes Spiel offen.');
    if (Object.hasOwn(routes, name)) {
      if (meant !== undefined && c.url.pathname === '/api/lead/help-here' && meant !== (leads(c)?.game.id ?? meant)) throw other();
      return routes[name];
    }
    if (!Object.hasOwn(main.routes, name)) return;
    if (c.url.pathname === '/mcp') return main.routes[name];
    const token = TOKEN.find(([path]) => path.test(c.url.pathname))?.[1](c);
    const from = gameOf(token);
    // a helper from before could carry something from one game into the other, so it stays in the first one; so does one
    // that was connected by somebody who only knows the code of that game
    const moves = c.url.pathname.startsWith('/api/helper/') && c.req.headers['x-rwi-helper'] !== undefined && main.auth.roams(token);
    const game = from === main && moves ? helped() : from;
    if (meant !== undefined && meant !== game.id) throw other();
    return game.routes[name];
  };

  const file = async (c: Ctx) => {
    const path =
      c.url.pathname === '/'
        ? '/index.html'
        : /^\/(leitung|uebung|heroquest|karten|killteam|bloodbowl)\/?$/.test(c.url.pathname)
          ? c.url.pathname.replace(/\/?$/, '.html')
          : /^\/heroquest\/online\/?$/.test(c.url.pathname)
            ? '/heroquest.html'
            : BOARDS.some((g) => c.url.pathname.replace(/\/$/, '') === `/${g}/leitung`)
              ? '/spielleitung.html'
              : c.url.pathname;
    await send(c, path);
  };
  const assets = new Map<string, Buffer>();
  const send = async (c: Ctx, path: string) => {
    let name: string;
    try {
      name = decodeURIComponent(path);
    } catch {
      throw new Refused(400, 'Unbekannte Adresse');
    }
    const full = normalize(join(cfg.dist, name));
    const type = TYPES[extname(full)];
    if (!full.startsWith(cfg.dist + sep) || !type || !existsSync(full)) throw new Refused(404, 'Nicht gefunden');
    // these never change, and all answers share one copy
    const lasts = path.startsWith('/assets/');
    const content = assets.get(full) ?? (await readFile(full));
    if (lasts) assets.set(full, content);
    const cache = lasts ? 'public, max-age=31536000, immutable' : 'no-cache';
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
      const route = routeOf(ctx, `${method} ${url.pathname}`);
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

  const guestServer = guests.server(send);

  return {
    server,
    guests,
    /** For friends from outside, on a port of its own. */
    guestServer,
    ...main, // most of the time there is only this one
    games,
    doors,
    accounts,
    ears,
    close() {
      if (!games.size) return;
      quest.close();
      guests.close();
      online.close();
      onlineDb.close();
      kill.close();
      bowl.close();
      for (const g of games.values()) g.close();
      ears.stop();
      server.close();
      server.closeAllConnections();
      guestServer.close();
      guestServer.closeAllConnections();
      for (const g of games.values()) if (g !== main) g.db.close();
      accounts?.close();
      games.clear();
    },
  };
}
