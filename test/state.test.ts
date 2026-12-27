import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkAdventure } from '../src/shared/adventure.ts';
import { heroDown, outcomeOf, resultOf, sceneDone, sceneOf } from '../src/shared/rules.ts';
import { freshState, reduce, waitingRoll } from '../src/shared/state.ts';
import type { Adventure, ServerOp, State } from '../src/shared/types.ts';

const adv = JSON.parse(readFileSync(new URL('../src/server/demo.json', import.meta.url), 'utf8')) as Adventure;
const run = (s: State, ...ops: ServerOp[]) => ops.reduce((x, op) => reduce(adv, x, op), s);
const act = (text: string, who = 'Tilda', id = 'a1'): ServerOp => ({ type: 'act', id, at: 1, who, text });

test('the demo adventure is valid and a mistake is named', () => {
  assert.ok('adventure' in checkAdventure(adv));
  const broken = structuredClone(adv) as unknown as { scenes: { open: unknown }[] };
  broken.scenes[1]!.open = 'nur ein Satz';
  assert.match((checkAdventure(broken) as { error: string }).error, /^scenes\[1\]\.open: Liste/);
});

test('every outcome of every scene is complete, and undo brings everything back', () => {
  for (let scene = 0; scene < adv.scenes.length; scene++)
    for (const who of adv.heroes.map((h) => h.name))
      for (const text of ['Ich haue den Goblin mit meinem Gürtel', 'Ich rede ihm gut zu', 'Ich tue gar nichts', 'Ich trage alle weg'])
        for (const foeTurn of adv.scenes[scene]!.foes.length ? [false, true] : [false])
          for (let n = 1; n <= 20; n++) {
            const before = run(freshState(adv), { type: 'scene', scene }, { type: 'note', id: 'note', text: 'x' });
            const start: ServerOp = foeTurn ? { type: 'foeTurn', id: 'a1', at: 1 } : act(text, who);
            const s = run(before, start, { type: 'roll', id: 'a1', n });
            const o = outcomeOf(adv, sceneOf(adv, s), s.action!)!;
            assert.doesNotMatch(JSON.stringify(o), /undefined|NaN|\{\w+\}/);
            const after = run(s, { type: 'finish', id: 'a1', apply: true, note: 'n1' });
            const back = run(after, { type: 'undo' });
            for (const key of ['hp', 'foes', 'counters', 'waiting', 'solved', 'used'] as const)
              assert.deepEqual(back[key], before[key], key);
            assert.deepEqual(
              back.notes.map((x) => x.text),
              ['x', ...adv.notes],
            );
          }
});

test('up to 4 below the target works with a catch', () => {
  const s = run(freshState(adv), act('Ich hebe den Topf hoch'));
  const a = s.action!;
  assert.equal(a.skill, 'Athletik');
  const at = (n: number) => resultOf(adv, adv.scenes[0]!, a, n);
  assert.deepEqual([at(10), at(9), at(6), at(5)], ['k', 'h', 'h', 's']); // bonus 5, target 15
});

test('the same trick again is harder, in this scene only, and not for plain attacks', () => {
  const played = (s: State, id: string) => run(s, { type: 'roll', id, n: 1 }, { type: 'finish', id, apply: false, note: 'n1' });
  let s = played(run(freshState(adv), act('Ich hebe den Topf hoch')), 'a1');
  s = run(s, act('Ich hebe den schweren Topf hoch', 'Tilda', 'a2'));
  assert.equal(s.action!.target, 20);
  s = run(s, { type: 'scene', scene: 1 }, act('Ich hebe den Topf hoch', 'Tilda', 'a3'));
  assert.equal(s.action!.target, 15);
  s = played(run(s, act('Ich schlage zu', 'Tilda', 'a4')), 'a4');
  s = run(s, act('Ich schlage zu', 'Tilda', 'a5'));
  assert.equal(s.action!.target, adv.scenes[1]!.foeArmor);
  assert.equal(s.action!.weapon, 0);
});

