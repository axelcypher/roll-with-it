/**
 * The last way out: a paid API, asked only when no other helper answered. The game master chooses which one, or none;
 * it never changes to the other one by itself. They share one hard limit per evening, and every trouble ends in silence,
 * because the table works without them.
 */
import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import { GIVE_UP_MS, type PushWay, type Request, type Verdict } from './broker.ts';
import type { Db } from './db.ts';
import { ACTION_SCHEMA, GUIDE, IDEA_SCHEMA } from './guide.ts';

export interface VendorConfig {
  vendor: 'anthropic' | 'openai';
  key: string;
  model: string;
  url?: string;
}
export interface PaidConfig {
  vendors: VendorConfig[]; // to choose from
  cap: number; // dollars per evening, for all of them together
  memory?: boolean; // also send what happened before; every question costs more then
}
export interface PaidState {
  offers: { name: string; from: number; to: number }[]; // dollars for a long evening
  chosen: string | null; // null: none is asked
  spent: number;
  cap: number;
  full: boolean; // the limit of this evening is reached
  trouble: boolean; // the chosen one refused the last call, it is tried again later
}

/** Dollars per million tokens, in and out. Without a price nothing can be limited, so other models are not accepted. */
const PRICES: Record<VendorConfig['vendor'], Record<string, [number, number]>> = {
  anthropic: { 'claude-opus-5-6': [4.4, 22], 'claude-sonnet-5-6': [2.2, 11] },
  openai: { 'gpt-6.3-astra': [8.8, 44] }, // with the 10 % for processing in one region
};
const NAMES = { anthropic: 'Claude API', openai: 'OpenAI API' };
const CACHE_WRITE = 1.25; // the dearest kind of input
const MAX_OUT = 6000;
const TIMEOUT_MS = 45_000;
const MIN_TIME_MS = 10_000; // less is not worth a call
const OVERHEAD = 3000; // tokens for the schema and the frame around the texts
const NEVER_LEFT = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT'];
const HALF_DAY = 12 * 3_600_000;

/** An evening goes from noon to noon (UTC), so midnight does not start a new budget. */
const eveningOf = (now: number) => new Date(now - HALF_DAY).toISOString().slice(0, 10);

/** The vendor answered with an error, or the way there is broken. */
class CallError extends Error {
  status?: number;
  constructor(cause: unknown, status?: number) {
    super(status ? `HTTP ${status}` : 'no connection or no answer in time', { cause });
    this.status = status;
  }
  /** Only what was surely not charged: refused, or never sent. */
  get free() {
    if (this.status) return this.status < 500;
    for (let x = this.cause; x instanceof Error; x = x.cause) if (NEVER_LEFT.includes((x as NodeJS.ErrnoException).code ?? '')) return true;
    return false;
  }
}
interface Reply {
  input: number; // tokens at the normal price
  output: number;
  text: string | null; // null: stopped before the end or declined
}
type Call = (user: string, schema: object, signal: AbortSignal) => Promise<Reply>;

function anthropic(cfg: VendorConfig): Call {
  // no second try by itself: each one costs, and the table does not wait
  const client = new Anthropic({
    apiKey: cfg.key,
    baseURL: cfg.url ?? 'https://api.anthropic.com',
    maxRetries: 0,
    timeout: TIMEOUT_MS,
    logLevel: 'off',
  });
  return async (user, schema, signal) => {
    try {
      const r = await client.messages.create(
        {
          model: cfg.model,
          max_tokens: MAX_OUT,
          system: GUIDE,
          messages: [{ role: 'user', content: user }],
          output_config: { effort: 'low', format: jsonSchemaOutputFormat(schema as never) },
        },
        { signal },
      );
      const u = r.usage;
      return {
        input: u.input_tokens + (u.cache_creation_input_tokens ?? 0) * CACHE_WRITE + (u.cache_read_input_tokens ?? 0),
        output: u.output_tokens,
        text: r.stop_reason === 'end_turn' ? r.content.map((b) => (b.type === 'text' ? b.text : '')).join('') : null,
      };
    } catch (e) {
      throw new CallError(e, e instanceof Anthropic.APIError ? e.status : undefined);
    }
  };
}

