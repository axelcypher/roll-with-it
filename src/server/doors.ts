/** Every board game has a door of its own: join code, game master and sign-ins, apart from the table of the role-playing game. */
import { randomBytes } from 'node:crypto';
import { BOARDS, type Board, type DoorView } from '../shared/doors.ts';
import { type Auth, JOIN_LENGTH, clean, code, hashed, same } from './auth.ts';
import type { Db, TokenRow } from './db.ts';
import { type Ctx, type Handler, Refused, cookies, json, readJson } from './web.ts';

/** How somebody leads: `lead` with the code or account of the installation, `host` with the code of this game only, `dm` of HeroQuest. */
type Way = { how: 'lead'; name: string; hash: string } | { how: 'host'; hash: string } | { how: 'dm' };

const OUT = 'aus'; // signed out here, although the browser still leads the role-playing game
const SPLIT = 'doors_since';
const before = (g: Board) => 'door_before_' + g;

/**
 * Up to 0.26 one code opened everything. Codes and sign-ins from then go on opening each board game until it gets a new code.
 * To be called before anything makes a join code: a new installation has none from before.
 */
export function splitDoors(db: Db, codes: () => string[]) {
  if (db.get(SPLIT)) return;
  const known = db.get('join') ? codes() : [];
  db.setAll({
    [SPLIT]: String(Date.now()),
    ...(known.length && Object.fromEntries(BOARDS.map((g) => [before(g), JSON.stringify(known)]))),
  });
}
/** Until when the sign-ins of players count for everything. */
export const splitAt = (db: Db) => Number(db.get(SPLIT) ?? 0);

export class Doors {
  private db: Db;
  private auth: Auth;
  constructor(db: Db, auth: Auth) {
    this.db = db;
    this.auth = auth;
    for (const g of BOARDS) if (!db.get('join_' + g)) db.set('join_' + g, code(JOIN_LENGTH));
  }

  code(g: Board) {
    return this.db.get('join_' + g)!;
  }
  /** The codes from before that still open this game. */
  old(g: Board): string[] {
    return JSON.parse(this.db.get(before(g)) ?? '[]');
  }
  isJoin(g: Board, value: unknown) {
    return [this.code(g), ...this.old(g)].some((c) => same(clean(value), c));
  }
  /** The game that has exactly this code, to tell somebody who is at the wrong door. */
  whose(value: unknown): Board | undefined {
    return BOARDS.find((g) => same(clean(value), this.code(g)));
  }
  /** Everybody who joined this game has to join again, and nobody else. */
  newCode(g: Board) {
    this.db.set('join_' + g, code(JOIN_LENGTH));
    this.db.unset(before(g));
    this.db.dropRole(`player:${g}`);
  }

  hasOwn(g: Board) {
    return this.db.get('lead_' + g) !== null;
  }
  /** A code that leads this game only; empty takes it away. Whoever came in with the one before is signed out. */
  async setOwn(g: Board, secret: string) {
    if (secret) {
      const salt = randomBytes(16).toString('hex');
      this.db.set('lead_' + g, salt + ':' + (await hashed(secret, salt)));
    } else this.db.unset('lead_' + g);
    this.db.dropRole(`host:${g}`);
  }
  async whoLeads(g: Board, secret: string): Promise<'lead' | 'host' | null> {
    const own = this.db.get('lead_' + g);
    const [salt = '', hash = ''] = own?.split(':') ?? [];
    if (own && same(await hashed(secret, salt), hash) && this.db.get('lead_' + g) === own) return 'host';
    return (await this.auth.isLead(secret)) ? 'lead' : null;
  }

  private row(token: string | undefined, role: TokenRow['role']) {
    const row = this.auth.who(token);
    return row?.role === role ? row : null;
  }
  leads(g: Board, jar: Record<string, string>): (Way & { how: 'lead' | 'host' }) | null {
    const token = jar['rwi_lead_' + g];
    const lead = this.row(token, `lead:${g}`);
    if (lead) return { how: 'lead', name: lead.name, hash: lead.hash };
    const host = this.row(token, `host:${g}`);
    return host && { how: 'host', hash: host.hash };
  }
  isOut(g: Board, jar: Record<string, string>) {
    return jar['rwi_lead_' + g] === OUT;
  }
  plays(g: Board, jar: Record<string, string>) {
    return this.row(jar['rwi_player_' + g], `player:${g}`);
  }
  /** A sign-in of a player from the time when there was one code for everything. */
  fromBefore(g: Board, row: TokenRow | null) {
    return !!row && this.old(g).length > 0 && (row.role === 'player:before' || (row.role === 'player' && row.created < splitAt(this.db)));
  }
}

