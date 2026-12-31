/** Cards of one's own in the look of the board game: what a card consists of, and how cards lie on a sheet of paper. */

export type CardKind = 'held' | 'monster' | 'ausruestung' | 'zauber' | 'artefakt' | 'schatz' | 'uebersicht';
export interface Field {
  key: string;
  label: string;
  max: number;
  long?: boolean;
  start?: string;
  options?: string[]; // one of these, the first if nothing is chosen
  suggest?: string[];
}
interface Kind {
  label: string;
  fields: Field[];
  /** What the back says if the card does not say it itself; none: every card has a back of its own. */
  back?: string;
  /** The request for the picture on the front; none: the front has no picture. */
  prompt?: (motif: string) => string;
}
/** Cards with the same word here lie on the same pile: they have one back, so that nobody can tell them apart. */
const pile = (...suggest: string[]): Field => ({ key: 'back', label: 'Stapel, steht auf der Rückseite', max: 24, suggest });
const ink = (motif: string, ground: string) => `Erzeuge ein Bild im Querformat 3:2 (1536 × 1024).
Motiv: ${motif}.
Stil: Holzschnitt mit grober Tusche, nur zwei Farben: Schwarzbraun #1C1310 und Creme #F3E6C4. Keine Grautöne, keine Verläufe.
${ground}
Alles Wichtige bleibt 5 % vom Rand weg. Kein Text, kein Rahmen, kein Logo.`;
const THING = 'Hintergrund: heller Lichtkreis hinter dem Gegenstand, davon gehen spitze Strahlen ins Dunkle, unten dunkler Felsboden.';
export const backPrompt = (motif: string) => `Erzeuge ein Bild im Hochformat 2:3 (1024 × 1536).
Motiv: ${motif}.
Stil: gemalte Fantasy-Illustration, kräftige Farben, starkes Licht im Dunkeln, dramatisch, das Motiv füllt das ganze Bild.
Das Wichtigste liegt in der Mitte und oben. Das untere Fünftel bleibt ruhig, dort liegt später ein Schriftband.
Kein Text, kein Rahmen, kein Logo.`;

/** One more kind of card is one more entry here and one more painter in src/web/card-art.ts. */
export const KINDS: Record<CardKind, Kind> = {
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
  monster: {
    label: 'Monster',
    back: 'Monster',
    fields: [
      { key: 'name', label: 'Name', max: 30 },
      { key: 'move', label: 'Bewegungsfelder', max: 3, start: '6' },
      { key: 'attack', label: 'Angriffswürfel', max: 3, start: '2' },
      { key: 'defend', label: 'Verteidigungswürfel', max: 3, start: '2' },
      { key: 'body', label: 'Körperkraft', max: 3, start: '1' },
      { key: 'mind', label: 'Intelligenz', max: 3, start: '1' },
      { key: 'group', label: 'Art, zum Beispiel Untot', max: 40 },
      { key: 'sign', label: 'Zeichen', max: 20, options: ['Ohne Zeichen', 'Totenkopf', 'Axt', 'Flamme', 'Auge'] },
      pile(),
    ],
    prompt: (motif) => `Erzeuge ein Bild im Querformat 3:2 (1536 × 1024) mit transparentem Hintergrund, als PNG.
Motiv: ${motif}.
Stil: gemalte Fantasy-Illustration, kräftige Farben, klare dunkle Konturen, warmes Licht von links oben, etwas überzeichnete Proportionen.
Ausschnitt: ein einzelnes Monster ab den Knien, bedrohliche Pose, mittig. Der Kopf bleibt ganz im Bild mit etwas Luft darüber. Der Körper läuft unten gerade aus dem Bild, dort liegt später die Wertetabelle.
Kein Text, kein Rahmen, kein Boden, kein Schlagschatten, kein Logo.`,
  },
  ausruestung: {
    back: 'Ausrüstung',
    label: 'Ausrüstung',
    fields: [
      { key: 'name', label: 'Name', max: 30 },
      { key: 'type', label: 'Art, zum Beispiel Waffe', max: 24, start: 'Waffe' },
      { key: 'text', label: 'Text', max: 400, long: true },
      { key: 'price', label: 'Preis', max: 30, start: '100 Goldmünzen' },
      pile(),
    ],
    prompt: (motif) => ink(`${motif}, ein einzelner Gegenstand, groß und mittig`, THING),
  },
  zauber: {
    label: 'Zauber',
    back: 'Zauber',
    fields: [
      { key: 'name', label: 'Name', max: 30 },
      { key: 'text', label: 'Text', max: 500, long: true },
      pile('Luftzauber', 'Wasserzauber', 'Feuerzauber', 'Erdzauber', 'Schreckenszauber'),
    ],
    prompt: (motif) =>
      ink(`${motif}, der Zauber im Augenblick seiner Wirkung`, 'Hintergrund: wenige kräftige Linien, die zur Mitte führen.'),
  },
  artefakt: {
    label: 'Artefakt',
    back: 'Artefakt',
    fields: [
      { key: 'name', label: 'Name', max: 30 },
      { key: 'flavor', label: 'Stimmungstext, kursiv', max: 160 },
      { key: 'text', label: 'Text', max: 500, long: true },
      pile(),
    ],
    prompt: (motif) => ink(`${motif}, ein einzelner magischer Gegenstand, groß und mittig`, THING),
  },
  schatz: {
    label: 'Schatz',
    back: 'Schatz',
    fields: [
      { key: 'name', label: 'Name', max: 30 },
      { key: 'flavor', label: 'Stimmungstext, kursiv', max: 160 },
      { key: 'text', label: 'Text', max: 500, long: true },
      pile(),
    ],
    prompt: (motif) => ink(motif, 'Hintergrund: Gewölbe aus groben Steinen, zum Rand hin dunkel.'),
  },
  uebersicht: {
    label: 'Übersicht',
    back: 'Übersicht',
    fields: [
      { key: 'name', label: 'Überschrift', max: 40 },
      { key: 'text', label: 'Text. Mit # beginnt eine Überschrift, mit - ein Punkt', max: 1200, long: true },
      pile(),
    ],
  },
};
export const isKind = (v: unknown): v is CardKind => typeof v === 'string' && Object.hasOwn(KINDS, v);

