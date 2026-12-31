/** MCP events: signed webhooks (Standard Webhooks) to an address that a client gave when it subscribed. */
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList, isIPv6 } from 'node:net';
import { same } from './auth.ts';
import type { PushWay, Request } from './broker.ts';
import type { Db, SubRow } from './db.ts';
import { type Memory, latest } from './history.ts';

export const EVENT = 'tisch.anfrage';
const DAY = 86_400_000;
const HOUR = 3_600_000;
const TIMEOUT = 10_000;
const MEMORY = 4000; // characters; whoever gets events can also read the table

export class DeliveryError extends Error {
  reason: string;
  gone: boolean;
  constructor(message: string, reason = 'unreachable', gone = false) {
    super(message);
    this.reason = reason;
    this.gone = gone;
  }
}
export class ParamError extends Error {}

const PRIVATE = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const)
  PRIVATE.addSubnet(net, bits, 'ipv4');
const PUBLIC6 = new BlockList();
PUBLIC6.addSubnet('2000::', 3, 'ipv6');
const PRIVATE6 = new BlockList();
for (const [net, bits] of [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
] as const)
  PRIVATE6.addSubnet(net, bits, 'ipv6');

export const isPublic = (ip: string) =>
  isIPv6(ip) ? PUBLIC6.check(ip, 'ipv6') && !PRIVATE6.check(ip, 'ipv6') : !PRIVATE.check(ip, 'ipv4');

export function signingKey(secret: unknown): Buffer {
  const m = typeof secret === 'string' && secret.match(/^whsec_([A-Za-z0-9+/]+={0,2})$/);
  const key = m ? Buffer.from(m[1]!, 'base64') : Buffer.alloc(0);
  if (key.length < 24 || key.length > 64) throw new ParamError('delivery.secret must be whsec_ and base64 of 24 to 64 bytes');
  return key;
}
export const sign = (keys: Buffer[], id: string, stamp: string, body: string) =>
  keys.map((k) => 'v1,' + createHmac('sha256', k).update(`${id}.${stamp}.${body}`).digest('base64')).join(' ');

export function checkUrl(value: unknown): URL {
  let u: URL;
  try {
    u = new URL(String(value));
  } catch {
    throw new ParamError('delivery.url is not valid');
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.hash)
    throw new ParamError('delivery.url must be an absolute https address without credentials or fragment');
  return u;
}

async function publicAddress(host: string) {
  const found = await lookup(host.replace(/^\[|\]$/g, ''), { all: true }).catch(() => {
    throw new DeliveryError(`${host} lässt sich nicht auflösen`, 'dns_failed');
  });
  if (!found.length || !found.every((a) => isPublic(a.address)))
    throw new DeliveryError(`${host} zeigt auf keine öffentliche Adresse`, 'address_not_allowed');
  return found.find((a) => a.family === 4) ?? found[0]!;
}

type Target = Pick<SubRow, 'id' | 'url' | 'secret' | 'old_secret' | 'old_until'>;
/** Posts one signed object. Connects to the address that was checked and never follows a redirect. */
export async function post(sub: Target, eventId: string, payload: unknown): Promise<string> {
  const url = checkUrl(sub.url);
  const address = await publicAddress(url.hostname);
  const body = JSON.stringify(payload);
  const keys = [signingKey(sub.secret)];
  if (sub.old_secret && (sub.old_until ?? 0) > Date.now()) keys.push(signingKey(sub.old_secret));
  const stamp = String(Math.floor(Date.now() / 1000));
  return new Promise((done, fail) => {
    const req = request(
      {
        host: address.address,
        family: address.family,
        servername: url.hostname,
        port: url.port || 443,
        path: url.pathname + url.search,
        method: 'POST',
        timeout: TIMEOUT,
        headers: {
          host: url.host,
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body),
          'webhook-id': eventId,
          'webhook-timestamp': stamp,
          'webhook-signature': sign(keys, eventId, stamp, body),
          'x-mcp-subscription-id': sub.id,
        },
      },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (text.length < 65_536 ? (text += c) : res.destroy()));
        res.on('error', () => fail(new DeliveryError(`${url.hostname}: Antwort abgebrochen`)));
        res.on('end', () => {
          const status = res.statusCode ?? 0;
          if (status >= 200 && status < 300) done(text);
          else fail(new DeliveryError(`${url.hostname} antwortet mit HTTP ${status}`, 'http_error', status === 410));
        });
      },
    );
    req.on('timeout', () => req.destroy(new DeliveryError(`${url.hostname} antwortet nicht`, 'timeout')));
    req.on('error', (e) => fail(e instanceof DeliveryError ? e : new DeliveryError(`${url.hostname}: nicht erreichbar`)));
    req.end(body);
  });
}