/** Limits of length are checked by the app anyway, and not every API takes them in a schema. */
const plain = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(plain);
  if (!v || typeof v !== 'object') return v;
  const kept = Object.entries(v).filter(([k]) => !['maxLength', 'minItems', 'maxItems'].includes(k));
  return Object.fromEntries(kept.map(([k, x]) => [k, plain(x)]));
};

function openai(cfg: VendorConfig): Call {
  return async (user, schema, signal) => {
    let status: number | undefined;
    try {
      const res = await fetch(`${cfg.url ?? 'https://api.openai.com'}/v1/responses`, {
        method: 'POST',
        headers: { authorization: `Bearer ${cfg.key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: cfg.model,
          store: false,
          service_tier: 'default',
          max_output_tokens: MAX_OUT,
          reasoning: { effort: 'low' },
          input: [
            { role: 'system', content: GUIDE },
            { role: 'user', content: user },
          ],
          text: { format: { type: 'json_schema', name: 'antwort', strict: true, schema: plain(schema) } },
        }),
        signal,
      });
      if (!res.ok) {
        status = res.status;
        await res.body?.cancel();
        throw new Error('refused');
      }
      const r = (await res.json()) as {
        status: string;
        usage: { input_tokens: number; output_tokens: number };
        output: { type: string; content?: { type: string; text?: string }[] }[];
      };
      const text = r.output
        .filter((o) => o.type === 'message')
        .flatMap((o) => o.content ?? [])
        .map((c) => (c.type === 'output_text' ? c.text : ''))
        .join('');
      return {
        input: r.usage.input_tokens * CACHE_WRITE,
        output: r.usage.output_tokens,
        text: r.status === 'completed' && text ? text : null,
      };
    } catch (e) {
      throw new CallError(e, status);
    }
  };
}

interface Vendor {
  name: string;
  price: [number, number];
  call: Call;
  restUntil: number;
  useless: number; // answers in a row that could not be used
}

/** The guide and what usually comes with a question. */
const USUAL_BYTES = Buffer.byteLength(GUIDE) + 6000;
/** What a long evening costs: about 90 questions with 5000 tokens each, 3000 more with the history, and `out` tokens per answer. */
const longEvening = (v: Vendor, out: number, memory: boolean) => (90 * ((memory ? 8000 : 5000) * v.price[0] + out * v.price[1])) / 1e6;

export class Paid implements PushWay {
  readonly last = true;
  private vendors: Vendor[];
  private cap: number;
  private memory: boolean;
  private busy = new Set<Request['kind']>();
  private db: Db;
  private answer: (name: string, id: string, raw: Record<string, unknown>) => Verdict;
  private changed: () => void;

  constructor(db: Db, cfg: PaidConfig, answer: Paid['answer'], changed: () => void) {
    if (!Number.isFinite(cfg.cap) || cfg.cap < 0) throw new Error('PAID_LIMIT must be a number of dollars');
    this.vendors = cfg.vendors.flatMap((v) => {
      const price = PRICES[v.vendor][v.model];
      const wrong = !price
        ? `the model must be one of ${Object.keys(PRICES[v.vendor]).join(', ')}`
        : !/^[\x21-\x7e]+$/.test(v.key)
          ? 'the key has characters that no key has'
          : '';
      if (wrong || !price) {
        console.error(`${NAMES[v.vendor]} stays off: ${wrong}`); // the other one still works
        return [];
      }
      return [{ name: NAMES[v.vendor], price, call: { anthropic, openai }[v.vendor](v), restUntil: 0, useless: 0 }];
    });
    this.db = db;
    this.cap = cfg.cap;
    this.memory = !!cfg.memory;
    this.answer = answer;
    this.changed = changed;
  }

  get name() {
    return this.chosen?.name ?? 'Bezahlte API';
  }
  private get chosen() {
    const name = this.db.get('paid_choice');
    return this.vendors.find((v) => v.name === name);
  }
  /** False: there is no API of this name. */
  choose(name: string | null) {
    if (name !== null && !this.vendors.some((v) => v.name === name)) return false;
    this.db.set('paid_choice', name ?? '');
    this.changed();
    return true;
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
  private worst(v: Vendor, bytes: number) {
    return ((bytes + OVERHEAD) * CACHE_WRITE * v.price[0] + MAX_OUT * v.price[1]) / 1e6;
  }
  private fits(v: Vendor, bytes: number) {
    return this.spent() + this.worst(v, bytes) <= this.cap;
  }
  private textOf(r: Request) {
    return JSON.stringify(this.memory ? r.data : { ...r.data, verlauf: undefined });
  }
  private sizeOf(r: Request) {
    return Buffer.byteLength(GUIDE + this.textOf(r));
  }

  get state(): PaidState | null {
    if (!this.vendors.length) return null;
    const v = this.chosen;
    return {
      offers: this.vendors.map((x) => ({
        name: x.name,
        from: Math.floor(longEvening(x, 900, this.memory)),
        to: Math.ceil(longEvening(x, 1500, this.memory)),
      })),
      chosen: v?.name ?? null,
      spent: this.spent(),
      cap: this.cap,
      full: !!v && !this.fits(v, USUAL_BYTES),
      trouble: !!v && Date.now() < v.restUntil,
    };
  }
  /** One call of a kind at a time: whoever changes the plan meanwhile gets an answer to the newest one only. */
  ready(r?: Request) {
    const v = this.chosen;
    return !!v && Date.now() >= v.restUntil && this.fits(v, r ? this.sizeOf(r) : USUAL_BYTES) && !(r && this.busy.has(r.kind));
  }

  async push(r: Request) {
    const v = this.chosen;
    const left = r.at + GIVE_UP_MS - Date.now();
    if (!v || !this.ready(r) || left < MIN_TIME_MS) throw new Error('not now');
    this.busy.add(r.kind);
    const gone = new AbortController();
    const watch = setInterval(() => (r.closed || this.chosen !== v) && gone.abort(), 250);
    try {
      const signal = AbortSignal.any([gone.signal, AbortSignal.timeout(Math.min(TIMEOUT_MS, left))]);
      if (!(await this.ask(v, r, signal))) throw new Error('no answer');
    } finally {
      clearInterval(watch);
      this.busy.delete(r.kind);
      this.changed();
    }
  }

  private async ask(v: Vendor, r: Request, signal: AbortSignal): Promise<boolean> {
    // booked before the call, so that neither a restart nor anything else at the same moment gets past the limit
    const evening = eveningOf(Date.now());
    const held = this.worst(v, this.sizeOf(r));
    this.book(evening, held);
    try {
      const reply = await v.call(this.textOf(r), r.kind === 'einfall' ? IDEA_SCHEMA : ACTION_SCHEMA, signal);
      const cost = (reply.input * v.price[0] + reply.output * v.price[1]) / 1e6;
      if (Number.isFinite(cost)) this.book(evening, cost - held); // without numbers the highest price stays
      if (reply.text == null) throw new Error('stopped early');
      const parsed = JSON.parse(reply.text) as Record<string, unknown>;
      const verdict = this.answer(v.name, r.id, r.kind === 'einfall' ? { einfall: parsed } : { ausgaenge: parsed });
      if (verdict.status === 'ungueltig') throw new Error(`not usable: ${verdict.feld}`);
      v.useless = 0;
      return true;
    } catch (e) {
      if (e instanceof CallError) {
        if (e.free) this.book(evening, -held);
        // a wrong key or an empty credit does not heal within a minute; a plan that was dropped says nothing about the vendor
        if (e.status || !(r.closed || this.chosen !== v))
          v.restUntil = Date.now() + (e.status && e.status < 500 && e.status !== 429 ? 10 : 1) * 60_000;
      } else if (++v.useless >= 2) {
        v.useless = 0;
        v.restUntil = Date.now() + 5 * 60_000;
      }
      // neither the key nor what was said at the table belongs in the log
      if (!r.closed) console.error(`${v.name}:`, e instanceof SyntaxError ? 'no valid JSON' : e instanceof Error ? e.message : 'error');
      return false;
    }
  }
}
