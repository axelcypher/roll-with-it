import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { BOARDS } from '../shared/doors.ts';
import type { Db, TokenRow } from './db.ts';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // nothing that looks like something else
export const code = (n: number) => Array.from({ length: n }, () => LETTERS[randomInt(LETTERS.length)]).join('');
export const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const same = (a: string, b: string) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
export const clean = (s: unknown) =>
  String(s ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

/** Beside the other work, so that somebody who tries codes does not hold up the table. */
const derive = promisify(scrypt) as (secret: string, salt: string, length: number) => Promise<Buffer>;

export const hashed = async (secret: string, salt: string) => (await derive(secret, salt, 32)).toString('hex');

export const JOIN_LENGTH = 6;
export const PAIR_MS = 10 * 60_000;
/** How long a sign-in with an account lasts: who loses the account at the provider is outside after that. */
export const ACCOUNT_MS = 7 * 86_400_000;

/** Came in with an account; for a player or a helper the name is only a name. */
const accountToken = (row: TokenRow) => row.role === 'account' || (/^lead(:|$)/.test(row.role) && row.name !== '');

interface Pairing {
  by: 'page' | 'program';
  /** May go to all games of the operator: fetched by the operator, not by somebody who only knows the code of the first game. */
  roams: boolean;
  /** The game where it was fetched; undefined for a program. */
  game?: string;
  code: string;
  until: number;
}

export class Auth {
  private pairings: Pairing[] = [];
  private db: Db;
  /** Whoever knows this code may set the code of the game master: once at the start, or again when it is forgotten. */
  readonly setupCode: string;
  private id: string;
  constructor(db: Db, setupCode = '', id = '') {
    this.db = db;
    this.id = id;
    this.setupCode = clean(setupCode) || db.get('setup') || code(12);
    if (!setupCode) db.set('setup', this.setupCode);
    if (setupCode && this.setupCode.length < 8) throw new Error('SETUP_CODE needs at least 8 letters (A to Z) or digits');
    if (!db.get('join')) db.set('join', code(JOIN_LENGTH));
    db.dropOldTokens(Date.now() - 120 * 86_400_000);
  }

  get isSetUp() {
    return this.db.get('lead') != null;
  }
  isSetup(value: unknown) {
    return same(clean(value), this.setupCode);
  }
  /** Sets the code and signs every other device out, the helpers too: they get to read the secrets of the scene. */
  async setLead(secret: string) {
    const salt = randomBytes(16).toString('hex');
    const hash = await derive(secret, salt, 32);
    for (const role of ['lead', 'helper', 'known', ...BOARDS.map((g) => `lead:${g}` as const)] as const) this.db.dropRole(role);
    this.db.set('lead', salt + ':' + hash.toString('hex'));
    this.pairings = [];
    this.db.unset('owner');
  }
  /**
   * Changes the code while everything goes on: only who came in with the old one is signed out, except `keep`. In the game
   * of an account that goes for the computers they connected too. False: `still` says no, now that the slow part is over.
   */
  async changeLead(secret: string, keep: string, still: () => boolean) {
    const salt = randomBytes(16).toString('hex');
    const hash = await derive(secret, salt, 32);
    if (!still()) return false;
    if (this.owner) this.db.dropHelpers(this.roaming);
    this.db.dropCodeLeads(keep);
    if (this.owner) this.pairings = this.pairings.filter((p) => p.roams);
    this.db.dropRole('known');
    this.db.set('lead', salt + ':' + hash.toString('hex'));
    return true;
  }
  /** The account that the table belongs to: the first one that signs in, until the code is set anew. */
  get owner() {
    return this.db.get('owner');
  }
  claim(account: string): boolean {
    if (!this.owner) this.db.set('owner', account);
    return this.owner === account;
  }
  /** Sign-ins with an account end when it is switched off or somebody else decides who may come in. */
  accountRules(rules: string) {
    if (this.db.get('account_rules') === rules) return;
    this.db.dropAccounts();
    this.db.set('account_rules', rules);
  }
  async isLead(secret: string): Promise<boolean> {
    const lead = this.db.get('lead') ?? '';
    const [salt, hash] = lead.split(':');
    if (!salt || !hash) return false;
    return timingSafeEqual(await derive(secret, salt, 32), Buffer.from(hash, 'hex')) && this.db.get('lead') === lead;
  }

  get joinCode() {
    return this.db.get('join')!;
  }
  isJoin(value: unknown) {
    return same(clean(value), this.joinCode);
  }
  /** A new join code; everybody who joined with the old one has to join again. Who did before `split` stays in the board games. */
  newJoinCode(split = 0) {
    this.db.keepPlayersBefore(split);
    this.db.set('join', code(JOIN_LENGTH));
    this.db.dropRole('player');
  }

  /** The codes from before stay valid: one may be on the page while a program fetches others. */
  startPairing(by: Pairing['by'] = 'page', roams = false, game?: string) {
    const open = this.pairings.filter((p) => p.until > Date.now());
    const old = open.filter((p) => p.by === by).slice(0, -4);
    this.pairings = [...open.filter((p) => !old.includes(p)), { by, roams, game, code: code(8), until: Date.now() + PAIR_MS }];
    return this.pairings.at(-1)!.code;
  }
  pair(value: unknown): Pairing | null {
    const hit = this.pairings.find((p) => p.until > Date.now() && same(clean(value), p.code));
    this.pairings = this.pairings.filter((p) => p !== hit);
    return hit ?? null;
  }
  /** Helpers that the operator connected; the others stay in the first game. */
  private get roaming(): string[] {
    return JSON.parse(this.db.get('roaming') ?? '[]');
  }
  letRoam(token: string) {
    const known = this.roaming.filter((h) => this.db.token(h)?.role === 'helper');
    this.db.set('roaming', JSON.stringify([...new Set([...known, sha(token)])]));
  }
  roams(token: string | undefined) {
    return !!token && this.roaming.includes(sha(token));
  }

  issue(role: TokenRow['role'], name = '') {
    const token = (this.id && this.id + '.') + randomBytes(32).toString('base64url');
    this.db.addToken(sha(token), role, name);
    return token;
  }
  nameOf(hash: string) {
    return this.db.token(hash)?.name ?? '';
  }
  who(token: string | undefined): TokenRow | null {
    const row = token ? this.db.token(sha(token)) : null;
    return row && accountToken(row) && row.created < Date.now() - ACCOUNT_MS ? null : row;
  }
}

const pad = (ip: string) => {
  const [head = '', tail] = ip.split('%')[0]!.split('::');
  const front = head ? head.split(':') : [];
  const back = tail ? tail.split(':') : [];
  const all = tail === undefined ? front : [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill('0'), ...back];
  return all.map((x) => parseInt(x, 16).toString(16));
};
/** The address, and with IPv6 also its network: a device can pick any of 2^64 addresses there. */
export const addressKeys = (ip: string): [device: string, net: string] => {
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(ip)?.[1];
  if (v4) return [v4, v4];
  const all = pad(ip);
  return [all.join(':'), all.slice(0, 4).join(':') + '/64'];
};

/**
 * Few wrong codes per device and more per network, so that one device can not use up the tries of all others at home.
 * The short code of the players also has a limit for everybody together.
 */
const NET = 12;
export class Limiter {
  private fails = new Map<string, number[]>();
  private each: number;
  private all: number;
  constructor(each = 8, all = Infinity) {
    this.each = each;
    this.all = all;
  }
  private recent(key: string) {
    const list = (this.fails.get(key) ?? []).filter((t) => t > Date.now() - 5 * 60_000);
    if (list.length) this.fails.set(key, list);
    else this.fails.delete(key);
    return list;
  }
  blocked([device, net]: [string, string]) {
    return this.recent(device).length >= this.each || this.recent(net).length >= this.each * NET || this.recent('*').length >= this.all;
  }
  /** Counts a try and returns how to take it back. */
  fail(address: [string, string]) {
    const now = Date.now();
    const keys = [...new Set([...address, '*'])];
    for (const key of keys) this.fails.set(key, [...this.recent(key), now]);
    return () => {
      for (const key of keys) {
        const list = this.recent(key);
        const i = list.indexOf(now);
        if (i >= 0) this.fails.set(key, list.toSpliced(i, 1));
      }
    };
  }
}
