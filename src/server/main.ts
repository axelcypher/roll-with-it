import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from './app.ts';
import { Db } from './db.ts';

const env = process.env;
/** A secret comes from NAME or from the file in NAME_FILE. */
const secret = (name: string) => (env[name + '_FILE'] ? readFileSync(env[name + '_FILE']!, 'utf8') : (env[name] ?? '')).trim();
const root = resolve(import.meta.dirname, '../..');

const db = new Db(env.DATABASE_PATH || resolve(root, 'data/table.db'));
if (secret('API_KEY') && secret('API_KEY').length < 20) throw new Error('API_KEY needs at least 20 characters');
/** The paid APIs in the order in which they are asked. The table works without them, so nothing here stops the start. */
const paidVendors = (['anthropic', 'openai'] as const).flatMap((vendor) => {
  const name = `PAID_${vendor.toUpperCase()}_KEY`;
  try {
    const key = secret(name);
    const model = env[`PAID_${vendor.toUpperCase()}_MODEL`] || { anthropic: 'claude-opus-5-6', openai: 'gpt-6.2-sol' }[vendor];
    return key ? [{ vendor, key, model }] : [];
  } catch {
    console.error(`${name}_FILE cannot be read, this paid API stays off`);
    return [];
  }
});
const app = createApp(db, {
  dist: resolve(root, 'dist'),
  version: JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version,
  apiKey: secret('API_KEY'),
  setupCode: secret('SETUP_CODE'),
  publicUrl: (env.PUBLIC_URL ?? '').replace(/\/$/, ''),
  trustProxy: env.TRUST_PROXY === '1',
  modelDir: env.SPEECH_MODEL_DIR ?? '',
  threads: Number(env.SPEECH_THREADS) || 4,
  eventHelper: env.EVENT_HELPER_NAME || 'KI',
  paid: paidVendors.length ? { vendors: paidVendors, cap: Number(env.PAID_LIMIT || 5) } : undefined,
  clientHeader: (env.CLIENT_HEADER || 'x-mcp-agent').toLowerCase(),
});
if (!secret('SETUP_CODE') && !app.auth.isSetUp) console.log(`Setup code for the game master page: ${app.auth.setupCode}`);
app.ears.prepare();
const port = Number(env.PORT) || 8080;
app.server.listen(port, () => console.log(`Roll with It on port ${port}`));

for (const signal of ['SIGTERM', 'SIGINT'] as const)
  process.on(signal, () => {
    app.close();
    db.close();
    process.exit(0);
  });