test('a plan that was never rolled did not happen', () => {
  const waiting = { mode: 1 as const, scene: true, why: 'von vorhin' };
  let s: State = { ...freshState(adv), waiting: [waiting] };
  s = run(s, act('Ich hebe den Topf hoch'));
  assert.equal(s.action!.mode, 1);
  s = run(s, act('Ich hebe den Topf hoch!', 'Tilda', 'a2'));
  assert.equal(s.action!.mode, 1, 'correcting the text keeps the advantage');
  assert.equal(s.action!.target, 15);
  s = run(s, { type: 'finish', id: 'a2', apply: false, note: 'n1' });
  assert.deepEqual(s.waiting, [waiting]);
  assert.deepEqual(s.used, []);
});

test('several steps can be taken back, one after the other', () => {
  const start = run(freshState(adv), { type: 'scene', scene: 1 });
  let s = start;
  for (const id of ['a1', 'a2', 'a3'])
    s = run(s, act('Ich schlage Knurps', 'Tilda', id), { type: 'roll', id, n: 12 }, { type: 'finish', id, apply: true, note: 'n' + id });
  assert.notDeepEqual(s.foes, start.foes);
  s = run(s, { type: 'undo' }, { type: 'undo' }, { type: 'undo' }, { type: 'undo' });
  assert.deepEqual([s.foes, s.used, s.waiting, s.undos], [start.foes, [], [], []]);
});

test('an advantage waits for the next fitting roll', () => {
  let s = run(freshState(adv), act('Ich rede mit dem Koch', 'Finn'), { type: 'roll', id: 'a1', n: 1 });
  s = run(s, { type: 'finish', id: 'a1', apply: true, note: 'n1' });
  assert.equal(s.waiting[0]?.mode, 2);
  s = run(s, act('Ich überrede den Koch', 'Selma', 'a2'));
  assert.equal(s.action!.mode, 0);
  s = run(s, act('Ich überrede den Koch', 'Finn', 'a3'));
  assert.equal(s.action!.mode, 2);
  assert.deepEqual(s.waiting, []);
});

test('damage comes from the dice, a catch halves it', () => {
  let s = run(freshState(adv), { type: 'scene', scene: 1 }, act('Ich haue Knurps mit meinem Topf'));
  assert.equal(s.action!.foe, 0);
  assert.equal(s.action!.target, 12);
  s = run(
    s,
    { type: 'roll', id: 'a1', n: 5 },
    { type: 'adjust', id: 'a1', patch: { damage: 6 } },
    { type: 'finish', id: 'a1', apply: true, note: 'n1' },
  );
  assert.equal(s.foes[1]![0], 4);
});

test('a late answer of a helper never changes what is on screen', () => {
  const o = adv.scenes[0]!.examples[0]!;
  const outcomes = { k: o.k, h: o.h, s: o.s };
  let s = run(freshState(adv), act('Ich hebe den Topf hoch'), { type: 'roll', id: 'a1', n: 20, source: 'kit' });
  s = run(s, { type: 'aiAnswer', id: 'a1', by: 'KI', outcomes });
  assert.equal(s.action!.source, 'kit');
  assert.equal(s.action!.ai.status, 'ready');
  s = run(s, { type: 'finish', id: 'a1', apply: false, note: 'n1' }, { type: 'aiAnswer', id: 'a1', by: 'KI', outcomes });
  assert.equal(s.action, null);
  // in time: the text is used with the roll
  s = run(
    freshState(adv),
    act('Ich hebe den Topf hoch'),
    { type: 'aiAnswer', id: 'a1', by: 'KI', outcomes },
    { type: 'roll', id: 'a1', n: 20, source: 'ai' },
  );
  assert.equal(s.action!.source, 'ai');
  s = run(s, { type: 'ai', on: false });
  assert.equal(s.action!.source, 'kit');
});

test('a roll from a phone waits for the hero who acts', () => {
  let s = run(freshState(adv), act('Ich hebe den Topf hoch'));
  s = run(s, { type: 'phone', roll: { id: 'r1', who: 'Finn', label: 'Athletik', n: 3, at: 5 } });
  assert.equal(waitingRoll(adv, s), null);
  s = run(s, { type: 'phone', roll: { id: 'r2', who: 'Tilda', label: 'Athletik', n: 12, at: 6 } });
  assert.equal(waitingRoll(adv, s)?.n, 12);
});

