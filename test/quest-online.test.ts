import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { type TestContext, test } from 'node:test';
import { createApp } from '../src/server/app.ts';
import { Db, OnlineDb } from '../src/server/db.ts';
import type { Actor } from '../src/server/quest.ts';
import { OnlineBoard } from '../src/server/quest-online.ts';
import { doorsAt, goals, onlineOf } from '../src/shared/quest-online.ts';
import { type Item, type QuestOp, type QuestView, isOpen, pub } from '../src/shared/quest.ts';

const DM: Actor = { who: 'dm:x', name: 'DM', dm: true, lead: false };
const ANNA: Actor = { who: 'a', name: 'Anna', dm: false, lead: false };
const BEN: Actor = { who: 'b', name: 'Ben', dm: false, lead: false };

/** The barbarian and the dwarf in the corridor in the middle, to the left of the big room with a goblin in it, everything else dark. */
function table(t: TestContext) {
  const main = new Db(':memory:');
  const db = new OnlineDb(':memory:', main);
  const board = new OnlineBoard(db);
  t.after(() => (board.close(), db.close(), main.close()));
  const does =
    (a: Actor) =>
    (op: QuestOp): boolean | string =>
      board.apply(op, a);
  const [dm, anna, ben] = [does(DM), does(ANNA), does(BEN)];
  const q = () => board.state;
  const on = () => onlineOf(q());
  const fig = (id: string) => q().figs.find((f) => f.id === id)!;
  const view = (a: Actor) => (board as unknown as { page(a: Actor): QuestView }).page(a);
  /** What the dice show, one after the other. */
  const dice = (...to: number[]) => void (board.die = () => to.shift() ?? 0);
  const put = (i: Partial<Item> & { kind: string }) => dm({ type: 'item', ...i } as QuestOp);
  dm({ type: 'fog', on: true });
  dm({ type: 'set', id: 'h1', to: { at: [9, 9] } });
  dm({ type: 'set', id: 'h2', to: { at: [8, 9] } });
  dm({ type: 'away', id: 'h3', on: true });
  dm({ type: 'away', id: 'h4', on: true });
  dm({ type: 'reveal', at: [9, 9], on: true });
  dm({ type: 'add', side: 'monster', kind: 'Goblin', at: [12, 9] });
  put({ kind: 'tuer', edge: 'v:9,9' });
  anna({ type: 'seat', id: 'h1', on: true });
  ben({ type: 'seat', id: 'h2', on: true });
  const goblin = q().figs.at(-1)!.id;
  return { main, db, board, dm, anna, ben, q, on, fig, view, dice, put, goblin };
}

test('the turns go round, and nobody acts out of turn or for somebody else', (t) => {
  const { dm, anna, ben, q, on, view } = table(t);
  assert.match(String(anna({ type: 'stride', id: 'h1' })), /noch nicht begonnen/);
  dm({ type: 'turn', to: 'next' });
  assert.deepEqual([q().turn, q().round, on().queue], ['h1', 1, ['h2', 'monster']]);
  assert.match(String(ben({ type: 'stride', id: 'h2' })), /Barbar am Zug/);
  assert.match(String(ben({ type: 'stride', id: 'h1' })), /nicht dein Held/);
  assert.match(String(ben({ type: 'end', id: 'h2' })), /am Zug/);
  assert.equal(anna({ type: 'end', id: 'h1' }), true);
  assert.equal(ben({ type: 'end', id: 'h2' }), true);
  assert.equal(q().turn, 'monster');
  assert.equal(view(DM).undo?.text, 'Am Zug: Monster');
  assert.match(String(anna({ type: 'stride', id: 'h1' })), /DM mit den Monstern/);
  dm({ type: 'turn', to: 'next' });
  assert.deepEqual([q().turn, q().round], ['h1', 2]);
});