interface Means {
  doors: Doors;
  db: Db;
  auth: Auth;
  url: string;
  version: string;
  account: DoorView['account'];
  cookie: (c: Ctx, name: string, value: string, days?: number, tls?: boolean) => string;
  guess: (c: Ctx, what: 'lead' | 'join', right: () => boolean | Promise<boolean>, message: string) => Promise<unknown>;
  /** Who leads here, also with the sign-in of the role-playing game. */
  leader: (g: Board, c: Ctx) => Way | null;
  /** Belongs the installation to this account? */
  owns: (account: string) => boolean;
  helper: Partial<Record<Board, () => boolean>>;
  isTableCode: (value: unknown) => boolean;
  names: Record<Board, string>;
}

export function doorRoutes(m: Means): Record<string, Handler> {
  const { doors, auth } = m;
  const of = (g: Board): Record<string, Handler> => {
    const need = (c: Ctx, installation = false): Way => {
      const way = m.leader(g, c);
      if (!way) throw new Refused(401, 'Bitte als Spielleitung anmelden.');
      if (installation && way.how !== 'lead') throw new Refused(403, 'Das geht nur mit dem Leitungscode oder Konto der ganzen App.');
      return way;
    };
    /** The body, from somebody who still leads when it has arrived. */
    const from = async (c: Ctx, installation = false) => {
      need(c, installation);
      const b = await readJson(c.req);
      return { b, way: need(c, installation) };
    };
    const path = `/api/${g}`;
    return {
      [`POST ${path}/join`]: async (c) => {
        const b = await readJson(c.req);
        const other = doors.whose(b.code);
        const wrong =
          other && other !== g
            ? `Dieser Code gehört zu ${m.names[other]}.`
            : m.isTableCode(b.code)
              ? 'Dieser Code gehört zu Dungeons & Dragons.'
              : 'Diesen Beitrittscode gibt es nicht.';
        await m.guess(c, 'join', () => doors.isJoin(g, b.code), wrong);
        json(c.res, 200, {}, { 'set-cookie': m.cookie(c, 'rwi_player_' + g, auth.issue(`player:${g}`)) });
      },
      [`GET ${path}/leitung`]: (c) => {
        const way = m.leader(g, c);
        const view: DoorView = {
          setUp: auth.isSetUp,
          account: m.account && { ...m.account, url: `${m.account.url}?zu=${g}` },
          version: m.version,
          in: way && {
            how: way.how,
            join: { code: doors.code(g), url: m.url },
            before: doors.old(g).length > 0,
            own: doors.hasOwn(g),
            helper: m.helper[g]?.() ?? null,
          },
        };
        json(c.res, 200, view);
      },
      [`POST ${path}/leitung/login`]: async (c) => {
        const secret = String((await readJson(c.req)).code ?? '').slice(0, 100);
        let how: 'lead' | 'host' | null = null;
        await m.guess(c, 'lead', async () => !!(how = await doors.whoLeads(g, secret)), 'Der Leitungscode stimmt nicht.');
        json(c.res, 200, {}, { 'set-cookie': m.cookie(c, 'rwi_lead_' + g, auth.issue(`${how!}:${g}`)) });
      },
      /** Only this game: the role-playing game and the others stay open in this browser. */
      [`POST ${path}/leitung/logout`]: async (c) => {
        await readJson(c.req);
        const way = doors.leads(g, cookies(c.req));
        if (way) m.db.dropToken(way.hash);
        json(c.res, 200, {}, { 'set-cookie': m.cookie(c, 'rwi_lead_' + g, OUT) });
      },
      [`POST ${path}/leitung/join-code`]: async (c) => {
        await from(c);
        doors.newCode(g);
        json(c.res, 200, {});
      },
      [`POST ${path}/leitung/code`]: async (c) => {
        const { b } = await from(c, true);
        const secret = String(b.code ?? '');
        if (secret && (secret.length < 8 || secret.length > 100)) throw new Refused(400, 'Der Code braucht mindestens 8 Zeichen.');
        if (secret && (await auth.isLead(secret)))
          throw new Refused(400, 'Das ist schon der Leitungscode der ganzen App. Nimm einen anderen.');
        need(c, true);
        await doors.setOwn(g, secret);
        json(c.res, 200, {});
      },
      // a helper also gets to read the secrets of the role-playing game, so the code of one board game is not enough
      ...(m.helper[g] && {
        [`POST ${path}/leitung/pairing`]: async (c: Ctx) => {
          const { way } = await from(c, true);
          json(c.res, 200, { code: auth.startPairing('page', way.how === 'lead' && !!way.name && m.owns(way.name)) });
        },
      }),
    };
  };
  return Object.assign({}, ...BOARDS.map(of));
}
