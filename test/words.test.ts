import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Hero, Scene } from '../src/shared/types.ts';
import {
  findKey,
  findSpend,
  guessSkill,
  healDice,
  isTrivial,
  proper,
  readHeal,
  readPlan,
  sameTrick,
  thirdPerson,
} from '../src/shared/words.ts';

const she = { name: 'Tilda', pronoun: 'sie' } as Hero;
const he = { name: 'Finn', pronoun: 'er' } as Hero;
const tell = (t: string, hero = he) => thirdPerson(t, hero, ['Tilda', 'Finn']);

test('plans become the third person', () => {
  const cases: [string, string][] = [
    ['Ich haue ihn mit meinem Gürtel', '{N} haut ihn mit seinem Gürtel.'],
    ['Ich trete die Tür ein', '{N} tritt die Tür ein.'],
    ['Kann ich den Goblin adoptieren?', '{N} will den Goblin adoptieren.'],
    ['Ich würde gerne den Mond stehlen', '{N} will den Mond stehlen.'],
    ['Ich binde mir eine Rakete um und fliege über das Lager', '{N} bindet sich eine Rakete um und fliegt über das Lager.'],
    ['Ich kitzle die Tür, bis sie lacht', '{N} kitzelt die Tür, bis sie lacht.'],
    [
      'ich stopfe mir die Taschen voll, und wenn jemand fragt sage ich, dass ich der Koch bin',
      '{N} stopft sich die Taschen voll, und wenn jemand fragt sagt er, dass er der Koch ist.',
    ],
    ['ich schmelze das Eis', '{N} schmilzt das Eis.'],
    ['ich klettere hoch und pinkel ihm auf den Kopf', '{N} klettert hoch und pinkelt ihm auf den Kopf.'],
    ['ich singe, während ich auf einem Bein stehe', '{N} singt, während er auf einem Bein steht.'],
    ['Ich sage der Tür, dass sie mir egal ist', '{N} sagt der Tür, dass sie ihm egal ist.'],
    ['Finn will tanzen', 'Finn will tanzen.'],
  ];
  for (const [plan, told] of cases) assert.equal(tell(plan), told);
  assert.equal(tell('Ich nehme meine Axt', she), '{N} nimmt ihre Axt.');
});

test('anything unclear is quoted instead of bent', () => {
  assert.equal(tell('Hose runter'), '{N} hat einen Plan: „Hose runter“.');
  assert.equal(tell('ich erzähle, wie wir am See waren'), '{N} hat einen Plan: „Ich erzähle, wie wir am See waren“.');
  assert.equal(tell('Ich gehe hin. Dann haue ich ihn.'), '{N} hat einen Plan: „Ich gehe hin. Dann haue ich ihn“.');
});

test('the kind of roll is guessed from the plan', () => {
  assert.equal(guessSkill('Ich werfe meinen Stiefel nach dem Goblin'), 'Angriff');
  assert.equal(guessSkill('Ich bringe ihm ein Messer'), null);
  assert.equal(guessSkill('Ich verstecke mich'), 'Heimlichkeit');
  assert.equal(guessSkill('Ich verbrenne den Brief'), null);
  assert.equal(guessSkill('Ich werfe mich auf den Boden und stelle mich tot'), 'Täuschen');
  assert.equal(guessSkill('Ich versuche die Tür zu verführen'), 'Überzeugen');
  assert.equal(guessSkill('Ich spalte ihn mit der Axt', true), 'Angriff');
});

test('the same trick is recognised', () => {
  assert.ok(sameTrick('Ich trete die Tür ein', 'Ich trete nochmal gegen die Tür'));
  assert.ok(!sameTrick('Ich trete die Tür ein', 'Ich singe ein Lied'));
});

test('fast typing: names, "X and I", guesses without a verb', () => {
  assert.equal(proper('ich hau goblin 4 und den alten wolf', ['Goblin 4', 'Der Alte Wolf', 'Wolf']), 'ich hau Goblin 4 und den alten Wolf');
  assert.equal(guessSkill('Finn und ich greifen gleichzeitig an'), 'Angriff');
  assert.equal(thirdPerson('Finn und ich klettern hoch', she, ['Finn']), '{N} und Finn klettern hoch.');
  const scene = {
    keys: [
      { words: ['^hau'], skill: 'Athletik' },
      { words: ['antwort'], bare: true },
    ],
  } as unknown as Scene;
  assert.equal(findKey('Ich schaue mich um', scene), -1);
  assert.equal(findKey('Ich hau drauf', scene), 0);
  assert.equal(findKey('die zeit?', scene), 1);
  assert.ok(isTrivial('ich mach nix') && isTrivial('Wir warten einfach'));
});