test('an old or unfitting roll is not offered for a new plan', () => {
  const phone = (label: string, id: string, at = 5): ServerOp => ({ type: 'phone', roll: { id, who: 'Tilda', label, n: 17, at } });
  let s = run(freshState(adv), phone('Heilkunde', 'r1'), act('Ich hebe den Topf hoch'));
  assert.equal(waitingRoll(adv, s), null);
  s = run(s, phone('Athletik', 'r2'));
  s = run(s, { type: 'roll', id: 'a1', n: 17, phone: 'r2' }, { type: 'finish', id: 'a1', apply: true, note: 'n1' });
  s = run(s, act('Ich trage die Kiste weg', 'Tilda', 'a2'));
  assert.equal(waitingRoll(adv, s), null);
});

test('a scene knows its own rolls, what works at once, and when it is over', () => {
  const own = structuredClone(adv);
  const scene = own.scenes[1]!;
  scene.keys = [
    { words: ['schloss knack'], skill: 'Fingerfertigkeit', target: 12 },
    { words: ['suppe schenk'], win: { ...scene.outcomes.k, after: 'Alle sind satt.', effect: undefined } },
  ];
  const go = (s: State, op: ServerOp) => reduce(own, s, op);
  let s = go(go(freshState(own), { type: 'scene', scene: 1 }), act('Ich knacke das Schloss mit dem Schlossdietrich'));
  assert.equal(s.action!.target, 12);
  s = go(s, act('Ich schenke ihnen Suppe', 'Tilda', 'a2'));
  assert.ok(s.action!.sure);
  assert.equal(outcomeOf(own, scene, s.action!)!.after, 'Alle sind satt.');
  assert.equal(sceneDone(own, s), null);
  scene.foes.forEach((_, foe) => (s = go(s, { type: 'foeHp', scene: 1, foe, by: -99 })));
  assert.ok(sceneDone(own, s));
});

test('healing works without a roll, with a potion or a spell, and can be taken back', () => {
  let s = run(freshState(adv), { type: 'hp', who: 'Finn', by: -99 });
  assert.equal(heroDown(adv, s)?.name, 'Finn');
  s = run(s, act('Ich gebe Finn einen Heiltrank'));
  assert.deepEqual([s.action!.sure, s.action!.heal], [true, 'Finn']);
  s = run(s, { type: 'adjust', id: 'a1', patch: { damage: 5 } }, { type: 'finish', id: 'a1', apply: true, note: 'n1' });
  assert.equal(s.hp.Finn, 5);
  assert.equal(heroDown(adv, s), null);
  assert.equal(run(s, { type: 'undo' }).hp.Finn, 0);
  s = run(s, act('Ich verbinde die Wunde von Finn', 'Tilda', 'a2'));
  assert.deepEqual([s.action!.sure, s.action!.skill, s.action!.target], [false, 'Heilkunde', 10]);
});

test('what waits for one hero does not push out what waits for another', () => {
  const lose = (s: State, who: string, id: string) =>
    run(s, act('Ich rede mit dem Koch', who, id), { type: 'roll', id, n: 1 }, { type: 'finish', id, apply: true, note: 'n' + id });
  let s = lose(lose(freshState(adv), 'Finn', 'a1'), 'Selma', 'a2');
  assert.deepEqual(s.waiting.map((n) => n.who).sort(), ['Finn', 'Selma']);
  s = run(s, act('Ich überrede die Kinder', 'Finn', 'a3'));
  assert.equal(s.action!.mode, 2);
  s = run(s, { type: 'who', who: 'Tilda' });
  assert.equal(s.action!.mode, 0, 'the other hero does not inherit it');
  assert.equal(s.waiting.length, 2);
});

test('the roll takes the text the page showed, and never one of a helper that is switched off', () => {
  const o = adv.scenes[0]!.examples[0]!;
  const ready = run(freshState(adv), act('Ich hebe den Topf hoch'), {
    type: 'aiAnswer',
    id: 'a1',
    by: 'KI',
    outcomes: { k: o.k, h: o.h, s: o.s },
  });
  assert.equal(run(ready, { type: 'roll', id: 'a1', n: 20, source: 'kit' }).action!.source, 'kit');
  assert.equal(run(ready, { type: 'roll', id: 'a1', n: 20, source: 'ai' }).action!.source, 'ai');
  assert.equal(run(ready, { type: 'ai', on: false }, { type: 'roll', id: 'a1', n: 20, source: 'ai' }).action!.source, 'kit');
});

