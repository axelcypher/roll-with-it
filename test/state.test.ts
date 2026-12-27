import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkAdventure } from '../src/shared/adventure.ts';
import { outcomeOf, resultOf, sceneOf } from '../src/shared/rules.ts';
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

test('the same trick again is harder, in this scene only', () => {
  let s = run(freshState(adv), act('Ich hebe den Topf hoch'), { type: 'finish', id: 'a1', apply: false, note: 'n1' });
  s = run(s, act('Ich hebe den schweren Topf hoch', 'Tilda', 'a2'));
  assert.equal(s.action!.target, 20);
  s = run(s, { type: 'scene', scene: 1 }, act('Ich hebe den Topf hoch', 'Tilda', 'a3'));
  assert.equal(s.action!.target, 15);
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
  let s = run(freshState(adv), { type: 'scene', scene: 1 }, act('Ich haue Knurps'));
  assert.equal(s.action!.foe, 0);
  assert.equal(s.action!.target, 12);
  s = run(s, { type: 'roll', id: 'a1', n: 5, damage: 6 }, { type: 'finish', id: 'a1', apply: true, note: 'n1' });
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
  assert.equal(waitingRoll(s), null);
  s = run(s, { type: 'phone', roll: { id: 'r2', who: 'Tilda', label: 'Athletik', n: 12, at: 6 } });
  assert.equal(waitingRoll(s)?.n, 12);
});