test('a player can do nothing that belongs to the DM', (t) => {
  const { dm, anna, q, goblin } = table(t);
  dm({ type: 'turn', to: 'next' });
  const before = JSON.stringify(q());
  const all: QuestOp[] = [
    { type: 'hp', id: 'h1', by: 1 },
    { type: 'gold', id: 'h1', by: 500 },
    { type: 'set', id: 'h1', to: { at: [1, 1], attack: 9 } },
    { type: 'door', key: 'v:9,9' },
    { type: 'turn', to: 'next' },
    { type: 'round', by: 1 },
    { type: 'undo', id: 1 },
    { type: 'load', id: 1 },
    { type: 'reset' },
    { type: 'save' },
    { type: 'good', to: 'h1', name: 'Schwert' },
    { type: 'fight', id: goblin, to: 'h1', attack: 9, defend: 0 },
    { type: 'pause', on: true },
    { type: 'free', on: true },
    { type: 'grant', what: 'aktion' },
    { type: 'order', queue: [] },
    { type: 'suggest' },
    { type: 'wishdone', id: 'x' },
    { type: 'reveal', at: [12, 9], on: true },
  ];
  for (const op of all) assert.equal(typeof anna(op), 'string', op.type);
  for (const bad of [
    null,
    5,
    {},
    { type: 'walk', id: 'h1' },
    { type: 'open', id: 'h1', key: '__proto__' },
    { type: 'seek', id: 'h1', what: 'x' },
  ])
    assert.notEqual(anna(bad as unknown as QuestOp), true, JSON.stringify(bad));
  assert.equal(JSON.stringify(q()), before);
});

test('a hero walks as far as the dice say, and not through doors or monsters', (t) => {
  const { dm, anna, q, on, fig, dice } = table(t);
  dm({ type: 'turn', to: 'next' });
  assert.match(String(anna({ type: 'walk', id: 'h1', to: [7, 9] })), /keine Felder/);
  dice(1, 2);
  anna({ type: 'stride', id: 'h1' });
  assert.deepEqual([on().dice, on().left], [[2, 3], 5]);
  anna({ type: 'stride', id: 'h1' }); // a second tap rolls nothing
  assert.equal(on().left, 5);
  assert.match(String(anna({ type: 'walk', id: 'h1', to: [12, 9] })), /kommst du nicht/);
  assert.match(String(anna({ type: 'walk', id: 'h1', to: [8, 9] })), /kommst du nicht/); // somebody stands there
  assert.equal(anna({ type: 'walk', id: 'h1', to: [6, 9] }), true); // past the dwarf
  assert.deepEqual([fig('h1').at, on().left, on().walked], [[6, 9], 2, true]);
  assert.match(String(anna({ type: 'walk', id: 'h1', to: [3, 9] })), /kommst du nicht/);
  assert.deepEqual([...goals(pub(q()), fig('h1'), 2).keys()].includes('4,9'), true);
});

test('opening a door shows the room, and a fight takes the action and ends the walk', (t) => {
  const { dm, anna, q, on, fig, dice, goblin } = table(t);
  dm({ type: 'turn', to: 'next' });
  assert.equal(fig(goblin).hid, true);
  assert.deepEqual(
    doorsAt(pub(q()), fig('h1')).map((d) => d.key),
    ['v:9,9'],
  );
  assert.match(String(anna({ type: 'fight', id: 'h1', to: goblin, attack: 9, defend: 0 })), /erreichst du/);
  assert.equal(anna({ type: 'open', id: 'h1', key: 'v:9,9' }), true);
  assert.ok(isOpen(q(), [12, 9]) && !fig(goblin).hid);
  assert.equal(on().acts, 1);
  dice(5, 5);
  anna({ type: 'stride', id: 'h1' });
  anna({ type: 'walk', id: 'h1', to: [11, 9] });
  dice(5, 5, 5, 5); // white shields: nothing happens, whatever number of dice the page asked for
  assert.equal(anna({ type: 'fight', id: 'h1', to: goblin, attack: 12, defend: 0, skulls: 12 }), true);
  assert.equal(q().rolls.at(-1)!.white!.length, 3);
  assert.equal(fig(goblin).hp, 1);
  assert.deepEqual([on().acts, on().left], [0, 0]);
  assert.match(String(anna({ type: 'fight', id: 'h1', to: goblin, attack: 1, defend: 0 })), /Aktion/);
});