test('a repeated trick stays harder when the kind of roll changes, until it is called new', () => {
  let s = run(freshState(adv), act('Ich hebe den Topf hoch'), { type: 'roll', id: 'a1', n: 1 });
  s = run(s, { type: 'finish', id: 'a1', apply: false, note: 'n1' }, act('Ich hebe den Topf hoch', 'Tilda', 'a2'));
  s = run(s, { type: 'adjust', id: 'a2', patch: { skill: 'Angriff' } }, { type: 'adjust', id: 'a2', patch: { skill: 'Athletik' } });
  assert.equal(s.action!.target, 20);
  s = run(s, { type: 'adjust', id: 'a2', patch: { tired: false } });
  assert.equal(s.action!.target, 15);
  s = run(
    freshState(adv),
    act('Ich rede mit dem Koch'),
    { type: 'roll', id: 'a1', n: 9 },
    { type: 'finish', id: 'a1', apply: false, note: 'n1' },
  );
  assert.equal(run(s, act('Ich rede mit dem Müller', 'Tilda', 'a2')).action!.tired, false, 'somebody else is a new try');
});

test('a wrong answer costs nothing, a right one ends the scene', () => {
  const own = structuredClone(adv);
  const scene = own.scenes[0]!;
  const win = { ...scene.outcomes.k, effect: { done: true } };
  scene.keys = [
    { words: ['mitternacht'], win },
    { words: ['antwort'], no: scene.outcomes.s },
  ];
  const go = (s: State, op: ServerOp) => reduce(own, s, op);
  const wrong = go(freshState(own), act('Die Antwort ist Käse'));
  assert.equal(outcomeOf(own, scene, wrong.action!)!.result, 's');
  let s = go(go(wrong, { type: 'finish', id: 'a1', apply: false, note: 'n1' }), act('Mitternacht', 'Finn', 'a2'));
  s = go(s, { type: 'finish', id: 'a2', apply: true, note: 'n2' });
  assert.ok(sceneDone(own, s));
  assert.equal(sceneDone(own, go(s, { type: 'undo' })), null);
});

test('an undo takes back the entry it was meant for, and only once', () => {
  let s = run(
    freshState(adv),
    act('Ich hebe den Topf hoch'),
    { type: 'roll', id: 'a1', n: 20 },
    { type: 'finish', id: 'a1', apply: true, note: 'n1' },
  );
  s = run(
    s,
    act('Ich rede mit dem Koch', 'Finn', 'a2'),
    { type: 'roll', id: 'a2', n: 20 },
    { type: 'finish', id: 'a2', apply: true, note: 'n2' },
  );
  s = run(s, { type: 'undo', id: 'n2' }, { type: 'undo', id: 'n2' });
  assert.deepEqual(
    s.undos.map((u) => u.id),
    ['n1'],
  );
});

test('correcting the hero corrects the repeated trick, and only of the plan it was meant for', () => {
  let s = run(
    freshState(adv),
    act('Ich hebe den Topf hoch'),
    { type: 'roll', id: 'a1', n: 1 },
    { type: 'finish', id: 'a1', apply: false, note: 'n1' },
  );
  s = run(s, act('Ich hebe den Topf hoch', 'Finn', 'a2'));
  assert.equal(s.action!.target, 15);
  assert.equal(run(s, { type: 'who', id: 'a1', who: 'Tilda' }).action!.who, 'Finn', 'a late step for an older plan');
  s = run(s, { type: 'who', id: 'a2', who: 'Tilda' });
  assert.equal(s.action!.target, 20);
  assert.equal(run(s, { type: 'who', id: 'a2', who: 'Finn' }).action!.target, 15);
});

