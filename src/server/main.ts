import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createApp } from './app.ts';
import { Db } from './db.ts';

const env = process.env;
/** A secret comes from NAME or from the file in NAME_FILE. */
const secret = (name: string) => (env[name + '_FILE'] ? readFileSync(env[name + '_FILE']!, 'utf8') : (env[name] ?? '')).trim();
const root = resolve(import.meta.dirname, '../..');

const file = env.DATABASE_PATH || resolve(root, 'data/table.db');
const db = new Db(file);
if (secret('API_KEY') && secret('API_KEY').length < 20) throw new Error('API_KEY needs at least 20 characters');
/** The paid APIs to choose from. The table works without them, so nothing here stops the start. */
const paidVendors = (['anthropic', 'openai'] as const).flatMap((vendor) => {
  const name = `PAID_${vendor.toUpperCase()}_KEY`;
  try {
    const key = secret(name);
    const model = env[`PAID_${vendor.toUpperCase()}_MODEL`] || { anthropic: 'claude-opus-5-6', openai: 'gpt-6.3-astra' }[vendor];
    return key ? [{ vendor, key, model }] : [];
  } catch {
    console.error(`${name}_FILE cannot be read, this paid API stays off`);
    return [];
  }
});
const publicUrl = (env.PUBLIC_URL ?? '').replace(/\/$/, '');
const oidc = () => {
  if (!env.OIDC_ISSUER) return undefined;
  try {
    return {
      issuer: env.OIDC_ISSUER,
      clientId: secret('OIDC_CLIENT_ID'),
      clientSecret: secret('OIDC_CLIENT_SECRET'),
      redirect: publicUrl + '/api/lead/oidc/callback',
      allowed: secret('OIDC_ALLOWED')
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
      operator: secret('OIDC_OPERATOR'),
      label: env.OIDC_LABEL || 'deinem Konto',
    };
  } catch (e) {
    console.error('The sign-in with an account stays off:', e instanceof Error ? e.message : e);
    return undefined;
  }
};
const app = createApp(db, {
  dist: resolve(root, 'dist'),
  version: JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version,
  apiKey: secret('API_KEY'),
  setupCode: secret('SETUP_CODE'),
  publicUrl,
  oidc: oidc(),
  onlineFile: resolve(dirname(file), 'online.db'),
  guestUrl: env.GUEST_URL,
  gamesDir: resolve(dirname(file), 'games'),
  trustProxy: env.TRUST_PROXY === '1',
  modelDir: env.SPEECH_MODEL_DIR ?? '',
  figures: env.HEROQUEST_FIGURES,
  threads: Number(env.SPEECH_THREADS) || 4,
  eventHelper: env.EVENT_HELPER_NAME || 'KI',
  paid: paidVendors.length ? { vendors: paidVendors, cap: Number(env.PAID_LIMIT || 5), memory: env.PAID_MEMORY === '1' } : undefined,
  clientHeader: (env.CLIENT_HEADER || 'x-mcp-agent').toLowerCase(),
});
if (!secret('SETUP_CODE') && !app.auth.isSetUp && !(app.auth.owner && env.OIDC_ISSUER))
  console.log(`Setup code for the game master page: ${app.auth.setupCode}`);
app.ears.prepare();
const port = Number(env.PORT) || 8080;
app.server.listen(port, () => console.log(`Roll with It on port ${port}`));
if (env.GUEST_URL) {
  const guestPort = Number(env.GUEST_PORT) || 8081;
  app.guestServer.listen(guestPort, () => console.log(`HeroQuest online for guests on port ${guestPort}`));
}

for (const signal of ['SIGTERM', 'SIGINT'] as const)
  process.on(signal, () => {
    app.close();
    db.close();
    process.exit(0);
  });
