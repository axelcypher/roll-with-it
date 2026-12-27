/** The history of an evening: complete, in the right evening only, and short enough for a helper. */
import assert from 'node:assert/strict';
import { type TestContext, test } from 'node:test';
import { Broker, type Request } from '../src/server/broker.ts';
import { Db } from '../src/server/db.ts';
import { type Entry, type Memory, latest, remember, settled } from '../src/server/history.ts';
import { Practice } from '../src/server/practice.ts';
import { Table } from '../src/server/table.ts';
import type { Undo } from '../src/shared/types.ts';

function evening(t: TestContext, id = '') {
  const db = new Db(':memory:');
  const table = new Table(db, id);
  const broker = new Broker(table, db);
  t.after(() => (broker.stop(), db.close()));
  let n = 0;
  const plan = (text: string, who = 'Tilda') => {
    table.apply({ type: 'act', id: 'a' + ++n, at: Date.now(), who, text });
    return 'a' + n;
  };
  const play = (text: string, die: number, who = 'Tilda') => {
    const act = plan(text, who);
    table.apply({ type: 'roll', id: act, n: die });
    table.apply({ type: 'finish', id: act, apply: true, note: 'note-' + act });
  };
  const memory = () => table.memory(12_000)?.ereignisse ?? [];
  const request = async () => (await broker.next('Test', 10)) as Request;
  return { db, table, broker, plan, play, memory, request };
}

test('plans, numbers, texts, scenes and notes are written down and survive a restart', (t) => {
  const { db, table, plan, play, memory } = evening(t);
  assert.equal(table.memory(1000), null, 'nothing has happened yet');
  play('Ich klettere in den großen Kessel', 19);
  plan('Ich rede mit dem Mond'); // never rolled, so it did not happen
  play('Ich balanciere über den Zaun', 2, 'Finn');
  table.apply({ type: 'note', id: 'n-1', text: 'Der Wirt schuldet Finn ein Bier' });
  table.apply({ type: 'scene', scene: 1 });
  const all = memory();
  assert.match(all[0]!, /^Szene „.+“\. Vorgelesen: /, 'it begins with the first scene');
  assert.match(all[1]!, /Tilda: .*Kessel.*klappt/);
  assert.match(all[2]!, /Finn: .*Zaun.*scheitert/);
  assert.match(all[3]!, /Geheime Notiz.*Bier/);
  assert.match(all[4]!, /^Szene/);
  assert.equal(all.length, 5);
  const kept = db.history(table.evening).find((e) => e.kind === 'action')!;
  assert.equal(kept.kind === 'action' && kept.die, 19);
  assert.ok(kept.kind === 'action' && kept.read.length > 1, 'every word that was read aloud');
  assert.deepEqual(new Table(db).memory(12_000)?.ereignisse, all);
});

test('what is taken back is forgotten, and what is on the screen already counts', (t) => {
  const { table, plan, play, memory } = evening(t);
  play('Ich zünde das Zelt an', 20);
  assert.ok(memory().some((x) => x.includes('Zelt')));
  table.apply({ type: 'undo' });
  assert.ok(!memory().some((x) => x.includes('Zelt')));
  table.apply({ type: 'note', id: 'n-1', text: 'Falsch verstanden' });
  table.apply({ type: 'noteDel', id: 'n-1' });
  assert.ok(!memory().some((x) => x.includes('Falsch')));
  const act = plan('Ich streichle den Hund');
  table.apply({ type: 'roll', id: act, n: 18 });
  assert.equal(memory().filter((x) => x.includes('Hund')).length, 1);
  plan('Ich gehe weiter'); // without "take over"
  assert.equal(memory().filter((x) => x.includes('Hund')).length, 1, 'once, not twice');
});

test('a helper hears about things from long ago, and only from this evening', async (t) => {
  const { table, plan, play, request, db } = evening(t);
  play('Ich verspreche dem Wirt eine Ziege', 18);
  for (let i = 0; i < 30; i++) play(`Ich hüpfe zum ${i}. Mal auf einem anderen Bein herum`, 12, 'Finn');
  plan('Ich löse mein Versprechen ein');
  const seen = JSON.stringify((await request()).data.verlauf);
  assert.match(seen, /Ziege/);

  const p = new Practice(table, db, () => ({ rev: 0, evening: '', art: 'village', heroes: [], me: null }));
  t.after(() => p.stop());
  const real = table.evening;
  assert.equal(p.start(true, 'calm', []), null);
  assert.equal(table.memory(12_000), null, 'the rehearsal knows nothing of the evening');
  play('Ich esse eine Laterne', 15);
  plan('Ich trinke Wasser');
  const rehearsal = JSON.stringify((await request()).data.verlauf);
  assert.match(rehearsal, /Laterne/);
  assert.doesNotMatch(rehearsal, /Ziege/);
  p.end();
  assert.equal(table.evening, real, 'the evening goes on');
  play('Ich winke', 15);
  const after = JSON.stringify(table.memory(12_000));
  assert.match(after, /Ziege/);
  assert.doesNotMatch(after, /Laterne/);

  table.apply({ type: 'reset' });
  assert.equal(table.memory(12_000), null, 'from the beginning');
  play('Ich winke', 15);
  table.load(table.adventure);
  assert.equal(table.memory(12_000), null, 'another adventure');
});