test('a trap nobody knows of stops the walk, one that is known is walked around', (t) => {
  const { dm, anna, q, on, fig, dice, put } = table(t);
  put({ kind: 'falle', at: [7, 9], name: 'Fallgrube' });
  dm({ type: 'set', id: 'h2', to: { at: null } });
  dm({ type: 'turn', to: 'next' });
  dice(5, 5);
  anna({ type: 'stride', id: 'h1' });
  assert.equal(
    pub(q()).items.some((i) => i.kind === 'falle'),
    false,
  );
  anna({ type: 'walk', id: 'h1', to: [5, 9] });
  assert.deepEqual([fig('h1').at, on().left], [[7, 9], 0]);
  const trap = pub(q()).items.find((i) => i.kind === 'falle');
  assert.equal(trap?.used, true);
  assert.match(on().wishes[0]!.text, /Falle/);
  dm({ type: 'use', id: trap!.id, on: false }); // as good as new, and everybody knows of it
  const ways = goals(pub(q()), { ...fig('h1'), at: [9, 9] }, 20);
  assert.ok(ways.has('8,9') && !ways.has('7,9') && !ways.has('6,9'));
  assert.match(String(anna({ type: 'end', id: 'h1' })), /entscheidet der DM/);
  dm({ type: 'wishdone', id: on().wishes[0]!.id });
  assert.equal(anna({ type: 'end', id: 'h1' }), true);
});

test('searching takes the action, finds only what was looked for and not while monsters watch', (t) => {
  const { dm, anna, q, on, put } = table(t);
  put({ kind: 'falle', at: [5, 9] });
  put({ kind: 'geheimtuer', edge: 'h:5,9' });
  dm({ type: 'turn', to: 'next' });
  assert.equal(anna({ type: 'seek', id: 'h1', what: 'fallen' }), true);
  assert.deepEqual(
    pub(q())
      .items.map((i) => i.kind)
      .sort(),
    ['falle', 'tuer'],
  );
  assert.equal(on().acts, 0);
  assert.match(String(anna({ type: 'seek', id: 'h1', what: 'geheimtueren' })), /Aktion/);
  dm({ type: 'grant', what: 'aktion' });
  assert.match(String(anna({ type: 'seek', id: 'h1', what: 'schaetze' })), /nur in Räumen/);
  dm({ type: 'add', side: 'monster', kind: 'Ork', at: [3, 9] });
  assert.match(String(anna({ type: 'seek', id: 'h1', what: 'geheimtueren' })), /Monster/);
});

test('a monster that only the DM knows is not given away by what a player may do', (t) => {
  const { dm, anna, goblin, view } = table(t);
  dm({ type: 'turn', to: 'next' });
  const all = JSON.stringify(view(ANNA));
  assert.ok(!all.includes(goblin) && !all.includes('Goblin'));
  assert.equal(anna({ type: 'seek', id: 'h1', what: 'fallen' }), true); // the one behind the door does not stop a search
});

test('a door with words of the DM waits for the DM', (t) => {
  const { dm, anna, q, on } = table(t);
  dm({ type: 'itemset', id: q().items[0]!.id, to: { note: 'Verschlossen, Schlüssel beim Ork' } });
  dm({ type: 'turn', to: 'next' });
  anna({ type: 'open', id: 'h1', key: 'v:9,9' });
  anna({ type: 'open', id: 'h1', key: 'v:9,9' });
  assert.deepEqual([q().doors, on().wishes.length], [[], 1]);
});

test('a spell is gone once it is cast, unless the DM says that it does not work', (t) => {
  const { dm, anna, on, fig } = table(t);
  dm({ type: 'set', id: 'h1', to: { spells: [{ name: 'Feuerball', used: false }] } });
  dm({ type: 'turn', to: 'next' });
  assert.equal(anna({ type: 'cast', id: 'h1', name: 'Feuerball' }), true);
  assert.deepEqual([fig('h1').spells![0]!.used, on().acts], [true, 0]);
  dm({ type: 'wishdone', id: on().wishes[0]!.id, back: true });
  assert.deepEqual([fig('h1').spells![0]!.used, on().acts, on().wishes], [false, 1, []]);
});

