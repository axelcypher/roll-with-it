/** The helper of the laptop as a program of its own talks to Roll with It; Claude Code is a small stand-in. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { createApp } from '../src/server/app.ts';
import { STOP_COMMAND } from '../src/shared/connect.ts';
import { Db } from '../src/server/db.ts';

const WINDOWS = process.platform === 'win32';
const CLAUDE = `#!/usr/bin/env node
if (process.argv[2] === 'auth') {
  console.log(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' }));
} else {
  const inside = Object.keys(process.env).filter((k) => k.startsWith('CLAUDE') || k.startsWith('CODEX'));
  if (inside.length) { console.error('inside another session: ' + inside); process.exit(1); }
  process.stdin.on('data', (d) => {
    require('node:fs').appendFileSync(require('node:path').join(require('node:os').homedir(), 'asked.log'), process.pid + ' ' + d);
    console.log(JSON.stringify({ type: 'result', result: '{"ausgaenge":{},"sagt":"Moin."}' }));
  });
}
`;

const CODEX = `#!/usr/bin/env node
const { writeFileSync, appendFileSync, existsSync } = require('node:fs');
const shown = process.argv.filter((a) => a.startsWith('--image=')).filter((a) => existsSync(a.slice(8))).length;
if (shown) appendFileSync(require('node:path').join(require('node:os').homedir(), 'shown.log'), String(shown));
if (process.argv[2] === 'login') console.log('Logged in using ChatGPT');
else process.stdin.resume().on('end', () => writeFileSync(process.argv[process.argv.indexOf('--output-last-message') + 1], '{"sagt":"Moin."}'));
`;

async function start(t: TestContext, codex = false) {
  const db = new Db(':memory:');
  const cfg = {
    dist: '/nowhere',
    version: 'test',
    apiKey: 'key',
    setupCode: 'SETUP-CODE',
    publicUrl: '',
    trustProxy: false,
    modelDir: '',
    gamesDir: '/nowhere',
    threads: 1,
    eventHelper: 'Bote',
    clientHeader: 'x-mcp-agent',
  };
  const app = createApp(db, cfg);
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const home = mkdtempSync(join(tmpdir(), 'rwi-home-'));
  const bin = join(home, 'bin');
  mkdirSync(bin);
  if (WINDOWS) {
    // as npm does it there: a .cmd, and the real program in a folder beside it
    for (const [name, pack, text] of [
      ['claude', '@anthropic-ai/claude-code', CLAUDE],
      ['codex', '@openai/codex', CODEX],
    ] as const) {
      if (name === 'codex' && !codex) continue;
      const folder = join(bin, 'node_modules', pack);
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, 'package.json'), JSON.stringify({ bin: { [name]: 'cli.js' } }));
      writeFileSync(join(folder, 'cli.js'), text);
      writeFileSync(join(bin, name + '.cmd'), '@exit /b 1');
    }
    writeFileSync(join(bin, 'node.cmd'), `@"${process.execPath}" %*`);
  } else {
    symlinkSync(process.execPath, join(bin, 'node')); // and nothing else that is installed beside it
    writeFileSync(join(bin, 'claude'), CLAUDE, { mode: 0o755 });
    if (codex) writeFileSync(join(bin, 'codex'), CODEX, { mode: 0o755 });
  }
  const system = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => /^(SystemRoot|windir|ComSpec|PATHEXT|TEMP|TMP|SystemDrive|PSModulePath)$/i.test(k)),
  );
  const root = process.env.SystemRoot;
  const env = {
    ...(WINDOWS ? system : {}),
    PATH: WINDOWS
      ? `${dirname(process.execPath)};${bin};${root}\\System32;${root}\\System32\\WindowsPowerShell\\v1.0`
      : bin + ':/usr/bin:/bin',
    HOME: home,
    USERPROFILE: home,
    CLAUDECODE: '1',
    CLAUDE_CODE_ENTRYPOINT: 'cli',
  };
  let scripts = 0;
  /** In the shell that people have there: sh, or on Windows PowerShell and sometimes cmd. */
  const sh = (command: string, more: object = {}, cmd = false) =>
    new Promise<{ code: number | null; text: string }>((done) => {
      const script = join(home, `run-${++scripts}.${cmd ? 'cmd' : 'ps1'}`);
      if (WINDOWS) writeFileSync(script, cmd ? '@' + command : `\ufeff${command}\nexit $LASTEXITCODE`);
      const [first, ...params] = !WINDOWS
        ? ['sh', '-c', command]
        : cmd
          ? ['cmd', '/d', '/c', script]
          : ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script];
      const child = spawn(first!, params, { env: { ...env, ...more } });
      let text = '';
      for (const out of [child.stdout, child.stderr]) out.on('data', (d) => (text += d));
      child.on('close', (code) => done({ code, text }));
    });
  const stop = () => sh(STOP_COMMAND);
  t.after(async () => {
    await stop();
    app.close();
    db.close();
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const post = async (path: string, body: object, headers: Record<string, string> = {}) => {
    const res = await fetch(url + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return {
      status: res.status,
      body: (await res.json()) as Record<string, any>,
      cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '',
    };
  };
  const connect = async () =>
    (
      await post(
        '/mcp',
        { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'verbinde_laptop', arguments: {} } },
        { authorization: 'Bearer key' },
      )
    ).body.result.structuredContent as Record<string, string>;
  return { cfg, url, home, sh, stop, post, connect };
}

test('one call gives a command that connects this computer and goes on in the background', async (t) => {
  const { cfg, url, home, sh, stop, post, connect } = await start(t, true);
  assert.equal((await connect()).status, 'nicht_eingerichtet', 'without a code of the game master the pairing would be lost');
  const { cookie } = await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' });
  assert.equal((await connect()).status, 'nicht_eingerichtet', 'without PUBLIC_URL there is no address');
  cfg.publicUrl = url;

  const { code } = (await post('/api/lead/pairing', {}, { cookie })).body; // on the page at the same moment
  const first = await connect();
  const run = await sh(first.befehl!);
  assert.equal(run.code, 0, run.text);
  assert.match(run.text, /Claude ist bereit/);
  assert.match(run.text, /Codex ist bereit/, 'the second choice is tried as well');
  const pid = readFileSync(join(home, '.config/roll-with-it/helfer.pid'), 'utf8');
  assert.equal((await post('/api/helper/pair', { code })).status, 200, 'the code on the page still works');

  const again = await sh((await connect()).befehl!, {}, WINDOWS);
  assert.equal(again.code, 0);
  assert.match(again.text, /läuft schon/);
  assert.equal(readFileSync(join(home, '.config/roll-with-it/helfer.pid'), 'utf8'), pid, 'the running one is left alone');

  assert.match((await stop()).text, /beendet/);
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(!existsSync(join(home, '.config/roll-with-it/helfer.pid')));
  assert.match((await stop()).text, /kein Helfer/);

  const sandbox = await sh((await connect()).befehl!, { CODEX_SANDBOX_NETWORK_DISABLED: '1' });
  assert.equal(sandbox.code, 1);
  assert.match(sandbox.text, /Sandbox/);
  const old = await sh(STOP_COMMAND.replace("'--stopp'", `'--start','${url}','FALSCH22'`));
  assert.equal(old.code, 0, 'the stored sign-in is enough, whatever the code is');
  await stop();

  const both = await connect().then((c) => Promise.all([sh(c.befehl!), sh(c.befehl!)]));
  assert.deepEqual(
    both.map((b) => b.code),
    [0, 0],
    both.map((b) => b.text).join(),
  );
  await stop();
});

test('what goes wrong is said at once and in plain words', async (t) => {
  const { cfg, url, home, sh, post, connect } = await start(t);
  const { cookie } = await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' });
  cfg.publicUrl = url;
  const { code } = (await post('/api/lead/pairing', {}, { cookie })).body;
  for (let i = 0; i < 8; i++) await connect();
  assert.equal((await post('/api/helper/pair', { code })).status, 200, 'many fetched codes do not push out the one on the page');

  rmSync(join(home, WINDOWS ? 'bin/claude.cmd' : 'bin/claude'));
  const none = await sh((await connect()).befehl!);
  assert.equal(none.code, 1);
  assert.match(none.text, /Weder Claude Code noch Codex ist installiert/);

  cfg.publicUrl = 'http://127.0.0.1:9';
  const away = await sh((await connect()).befehl!);
  assert.equal(away.code, 1);
  assert.match(away.text, /nicht erreichbar/);
});

test('the same helper plays the heroes of a rehearsal', async (t) => {
  const { cfg, url, sh, post, connect } = await start(t);
  const { cookie } = await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' });
  cfg.publicUrl = url;
  assert.equal((await sh((await connect()).befehl!)).code, 0);
  const live = await fetch(url + '/api/room/live', { headers: { cookie } });
  await post('/api/room/start', { own: true, pace: 'wild' }, { cookie });
  await post('/api/room/say', { text: 'Wer ist da?' }, { cookie });
  let text = '';
  for await (const part of live.body!) {
    text += Buffer.from(part);
    if (text.includes('"text":"Moin."')) break;
  }
  assert.match(text, /"can":\["claude"\]/, 'Codex is not on this computer');
  await post('/api/room/end', {}, { cookie });
});

test('a conversation never goes on in another evening', async (t) => {
  const { cfg, url, home, sh, post, connect } = await start(t);
  const { cookie } = await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' });
  cfg.publicUrl = url;
  assert.equal((await sh((await connect()).befehl!)).code, 0);
  /** Per question: which conversation got it, and what it was about. */
  const asked = () =>
    readFileSync(join(home, 'asked.log'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => {
        const { was, abend } = JSON.parse(JSON.parse(line.slice(line.indexOf(' '))).message.content[0].text);
        return { talk: line.split(' ')[0]!, was: was as string, abend: abend as string | undefined };
      })
      .filter((x) => x.abend);
  let n = 0;
  const op = (body: object) => post('/api/lead/op', { key: 'key-abc-' + ++n, op: body }, { cookie });
  const plan = async (was: string) => {
    await op({ type: 'act', id: 'act-' + n, at: n, who: 'Tilda', text: was });
    const until = Date.now() + 15_000;
    while (!asked().some((x) => x.was === was) && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 400)); // the answer is on its way back
  };
  for (const was of ['Eins', 'Zwei', 'Drei']) await plan(was);
  await op({ type: 'reset' });
  for (const was of ['Vier', 'Fünf', 'Sechs']) await plan(was);
  await post('/api/room/start', { own: true, pace: 'calm' }, { cookie });
  for (const was of ['Sieben', 'Acht']) await plan(was);
  await post('/api/room/end', {}, { cookie });
  for (const was of ['Neun', 'Zehn']) await plan(was);

  const all = asked();
  assert.equal(all.length, 10, JSON.stringify(all));
  const evenings = all.map((x) => x.abend);
  assert.equal(new Set(evenings).size, 3);
  assert.equal(evenings[8], evenings[3], 'after the rehearsal the evening from before goes on');
  for (const talk of new Set(all.map((x) => x.talk)))
    assert.equal(new Set(all.filter((x) => x.talk === talk).map((x) => x.abend)).size, 1, 'one conversation, one evening');
  assert.ok(new Set(all.map((x) => x.talk)).size < 10, 'within one evening it stays warm');
});

test('connecting again replaces a helper of another version', async (t) => {
  const { cfg, url, home, sh, post, connect } = await start(t);
  await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' });
  cfg.publicUrl = url;
  assert.equal((await sh((await connect()).befehl!)).code, 0);
  const file = join(home, '.config/roll-with-it/helfer.pid');
  const [pid, what, folder] = readFileSync(file, 'utf8').split('\n');
  writeFileSync(file, [pid, what, folder].join('\n')); // as the ones before 0.6.0 wrote it
  const again = await sh((await connect()).befehl!);
  assert.equal(again.code, 0, again.text);
  assert.match(again.text, /wird ersetzt/);
  assert.notEqual(readFileSync(file, 'utf8').split('\n')[0], pid);
});

test('a photo of the board reaches Claude and Codex with all its larger pieces', async (t) => {
  const { cfg, url, home, sh, post, connect } = await start(t, true);
  const { cookie } = await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' });
  cfg.publicUrl = url;
  assert.equal((await sh((await connect()).befehl!)).code, 0);
  const photo = '/9j/4AAQSkZJRgABAQ==';
  /** Asks until the program got it: right after it was connected the helper may not have asked for work yet. */
  const until = async (want: string, file: string, ready: (text: string) => boolean) => {
    for (let n = 0; n < 5; n++) {
      await show(want);
      for (let i = 0; i < 50; i++) {
        const text = existsSync(join(home, file)) ? readFileSync(join(home, file), 'utf8') : '';
        if (ready(text)) return text;
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    throw new Error(file + ' never came');
  };
  const show = async (want: string) => {
    assert.equal((await post('/api/heroquest/op', { type: 'want', want }, { cookie })).status, 200);
    // the question before has to be answered first
    for (let i = 0; i < 50; i++) {
      const { status } = await post('/api/heroquest/ask', { photo, parts: [photo, photo, photo, photo] }, { cookie });
      if (status === 200) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('the last question stays open');
  };
  const asked = await until('claude', 'asked.log', (text) => text.includes('"image"'));
  assert.equal(asked.split('"type":"image"').length - 1, 5);
  assert.match(asked, /Ausschnitt aus dem Foto vom Brett: unten rechts/);
  assert.equal(await until('astra', 'shown.log', Boolean), '5');
});