test('what a plan uses up is counted and comes back with undo', () => {
  const own = structuredClone(adv);
  own.heroes[0]!.talents = [{ name: 'Heiltrank', text: 'heilt 2W4+2', uses: 1 }];
  const go = (s: State, ...ops: ServerOp[]) => ops.reduce((x, op) => reduce(own, x, op), s);
  const who = own.heroes[0]!.name;
  let s = go(freshState(own), act('ich trinke meinen heiltrank', who));
  assert.equal(s.action!.spends, 'Heiltrank');
  s = go(s, { type: 'finish', id: 'a1', apply: true, note: 'n1' });
  assert.equal(s.uses[who + '|Heiltrank'], 1);
  assert.equal(go(s, { type: 'undo', id: 'n1' }).uses[who + '|Heiltrank'], 0);
});

test('a shown result is not lost when somebody moves on without taking it over', () => {
  const rolled = run(freshState(adv), { type: 'scene', scene: 1 }, act('Ich schlage zu'), { type: 'roll', id: 'a1', n: 20 });
  const by = outcomeOf(adv, sceneOf(adv, rolled), rolled.action!)!.effect!.foes![0]!;
  for (const op of [act('Ich warte', 'Tilda', 'a2'), { type: 'foeTurn', id: 'a2', at: 2 }, { type: 'scene', scene: 0 }] as ServerOp[]) {
    const s = run(rolled, op);
    assert.equal(s.foes[1]![by[0]], Math.max(0, rolled.foes[1]![by[0]]! + by[1]));
    assert.equal(run(s, { type: 'undo' }).foes[1]![by[0]], rolled.foes[1]![by[0]]);
  }
});

test('one problem can only be solved once, however it is said', () => {
  const own = structuredClone(adv);
  const i = own.scenes.findIndex((x) => x.counter);
  const say = (one: string) => ({ lines: [one], question: 'Und nun?', see: 'x', hear: 'x', one, after: 'x' });
  own.scenes[i]!.keys = [{ words: ['eis_weg'], win: { ...say('Es taut.'), effect: { counter: 1 } }, once: say('Es ist schon weg.') }];
  assert.ok('adventure' in checkAdventure(own));
  const go = (s: State, ...ops: ServerOp[]) => ops.reduce((x, op) => reduce(own, x, op), s);
  const done = (id: string): ServerOp => ({ type: 'finish', id, apply: true, note: 'n' + id });
  const once = go(freshState(own), { type: 'scene', scene: i }, act('Ich mache das Eis weg'), done('a1'));
  assert.equal(once.counters[i], 1);
  const again = go(once, act('Ich puste das Eis weg', 'Tilda', 'a2'));
  assert.equal(outcomeOf(own, own.scenes[i]!, again.action!)!.one, 'Es ist schon weg.');
  assert.equal(go(again, done('a2')).counters[i], 1);
  const back = go(once, { type: 'undo' }, act('Ich mache das Eis weg', 'Tilda', 'a3'), done('a3'));
  assert.equal(back.counters[i], 1);
});

test('after a fight nobody strikes back', () => {
  const s = run(freshState(adv), { type: 'scene', scene: 1 });
  const beaten = { ...s, foes: s.foes.map((x) => x.map(() => 0)) };
  const a = run(beaten, act('Ich klettere auf den Baum'), { type: 'roll', id: 'a1', n: 1 });
  assert.equal(outcomeOf(adv, sceneOf(adv, a), a.action!)!.effect, undefined);
});

test('an unknown placeholder is named when the adventure is loaded', () => {
  const own = structuredClone(adv);
  own.scenes[0]!.price = 'verliert {N} {seinen} Hut';
  assert.match((checkAdventure(own) as { error: string }).error, /price: \{seinen\}/);
});

test('the foes go for the hero they were angry at, once', () => {
  const own = structuredClone(adv);
  own.scenes[1]!.outcomes.s.effect = { prey: true };
  const last = own.heroes.at(-1)!.name;
  let s = reduce(own, freshState(own), { type: 'scene', scene: 1 });
  s = { ...reduce(own, s, act('Ich tanze auf dem Tisch', last)), prey: last };
  s = reduce(own, s, { type: 'finish', id: 'a1', apply: false, note: 'n1' });
  s = reduce(own, s, { type: 'foeTurn', id: 'a2', at: 2 });
  assert.equal(s.action!.who, last);
  s = reduce(own, reduce(own, s, { type: 'roll', id: 'a2', n: 1 }), { type: 'finish', id: 'a2', apply: true, note: 'n2' });
  assert.equal(s.prey, null);
  assert.equal(reduce(own, s, { type: 'undo' }).prey, last);
});

