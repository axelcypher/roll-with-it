/** What every route needs: answers, bodies and cookies. */
import type { IncomingMessage, ServerResponse } from 'node:http';

export const HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'permissions-policy': 'microphone=(self), camera=(self), geolocation=()',
  'content-security-policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};

/** The answer is a no that the page may show. */
export class Refused extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export type Ctx = { req: IncomingMessage; res: ServerResponse; url: URL; ip: string };
export type Handler = (ctx: Ctx) => Promise<unknown> | unknown;

export const json = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string | string[]> = {}) => {
  res.writeHead(status, { ...HEADERS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
};
export const body = async (req: IncomingMessage, max: number): Promise<Buffer> => {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > max) throw new Refused(413, 'Zu groß');
    parts.push(chunk);
  }
  return Buffer.concat(parts);
};

export const readJson = async (req: IncomingMessage, max = 64 * 1024): Promise<Record<string, unknown>> => {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new Refused(415, 'JSON erwartet');
  try {
    const v = JSON.parse((await body(req, max)).toString('utf8'));
    if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  } catch (e) {
    if (e instanceof Refused) throw e;
  }
  throw new Refused(400, 'Das ist kein gültiges JSON');
};

export const cookies = (req: IncomingMessage) =>
  Object.fromEntries((req.headers.cookie ?? '').split(/; */).map((c) => c.split('=') as [string, string]));
