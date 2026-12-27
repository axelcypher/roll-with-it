/**
 * The last way out: a paid API, asked only when no other helper answered. It has a hard limit per evening, and every
 * trouble with it ends in silence, because the table works without it.
 */
import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import type { PushWay, Request, Verdict } from './broker.ts';
import type { Db } from './db.ts';
import { ACTION_SCHEMA, GUIDE, IDEA_SCHEMA } from './guide.ts';

export interface PaidConfig {
  key: string;
  name: string; // how it is called at the table
  model: string;
  cap: number; // dollars per evening
  url?: string;
}
export interface PaidState {
  name: string;
  on: boolean;
  spent: number;
  cap: number;
  full: boolean; // the limit of this evening is reached
  trouble: boolean; // the last call was refused, it is tried again later
}

/** Dollars per million tokens, in and out. Without a price nothing can be limited, so other models are not accepted. */
const PRICES: Record<string, [number, number]> = {
  'claude-opus-5-6': [4, 20],
  'claude-sonnet-5-6': [2, 10],
};
const MAX_OUT = 6000;
const TIMEOUT_MS = 45_000;
const OVERHEAD = 3000; // tokens for the schema and the frame around the texts
const NEVER_LEFT = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT'];
const HALF_DAY = 12 * 3_600_000;

/** An evening goes from noon to noon (UTC), so midnight does not start a new budget. */
const eveningOf = (now: number) => new Date(now - HALF_DAY).toISOString().slice(0, 10);

function neverLeft(e: unknown) {
  for (let x = e; x instanceof Error; x = x.cause) if (NEVER_LEFT.includes((x as NodeJS.ErrnoException).code ?? '')) return true;
  return false;
}

export class Paid implements PushWay {
  readonly last = true;
  readonly name: string;
  private client: Anthropic;
  private price: [number, number];
  private restUntil = 0;
  private busy = false;
  private db: Db;
  private cfg: PaidConfig;
  private answer: (id: string, raw: Record<string, unknown>) => Verdict;
  private changed: () => void;

  constructor(db: Db, cfg: PaidConfig, answer: Paid['answer'], changed: () => void) {
    const price = PRICES[cfg.model];
    if (!price) throw new Error(`PAID_MODEL must be one of ${Object.keys(PRICES).join(', ')}`);
    if (!Number.isFinite(cfg.cap) || cfg.cap < 0) throw new Error('PAID_LIMIT must be a number of dollars');
    if (!/^[\x21-\x7e]+$/.test(cfg.key)) throw new Error('PAID_API_KEY has characters that no key has');
    this.db = db;
    this.cfg = cfg;
    this.name = cfg.name;
    this.price = price;
    this.answer = answer;
    this.changed = changed;
    // no second try by itself: each one costs, and the table does not wait
    this.client = new Anthropic({
      apiKey: cfg.key,
      baseURL: cfg.url ?? 'https://api.anthropic.com',
      maxRetries: 0,
      timeout: TIMEOUT_MS,
      logLevel: 'off',
    });
  }

  private get on() {
    return this.db.get('paid_off') !== '1';
  }
  turn(on: boolean) {
    this.db.set('paid_off', on ? '0' : '1');
    this.changed();
  }
  private spent(evening = eveningOf(Date.now())) {
    const [day, dollars] = (this.db.get('paid_spent') ?? '').split(' ');
    return day === evening ? Number(dollars) : 0;
  }
  /** Books on the evening on which the call began; a call from the evening before no longer matters. */
  private book(evening: string, dollars: number) {
    if (evening !== eveningOf(Date.now())) return;
    this.db.set('paid_spent', `${evening} ${Math.max(0, this.spent(evening) + dollars).toFixed(6)}`);
  }
  /** The most that a call can cost. A token has at least one byte, German text about three. */
  private worst(bytes: number) {
    return ((bytes + OVERHEAD) * this.price[0] + MAX_OUT * this.price[1]) / 1e6;
  }
  private fits(bytes: number) {
    return this.spent() + this.worst(bytes) <= this.cfg.cap;
  }

  get state(): PaidState {
    return {
      name: this.name,
      on: this.on,
      spent: this.spent(),
      cap: this.cfg.cap,
      full: !this.fits(0),
      trouble: Date.now() < this.restUntil,
    };
  }
  /** One call at a time: whoever changes the plan meanwhile gets an answer to the newest one only. */
  ready(r?: Request) {
    return this.on && Date.now() >= this.restUntil && this.fits(r ? this.sizeOf(r) : 0) && !(r && this.busy);
  }
  private sizeOf(r: Request) {
    return Buffer.byteLength(GUIDE + JSON.stringify(r.data));
  }

  async push(r: Request) {
    if (!this.ready(r)) throw new Error('not now');
    this.busy = true;
    // booked before the call, so that neither a restart nor a second call at the same moment gets past the limit
    const evening = eveningOf(Date.now());
    const held = this.worst(this.sizeOf(r));
    this.book(evening, held);
    try {
      const reply = await this.client.messages.create({
        model: this.cfg.model,
        max_tokens: MAX_OUT,
        system: GUIDE,
        messages: [{ role: 'user', content: JSON.stringify(r.data) }],
        output_config: {
          effort: 'low',
          format: jsonSchemaOutputFormat((r.kind === 'einfall' ? IDEA_SCHEMA : ACTION_SCHEMA) as never),
        },
      });
      const u = reply.usage;
      const input = u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0);
      this.book(evening, (input * this.price[0] + u.output_tokens * this.price[1]) / 1e6 - held);
      if (reply.stop_reason !== 'end_turn') throw new Error(`stopped: ${reply.stop_reason}`);
      const text = reply.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const verdict = this.answer(r.id, r.kind === 'einfall' ? { einfall: parsed } : { ausgaenge: parsed });
      if (verdict.status === 'ungueltig') throw new Error(`not usable: ${verdict.feld}`);
    } catch (e) {
      const status = e instanceof Anthropic.APIError ? e.status : undefined;
      // only what was surely not charged is given back: refused, or never sent
      const refused = !!status && status < 500;
      if (refused || neverLeft(e)) this.book(evening, -held);
      // a wrong key or an empty credit does not heal within a minute
      if (refused && status !== 429) this.restUntil = Date.now() + 10 * 60_000;
      else if (e instanceof Anthropic.APIError) this.restUntil = Date.now() + 60_000;
      // neither the key nor what was said at the table belongs in the log
      console.error(
        'paid helper:',
        status ? `HTTP ${status}` : e instanceof SyntaxError ? 'no valid JSON' : e instanceof Error ? e.message : 'error',
      );
      throw e;
    } finally {
      this.busy = false;
      this.changed();
    }
  }
}
