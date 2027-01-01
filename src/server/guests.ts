/**
 * HeroQuest online for friends who are not at home. They come in through a listener of its own that knows nothing but the page of the
 * players: whatever is not written down here does not exist for them, whoever they are. Nobody leads from there.
 */
import { randomBytes } from 'node:crypto';
import { type Server, type ServerResponse, createServer } from 'node:http';
import { same, sha } from './auth.ts';
import type { Db } from './db.ts';
import type { Actor } from './quest.ts';
import type { OnlineBoard } from './quest-online.ts';
import type { GuestList } from '../shared/quest-online.ts';
import { type Ctx, HEADERS, type Handler, Refused, cookies, json, readJson } from './web.ts';

interface Invite {
  id: string;
  hash: string; // of the secret in the link; the link itself is shown once and kept nowhere
  hero: string;
  name: string;
  at: number;
}
interface Spent {
  from: number;
  n: number;
}
const COOKIE = '__Host-rwi_gast';
const EVENING_MS = 12 * 3_600_000; // it closes by itself, in case nobody thinks of it
const MAX_INVITES = 12;
const MAX_STREAMS = 2; // pages of one guest
const CLOSED = `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Geschlossen</title><body style="margin:20vh auto;max-width:24em;padding:0 16px;background:#15110f;color:#f3e6c4;font:20px/1.4 sans-serif"><p>Gerade ist kein Spielabend. Sobald der DM öffnet, lade diese Seite neu.`;
const MAX_OPEN = 24; // pictures on the way to one guest
const KEPT = 40; // pictures that all answers share
/** So many of them in so many ms. What changes the game also goes into its history, so there is less of it. */
const OPS = { all: { many: 40, ms: 10_000 }, steps: { many: 60, ms: 60_000 }, looks: { many: 200, ms: 10_000 } };
/** What a player sends. `seat` is missing: the link says who plays whom. */
const MAY = [
  'ping',
  'guard',
  'spend',
  'give',
  'wear',
  'buy',
  'roll',
  'ability',
  'stride',
  'walk',
  'open',
  'fight',
  'seek',
  'cast',
  'disarm',
  'end',
];

export class Guests {
  db: Db;
  private board: OnlineBoard;
  private url: string;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private streams = new Map<string, Set<ServerResponse>>();
  private ops = { all: new Map<string, Spent>(), steps: new Map<string, Spent>(), looks: new Map<string, Spent>() };
  private loads = new Map<string, Set<ServerResponse>>();
  private kept = new Map<string, { type: string; data: Uint8Array }>();
  private wrong = { told: 0, n: 0 };

  /** `url`: where the listener is reached from outside; empty = there is none. */
  constructor(db: Db, board: OnlineBoard, url: string) {
    this.db = db;
    this.board = board;
    this.url = url.replace(/\/$/, '');
    board.guests = () => this.list();
    this.wait();
  }
  close() {
    clearTimeout(this.timer);
  }
  private get invites(): Invite[] {
    return JSON.parse(this.db.get('heroquest_invites') ?? '[]');
  }
  private set invites(all: Invite[]) {
    this.db.set('heroquest_invites', JSON.stringify(all));
  }
  /** Until when somebody from outside may come in; 0 = not at all. */
  get until() {
    const at = Number(this.db.get('heroquest_evening') ?? 0);
    return this.url && at > Date.now() ? at : 0;
  }
  private wait() {
    clearTimeout(this.timer);
    const { until } = this;
    if (!until) return;
    this.timer = setTimeout(() => this.ended(), until - Date.now() + 50);
    this.timer.unref();
  }
  /** Open pages and pictures of whoever may not be here any more end. */
  private ended() {
    const all = this.until ? this.invites.map((i) => i.id) : [];
    for (const [id, open] of this.loads) if (!all.includes(id)) for (const res of open) res.destroy();
    this.board.tell();
    if (!this.until) this.kept.clear();
    for (const was of [this.loads, this.streams, ...Object.values(this.ops)])
      for (const id of [...was.keys()]) if (!all.includes(id)) was.delete(id);
  }
  private list(): GuestList | undefined {
    if (!this.url) return undefined;
    return {
      until: this.until,
      invites: this.invites.map(({ id, hero, name, at }) => ({ id, hero, name, at, here: !!this.streams.get(id)?.size })),
    };
  }