test('the DM skips, changes the order, gives another turn and makes a pause', (t) => {
  const { dm, anna, ben, q, on, dice } = table(t);
  dm({ type: 'turn', to: 'next' });
  dm({ type: 'turn', to: 'h2' }); // the dwarf first, the barbarian had not begun and comes after
  assert.deepEqual([q().turn, on().queue], ['h2', ['h1', 'monster']]);
  dm({ type: 'order', queue: ['monster', 'h1'] });
  ben({ type: 'end', id: 'h2' });
  assert.equal(q().turn, 'monster');
  dm({ type: 'turn', to: 'next' });
  assert.deepEqual([q().turn, q().round], ['h1', 1]);
  dm({ type: 'grant', what: 'zug', id: 'h2' });
  dm({ type: 'pause', on: true });
  assert.equal(anna({ type: 'end', id: 'h1' }), 'Gerade ist Pause.');
  assert.equal(anna({ type: 'ping', at: [1, 1] }), true);
  dm({ type: 'pause', on: false });
  anna({ type: 'end', id: 'h1' });
  assert.deepEqual([q().turn, q().round], ['h2', 1]);
  ben({ type: 'end', id: 'h2' });
  assert.deepEqual([q().turn, q().round], ['h1', 2]);
  dm({ type: 'order', queue: ['h2', 'h1', 'monster'], always: true });
  dice(0, 0);
  anna({ type: 'stride', id: 'h1' });
  dm({ type: 'grant', what: 'felder', n: 3 });
  assert.equal(on().left, 5);
});

test('whoever falls, sleeps or sits out is passed over', (t) => {
  const { dm, anna, q } = table(t);
  dm({ type: 'turn', to: 'next' });
  dm({ type: 'set', id: 'h2', to: { states: ['schläft'] } });
  anna({ type: 'end', id: 'h1' });
  assert.equal(q().turn, 'monster');
  dm({ type: 'turn', to: 'next' });
  dm({ type: 'set', id: 'h2', to: { states: [] } });
  dm({ type: 'away', id: 'h1', on: true });
  assert.equal(q().turn, 'h2');
  dm({ type: 'away', id: 'h1', on: false });
  assert.deepEqual(onlineOf(q()).queue, ['h1', 'monster']);
});

test('the app proposes the monsters, only the player of the hero rolls the shields, and then the round goes on', (t) => {
  const { dm, anna, ben, q, fig, dice } = table(t);
  dm({ type: 'turn', to: 'next' });
  anna({ type: 'open', id: 'h1', key: 'v:9,9' });
  anna({ type: 'end', id: 'h1' });
  ben({ type: 'end', id: 'h2' });
  dm({ type: 'suggest' });
  const plan = q().plan!;
  const [move] = plan.moves;
  assert.equal(move!.target, 'h1');
  dice(0, 0);
  dm({ type: 'fight', id: move!.id, to: 'h1', attack: 2, defend: 2, plan: plan.id });
  const blow = q().blow!;
  assert.match(String(ben({ type: 'guard', id: blow.id })), /nicht dein Held/);
  dice(0, 0);
  assert.equal(anna({ type: 'guard', id: blow.id, shields: 9 }), true); // typed in numbers do not count
  assert.equal(fig('h1').hp, 6);
  assert.deepEqual([q().turn, q().round, q().plan], ['h1', 2, null]);
});

test('one step back of the DM brings the turn back as it was', (t) => {
  const { dm, anna, q, on, fig, dice, view } = table(t);
  dm({ type: 'turn', to: 'next' });
  dice(5, 5);
  anna({ type: 'stride', id: 'h1' });
  anna({ type: 'walk', id: 'h1', to: [5, 9] });
  assert.equal(view(ANNA).undo, null);
  dm({ type: 'undo', id: view(DM).undo!.id });
  assert.deepEqual([fig('h1').at, on().left, on().walked], [[9, 9], 12, false]);
  anna({ type: 'end', id: 'h1' });
  dm({ type: 'undo', id: view(DM).undo!.id });
  assert.deepEqual([q().turn, on().left], ['h1', 12]);
});

test('a hero belongs to one player until the DM makes it free', (t) => {
  const { dm, anna, ben, view } = table(t);
  assert.match(String(ben({ type: 'seat', id: 'h1', on: true })), /schon Anna/);
  assert.match(String(ben({ type: 'seat', id: 'h1', on: false })), /nicht dein Held/);
  assert.deepEqual(view(ANNA).table!.seats, { h1: 'Anna', h2: 'Ben' });
  assert.deepEqual([view(ANNA).table!.mine, view(BEN).table!.mine], [['h1'], ['h2']]);
  dm({ type: 'seat', id: 'h1', on: false });
  ben({ type: 'seat', id: 'h1', on: true });
  assert.deepEqual(view(BEN).table!.mine, ['h2', 'h1']);
  assert.equal(anna({ type: 'seat', id: 'nobody', on: true }), false);
  assert.equal(JSON.stringify(view(ANNA)).includes('"who":"b"'), false);
});