export class Events implements PushWay {
  private checked = new Map<string, number>();
  private db: Db;
  readonly name: string;
  private post: typeof post;
  constructor(db: Db, name: string, send: typeof post = post) {
    this.db = db;
    this.name = name;
    this.post = send;
  }

  ready() {
    return this.db.subs().length > 0;
  }

  async push(r: Request) {
    const verlauf = r.data.verlauf as Memory | undefined;
    await this.send(r.id, verlauf ? { ...r.data, verlauf: latest(verlauf, MEMORY) } : r.data, r.at);
  }
  async send(id: string, data: object, at = Date.now()) {
    const payload = { eventId: id, name: EVENT, timestamp: new Date(at).toISOString(), data, cursor: null };
    const results = await Promise.allSettled(
      this.db.subs().map(async (sub) => {
        try {
          await this.post(sub, id, payload);
          this.db.subError(sub.id, null);
        } catch (e) {
          this.db.subError(sub.id, e instanceof Error ? e.message : 'Fehler');
          if (e instanceof DeliveryError && e.gone) this.db.dropSub(sub.id);
          throw e;
        }
      }),
    );
    if (!results.some((x) => x.status === 'fulfilled')) throw new DeliveryError('kein Abo erreichbar');
  }

  private read(client: string, p: Record<string, unknown>) {
    if (p.name !== EVENT) throw new ParamError(`unknown event ${String(p.name).slice(0, 60)}`);
    const args = (p.arguments ?? {}) as object;
    if (typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length) throw new ParamError('arguments must be empty');
    const delivery = p.delivery as Record<string, unknown> | undefined;
    if (!delivery || typeof delivery !== 'object' || (delivery.mode ?? 'webhook') !== 'webhook')
      throw new ParamError('delivery.mode must be webhook');
    const url = checkUrl(delivery.url).href;
    const id =
      'sub_' +
      createHash('sha256')
        .update(JSON.stringify([client, url, EVENT]))
        .digest('hex')
        .slice(0, 32);
    return { id, url, secret: delivery.secret };
  }

  async subscribe(client: string, p: Record<string, unknown>) {
    const { id, url, secret } = this.read(client, p);
    signingKey(secret);
    const ttl = p.ttlMs === undefined ? 7 * DAY : p.ttlMs === null ? 30 * DAY : p.ttlMs;
    if (typeof ttl !== 'number' || !(ttl > 0)) throw new ParamError('ttlMs must be a positive number or null');
    const old = this.db.sub(id);
    if ((this.checked.get(id) ?? 0) < Date.now()) {
      if (!old && this.db.subs().length >= 10) throw new ParamError('too many subscriptions');
      const challenge = randomBytes(24).toString('base64url');
      const answer = await this.post(
        { id, url, secret: String(secret), old_secret: null, old_until: null },
        'msg_verification_' + randomBytes(8).toString('hex'),
        { type: 'verification', challenge },
      );
      let echo: unknown;
      try {
        echo = JSON.parse(answer).challenge;
      } catch {
        echo = null;
      }
      if (typeof echo !== 'string' || !same(echo, challenge))
        throw new DeliveryError('Bestätigung der Adresse ist falsch', 'challenge_failed');
      this.checked.set(id, Date.now() + HOUR);
    }
    const until = Date.now() + Math.max(HOUR, Math.min(ttl, 30 * DAY));
    const rotated = !!old && old.secret !== secret;
    this.db.saveSub({
      id,
      client,
      url,
      secret: String(secret),
      old_secret: rotated ? old.secret : (old?.old_secret ?? null),
      old_until: rotated ? Date.now() + 600_000 : (old?.old_until ?? null),
      until,
      error: null,
    });
    return { id, refreshBefore: new Date(until).toISOString(), cursor: null, truncated: false };
  }

  unsubscribe(client: string, p: Record<string, unknown>) {
    this.db.dropSub(this.read(client, p).id);
    return {};
  }
}
