import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkAdventure } from '../src/shared/adventure.ts';
import { outcomeOf, resultOf, sceneDone, sceneOf } from '../src/shared/rules.ts';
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
            for (const key of ['hp', 'foes', 'counters', 'next', 'used'] as const) assert.deepEqual(back[key], before[key], key);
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
  let s: State = { ...freshState(adv), next: waiting };
  s = run(s, act('Ich hebe den Topf hoch'));
  assert.equal(s.action!.mode, 1);
  s = run(s, act('Ich hebe den Topf hoch!', 'Tilda', 'a2'));
  assert.equal(s.action!.mode, 1, 'correcting the text keeps the advantage');
  assert.equal(s.action!.target, 15);
  s = run(s, { type: 'finish', id: 'a2', apply: false, note: 'n1' });
  assert.deepEqual(s.next, waiting);
  assert.deepEqual(s.used, []);
});

test('several steps can be taken back, one after the other', () => {
  const start = run(freshState(adv), { type: 'scene', scene: 1 });
  let s = start;
  for (const id of ['a1', 'a2', 'a3'])
    s = run(s, act('Ich schlage Knurps', 'Tilda', id), { type: 'roll', id, n: 12 }, { type: 'finish', id, apply: true, note: 'n' + id });
  assert.notDeepEqual(s.foes, start.foes);
  s = run(s, { type: 'undo' }, { type: 'undo' }, { type: 'undo' }, { type: 'undo' });
  assert.deepEqual([s.foes, s.used, s.next, s.undos], [start.foes, [], null, []]);
});

test('an advantage waits for the next fitting roll', () => {
  let s = run(freshState(adv), act('Ich rede mit dem Koch', 'Finn'), { type: 'roll', id: 'a1', n: 1 });
  s = run(s, { type: 'finish', id: 'a1', apply: true, note: 'n1' });
  assert.equal(s.next?.mode, 2);
  s = run(s, act('Ich überrede den Koch', 'Selma', 'a2'));
  assert.equal(s.action!.mode, 0);
  s = run(s, act('Ich überrede den Koch', 'Finn', 'a3'));
  assert.equal(s.action!.mode, 2);
  assert.equal(s.next, null);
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
  let s = run(freshState(adv), act('Ich hebe den Topf hoch'), { type: 'roll', id: 'a1', n: 20 });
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
    { type: 'roll', id: 'a1', n: 20 },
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
