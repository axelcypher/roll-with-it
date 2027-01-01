import assert from 'node:assert/strict';
import { type TestContext, test } from 'node:test';
import { type CardKind, newCard } from '../src/shared/cards.ts';
import { effectText, guess, priceOf, readEffect } from '../src/shared/quest-cards.ts';
import { onlineOf } from '../src/shared/quest-online.ts';
import type { QuestOp, QuestView } from '../src/shared/quest.ts';
import { Db, OnlineDb } from '../src/server/db.ts';
import type { Actor } from '../src/server/quest.ts';
import { OnlineBoard } from '../src/server/quest-online.ts';

const DM: Actor = { who: 'dm:x', name: 'DM', dm: true, lead: false };
const ANNA: Actor = { who: 'a', name: 'Anna', dm: false, lead: false };
const BEN: Actor = { who: 'b', name: 'Ben', dm: false, lead: false };
const card = (kind: CardKind, fields: Record<string, string>) => {
  const c = newCard(kind);
  return { ...c, fields: { ...c.fields, ...fields } };
};

/** Two heroes in the big room, the first one is on. The top of the pile is the first card of the table. */
function table(t: TestContext, cards: Record<string, ReturnType<typeof card>>) {
  const main = new Db(':memory:');
  const db = new OnlineDb(':memory:', main);
  for (const [id, c] of Object.entries(cards)) main.addCard(id, JSON.stringify(c));
  const board = new OnlineBoard(db);
  t.after(() => (board.close(), db.close(), main.close()));
  board.pick = (n) => n - 1; // leaves the order as it is, and puts a card back at the bottom
  const does = (a: Actor) => (op: unknown) => board.apply(op as QuestOp, a);
  const [dm, anna, ben] = [does(DM), does(ANNA), does(BEN)];
  const view = (a: Actor) => (board as unknown as { page(a: Actor): QuestView }).page(a);
  const fig = (id: string) => board.state.figs.find((f) => f.id === id)!;
  dm({ type: 'set', id: 'h1', to: { at: [11, 9] } });
  dm({ type: 'set', id: 'h2', to: { at: [12, 9] } });
  dm({ type: 'away', id: 'h3', on: true });
  dm({ type: 'away', id: 'h4', on: true });
  anna({ type: 'seat', id: 'h1', on: true });
  ben({ type: 'seat', id: 'h2', on: true });
  dm({ type: 'turn', to: 'h1' });
  return { main, board, dm, anna, ben, view, fig, on: () => onlineOf(board.state) };
}
const seek = { type: 'seek', id: 'h1', what: 'schaetze' };

test('a proposal is read out of the words of a card', () => {
  const of = (kind: CardKind, name: string, text: string) => guess(card(kind, { name, text }));
  assert.deepEqual(of('schatz', 'Beutel', 'Darin sind 25 Goldmünzen.'), { do: 'gold', n: 25 });
  assert.deepEqual(of('schatz', 'Pfeil', 'Du verlierst einen Punkt Körperkraft.'), { do: 'hurt', n: 1 });
  assert.deepEqual(of('schatz', 'Trank', 'Gibt dir vier Punkte Körperkraft zurück.'), { do: 'keep', use: true, heal: 4 });
  assert.deepEqual(of('schatz', 'Besuch', 'Ein wanderndes Monster greift an.'), { do: 'monster' });
  assert.deepEqual(of('schatz', 'Rätsel', 'Etwas Seltsames geschieht.'), { do: 'text' });
  assert.deepEqual(of('ausruestung', 'Klinge', 'Du greifst mit 3 Angriffswürfeln an, auch diagonal.'), {
    ...{ do: 'weapon', attack: 3, reach: 'schraeg' },
  });
  assert.deepEqual(of('ausruestung', 'Hut', 'Du bekommst einen zusätzlichen Verteidigungswürfel.'), { do: 'armor', defend: 1 });
  assert.equal(readEffect('schatz', { do: 'weapon', attack: 3 }), null);
  assert.equal(readEffect('schatz', { do: 'gold', n: -3 }), null);
  assert.equal(priceOf(card('ausruestung', { price: '1.200 Goldmünzen' })), 1200);
  assert.equal(priceOf(card('ausruestung', { price: 'unverkäuflich' })), null);
  assert.match(effectText({ do: 'gold', n: 25 }), /25 Gold/);
});

