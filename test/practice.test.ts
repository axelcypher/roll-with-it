/** Models as players: what they get to see, when they talk, and that the real evening comes back untouched. */
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { type TestContext, test } from 'node:test';
import { createApp } from '../src/server/app.ts';
import { CAST } from '../src/server/cast.ts';
import { Db } from '../src/server/db.ts';
import { type Job, MAX_DAY, MAX_HOUR, Practice, SILENCE_MS, readAnswer } from '../src/server/practice.ts';
import { Table } from '../src/server/table.ts';
import type { PlayerView } from '../src/shared/views.ts';

const BOTH = ['claude', 'codex'] as const;

/** A table with a clock that only moves when the test says so. */
function room(t: TestContext, chance = 0.5) {
  const db = new Db(':memory:');
  const table = new Table(db);
  const clock = { now: 1_800_000_000_000 };
  const asks = new Map<string, NonNullable<PlayerView['me']>['ask']>();
  const sees = (name: string): PlayerView => {
    const hero = table.adventure.heroes.find((h) => h.name === name)!;
    return {
      rev: 0,
      evening: '',
      art: 'village',
      heroes: [],
      me: { hero, hp: table.state.hp[name]!, uses: {}, ask: asks.get(name) ?? null },
    };
  };
  const make = () =>
    new Practice(
      table,
      db,
      sees,
      () => clock.now,
      () => chance,
    );
  const p = make();
  t.after(() => (p.stop(), db.close()));
  let leave = p.watch();
  const jobs: Job[] = [];
  const run = async (ms: number, answer?: (j: Job) => string | null) => {
    for (const end = clock.now + ms; clock.now < end; clock.now += 250) {
      p.tick();
      for (;;) {
        const gone = new AbortController();
        const wait = p.next('pc', [...BOTH], 1000, gone.signal);
        gone.abort();
        const j = await wait;
        if (!j) break;
        jobs.push(j);
        const text = answer?.(j);
        if (text !== undefined && text !== null) p.answer(j.id, { text });
      }
    }
  };
  const said = () => p.view('off', 'x').messages.filter((m) => m.kind !== 'info');
  return { db, table, clock, asks, p, jobs, run, said, make, close: () => leave(), open: () => (leave = p.watch()) };
}
const says = (sagt: string, wuerfelt: string | null = null) => JSON.stringify({ sagt, wuerfelt });

test('the real evening is put aside and comes back as it was, also after a restart', (t) => {
  const { p, table, db, make } = room(t);
  table.apply({ type: 'hp', who: 'Tilda', by: -3 });
  table.apply({ type: 'note', id: 'note-1', text: 'wichtig' });
  const before = JSON.stringify(table.state);
  const title = table.adventure.title;
  assert.equal(p.start(true, 'normal', []), null);
  assert.equal(
    table.state.notes.some((n) => n.text === 'wichtig'),
    false,
  );
  assert.match(String(table.load(table.adventure)), /Übung/, 'another adventure would replace the evening');
  table.apply({ type: 'hp', who: 'Finn', by: -2 });
  p.stop();

  const again = new Table(db);
  const later = make();
  assert.ok(later.active, 'a restart does not end it');
  later.end();
  later.stop();
  assert.equal(JSON.stringify(table.state), before);
  assert.equal(table.adventure.title, title);
  assert.equal(table.locked, '');
  assert.equal(JSON.stringify(new Table(db).state), before);
  assert.ok(again);
});

test('providers are mixed, only one seat is a 6.2 and a hero on a phone stays free', (t) => {
  const { p } = room(t);
  assert.deepEqual(
    CAST.filter((c) => c.model.includes('6.2')).map((c) => c.model),
    ['gpt-6.2-sol'],
  );
  assert.ok(CAST.filter((c) => c.provider === 'codex').every((c) => /6\.[23]/.test(c.model)));
  assert.equal(new Set(CAST.map((c) => c.model)).size, CAST.length);
  p.start(true, 'normal', ['Finn']);
  const { players } = p.view('off', 'x');
  assert.deepEqual(
    players.map((x) => x.name),
    ['Tilda', 'Selma'],
  );
  assert.deepEqual(
    players.map((x) => x.model),
    ['Sonnet 5.6', 'Astra 6.3'],
  );
});