test('spoken short forms are understood like the written ones', () => {
  assert.equal(guessSkill('Ich red mit ihm'), 'Überzeugen');
  assert.equal(guessSkill('Ich gehe nach Hause'), null);
  assert.equal(tell('Ich red mit ihm'), '{N} redet mit ihm.');
  assert.equal(tell('Feuerpfeil auf Goblin 2'), '{N} hat einen Plan: „Feuerpfeil auf Goblin 2“.');
});

test('key words can be a part, a start, a whole word or words in a row', () => {
  const scene = (words: string[], not?: string[]) => ({ keys: [{ words, not }] }) as unknown as Scene;
  assert.equal(findKey('Ich gehe nach Hause', scene(['^hau$', '^haue$'])), -1);
  assert.equal(findKey('Ich hau ihn', scene(['^hau$'])), 0);
  assert.equal(findKey('Mit dem Hut in der Hand', scene(['mit_dem_hut'])), 0);
  assert.equal(findKey('Der Hut liegt mit im Schnee', scene(['mit_dem_hut'])), -1);
  assert.equal(findKey('Um Mitternacht gehe ich schlafen', scene(['mitternacht'], ['um_mitternacht'])), -1);
});

test('spoken German: "guck", "nen", ß or ss, and what no roll is needed for', () => {
  const scene = (...words: string[]) => ({ keys: [{ words }] }) as unknown as Scene;
  assert.equal(guessSkill('ich guck mal'), 'Wahrnehmung');
  assert.equal(findKey('ich nehm nen Eimer', scene('nehme_einen_eimer')), 0);
  assert.equal(findKey('Weisst du noch', scene('weißt_du')), 0);
  assert.ok(isTrivial('wir gehen los') && isTrivial('ich geh raus') && !isTrivial('ich geh auf ihn los'));
  assert.equal(tell('ich sag dass ich die Zeit angehalten hab'), '{N} sagt dass er die Zeit angehalten hat.');
  assert.equal(tell('Tilda wirft mich über den Zaun'), '{N} hat einen Plan: „Tilda wirft mich über den Zaun“.');
  assert.ok(!sameTrick('ich werf den stuhl', 'ich werf den braten') && sameTrick('ich werf den stuhl', 'ich werf den stuhl nochmal'));
});

test('a talent is also found when its name is split', () => {
  const hero = { ...she, talents: [{ name: 'Durchschnaufen', text: 'heilt 1W10+1', uses: 1 }] } as Hero;
  assert.equal(healDice('ich schnauf durch', hero)?.talent, 'durchschnaufen');
});

test('one of many is found by its number, however it is said', () => {
  const foes = ['Anführer', 'Wolf 2', 'Wolf 3', 'Wolf 4'].map((name) => ({ name, hp: 5 }));
  const scene = { foes, foeWord: 'wolf', foeIndex: 1 } as unknown as Scene;
  const foe = (t: string) => readPlan(t, scene).foe;
  assert.deepEqual(['wolf drei', 'den vierten wolf', 'Wolf Nummer 2', 'den letzten Wolf', 'einen Wolf'].map(foe), [2, 3, 1, 3, 1]);
});

test('only what heals a hero counts as healing', () => {
  const hero = { ...she, talents: [{ name: 'Durchhalten', text: 'x', uses: 1 }] } as unknown as Hero;
  const heal = (t: string) => readHeal(t, hero, [hero, { ...he, hp: 5 } as Hero], () => 5)?.who ?? null;
  assert.equal(heal('ich gebe Finn einen Heiltrank'), 'Finn');
  assert.equal(heal('ich trinke den Heiltrank von Finn'), 'Tilda');
  assert.equal(heal('ich verkaufe meinen Heiltrank'), null);
  assert.equal(heal('ich heile den Hund'), null);
  assert.equal(
    findSpend('ich renne durch das Feuer', hero, null, () => 0),
    null,
  );
});

test('what somebody does instead counts, not what they do not do', () => {
  assert.equal(guessSkill('ich greife nicht an sondern rede', true), 'Überzeugen');
});

test('looking, questions and running away are no attacks', () => {
  assert.equal(guessSkill('ich untersuche die Tür'), 'Wahrnehmung');
  assert.equal(guessSkill('was ist hier kaputt'), 'Wahrnehmung');
  assert.ok(isTrivial('wie spät ist es') && !isTrivial('was wollen die Wölfe'));
  assert.equal(guessSkill('ich schnapp mir die Kiste und hau ab', true), 'Akrobatik');
  const hero = { ...she, talents: [{ name: 'Durchschnaufen', text: 'heilt 1W10', uses: 1 }] } as Hero;
  assert.equal(healDice('ich lauf durchs Feuer', hero), null);
});