test('a search for treasure draws a card, once per hero and room', (t) => {
  const { dm, anna, fig, on, view, board } = table(t, {
    gold: card('schatz', { name: 'Beutel' }),
    hurt: card('schatz', { name: 'Pfeil' }),
    trank: card('schatz', { name: 'Trank', text: 'Hilft.' }),
  });
  dm({
    type: 'cardset',
    cards: [
      { id: 'gold', effect: { do: 'gold', n: 25 } },
      { id: 'hurt', effect: { do: 'hurt', n: 2 } },
      { id: 'trank', effect: { do: 'keep', heal: 4 } },
    ],
  });
  assert.deepEqual(view(ANNA).table!.pile, { left: 3, all: 3 });
  assert.equal(anna(seek), true);
  assert.equal(fig('h1').gold, 25);
  assert.deepEqual([on().deck, on().acts, on().drawn], [['hurt', 'trank'], 0, { card: 'gold', hero: 'h1' }]);
  assert.equal(JSON.stringify(view(ANNA)).includes('"deck"'), false, 'nobody learns what comes next');
  assert.equal(JSON.stringify(view(DM)).includes('"deck"'), false);
  dm({ type: 'grant', what: 'aktion' });
  assert.match(String(anna(seek)), /schon nach Schätzen gesucht/);
  assert.equal(on().acts, 1);

  dm({ type: 'free', on: true });
  assert.match(String(anna(seek)), /schon nach Schätzen gesucht/, 'gold does not grow in a room');
  const { hp, max } = fig('h1');
  dm({ type: 'deal', id: 'h1' });
  assert.equal(fig('h1').hp, hp - 2);
  assert.deepEqual(on().deck, ['trank', 'hurt'], 'it goes back into the pile');
  dm({ type: 'deal', id: 'h1' });
  const bag = fig('h1').bag!;
  assert.deepEqual([bag.at(-1)!.card, bag.at(-1)!.heal], ['trank', 4]);
  assert.deepEqual(view(DM).table!.pile, { left: 1, all: 3 });
  anna({ type: 'spend', id: bag.at(-1)!.id });
  assert.equal(fig('h1').hp, max);
  assert.equal(on().wishes.length, 0, 'the app has done all of it');
  dm({ type: 'shuffle' });
  assert.deepEqual(on().deck, ['gold', 'hurt', 'trank']);
  assert.equal(dm({ type: 'undo', id: view(DM).undo!.id }), true);
  assert.deepEqual(on().deck, ['hurt']);
  board.close();
});

test('what the DM has said nothing about is only read out, and an empty pile is no dead end', (t) => {
  const { dm, anna, on, board } = table(t, { x: card('schatz', { name: 'Rätsel', text: 'Hm.' }) });
  anna(seek);
  assert.deepEqual([on().wishes[0]!.text, on().wishes[0]!.card, on().acts], ['zieht Rätsel', 'x', 0]);
  dm({ type: 'wishdone', id: on().wishes[0]!.id, back: true });
  assert.deepEqual([on().acts, on().sought], [1, []]);
  dm({ type: 'deal', id: 'h1', card: 'x' }); // now it is in a bag, and the pile has nothing left
  assert.equal(board.state.figs.find((f) => f.id === 'h1')!.bag!.length, 1);
  assert.equal(anna(seek), true);
  assert.match(on().wishes[0]!.text, /Stapel ist leer/);
  assert.equal(dm({ type: 'deal', id: 'h1' }), 'Der Stapel ist leer.');
});

test('what the adventure hides in a room comes before the pile, and only once', (t) => {
  const { dm, anna, ben, on, view } = table(t, { x: card('schatz', { name: 'Beutel' }) });
  dm({ type: 'fog', on: true });
  dm({ type: 'reveal', at: [11, 9], on: true });
  dm({ type: 'item', kind: 'schatz', at: [13, 10] });
  anna(seek);
  assert.equal(on().wishes[0]!.text, 'sucht nach Schätzen');
  dm({ type: 'wishdone', id: on().wishes[0]!.id });
  dm({ type: 'turn', to: 'h2' });
  ben({ ...seek, id: 'h2' });
  assert.equal(on().wishes[0]!.text, 'zieht Beutel');
  dm({ type: 'wishdone', id: on().wishes[0]!.id });
  // hidden only now: it comes first again, and says nothing to the players
  dm({ type: 'item', kind: 'schatz', at: [13, 9] });
  dm({ type: 'away', id: 'h3', on: false });
  dm({ type: 'set', id: 'h3', to: { at: [11, 10] } });
  ben({ type: 'seat', id: 'h3', on: true });
  dm({ type: 'turn', to: 'h3' });
  ben({ ...seek, id: 'h3' });
  assert.equal(on().wishes[0]!.text, 'sucht nach Schätzen');
  for (const a of [ANNA, DM]) assert.equal(JSON.stringify(view(a)).includes('"sought"'), false);
  dm({ type: 'wishdone', id: on().wishes[0]!.id, back: true });
  assert.equal(ben({ ...seek, id: 'h3' }), true, 'it did not work, so once more');
});