test('players know the talk and their sheet, never the secrets of the scene', async (t) => {
  const { p, table, jobs, run } = room(t);
  p.start(true, 'wild', []);
  table.apply({ type: 'note', id: 'note-1', text: 'GEHEIMNIS' });
  p.say('Tilda, was machst du?');
  await run(60_000, (j) => says(`Ich bin ${j.hero} und rede mit.`));
  assert.ok(jobs.length > 3);
  assert.equal(jobs[0]!.hero, 'Tilda', 'who is named answers first');
  const all = JSON.stringify(jobs);
  assert.ok(all.includes('was machst du'));
  const scene = table.adventure.scenes[0]!;
  for (const secret of ['GEHEIMNIS', scene.name, scene.price, scene.open[0]!, scene.facts[0]![1]]) assert.ok(!all.includes(secret), secret);
  const second = jobs.filter((j) => j.hero === 'Tilda')[1];
  if (second) assert.equal(second.from, jobs[0]!.to, 'a warm conversation can go on with the news');
});

test('without the game master they fall silent, and stop altogether after a while', async (t) => {
  const { p, jobs, run, close, open } = room(t);
  p.start(true, 'normal', []);
  await run(120_000, () => says('Hm.'));
  assert.equal(jobs.length, 0, 'nobody starts before the game master');
  p.say('Los geht es.');
  await run(SILENCE_MS - 200_000, () => says('Hm.'));
  const count = jobs.length;
  assert.ok(count >= 3 && count < 16, `${count} answers to one sentence`);
  await run(210_000, () => says('Hm.'));
  assert.equal(p.view('off', 'x').paused, 'silence');
  p.say('Weiter.');
  assert.equal(p.view('off', 'x').paused, '');
  close();
  await run(25_000);
  const closed = jobs.length;
  p.say('Hört mich jemand?');
  await run(30_000, () => says('Ja.'));
  assert.equal(jobs.length, closed, 'nothing is used up while the page is closed');
  open();
});

test('the brakes hold, even with a game master who never stops', async (t) => {
  const { p, jobs, run } = room(t);
  p.start(true, 'wild', []);
  for (let i = 0; i < 400 && !p.view('off', 'x').paused; i++) {
    p.say('Und jetzt?');
    await run(8000, () => says('Ich mache was.'));
  }
  assert.equal(p.view('off', 'x').paused, 'limit');
  assert.equal(jobs.length, MAX_HOUR);
  p.pause(false);
  p.say('Und jetzt?');
  await run(5000);
  assert.equal(p.view('off', 'x').paused, 'limit', 'going on by hand does not help');
  const { used } = p.view('off', 'x');
  assert.ok(used.codex <= MAX_DAY.codex);
});

test('when the app asks, the player rolls there once and the number is real', async (t) => {
  const { p, table, asks, run, said } = room(t);
  p.start(true, 'calm', []);
  p.say('Hallo.');
  await run(20_000, () => says('Hallo.'));
  asks.set('Tilda', { id: 'a1', skill: 'Athletik', mode: 1, weapon: null });
  table.touch();
  await run(40_000, (j) => (j.hero === 'Tilda' ? says('Weg da!', 'athletik') : says('')));
  const rolls = table.state.rolls.filter((r) => r.who === 'Tilda');
  assert.equal(rolls.length, 1);
  assert.equal(rolls[0]!.label, 'Athletik');
  assert.equal(rolls[0]!.n, Math.max(...rolls[0]!.both!));
  assert.equal(said().filter((m) => m.kind === 'roll').length, 1);
});

