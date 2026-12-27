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
let paidKey = '';
try {
  paidKey = secret('PAID_API_KEY');
} catch {
  console.error('The paid helper stays off: PAID_API_KEY_FILE cannot be read'); // the table works without it
}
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
  paid: paidKey
    ? {
        key: paidKey,
        name: env.PAID_HELPER_NAME || 'Claude API',
        model: env.PAID_MODEL || 'claude-opus-5-6',
        cap: Number(env.PAID_LIMIT || 5),
      }
    : undefined,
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
