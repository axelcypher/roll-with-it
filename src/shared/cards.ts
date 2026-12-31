/** Cards of one's own in the look of the board game: what a card consists of, and how cards lie on a sheet of paper. */

export type CardKind = 'held' | 'ausruestung';
export interface Field {
  key: string;
  label: string;
  max: number;
  long?: boolean;
  start?: string;
}
/** One more kind of card is one more entry here and one more painter in src/web/card-art.ts. */
export const KINDS: Record<CardKind, { label: string; fields: Field[]; prompt: (motif: string) => string }> = {
  held: {
    label: 'Held',
    fields: [
      { key: 'name', label: 'Name', max: 30 },
      { key: 'attack', label: 'Angriffswürfel', max: 3, start: '2' },
      { key: 'defend', label: 'Verteidigungswürfel', max: 3, start: '2' },
      { key: 'body', label: 'Körperkraft', max: 3, start: '6' },
      { key: 'mind', label: 'Intelligenz', max: 3, start: '3' },
      { key: 'move', label: 'Bewegung', max: 30, start: '2 rote Würfel' },
      { key: 'weapon', label: 'Startwaffe', max: 30 },
      { key: 'armor', label: 'Startrüstung', max: 30, start: 'Keine' },
      { key: 'lead', label: 'Rückseite, erste Zeile', max: 60, start: 'Du bist der Held,' },
      { key: 'text', label: 'Rückseite, Beschreibung und Fähigkeit', max: 500, long: true },
    ],
    prompt: (motif) => `Erzeuge ein Bild im Querformat 3:2 (1536 × 1024) mit transparentem Hintergrund, als PNG.
Motiv: ${motif}.
Stil: gemalte Fantasy-Illustration, kräftige Farben, klare dunkle Konturen, warmes Licht von links oben, etwas überzeichnete Proportionen.
Ausschnitt: eine Figur ab den Oberschenkeln, dynamische Pose, mittig. Der Kopf bleibt ganz im Bild mit etwas Luft darüber. Der Körper läuft unten gerade aus dem Bild, dort liegt später die Wertetabelle.
Kein Text, kein Rahmen, kein Boden, kein Schlagschatten, kein Logo.`,
  },
  ausruestung: {
    label: 'Ausrüstung',
    fields: [
      { key: 'name', label: 'Name', max: 30 },
      { key: 'type', label: 'Art, zum Beispiel Waffe', max: 24, start: 'Waffe' },
      { key: 'text', label: 'Text', max: 400, long: true },
      { key: 'price', label: 'Preis', max: 30, start: '100 Goldmünzen' },
    ],
    prompt: (motif) => `Erzeuge ein Bild im Querformat 3:2 (1536 × 1024).
Motiv: ${motif}, ein einzelner Gegenstand, groß und mittig.
Stil: Holzschnitt mit grober Tusche, nur zwei Farben: Schwarzbraun #1C1310 und Creme #F3E6C4. Keine Grautöne, keine Verläufe.
Hintergrund: heller Lichtkreis hinter dem Gegenstand, davon gehen spitze Strahlen ins Dunkle, unten dunkler Felsboden.
Alles Wichtige bleibt 5 % vom Rand weg. Kein Text, kein Rahmen, kein Logo.`,
  },
};
export const isKind = (v: unknown): v is CardKind => typeof v === 'string' && Object.hasOwn(KINDS, v);

/** How the picture lies in its window: 1 fills it; x and y go from -1 to 1, 0 is the middle. */
export interface View {
  zoom: number;
  x: number;
  y: number;
}
export interface CardData {
  kind: CardKind;
  fields: Record<string, string>;
  picture: string | null; // the SHA-256 of the file, so that a card finds its picture again on another server
  view: View;
}
export interface Card extends CardData {
  id: string;
  rev: number;
}

export const newCard = (kind: CardKind): CardData => ({
  kind,
  fields: Object.fromEntries(KINDS[kind].fields.map((f) => [f.key, f.start ?? ''])),
  picture: null,
  view: { zoom: 1, x: 0, y: 0 },
});

const num = (v: unknown, min: number, max: number, or: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or;
/** Takes only what belongs to a card; null: this is none. */
export function readCard(v: unknown): CardData | null {
  if (!v || typeof v !== 'object') return null;
  const { kind, fields, picture, view } = v as Record<string, unknown>;
  if (!isKind(kind) || !fields || typeof fields !== 'object') return null;
  const given = fields as Record<string, unknown>;
  const at = (view && typeof view === 'object' ? view : {}) as Record<string, unknown>;
  return {
    kind,
    fields: Object.fromEntries(
      KINDS[kind].fields.map((f) => {
        const text = typeof given[f.key] === 'string' ? (given[f.key] as string) : '';
        return [f.key, (f.long ? text : text.replace(/\s+/g, ' ')).slice(0, f.max)];
      }),
    ),
    picture: typeof picture === 'string' && /^[0-9a-f]{64}$/.test(picture) ? picture : null,
    view: { zoom: num(at.zoom, 1, 3, 1), x: num(at.x, -1, 1, 0), y: num(at.y, -1, 1, 0) },
  };
}

/** Of one card, in millimetres. */
export interface Size {
  w: number;
  h: number;
}
export const SIZE: Size = { w: 63, h: 88 };
export const readSize = (v: Record<string, unknown>): Size | null => {
  const ok = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && n >= min && n <= max;
  return ok(v.w, 40, 100) && ok(v.h, 55, 150) ? { w: Math.round(v.w * 10) / 10, h: Math.round(v.h * 10) / 10 } : null;
};

export const A4 = { w: 210, h: 297 };
export const BLEED = 1.5; // goes on beyond the cut, so that no white edge stays
const GAP = 2 * BLEED;
const MARGIN = 6; // from the edge of the paper to the cut: room for the bleed and the marks
const MARK = 3;

export interface Spot {
  x: number;
  y: number;
}
export interface Sheet {
  spots: Spot[]; // top left corner of every card
  backs: Spot[]; // the same card on the back of the paper, turned over its long side
  marks: [number, number, number, number][];
}
/** Everything in millimetres from the top left corner of the paper. */
export function sheetOf({ w, h }: Size): Sheet {
  const cols = Math.floor((A4.w - 2 * MARGIN + GAP) / (w + GAP));
  const rows = Math.floor((A4.h - 2 * MARGIN + GAP) / (h + GAP));
  const width = cols * (w + GAP) - GAP;
  const height = rows * (h + GAP) - GAP;
  const [left, top] = [(A4.w - width) / 2, (A4.h - height) / 2];
  const xs = Array.from({ length: cols }, (_, i) => left + i * (w + GAP));
  const ys = Array.from({ length: rows }, (_, i) => top + i * (h + GAP));
  const spots = ys.flatMap((y) => xs.map((x) => ({ x, y })));
  const out = BLEED + 0.5;
  const marks: Sheet['marks'] = [];
  for (const x of xs.flatMap((v) => [v, v + w]))
    marks.push([x, top - out - MARK, x, top - out], [x, top + height + out, x, top + height + out + MARK]);
  for (const y of ys.flatMap((v) => [v, v + h]))
    marks.push([left - out - MARK, y, left - out, y], [left + width + out, y, left + width + out + MARK, y]);
  return { spots, backs: spots.map(({ x, y }) => ({ x: A4.w - x - w, y })), marks };
}