  // --- what the DM does, at home ---
  evening(on: boolean) {
    this.db.set('heroquest_evening', String(on ? Date.now() + EVENING_MS : 0));
    this.wait();
    this.ended();
  }
  /** The link for a hero. An older one for the same hero ends. */
  invite(hero: unknown, name: unknown): string {
    if (!this.url) throw new Refused(409, 'Für Einladungen fehlt noch die Adresse von außen.');
    const called = (typeof name === 'string' ? name : '').replace(/\s+/g, ' ').trim().slice(0, 20).trim();
    if (typeof hero !== 'string' || !this.board.isHero(hero)) throw new Refused(400, 'Diesen Helden gibt es nicht.');
    if (!called) throw new Refused(400, 'Wie heißt die Person?');
    for (const old of this.invites) if (old.hero === hero) this.revoke(old.id);
    const all = this.invites;
    if (all.length >= MAX_INVITES) throw new Refused(409, `Mehr als ${MAX_INVITES} Einladungen gehen nicht.`);
    const secret = randomBytes(32).toString('base64url');
    const id = randomBytes(6).toString('hex');
    this.invites = [...all, { id, hash: sha(secret), hero, name: called, at: Date.now() }];
    this.board.reserve(hero, 'gast:' + id, called);
    // behind the # it never reaches a server by itself, and so no log either
    return `${this.url}/heroquest/online#${secret}`;
  }
  revoke(id: unknown) {
    const gone = this.invites.find((i) => i.id === id);
    if (!gone) return;
    this.invites = this.invites.filter((i) => i.id !== id);
    this.board.release(gone.hero, 'gast:' + gone.id);
    this.ended();
  }
  /** For the page of the DM. */
  routes(need: (c: Ctx) => () => Actor | null): Record<string, Handler> {
    const led =
      (run: (v: Record<string, unknown>) => object): Handler =>
      async (c) => {
        const may = need(c);
        const v = await readJson(c.req);
        if (!may()?.dm) throw new Refused(403, 'Das kann nur der DM.');
        json(c.res, 200, run(v));
      };
    return {
      'POST /api/heroquest/online/abend': led((v) => {
        if (v.on === true && !this.url) throw new Refused(409, 'Für Einladungen fehlt noch die Adresse von außen.');
        this.evening(v.on === true);
        return {};
      }),
      'POST /api/heroquest/online/einladen': led((v) => ({ link: this.invite(v.hero, v.name) })),
      'POST /api/heroquest/online/ausladen': led((v) => (this.revoke(v.id), {})),
    };
  }