test('two games in quick turns never share a word', async (t) => {
  const [a, b] = [evening(t, 'a'), evening(t, 'b')];
  assert.notEqual(a.table.evening, b.table.evening);
  for (let i = 0; i < 5; i++) {
    a.play('Ich suche den Apfel ' + i, 15);
    b.play('Ich suche die Birne ' + i, 15);
  }
  a.plan('Ich schaue mich um');
  b.plan('Ich schaue mich um');
  const [x, y] = [JSON.stringify((await a.request()).data), JSON.stringify((await b.request()).data)];
  assert.ok(x.includes('Apfel') && !x.includes('Birne'));
  assert.ok(y.includes('Birne') && !y.includes('Apfel'));
});

test('a very long evening stays within its size, the newest in full', () => {
  const action = (i: number): Entry => ({
    ...{ kind: 'action', ref: 'r' + i, who: 'Tilda', foeTurn: false, text: `Ich tue Ding ${i} ` + 'und noch etwas '.repeat(10) },
    ...{ skill: 'Athletik', target: 12, mode: 0, die: 12, result: 'k', applied: true, solved: false, fell: [], rose: [], after: '' },
    ...{ read: ['Ein langer Satz. '.repeat(20)], one: 'Es klappt mit einem Knall. '.repeat(5) },
  });
  const scene: Entry = { kind: 'scene', ref: '0', name: 'Anfang', read: ['Es war einmal. '.repeat(40)] };
  for (const count of [3, 40, 90, 400]) {
    const m: Memory = remember([scene, ...Array.from({ length: count }, (_, i) => action(i))], 12_000)!;
    const size: number = m.ereignisse.join('---').length;
    assert.ok(size <= 12_000, `${count}: ${size}`);
    assert.match(m.ereignisse[0]!, /Anfang/, 'the way through the scenes stays');
    assert.ok(m.ereignisse.at(-1)!.includes('Ein langer Satz. Ein langer Satz.'), 'word for word');
    if (count <= 90) assert.equal(m.ereignisse.length, count + 1, 'nothing is left out');
    const end = latest(m, 4000).ereignisse;
    assert.ok(end.join('').length <= 4000 && end.at(-1) === m.ereignisse.at(-1));
  }
});

test('a foe that misses is told as a miss, and who goes down is told as well', (t) => {
  const { table, memory } = evening(t);
  table.apply({ type: 'scene', scene: 1 });
  const foe = (die: number, n: number) => {
    table.apply({ type: 'foeTurn', id: 'foe-' + n, at: Date.now() });
    table.apply({ type: 'roll', id: 'foe-' + n, n: die });
    table.apply({ type: 'finish', id: 'foe-' + n, apply: true, note: 'note-foe-' + n });
  };
  foe(2, 1);
  assert.match(memory().at(-1)!, /Angriff daneben/);
  for (let n = 2; n < 40 && Object.values(table.state.hp).every((hp) => hp > 0); n++) foe(20, n);
  assert.match(memory().at(-1)!, /Angriff trifft.*Danach liegt \S+ am Boden/);
  table.apply({ type: 'foeHp', scene: 1, foe: 0, by: -99 });
  assert.match(memory().at(-1)!, /geht zu Boden/);
});

test('only looking at a scene or at a twist does not make it happen', (t) => {
  const { table, play, memory } = evening(t);
  play('Ich hüpfe', 15);
  table.apply({ type: 'scene', scene: 1 });
  table.apply({ type: 'scene', scene: 0 });
  assert.equal(memory().filter((x) => x.startsWith('Szene')).length, 1);
  table.apply({ type: 'twist', read: ['Ein Huhn läuft vorbei.'] });
  table.apply({ type: 'twist', read: ['Es schneit Suppe.'] });
  play('Ich staune', 15);
  assert.ok(memory().some((x) => x.includes('Es schneit Suppe')) && !memory().some((x) => x.includes('Huhn')));
});

test('an outcome on the screen is kept when the evening ends with it', (t) => {
  const { db, table, plan } = evening(t);
  for (const end of [() => table.apply({ type: 'reset' }), () => table.load(table.adventure)]) {
    const old = table.evening;
    table.apply({ type: 'roll', id: plan('Ich verbeuge mich vor dem Ofen'), n: 18 });
    end();
    assert.match(JSON.stringify(db.history(old)), /Ofen/);
    assert.equal(table.memory(1000), null);
  }
});