test('whoever forgets to roll is reminded, but not for ever', async (t) => {
  const { p, table, asks, jobs, run } = room(t);
  p.start(true, 'calm', []);
  asks.set('Finn', { id: 'a1', skill: 'Heimlichkeit', mode: 0, weapon: null });
  table.touch();
  await run(150_000, () => says('Moment.'));
  assert.equal(jobs.filter((j) => j.hero === 'Finn').length, 3);
});

test('a player falls into the word of another one, and the game master into everybody’s', async (t) => {
  const { p, run, said } = room(t, 0.01);
  p.start(true, 'wild', []);
  const long = 'Also ich gehe jetzt ganz langsam zu dem Topf hinüber und schaue hinein und dann nehme ich den Deckel und setze ihn auf';
  p.say('Tilda?');
  await run(12_000, (j) => says(/Fall ins Wort/.test(j.news) ? 'WARTE!' : long));
  const cut = said().findIndex((m) => m.cut);
  assert.ok(cut > 0, 'somebody was interrupted');
  assert.match(said()[cut]!.text, / –$/);
  assert.equal(said()[cut + 1]!.text, 'WARTE!');
  await run(30_000, () => says(long));
  while (!said().at(-1)!.live) await run(250, () => says(long));
  await run(1000);
  p.say('Ruhe jetzt.');
  assert.ok(said().at(-2)!.cut);
});

test('a broken answer is dropped, and too many of them stop the rehearsal', async (t) => {
  const { p, run, said } = room(t);
  p.start(true, 'wild', []);
  for (let i = 0; i < 6 && !p.view('off', 'x').paused; i++) {
    p.say('Hallo?');
    await run(10_000, () => 'Als KI kann ich leider');
  }
  assert.equal(p.view('off', 'x').paused, 'trouble');
  assert.ok(said().every((m) => !m.who));
  assert.deepEqual(readAnswer('```json\n{"sagt":"Finn: Ich  lecke daran.","wuerfelt":""}\n```', 'Finn'), {
    text: 'Ich lecke daran.',
    roll: null,
  });
});