test('with all heroes down there is a way back', () => {
  const s = freshState(adv);
  const out = { ...s, hp: Object.fromEntries(adv.heroes.map((h) => [h.name, 0])) };
  assert.equal(heroDown(adv, out)!.name, '');
  assert.equal(heroDown(adv, { ...out, hp: { ...out.hp, [adv.heroes[0]!.name]: 1 } })!.name, adv.heroes[1]!.name);
});

test('typed for the wrong hero: a spell that only the right one has becomes an attack', () => {
  const own = structuredClone(adv);
  const right = own.heroes[1]!;
  right.weapons.push({ name: 'Donnerwoge', bonus: 5, dice: [2, 8], plus: 0, all: true });
  let s = reduce(own, freshState(own), { type: 'scene', scene: 1 });
  s = reduce(own, s, act('Donnerwoge auf die Goblins', own.heroes[0]!.name));
  assert.notEqual(s.action!.skill, 'Angriff');
  s = reduce(own, s, { type: 'who', who: right.name });
  assert.deepEqual([s.action!.skill, s.action!.all, s.action!.who, s.action!.id], ['Angriff', true, right.name, 'a1']);
});

test('what a hero does not do is not done', () => {
  const plan = (text: string, who = 'Tilda', scene = 1) => run(freshState(adv), { type: 'scene', scene }, act(text, who)).action!;
  for (const text of ['Ich schlage nicht zu', 'Ich erschlage Knurps nicht', 'Ich will keinen Streit']) {
    const a = plan(text);
    assert.deepEqual([a.sure, a.skill === 'Angriff'], [true, false], text);
  }
  assert.equal(plan('Ich greife nicht an, ich will nur reden').skill, 'Überzeugen');
  assert.equal(plan('Ich hab keine Lust mehr und hau Knurps um').skill, 'Angriff');
  assert.equal(plan('Ich lasse den Goblin nicht los').sure, false);
  assert.equal(plan('Ich glaube dem Goblin nicht').skill, 'Motiv erkennen');
  for (const text of ['Ich werfe meine Streitaxt weg', 'Ich zeige Knurps meine Streitaxt', 'Ich gebe dem Goblin meine Streitaxt'])
    assert.equal(plan(text).skill, 'Überzeugen', text);
  assert.equal(plan('Ich werfe meine Streitaxt auf den Goblin').skill, 'Angriff');
});

test('a plan against another hero hurts no foe', () => {
  const s = run(freshState(adv), { type: 'scene', scene: 1 }, act('Ich schubs Finn in das Lagerfeuer'), { type: 'roll', id: 'a1', n: 19 });
  assert.deepEqual([s.action!.friend, s.action!.foe, s.action!.skill], ['Finn', null, 'Athletik']);
  assert.match(JSON.stringify(outcomeOf(adv, sceneOf(adv, s), s.action!)!.lines), /Finn hat damit/);
  const after = run(s, { type: 'finish', id: 'a1', apply: true, note: 'n1' });
  assert.deepEqual([after.foes, after.hp], [s.foes, s.hp]);
});

test('something holy heals nobody, and what is used up does not work again', () => {
  const holy = run(freshState(adv), act('Ich trinke das heilige Wasser', 'Selma')).action!;
  assert.deepEqual([holy.heal, holy.sure], [null, false]);
  let s: State = { ...freshState(adv), hp: { ...freshState(adv).hp, Tilda: 3 } };
  for (const id of ['a1', 'a2'])
    s = run(s, act('Durchschnaufen', 'Tilda', id), { type: 'finish', id, apply: true, note: 'n' + id }, {
      type: 'hp',
      who: 'Tilda',
      by: -99,
    } as never);
  s = run(s, act('Durchschnaufen', 'Tilda', 'a3'));
  assert.equal(s.action!.empty, true);
  const hp = s.hp.Tilda;
  s = run(s, { type: 'finish', id: 'a3', apply: true, note: 'n3' });
  assert.equal(s.hp.Tilda, hp);
});