test('the game online and the one at the table do not touch, the adventures are the same', async (t) => {
  const db = new Db(':memory:');
  const app = createApp(db, {
    ...{ dist: '/nowhere', version: 'test', apiKey: 'key', setupCode: 'SETUP-CODE', publicUrl: '', trustProxy: false, modelDir: '' },
    ...{ gamesDir: '/nowhere', threads: 1, eventHelper: 'Bote', clientHeader: 'x-mcp-agent' },
  });
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
  t.after(() => (app.close(), db.close()));
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const post = async (path: string, body: unknown, cookie = '') => {
    const headers = { 'content-type': 'application/json', cookie };
    const res = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) });
    return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  assert.equal((await post('/api/heroquest/online/op', { type: 'reset' })).status, 401);
  assert.deepEqual(await (await fetch(base + '/api/heroquest/online/status')).json(), { in: false });
  const player = (await post('/api/heroquest/join', { code: app.doors.code('heroquest') })).cookie;
  const dm = player + '; ' + (await post('/api/heroquest/dm', { pin: '1234' }, player)).cookie;
  const page = async (path: string, cookie: string): Promise<QuestView> => {
    const stop = new AbortController();
    const res = await fetch(base + path, { headers: { cookie }, signal: stop.signal });
    const { value } = await res.body!.getReader().read();
    stop.abort();
    return JSON.parse(Buffer.from(value!).toString().split('\n')[0]!.slice(6));
  };
  const table = db.get('heroquest');
  assert.equal((await post('/api/heroquest/online/op', { type: 'hp', id: 'h1', by: -3 }, player)).status, 400);
  assert.equal((await post('/api/heroquest/online/op', { type: 'hp', id: 'h1', by: -3 }, dm)).status, 200);
  const map = { name: 'Probe', monster: [{ art: 'Ork', feld: 'M10' }] };
  assert.equal((await post('/api/heroquest/online/op', { type: 'mapadd', map }, dm)).status, 200);
  assert.equal(db.get('heroquest'), table);
  const [there, here] = [await page('/api/heroquest/online/live', dm), await page('/api/heroquest/live', dm)];
  assert.deepEqual([there.figs[0]!.hp, here.figs[0]!.hp], [5, 8]);
  assert.deepEqual([there.maps.length, here.maps.length], [1, 1]);
  assert.ok(there.online && !here.online && !here.table);
  const seen = await page('/api/heroquest/online/live', player);
  assert.deepEqual([seen.dm, seen.maps, seen.steps, seen.saves], [false, [], [], []]);
});

test('a player says how the others read the name', (t) => {
  const { anna, view } = table(t);
  anna({ type: 'seat', id: 'h1', on: false });
  assert.equal(anna({ type: 'seat', id: 'h1', on: true, name: '  Anna   die Große, die einen sehr langen Namen hat ' }), true);
  assert.equal(view(DM).table!.seats.h1, 'Anna die Große, die');
});

test('an order for every round counts from the next one on, and every step before it can still be taken back', (t) => {
  const { dm, anna, ben, q, on, fig, dice, view } = table(t);
  dm({ type: 'turn', to: 'next' });
  dice(5, 5);
  anna({ type: 'stride', id: 'h1' });
  anna({ type: 'walk', id: 'h1', to: [5, 9] });
  dm({ type: 'order', queue: ['monster', 'h2'], always: true });
  const back = () => dm({ type: 'undo', id: view(DM).undo!.id });
  back();
  back();
  assert.deepEqual([fig('h1').at, on().left], [[9, 9], 12]);
  dm({ type: 'order', queue: ['monster', 'h2'], always: true });
  anna({ type: 'end', id: 'h1' });
  dm({ type: 'turn', to: 'next' });
  ben({ type: 'end', id: 'h2' });
  assert.deepEqual([q().turn, q().round, on().queue], ['h1', 2, ['monster', 'h2']]);
});

