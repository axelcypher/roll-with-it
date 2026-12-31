/**
 * Things of single adventures that have a picture of their own, on the board and in somebody's hands.
 * A new one is a line here and a picture in `src/web/paint/objects.ts`.
 */
export type State = [done: string, act: string, back: string];
export interface Thing {
  name: string;
  word: RegExp; // the name on the board may be longer: "Alter Brunnen"
  kind: 'moebel' | 'ding'; // nobody walks over furniture
  w: number;
  h: number;
  state?: State; // the second picture
}
const BROKEN: State = ['zerbrochen', 'Zerbrechen', 'Doch ganz'];
const OPEN: State = ['offen', 'Öffnen', 'Doch zu'];
const OUT: State = ['gelöscht', 'Löschen', 'Anzünden'];
const t = (name: string, word: RegExp, kind: Thing['kind'], w = 1, h = 1, state?: State): Thing => ({
  ...{ name, word, kind, w, h },
  ...(state ? { state } : {}),
});
export const THINGS_DRAWN: Thing[] = [
  t('Brunnen', /brunnen/i, 'moebel', 1, 1, ['versiegt', 'Versiegt', 'Doch Wasser']),
  t('Glocke', /glocke(?!n)/i, 'moebel', 2, 2, ['gestürzt', 'Stürzt', 'Doch ganz']),
  t('Kette', /ketten?/i, 'ding', 1, 1, ['gelöst', 'Lösen', 'Doch fest']),
  t('Urne', /urnen?/i, 'moebel', 1, 1, BROKEN),
  t('Altar', /altar/i, 'moebel', 2, 1, ['entweiht', 'Entweihen', 'Weihen']),
  t('Statue', /statue/i, 'moebel', 1, 1, BROKEN),
  t('Säule', /säule/i, 'moebel', 1, 1, BROKEN),
  t('Podest', /podest|sockel/i, 'moebel'),
  t('Sarg', /sarg/i, 'moebel', 2, 1, OPEN),
  t('Käfig', /käfig/i, 'moebel', 1, 1, OPEN),
  t('Kessel', /kessel/i, 'moebel', 1, 1, ['leer', 'Leeren', 'Doch voll']),
  t('Fass', /fass/i, 'moebel', 1, 1, BROKEN),
  t('Kiste', /kiste/i, 'moebel', 1, 1, OPEN),
  t('Lagerfeuer', /feuer/i, 'moebel', 1, 1, OUT),
  t('Fackel', /fackel/i, 'ding', 1, 1, OUT),
  t('Hebel', /hebel/i, 'ding', 1, 1, ['umgelegt', 'Umlegen', 'Zurücklegen']),
  t('Portal', /portal/i, 'ding', 2, 2, ['offen', 'Öffnen', 'Schließen']),
  t('Runenkreis', /runenkreis|bannkreis/i, 'ding', 2, 2, ['entzündet', 'Entzünden', 'Erlischt']),
  t('Brücke', /brücke/i, 'ding', 2, 1, ['eingestürzt', 'Einstürzen', 'Doch ganz']),
  t('Spinnennetz', /netz/i, 'ding', 1, 1, ['zerrissen', 'Zerreißen', 'Doch ganz']),
  t('Knochen', /knochen/i, 'ding'),
  t('Schlüssel', /schlüssel/i, 'ding'),
  t('Siegel', /siegel/i, 'ding'),
  t('Trank', /trank|wasser|öl$|gift/i, 'ding'),
  t('Hammer', /hammer/i, 'ding'),
  t('Schwert', /schwert|klinge|dolch/i, 'ding'),
  t('Schild', /schild/i, 'ding'),
  t('Schriftrolle', /rolle|brief|karte/i, 'ding'),
  t('Buch', /buch/i, 'ding'),
  t('Kelch', /kelch/i, 'ding'),
  t('Edelstein', /stein$|juwel|kristall/i, 'ding'),
  t('Amulett', /amulett|talisman/i, 'ding'),
  t('Krone', /krone/i, 'ding'),
  t('Gold', /gold|münzen/i, 'ding'),
];
/** What a name is about stands at its end: a "Glockenschlüssel" is a key. */
export function thingOf(name: string): Thing | undefined {
  let best: Thing | undefined;
  let end = -1;
  for (const o of THINGS_DRAWN) {
    const m = o.word.exec(name);
    if (m && m.index + m[0].length > end) [best, end] = [o, m.index + m[0].length];
  }
  return best;
}