test('corrections by hand and undo leave no false falls and wins', (t) => {
  const { table, play, memory } = evening(t);
  table.apply({ type: 'scene', scene: 1 });
  play('Ich hüpfe', 15);
  const { foes } = table.adventure.scenes[1]!;
  foes[1]!.name = foes[0]!.name;
  table.apply({ type: 'foeHp', scene: 1, foe: 0, by: -99 });
  table.apply({ type: 'foeHp', scene: 1, foe: 1, by: -99 });
  assert.equal(memory().filter((x) => /Nummer \d\) geht zu Boden/.test(x)).length, 2);
  for (let i = 2; i < foes.length; i++) table.apply({ type: 'foeHp', scene: 1, foe: i, by: -99 });
  assert.ok(memory().includes('Die Szene ist geschafft.'));
  for (const foe of foes.keys()) table.apply({ type: 'foeHp', scene: 1, foe, by: 5 });
  assert.ok(!memory().includes('Die Szene ist geschafft.'));
  assert.ok(memory().some((x) => /Nummer 1\) ist wieder auf den Beinen/.test(x)));

  table.apply({ type: 'foeHp', scene: 40, foe: 0, by: 5 }); // no such scene: nothing happens

  // the healing before is taken back, and the hand had taken as much away in between
  table.apply({ type: 'hp', who: 'Finn', by: 5 - table.state.hp.Finn! });
  const undo: Undo = {
    id: 'note-0',
    scene: 1,
    hp: [['Finn', 5]],
    foes: [],
    counter: 0,
    spent: null,
    note: null,
    waiting: [],
    solved: false,
    prey: null,
    did: [],
    text: '',
    plan: null,
  };
  table.state = { ...table.state, undos: [undo, ...table.state.undos] };
  table.apply({ type: 'undo' });
  assert.equal(table.state.hp.Finn, 0);
  assert.ok(memory().includes('Finn geht zu Boden.'));
  table.apply({ type: 'hp', who: 'Finn', by: 5 });

  // down by hand, up again only because the blow before is taken back
  table.apply({ type: 'foeTurn', id: 'foe-1', at: Date.now() });
  table.apply({ type: 'who', id: 'foe-1', who: 'Tilda' });
  table.apply({ type: 'roll', id: 'foe-1', n: 20 });
  table.apply({ type: 'finish', id: 'foe-1', apply: true, note: 'note-1' });
  table.apply({ type: 'hp', who: 'Tilda', by: -99 });
  table.apply({ type: 'undo' });
  assert.ok(table.state.hp.Tilda! > 0);
  assert.match(memory().at(-1)!, /Tilda ist wieder auf den Beinen/);
});

test('an evening that an older version changed starts with an empty history', (t) => {
  const { db, table, play } = evening(t);
  table.apply({ type: 'reset' });
  play('Ich vergrabe den Schatz', 15);
  const again = new Table(db);
  assert.equal(again.evening, table.evening, 'a restart alone changes nothing');
  assert.ok(new Table(db).memory(9000));
  // all that an older version writes: a revision and the state, whatever it did
  db.setAll({ rev: String(Date.now() + 5000), state: JSON.stringify(again.state) });
  const later = new Table(db);
  assert.notEqual(later.evening, table.evening);
  assert.equal(later.memory(9000), null);
  assert.equal(new Table(db).evening, later.evening);
});

test('a scene that an outcome has won is not won any more after a correction', (t) => {
  const { table, memory } = evening(t);
  const scene = table.adventure.scenes.findIndex((x) => x.counter);
  const max = table.adventure.scenes[scene]!.counter!.max;
  table.apply({ type: 'scene', scene });
  table.apply({ type: 'counter', to: max });
  table.apply({ type: 'counter', to: 0 });
  assert.ok(!memory().some((x) => /geschafft/.test(x)));
  table.apply({ type: 'counter', to: max });
  assert.equal(memory().filter((x) => /geschafft/.test(x)).length, 1);

  const { adventure, state } = table;
  const action = {
    kind: 'action',
    ref: 'a',
    who: 'Finn',
    text: 'x',
    skill: 'x',
    die: 9,
    result: 'k',
    applied: true,
    read: [],
    one: '',
    after: '',
  };
  const entries = [
    { kind: 'scene', ref: String(scene), name: 'x', read: [] },
    { ...action, fell: [], rose: [], solved: true },
  ] as unknown as Entry[];
  const solved = (counter: number) =>
    settled(entries, adventure, { ...state, counters: state.counters.map((c, i) => (i === scene ? counter : c)) }).some(
      (e) => e.kind === 'action' && e.solved,
    );
  assert.ok(solved(max));
  assert.ok(!solved(0));
});