  // --- from outside ---
  private who(secret: string | undefined): Invite | null {
    if (!secret || !/^[\w-]{43}$/.test(secret) || !this.until) return null;
    const hash = sha(secret);
    return this.invites.find((i) => same(i.hash, hash)) ?? null;
  }
  private guest(c: Ctx): (() => Actor | null) & { id: string } {
    const secret = cookies(c.req)[COOKIE];
    const invite = this.who(secret);
    if (!invite) throw new Refused(401, 'Bitte öffne deinen Einladungslink.');
    const now = () => {
      const i = this.who(secret);
      return i && { who: 'gast:' + i.id, name: i.name, dm: false, lead: false, hero: i.hero };
    };
    return Object.assign(now, { id: invite.id });
  }
  private busy(id: string, what: keyof typeof OPS) {
    const now = Date.now();
    const { many, ms } = OPS[what];
    const was = this.ops[what].get(id);
    const row = was && now - was.from < ms ? was : { from: now, n: 0 };
    row.n++;
    this.ops[what].set(id, row);
    if (row.n > many) throw new Refused(429, 'Das ging zu schnell. Warte kurz.');
  }
  private stream(c: Ctx) {
    const may = this.guest(c);
    const mine = this.streams.get(may.id) ?? new Set();
    for (const old of [...mine].slice(0, Math.max(0, mine.size - MAX_STREAMS + 1))) {
      mine.delete(old);
      old.destroy();
    }
    mine.add(c.res);
    this.streams.set(may.id, mine);
    c.res.on('close', () => mine.delete(c.res));
    this.board.stream(c.res, may);
  }
  /** Somebody tries links: one line a minute at most, and never the link. */
  private refused() {
    this.wrong.n++;
    if (Date.now() - this.wrong.told < 60_000) return;
    console.warn(`guest: ${this.wrong.n} wrong or ended link(s) since the last line`);
    this.wrong = { told: Date.now(), n: 0 };
  }
  /** `key` says which one it is; the same one is in the memory only once, however many are waiting for it. */
  private picture(c: Ctx, id: string, key: string, find: () => { type: string; data: Uint8Array } | null) {
    this.busy(id, 'looks');
    const open = this.loads.get(id) ?? new Set();
    this.loads.set(id, open);
    if (open.size >= MAX_OPEN) throw new Refused(429, 'Das ging zu schnell. Warte kurz.');
    const found = find();
    if (!found) throw new Refused(404, 'Dieses Bild gibt es nicht.');
    open.add(c.res);
    c.res.on('close', () => open.delete(c.res));
    const had = this.kept.get(key);
    const p = had && had.type === found.type && Buffer.compare(had.data, found.data) === 0 ? had : found; // it may have been changed since
    this.kept.set(key, p);
    for (const old of [...this.kept.keys()].slice(0, Math.max(0, this.kept.size - KEPT))) this.kept.delete(old);
    c.res.writeHead(200, { ...HEADERS, 'content-type': p.type, 'cache-control': 'private, no-store' }).end(p.data);
  }
  private open: Record<string, Handler> = {
    'GET /api/heroquest/online/status': (c) => json(c.res, 200, { in: !!this.who(cookies(c.req)[COOKIE]), guest: true }),
    'POST /api/heroquest/online/kommen': async (c) => {
      const { secret } = await readJson(c.req, 1024);
      if (typeof secret !== 'string' || !this.who(secret)) {
        this.refused();
        throw new Refused(403, 'Dieser Link gilt nicht mehr. Der DM kann dir einen neuen geben.');
      }
      json(c.res, 200, {}, { 'set-cookie': `${COOKIE}=${secret}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${60 * 86_400}` });
    },
    'GET /api/heroquest/online/live': (c) => this.stream(c),
    'POST /api/heroquest/online/op': async (c) => {
      const may = this.guest(c);
      this.busy(may.id, 'all');
      const op = await readJson(c.req, 4096);
      const actor = may();
      if (!actor) throw new Refused(401, 'Bitte öffne deinen Einladungslink.');
      if (!MAY.includes(op.type as string)) throw new Refused(400, 'Das macht online der DM.');
      if (op.type !== 'ping') this.busy(may.id, 'steps');
      const done = this.board.apply(op, actor);
      if (done !== true) throw new Refused(400, done || 'Das ging nicht.');
      json(c.res, 200, {});
    },
    // only the picture that the DM is showing right now
    'GET /api/heroquest/online/bild': (c) => {
      const { id } = this.guest(c);
      const key = c.url.searchParams.get('key');
      this.picture(c, id, 'bild:' + key, () => (key ? this.board.pic({ key }) : null));
    },
    'GET /api/heroquest/online/karten': (c) => {
      const may = this.guest(c);
      this.busy(may.id, 'looks');
      json(c.res, 200, this.board.hand(may()!));
    },
    'GET /api/heroquest/online/karten/picture': (c) => {
      const may = this.guest(c);
      const id = c.url.searchParams.get('id');
      this.picture(c, may.id, 'karte:' + id, () => this.board.cardPicture(may()!, id));
    },
  };
  /** `page` sends a file of the built app. */
  server(page: (c: Ctx, path: string) => Promise<void>): Server {
    const host = this.url ? new URL(this.url).host : '';
    const server = createServer(
      { headersTimeout: 10_000, requestTimeout: 20_000, connectionsCheckingInterval: 5000, maxHeaderSize: 8192 },
      async (req, res) => {
        try {
          if (req.headers.host !== host || !URL.canParse(req.url ?? '/', 'http://localhost')) throw new Refused(404, 'Nicht gefunden');
          const url = new URL(req.url ?? '/', 'http://localhost');
          const front = req.method === 'GET' && /^\/heroquest\/online\/?$/.test(url.pathname);
          // while nobody plays there is nothing here
          if (!this.until) {
            if (!front) throw new Refused(404, 'Nicht gefunden');
            res.writeHead(503, { ...HEADERS, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(CLOSED);
            return;
          }
          const c: Ctx = { req, res, url, ip: '' };
          const name = `${req.method} ${url.pathname}`;
          if (Object.hasOwn(this.open, name)) {
            const site = req.headers['sec-fetch-site'];
            if (req.method === 'POST' && site !== undefined && site !== 'same-origin')
              throw new Refused(403, 'Von dieser Seite aus nicht erlaubt');
            await this.open[name]!(c);
          } else if (front) await page(c, '/heroquest.html');
          else if (req.method === 'GET' && /^\/(assets\/[\w.-]+|icon\.svg)$/.test(url.pathname)) await page(c, url.pathname);
          else throw new Refused(404, 'Nicht gefunden');
        } catch (e) {
          const status = e instanceof Refused ? e.status : 500;
          if (status === 500) console.error('guest', req.method, req.url?.split('?')[0], e);
          if (!res.headersSent) json(res, status, { error: e instanceof Refused ? e.message : 'Da ist etwas schiefgegangen.' });
          else res.end();
        }
      },
    );
    // somebody who does not take what was asked for; the live view has a beat and stays
    server.setTimeout(30_000, (s) => s.destroy());
    server.keepAliveTimeout = 95_000; // a proxy lets go first
    server.maxConnections = 1000;
    return server;
  }
}