test('a hero who leaves takes the open question along', (t) => {
  const { dm, anna, ben, q, on } = table(t);
  dm({ type: 'set', id: 'h1', to: { spells: [{ name: 'Feuerball', used: false }] } });
  dm({ type: 'turn', to: 'next' });
  anna({ type: 'cast', id: 'h1', name: 'Feuerball' });
  dm({ type: 'away', id: 'h1', on: true });
  assert.deepEqual([q().turn, on().wishes], ['h2', []]);
  assert.equal(ben({ type: 'end', id: 'h2' }), true);
});

test('squares from the DM come on top of the dice, and what did not work comes back whole', (t) => {
  const { dm, anna, on, fig, dice } = table(t);
  const two = [
    { name: 'Heilung', used: true },
    { name: 'Heilung', used: false },
  ];
  dm({ type: 'set', id: 'h1', to: { spells: two } });
  dm({ type: 'turn', to: 'next' });
  dm({ type: 'grant', what: 'felder', n: 3 });
  assert.deepEqual([on().rolled, on().left], [false, 0]);
  dice(1, 1);
  anna({ type: 'stride', id: 'h1' });
  assert.equal(on().left, 7);
  anna({ type: 'walk', id: 'h1', to: [7, 9] });
  anna({ type: 'cast', id: 'h1', name: 'Heilung' });
  assert.deepEqual([on().acts, on().left], [0, 0]);
  dm({ type: 'wishdone', id: on().wishes[0]!.id, back: true });
  assert.deepEqual([on().acts, on().left, fig('h1').spells], [1, 5, two]);
  // answered too late, in the turn of somebody else: the spell comes back, the action does not
  anna({ type: 'cast', id: 'h1', name: 'Heilung' });
  dm({ type: 'turn', to: 'h2' });
  dm({ type: 'wishdone', id: on().wishes[0]!.id, back: true });
  assert.deepEqual([on().acts, fig('h1').spells], [1, two]);
});

test('without the order nobody uses up the turn of somebody else', (t) => {
  const { dm, anna, ben, on, fig } = table(t);
  dm({ type: 'turn', to: 'next' });
  dm({ type: 'free', on: true });
  ben({ type: 'walk', id: 'h2', to: [5, 9] });
  assert.deepEqual(fig('h2').at, [5, 9]);
  dm({ type: 'free', on: false });
  assert.equal(on().walked, false);
  assert.equal(anna({ type: 'stride', id: 'h1' }), true);
  assert.equal(on().rolled, true);
});

test('the DM may call up somebody who sleeps, and counting rounds down gives nobody a new turn', (t) => {
  const { dm, anna, ben, q, on } = table(t);
  dm({ type: 'round', by: 1 });
  assert.deepEqual([q().turn, q().round], ['h1', 1]);
  anna({ type: 'stride', id: 'h1' });
  dm({ type: 'set', id: 'h2', to: { states: ['schläft'] } });
  dm({ type: 'turn', to: 'h2' });
  assert.deepEqual([q().turn, on().queue], ['h2', ['monster']]);
  dm({ type: 'round', by: 1 });
  assert.equal(q().round, 2);
  anna({ type: 'seek', id: 'h1', what: 'fallen' });
  dm({ type: 'round', by: -1 });
  assert.deepEqual([q().round, q().turn, on().acts], [1, 'h1', 0]);
  assert.equal(typeof ben({ type: 'end', id: 'h2' }), 'string');
});

test('a monster nobody sees cannot attack, and values beyond the dice still fight', (t) => {
  const { dm, anna, q, goblin } = table(t);
  dm({ type: 'turn', to: 'next' });
  assert.match(String(dm({ type: 'fight', id: goblin, to: 'h1', attack: 2, defend: 2 })), /Deck es auf/);
  assert.equal(q().blow, null);
  dm({ type: 'add', side: 'monster', kind: 'Ork', at: [9, 8] });
  const ork = q().figs.at(-1)!.id;
  dm({ type: 'set', id: 'h1', to: { attack: 15 } });
  dm({ type: 'set', id: ork, to: { defend: 14 } });
  assert.equal(anna({ type: 'fight', id: 'h1', to: ork, attack: 12, defend: 12 }), true);
  assert.equal(q().rolls.at(-1)!.white!.length, 12);
});