test('what the DM says about a card counts for the pile in play and for what somebody has already', (t) => {
  const { dm, anna, on, fig, view, main } = table(t, {
    a: card('schatz', { name: 'Eins' }),
    b: card('schatz', { name: 'Zwei' }),
    trank: card('ausruestung', { name: 'Trank', price: '10', text: 'Hilft.' }),
  });
  dm({ type: 'cardset', cards: [{ id: 'a', effect: { do: 'gold', n: 5 } }] });
  anna(seek);
  assert.deepEqual(on().deck, ['b']);
  dm({ type: 'cardset', cards: [{ id: 'b', n: 3 }] });
  assert.deepEqual(on().deck, ['b', 'b', 'b']);
  dm({ type: 'cardset', cards: [{ id: 'b', n: 0 }] });
  assert.deepEqual([on().deck, view(DM).table!.pile], [[], { left: 0, all: 1 }]);
  for (const cards of [[null], ['x'], [{}]]) assert.notEqual(dm({ type: 'cardset', cards }), true);

  dm({ type: 'shop', on: true });
  dm({ type: 'gold', id: 'h1', by: 100 });
  anna({ type: 'buy', id: 'h1', card: 'trank' });
  const id = fig('h1').bag!.at(-1)!.id;
  assert.match(String(anna({ type: 'spend', id })), /nicht verbraucht/);
  assert.equal(on().wishes.length, 0);
  dm({ type: 'cardset', cards: [{ id: 'trank', effect: { do: 'keep', use: true, heal: 2 } }] });
  const { hp } = fig('h1');
  dm({ type: 'hp', id: 'h1', by: -3 });
  assert.equal(anna({ type: 'spend', id }), true);
  assert.equal(fig('h1').hp, hp - 1);

  const seen = view(ANNA).table!.cards;
  main.saveCard('trank', 1, JSON.stringify(card('ausruestung', { name: 'Trank', price: '20' })));
  assert.notEqual(view(ANNA).table!.cards, seen, 'the page has to look again');
});