/** The word on the back of the pile this card lies on; null: it has a back of its own. */
export function pileOf(c: CardData): string | null {
  const usual = KINDS[c.kind].back;
  return usual ? c.fields.back?.trim() || usual : null;
}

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
/** The picture on the back of a whole pile. */
export interface Back {
  picture: string;
  view: View;
}
export type Backs = Record<string, Back>;
export const backFor = (backs: Backs, c: CardData): Back | null => {
  const p = pileOf(c);
  return p !== null && Object.hasOwn(backs, p) ? backs[p]! : null;
};
export interface Card extends CardData {
  id: string;
  rev: number;
}

export const newCard = (kind: CardKind): CardData => ({
  kind,
  fields: Object.fromEntries(KINDS[kind].fields.map((f) => [f.key, f.start ?? f.options?.[0] ?? ''])),
  picture: null,
  view: { zoom: 1, x: 0, y: 0 },
});

const num = (v: unknown, min: number, max: number, or: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or;
const readPicture = (v: unknown) => (typeof v === 'string' && /^[0-9a-f]{64}$/.test(v) ? v : null);
function readView(v: unknown): View {
  const at = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { zoom: num(at.zoom, 1, 3, 1), x: num(at.x, -1, 1, 0), y: num(at.y, -1, 1, 0) };
}
/** Null: this is no back of a pile. */
export function readBack(v: Record<string, unknown>): { pile: string; picture: string | null; view: View } | null {
  const name = typeof v.pile === 'string' ? v.pile.replace(/\s+/g, ' ').trim() : '';
  return name && name.length <= 24 ? { pile: name, picture: readPicture(v.picture), view: readView(v.view) } : null;
}
/** Takes only what belongs to a card; null: this is none. */
export function readCard(v: unknown): CardData | null {
  if (!v || typeof v !== 'object') return null;
  const { kind, fields, picture, view } = v as Record<string, unknown>;
  if (!isKind(kind) || !fields || typeof fields !== 'object') return null;
  const given = fields as Record<string, unknown>;
  return {
    kind,
    fields: Object.fromEntries(
      KINDS[kind].fields.map((f) => {
        const text = typeof given[f.key] === 'string' ? (given[f.key] as string) : '';
        if (f.options) return [f.key, f.options.includes(text) ? text : f.options[0]!];
        return [f.key, (f.long ? text : text.replace(/\s+/g, ' ')).slice(0, f.max)];
      }),
    ),
    picture: readPicture(picture),
    view: readView(view),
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