test('a named talent or protecting spell needs no roll', () => {
  const s = run(freshState(adv), { type: 'scene', scene: 1 }, act('Ich caste Schild', 'Selma'));
  assert.deepEqual([s.action!.sure, s.action!.spends], [true, 'Große Zauber']);
  assert.match(outcomeOf(adv, sceneOf(adv, s), s.action!)!.after, /^Schild/);
  assert.equal(run(s, { type: 'who', who: 'Tilda' }).action!.sure, false);
});

test('the foe that was named is down: the next one is named instead', () => {
  let s = run(freshState(adv), { type: 'scene', scene: 1 });
  s = { ...s, foes: s.foes.map((row, i) => (i === 1 ? row.map((hp, j) => (j === 1 ? 0 : hp)) : row)) };
  const a = run(s, act('Ich hau Goblin 2')).action!;
  assert.notEqual(a.foe, 1);
  assert.doesNotMatch(a.text, /Goblin 2/);
  assert.match(a.why, /Goblin 2 liegt schon/);
});

test('a plan nobody understands does not move the scene on', () => {
  const own = structuredClone(adv);
  own.scenes[0]!.outcomes.k.effect = { done: true };
  const s = reduce(own, reduce(own, freshState(own), act('Ich habe eine ganz komische Mütze')), { type: 'roll', id: 'a1', n: 20 });
  assert.equal(outcomeOf(own, sceneOf(own, s), s.action!)!.effect, undefined);
});

test('questions, tricks once more and spells that are used up', () => {
  const go = (texts: string[], who: string, scene = 1) =>
    texts.reduce(
      ({ s, seen }, text, i) => {
        const id = 'q' + i;
        let next = run(s, act(text, who, id));
        const a = next.action!;
        if (!a.sure) next = run(next, { type: 'roll', id, n: 12 });
        return { s: run(next, { type: 'finish', id, apply: true, note: 'n' + i }), seen: [...seen, a] };
      },
      { s: run(freshState(adv), { type: 'scene', scene }), seen: [] as NonNullable<State['action']>[] },
    ).seen;
  assert.equal(go(['Sind die Goblins betrunken?'], 'Finn')[0]!.skill, 'Wahrnehmung');
  assert.equal(go(['Wollt ihr was essen?'], 'Finn')[0]!.skill, 'Überzeugen');
  const own = structuredClone(adv);
  delete own.scenes[1]!.counter; // where something is counted, the same thing again is wanted
  let o = reduce(own, reduce(own, freshState(own), { type: 'scene', scene: 1 }), act('Ich schleiche mich an', 'Finn', 'q1'));
  o = reduce(own, o, { type: 'roll', id: 'q1', n: 12 });
  assert.equal(reduce(own, o, act('Ich schleich mich nochmal an', 'Finn', 'q2')).action!.tired, true);
  assert.deepEqual(
    go(['Schild', 'Ich wirke Schild', 'Ich caste Schild'], 'Selma').map((a) => a.empty),
    [false, false, true],
  );
  assert.equal(go(['Ich lass die Goblins in Ruhe'], 'Finn')[0]!.sure, true);
});

test('heroes talking to each other need no roll and no foe, and one blow hits one', () => {
  const s = run(freshState(adv), { type: 'scene', scene: 1 }, act('Ich frag Finn, ob er einen Plan hat'));
  assert.deepEqual([s.action!.sure, s.action!.friend, s.action!.key], [true, 'Finn', null]);
  assert.equal(outcomeOf(adv, sceneOf(adv, s), s.action!)!.question, 'Finn, was sagst du?');
  const two = run(freshState(adv), { type: 'scene', scene: 1 }, act('Ich schlag Goblin 2 und Goblin 3')).action!;
  assert.match(two.why, /trifft nur einen/);
});

test('the same thing is only a repeat when the same is done with it', () => {
  const twice = (a: string, b: string) => {
    let s = run(freshState(adv), act(a, 'Finn', 'q1'), { type: 'roll', id: 'q1', n: 12 });
    s = run(s, act(b, 'Finn', 'q2'));
    return s.action!.tired;
  };
  assert.equal(twice('Ich hau auf den Tisch', 'Ich stell mich auf den Tisch'), false);
  assert.equal(twice('Ich schleich mich zur Truhe', 'Ich klau die Truhe'), false);
  assert.equal(twice('Ich hau auf den Tisch', 'Ich haue auf den Tisch'), true);
});