test('the shop sells for gold, and what is worn counts until it is put off or handed on', (t) => {
  const { dm, anna, ben, fig, view } = table(t, {
    axt: card('ausruestung', { name: 'Klinge', price: '150 Goldmünzen' }),
    bogen: card('ausruestung', { name: 'Bogen', price: '100 Goldmünzen' }),
    helm: card('ausruestung', { name: 'Hut', price: '50 Goldmünzen' }),
    ring: card('artefakt', { name: 'Ring' }),
  });
  dm({
    type: 'cardset',
    cards: [
      { id: 'axt', effect: { do: 'weapon', attack: 4 } },
      { id: 'bogen', effect: { do: 'weapon', attack: 2, reach: 'fern' } },
      { id: 'helm', effect: { do: 'armor', defend: 1 } },
    ],
  });
  const buy = (c: string) => anna({ type: 'buy', id: 'h1', card: c });
  assert.equal(buy('axt'), 'Der Laden ist zu.');
  dm({ type: 'shop', on: true });
  assert.match(String(buy('axt')), /fehlen 150 Gold/);
  dm({ type: 'gold', id: 'h1', by: 310 });
  assert.match(String(buy('ring')), /gibt es hier nicht/);
  assert.match(String(ben({ type: 'buy', id: 'h1', card: 'axt' })), /nicht dein Held/);
  for (const c of ['axt', 'bogen', 'helm']) assert.equal(buy(c), true);
  assert.equal(fig('h1').gold, 10);

  const { attack, defend } = fig('h1');
  const good = (c: string) => fig('h1').bag!.find((g) => g.card === c)!.id;
  const wear = (c: string, on = true) => anna({ type: 'wear', id: 'h1', good: good(c), on });
  const values = () => [fig('h1').attack, fig('h1').defend, fig('h1').reach];
  wear('axt');
  wear('helm');
  assert.deepEqual(values(), [4, defend + 1, undefined]);
  wear('bogen');
  assert.deepEqual(values(), [2, defend + 1, 'fern'], 'one weapon at a time');
  assert.equal(fig('h1').bag!.filter((g) => g.worn).length, 2);
  anna({ type: 'give', id: good('helm'), to: 'h2' });
  assert.deepEqual(values(), [2, defend, 'fern']);
  assert.equal(fig('h2').bag!.at(-1)!.worn, undefined);
  wear('bogen', false);
  assert.deepEqual(values(), [attack, defend, undefined]);
  wear('axt');
  dm({ type: 'undo', id: view(DM).undo!.id });
  assert.deepEqual(values(), [attack, defend, undefined]);
  dm({ type: 'deal', id: 'h1', card: 'ring' });
  assert.match(String(wear('ring')), /noch nicht festgelegt/);

  // the same thing twice counts once
  dm({ type: 'gold', id: 'h1', by: 500 });
  for (let i = 0; i < 2; i++) buy('helm');
  for (const g of fig('h1').bag!.filter((o) => o.card === 'helm')) anna({ type: 'wear', id: 'h1', good: g.id, on: true });
  assert.equal(fig('h1').defend, defend + 1);
  // what the DM changes while a weapon is in hand belongs to the weapon
  wear('axt');
  dm({ type: 'set', id: 'h1', to: { attack: 1 } });
  assert.equal(fig('h1').attack, 1);
  const last = view(DM).undo!.id;
  wear('axt', false);
  assert.equal(fig('h1').attack, attack);
  dm({ type: 'undo', id: view(DM).undo!.id });
  dm({ type: 'undo', id: last });
  assert.equal(fig('h1').attack, 4);
  wear('axt', false);
  assert.equal(fig('h1').attack, attack);
});

test('a player only gets the cards that lie open', (t) => {
  const { dm, anna, board } = table(t, {
    geheim: card('schatz', { name: 'Geheim' }),
    axt: card('ausruestung', { name: 'Klinge' }),
    ring: card('artefakt', { name: 'Ring' }),
    funke: card('zauber', { name: 'Funke', back: 'Feuerzauber' }),
    welle: card('zauber', { name: 'Welle', back: 'Wasserzauber' }),
    ork: card('monster', { name: 'Ork' }),
  });
  const sees = (a: Actor) => board.hand(a).cards.map((c) => c.id);
  assert.deepEqual(sees(ANNA), []);
  assert.deepEqual(sees(DM), ['geheim', 'axt', 'ring', 'funke', 'welle']);
  dm({ type: 'shop', on: true });
  dm({ type: 'deal', id: 'h2', card: 'ring' });
  dm({ type: 'learn', id: 'h1', pile: 'Feuerzauber' });
  assert.deepEqual(sees(ANNA), ['axt', 'ring', 'funke']);
  for (const op of [{ type: 'shop', on: true }, { type: 'shuffle' }, { type: 'deal', id: 'h1' }, { type: 'cardset', cards: [] }])
    assert.match(String(anna(op)), /macht online der DM/);
  anna(seek);
  assert.ok(sees(ANNA).includes('geheim'));
});

test('the DM gets back to a step of before, whatever a player has done since', (t) => {
  const { dm, anna, fig, view } = table(t, {
    axt: card('ausruestung', { name: 'Klinge', price: '1' }),
  });
  dm({ type: 'cardset', cards: [{ id: 'axt', effect: { do: 'weapon', attack: 4 } }] });
  dm({ type: 'deal', id: 'h1', card: 'axt' });
  const { hp } = fig('h2');
  dm({ type: 'hp', id: 'h2', by: -1 });
  const good = fig('h1').bag![0]!.id;
  for (let i = 0; i < 70; i++) anna({ type: 'wear', id: 'h1', good, on: i % 2 === 0 });
  for (let i = 0; i < 71; i++) assert.equal(dm({ type: 'undo', id: view(DM).undo!.id }), true);
  assert.equal(fig('h2').hp, hp);
});