test('only the game master gets in, and only a paired computer plays', async (t) => {
  const db = new Db(':memory:');
  const app = createApp(db, {
    ...{
      dist: '/nowhere',
      version: 'test',
      apiKey: '',
      setupCode: 'SETUP-CODE',
      publicUrl: '',
      trustProxy: false,
      modelDir: '',
      gamesDir: '/nowhere',
    },
    ...{ threads: 1, eventHelper: 'Bote', clientHeader: 'x' },
  });
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
  t.after(() => (app.close(), db.close()));
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const post = async (path: string, body: object, headers: Record<string, string> = {}) => {
    const res = await fetch(base + path, {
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
  const player = (await post('/api/play/join', { code: app.auth.joinCode })).cookie;
  for (const path of ['start', 'end', 'set', 'say']) assert.equal((await post('/api/room/' + path, {}, { cookie: player })).status, 401);
  assert.equal((await fetch(base + '/api/room/live', { headers: { cookie: player } })).status, 401);
  assert.equal((await post('/api/helper/play/next', { can: ['claude'] })).status, 401);

  const { cookie } = await post('/api/lead/setup', { setup: 'setup code', code: 'geheim' });
  assert.equal((await post('/api/room/start', { own: true, pace: 'normal' }, { cookie })).status, 200);
  assert.equal((await post('/api/room/start', { own: true, pace: 'normal' }, { cookie })).status, 409);
  assert.equal((await post('/api/lead/adventure', app.table.adventure, { cookie })).status, 400);
  assert.equal((await post('/api/play/hero', { name: 'Tilda' }, { cookie: player })).status, 409, 'a model plays this hero');
  const { code } = (await post('/api/lead/pairing', {}, { cookie })).body;
  const authorization = 'Bearer ' + (await post('/api/helper/pair', { code })).body.token;
  const live = await fetch(base + '/api/room/live', { headers: { cookie } });
  assert.equal(live.status, 200);
  const next = post('/api/helper/play/next', { can: ['claude', 'codex'] }, { authorization });
  await post('/api/room/say', { text: 'Tilda, was tust du?' }, { cookie });
  const { job } = (await next).body;
  assert.equal(job.hero, 'Tilda');
  assert.deepEqual((await post('/api/helper/play/answer', { id: job.id, text: says('Hallo!') }, { authorization })).body, { taken: true });
  assert.equal((await post('/api/room/end', {}, { cookie })).status, 200);

  // the page offers to end the rehearsal and load in one go; a broken file does not end it
  await post('/api/room/start', { own: true, pace: 'normal' }, { cookie });
  const file = { ...structuredClone(app.table.adventure), title: 'Neu' };
  assert.equal((await post('/api/lead/adventure?uebung=ende', { title: 'Kaputt' }, { cookie })).status, 400);
  assert.ok(app.practice.active);
  assert.equal((await post('/api/lead/adventure?uebung=ende', file, { cookie })).status, 200);
  assert.deepEqual([app.practice.active, app.table.adventure.title], [false, 'Neu']);

  // a roll from the rehearsal that arrives when the real evening is back
  await post('/api/play/hero', { name: 'Tilda' }, { cookie: player });
  const hit = (evening: string) => post('/api/play/do', { key: 'step-' + evening, type: 'hp', by: -1, evening }, { cookie: player });
  assert.equal((await hit('rehearsal123')).status, 409);
  assert.equal((await hit(app.table.evening)).status, 200);
  await live.body!.cancel();
});

test('a rehearsal never asks the paid way', async (t) => {
  const db = new Db(':memory:');
  const app = createApp(db, {
    ...{
      dist: '/nowhere',
      version: 'test',
      apiKey: '',
      setupCode: 'SETUP-CODE',
      publicUrl: '',
      trustProxy: false,
      modelDir: '',
      gamesDir: '/nowhere',
    },
    ...{ threads: 1, eventHelper: 'Bote', clientHeader: 'x' },
  });
  t.after(() => (app.close(), db.close()));
  let pushed = 0;
  app.broker.freeOnlyUntil = 0;
  app.broker.pushWays.push({ name: 'Bezahlt', last: true, ready: () => true, push: async () => void pushed++ });
  app.practice.start(true, 'calm', []);
  app.table.apply({ type: 'act', id: 'act-1', at: Date.now(), who: 'Tilda', text: 'Ich werfe den Topf' });
  await new Promise((r) => setTimeout(r, 3200));
  assert.equal(pushed, 0);
  app.practice.end();
  app.table.apply({ type: 'act', id: 'act-2', at: Date.now(), who: 'Tilda', text: 'Ich werfe den Topf' });
  await new Promise((r) => setTimeout(r, 3200));
  assert.equal(pushed, 1);
});

test('two answers on their way still make one roll, and a changed roll is asked again', async (t) => {
  const { p, table, asks, jobs, run } = room(t);
  p.start(true, 'calm', []);
  p.say('Tilda, würfel mal!');
  while (!jobs.length) await run(250);
  asks.set('Tilda', { id: 'a1', skill: 'Athletik', mode: 0, weapon: null });
  table.touch();
  p.answer(jobs[0]!.id, { text: says('Los!', 'Athletik') });
  await run(60_000, () => says('Und los!', 'Athletik'));
  const rolls = () => table.state.rolls.filter((r) => r.who === 'Tilda').map((r) => r.label);
  assert.deepEqual(rolls(), ['Athletik']);
  asks.set('Tilda', { id: 'a1', skill: 'Wahrnehmung', mode: 0, weapon: null });
  table.touch();
  await run(30_000, () => says('Dann eben so.', 'Wahrnehmung'));
  assert.deepEqual(rolls(), ['Wahrnehmung', 'Athletik']);
});

test('an evening that can not be read is never thrown away', (t) => {
  const { p, db } = room(t);
  p.start(true, 'calm', []);
  const kept = JSON.stringify({ ...JSON.parse(db.get('practice_before')!), adventure: { version: 9 } });
  db.set('practice_before', kept);
  assert.match(String(p.end()), /lässt sich aber nicht lesen/);
  assert.ok(p.active);
  assert.equal(db.get('practice_before'), kept);
});

test('the limit of the hour also counts what was used before a restart', async (t) => {
  const { p, db, clock, make } = room(t);
  p.start(true, 'wild', []);
  const saved = JSON.parse(db.get('practice')!);
  db.set('practice', JSON.stringify({ ...saved, hour: Array(MAX_HOUR).fill(clock.now) }));
  p.stop();
  const later = make();
  t.after(() => later.stop());
  later.watch();
  later.say('Tilda?');
  clock.now += 3000;
  later.tick();
  assert.equal(later.view('off', 'x').paused, 'limit');
});

test('a question from a break, or while the computer was gone, is still answered', async (t) => {
  const { p, clock, jobs, run } = room(t);
  p.start(true, 'calm', []);
  p.pause(true);
  p.say('Selma, was siehst du?');
  await run(10_000);
  assert.equal(jobs.length, 0);
  p.pause(false);
  await run(3000, () => says('Nichts.'));
  assert.equal(jobs[0]?.hero, 'Selma');
  await run(20_000, () => says('Nichts.'));

  p.say('Finn, und du?');
  for (let i = 0; i < 4 * 60; i++, clock.now += 250) p.tick(); // nobody there
  assert.deepEqual(p.view('off', 'x').can, []);
  const before = jobs.length;
  await run(3000, () => says('Ich auch nicht.'));
  assert.equal(jobs[before]?.hero, 'Finn');
});

test('a player waits for the game master to ask for the roll, but not for ever', async (t) => {
  const { p, table, asks, run } = room(t);
  p.start(true, 'calm', []);
  const rolled = () => table.state.rolls.length;
  asks.set('Tilda', { id: 'a1', skill: 'Athletik', mode: 0, weapon: null });
  table.touch();
  p.say('Wie genau machst du das?');
  await run(15_000, () => says('Einfach so.'));
  assert.equal(rolled(), 0);
  p.say('Wirf Athletik.');
  await run(5000, () => says('Los!', 'Athletik'));
  assert.equal(rolled(), 1);
  asks.set('Finn', { id: 'a2', skill: 'Athletik', mode: 0, weapon: null });
  table.touch();
  await run(40_000, () => says('Los!', 'Athletik'));
  assert.equal(rolled(), 2);
});

test('the page offers the words before a roll, and an empty rehearsal keeps the last talk', async (t) => {
  const { p, table, run, said } = room(t);
  p.start(true, 'calm', []);
  table.apply({ type: 'act', id: 'act-1', at: 1, who: 'Tilda', text: 'Ich werfe den Topf um' });
  assert.match(p.view('off', 'x').reading!.text, /Wirf /);
  p.say('Los geht es.');
  await run(20_000, () => says('Jawohl.'));
  p.end();
  const before = said().length;
  assert.ok(before > 1);
  p.start(true, 'calm', []);
  p.end();
  assert.equal(said().length, before);
  assert.ok(p.view('off', 'x').faces.Tilda);
});

test('a call for the roll always counts again, also after three reminders', async (t) => {
  const { p, table, asks, run } = room(t);
  p.start(true, 'calm', []);
  asks.set('Finn', { id: 'a1', skill: 'Athletik', mode: 0, weapon: null });
  table.touch();
  await run(120_000, () => says('Moment noch.'));
  p.say('Selma, welchen Würfel nimmst du?');
  await run(5000, () => says('Los!', 'Athletik'));
  assert.equal(table.state.rolls.filter((r) => r.who === 'Finn').length, 0, 'Selma was meant');
  p.say('Finn, wirf jetzt bitte Athletik!');
  await run(5000, () => says('Los!', 'Athletik'));
  assert.equal(table.state.rolls.filter((r) => r.who === 'Finn').length, 1);
});

test('a restart neither rolls twice nor ends a break', async (t) => {
  const { p, table, asks, run, make } = room(t);
  p.start(true, 'calm', []);
  asks.set('Finn', { id: 'a1', skill: 'Athletik', mode: 0, weapon: null });
  table.touch();
  p.say('Finn, wirf!');
  await run(5000, () => says('Los!', 'Athletik'));
  p.pause(true);
  p.stop();
  const later = make();
  t.after(() => later.stop());
  assert.equal(later.view('off', 'x').paused, 'hand');
  later.pause(false);
  later.watch();
  const from = table.state.rolls.length;
  assert.equal(from, 1);
  table.touch();
  later.say('Finn, wirf!');
  later.tick();
  const j = await later.next('pc', [...BOTH], 5);
  assert.notEqual(j && /Wurf/.test(j.news) && j.hero, 'Finn');
});

test('every question from a break is answered, and a lost answer is asked for again', async (t) => {
  const { p, jobs, run } = room(t);
  p.start(true, 'calm', []);
  await run(250);
  p.pause(true);
  p.say('Finn, was tust du?');
  p.say('Selma, und du?');
  p.pause(false);
  let first = true;
  await run(6000, () => (first ? ((first = false), 'Kaputt') : says('Ich warte.')));
  const asked = jobs.map((j) => j.hero);
  assert.ok(asked.includes('Finn') && asked.includes('Selma'));
  assert.equal(jobs.filter((j) => j.hero === jobs[0]!.hero).length >= 2, true);
});

test('whoever is faster than the question rolls once, and a changed roll needs no second call', async (t) => {
  const { p, table, asks, run } = room(t);
  p.start(true, 'calm', []);
  p.say('Tilda, was machst du?');
  await run(4000, (j) => (j.hero === 'Tilda' ? says('Ich trete ihn um!', 'Athletik') : says('')));
  const rolls = () => table.state.rolls.filter((r) => r.who === 'Tilda').length;
  assert.equal(rolls(), 1);
  table.apply({ type: 'act', id: 'act-1', at: Date.now(), who: 'Tilda', text: 'Ich trete den Topf um' });
  table.apply({ type: 'adjust', patch: { skill: 'Athletik' } } as never);
  asks.set('Tilda', { id: 'act-1', skill: 'Athletik', mode: 0, weapon: null });
  table.touch();
  await run(60_000, () => says('Los!', 'Athletik'));
  assert.equal(rolls(), 1);

  asks.set('Selma', { id: 'act-2', skill: 'Geschick', mode: 0, weapon: null });
  table.touch();
  p.say('Wirf auf Geschick, sonst landet Finn im Topf.');
  asks.set('Selma', { id: 'act-2', skill: 'Geschick', mode: 1, weapon: null });
  table.touch();
  await run(6000, () => says('Los!', 'Geschick'));
  assert.equal(table.state.rolls.filter((r) => r.who === 'Selma').length, 1);
});

test('a break forgets nobody who was meant', async (t) => {
  const { p, jobs, run } = room(t);
  p.start(true, 'calm', []);
  p.say('Finn und Selma, was tut ihr?');
  while (jobs.length < 2) await run(250, (j) => (jobs.length === 1 ? says(`Ich, ${j.hero}.`) : null));
  await run(4000);
  p.pause(true);
  p.pause(false);
  const from = jobs.length;
  await run(3000, () => says('Ach so.'));
  assert.equal(jobs[from]?.hero, jobs[1]!.hero);
});

/** Lets the game master talk until something has to be summed up. */
const chatter = async (r: ReturnType<typeof room>, count: number, answer: (j: Job) => string | null) => {
  for (let i = 0; i < count; i++) {
    r.p.say(`Satz Nummer ${i} der Leitung.`);
    await r.run(20_000, answer);
  }
};
const NOTE = '- Tilda schuldet dem Wirt eine Ziege, das ist noch offen.';

test('players remember the beginning of a long rehearsal, and all of it is kept', async (t) => {
  const r = room(t);
  r.p.start(true, 'normal', []);
  r.p.say('Tilda, der Wirt will eine Ziege von dir.');
  await chatter(r, 60, (j) => (j.hero ? says(`Aha, sagt ${j.hero}.`) : NOTE));
  const notes = r.jobs.filter((j) => !j.hero);
  assert.ok(notes.length >= 1, 'somebody summed it up');
  assert.match(notes[0]!.full, /Ziege/);
  assert.equal(notes[0]!.model, 'claude-haiku-5-5');
  const last = r.jobs.findLast((j) => j.hero)!;
  assert.match(last.full, /Was früher am Abend war[^]*Ziege[^]*Wort für Wort/);
  assert.match(last.full, /Satz Nummer 59/);
  assert.ok(last.full.length < 14_000 + 4000, 'the talk itself does not grow for ever');
  // no message is missing between the chapters and the talk
  const heard = notes.map((j) => j.full).join('\n') + last.full;
  for (let i = 0; i < 60; i++) assert.ok(heard.includes(`Satz Nummer ${i} der`), `message ${i}`);

  const run = r.table.evening;
  const kept = r.db.history(run, true);
  assert.equal(kept.filter((e) => e.kind === 'chat' && e.text.startsWith('Satz Nummer')).length, 60);
  assert.ok(!JSON.stringify(r.db.history(run)).includes('Satz Nummer'), 'the talk is not mixed with the table');
});

test('the summary never gets to see what only the game master knows', async (t) => {
  const r = room(t);
  r.p.start(true, 'normal', []);
  r.table.apply({ type: 'note', id: 'n-1', text: 'Der Wirt ist der Drache' });
  await chatter(r, 50, (j) => (j.hero ? says('Aha.') : NOTE));
  const { facts } = r.table.adventure.scenes[0]!;
  assert.ok(r.jobs.some((j) => !j.hero));
  for (const j of r.jobs)
    for (const secret of ['Der Wirt ist der Drache', ...facts.map(([, x]) => x)])
      assert.ok(!(j.system + j.full + j.news).includes(secret), secret);
});

test('without a usable summary the start of every message has to do', async (t) => {
  const r = room(t);
  r.p.start(true, 'normal', []);
  r.p.say('Tilda, der Wirt will eine Ziege von dir.');
  await chatter(r, 60, (j) => (j.hero ? says('Aha.') : ''));
  assert.ok(r.jobs.filter((j) => !j.hero).length >= 2, 'it was tried twice');
  assert.match(r.jobs.findLast((j) => j.hero)!.full, /Was früher am Abend war[^]*Ziege/);
  assert.equal(r.p.view('off', 'x').paused, '');
});

test('nothing from one rehearsal gets into the next one, nor over a start from the beginning', async (t) => {
  const r = room(t);
  r.p.start(true, 'normal', []);
  r.p.say('Hier liegt eine Banane.');
  await chatter(r, 50, (j) => (j.hero ? says('Aha, die Banane.') : '- Alle reden über die Banane, lange schon.'));
  r.table.apply({ type: 'reset' });
  r.jobs.length = 0;
  r.p.say('Tilda, es geht los.');
  await r.run(5000, () => says('Gut.'));
  assert.ok(r.jobs.length);
  for (const j of r.jobs) assert.ok(!(j.full + j.news).includes('Banane'));
  assert.match(r.jobs[0]!.full, /es geht los/);
  r.p.end();
  r.p.start(true, 'normal', []);
  r.jobs.length = 0;
  r.p.say('Tilda, noch einmal.');
  await r.run(5000, () => says('Gut.'));
  for (const j of r.jobs) assert.doesNotMatch(j.full + j.news, /Banane|es geht los/);
});

test('a start from the beginning in the middle of a sentence takes nothing along', async (t) => {
  const r = room(t);
  r.p.start(true, 'normal', []);
  r.p.say('Tilda?');
  await r.run(1500, (j) => says('Ich reiße jetzt das Tor aus den Angeln, und zwar mit beiden Händen und viel Schwung.', 'Athletik'));
  assert.ok(r.p.view('off', 'x').players.some((x) => x.doing === 'talks'));
  r.table.apply({ type: 'reset' });
  assert.equal(r.table.state.rolls.length, 0);
  r.jobs.length = 0;
  await r.run(120_000, () => says('Hm.'));
  assert.equal(r.jobs.length, 0, 'nobody begins before the game master');
  // stopped before the players could forget
  r.p.say('Tilda, der Mond ist aus Käse.');
  const before = r.db.get('practice')!;
  r.table.apply({ type: 'reset' });
  r.p.stop();
  r.db.set('practice', before);
  const later = r.make();
  t.after(() => later.stop());
  assert.deepEqual(later.talk(), []);
});

test('chapters of another rehearsal do not count, whatever version began this one', (t) => {
  const r = room(t);
  r.p.start(true, 'normal', []);
  r.p.stop();
  const s = JSON.parse(r.db.get('practice')!);
  const book = { run: 'another', from: 0, chapters: [{ to: 90, text: '- Banane.' }] };
  r.db.set('practice', JSON.stringify({ ...s, run: 'old-run1', book, messages: [{ id: 1, at: 0, who: '', kind: 'say', text: 'Hallo.' }] }));
  const later = r.make();
  t.after(() => later.stop());
  assert.deepEqual(later.talk(), ['Leitung: Hallo.']);
});

test('a long break loses nothing, an excuse is no summary, and chapters never grow without end', async (t) => {
  const r = room(t);
  r.p.start(true, 'normal', []);
  r.p.pause(true);
  for (let i = 0; i < 230; i++) r.p.say(`Satz Nummer ${i} der Leitung.`);
  r.p.pause(false);
  let n = 0;
  await r.run(400_000, (j) => (j.hero ? says('Aha.') : ++n === 1 ? 'Dabei kann ich leider nicht helfen, das tut mir leid.' : NOTE));
  const heard =
    r.jobs
      .filter((j) => !j.hero)
      .map((j) => j.full)
      .join('\n') + r.p.talk()!.join('\n');
  for (let i = 0; i < 230; i++) assert.ok(heard.includes(`Satz Nummer ${i} der`), `message ${i}`);
  assert.doesNotMatch(r.p.talk()!.join(), /leider/);

  const s = JSON.parse(r.db.get('practice')!);
  r.p.stop();
  s.book.chapters = Array.from({ length: 10 }, (_, i) => ({ to: i + 1, text: `- Kapitel ${i} ` + 'x '.repeat(1000) }));
  r.db.set('practice', JSON.stringify(s));
  const later = r.make();
  t.after(() => later.stop());
  later.watch();
  later.say('Weiter.');
  let merges = 0;
  for (let i = 0; i < 2000; i++) {
    r.clock.now += 250;
    if (i % 400 === 0) later.leadDid();
    later.tick();
    const gone = new AbortController();
    const wait = later.next('pc', [...BOTH], 1000, gone.signal);
    gone.abort();
    const j = await wait;
    if (j && !j.hero && j.full.startsWith('Fasse')) merges++;
    if (j) later.answer(j.id, { text: j.hero ? says('') : '' });
  }
  assert.ok(merges >= 2 && merges <= 6, `${merges} tries`);
  const { chapters } = JSON.parse(r.db.get('practice')!).book;
  assert.ok(chapters.reduce((x: number, c: { text: string }) => x + c.text.length, 0) <= 12_000);
});
