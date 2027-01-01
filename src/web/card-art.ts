/**
 * Paints cards on a canvas: the same painter makes the preview and the print, so that both look alike.
 * Everything is laid out on 744 × 1039 units; a card of another shape keeps its content in the middle.
 */
import { BLEED, type Back, type Card, type CardData, type Size, type View, pileOf } from '../shared/cards.ts';
import bannerUrl from './cards/banner.svg?url';
import crestUrl from './cards/crest.svg?url';
import frameUrl from './cards/frame.svg?url';
import gearUrl from './cards/gear.jpg?url';
import heroBackUrl from './cards/hero-back.jpg?url';
import heroUrl from './cards/hero.jpg?url';
import knotUrl from './cards/knot.svg?url';
import axeUrl from './cards/sign-axe.svg?url';
import eyeUrl from './cards/sign-eye.svg?url';
import flameUrl from './cards/sign-flame.svg?url';
import skullUrl from './cards/sign-skull.svg?url';
import tableUrl from './cards/table.svg?url';

const W = 744;
const H = 1039;
const INK = '#1f1410';
const FONT = '"Alegreya Sans", "Gill Sans", sans-serif';
type Ctx = CanvasRenderingContext2D;
export type Side = 'front' | 'back';

const picture = (src: string) =>
  new Promise<HTMLImageElement>((done, fail) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => fail(new Error('Ein Bild konnte nicht geladen werden.'));
    img.src = src;
  });
/** Loads something once, and again if that failed. */
function once<T>(load: (key: string) => Promise<T>) {
  const known = new Map<string, Promise<T>>();
  return (key: string) => {
    const old = known.get(key);
    if (old) return old;
    const now = load(key);
    known.set(key, now);
    now.catch(() => known.delete(key));
    return now;
  };
}
const load = once(picture);
export const pictureUrl = (id: string, from = '/api/karten') => `${from}/picture?id=${id}`;

const fonts = ['500 20px', '800 20px', '900 20px', 'italic 700 20px', 'italic 800 20px'];
const art = once(async () => {
  const [hero, heroBack, gear, banner, table, frame, knot, crest] = await Promise.all(
    [heroUrl, heroBackUrl, gearUrl, bannerUrl, tableUrl, frameUrl, knotUrl, crestUrl].map(load),
  );
  await Promise.all(fonts.map((f) => document.fonts.load(`${f} ${FONT}`)));
  return { hero, heroBack, gear, banner, table, frame, knot, crest } as Record<
    'hero' | 'heroBack' | 'gear' | 'banner' | 'table' | 'frame' | 'knot' | 'crest',
    HTMLImageElement
  >;
});
const SIGNS: Record<string, string> = { Totenkopf: skullUrl, Axt: axeUrl, Flamme: flameUrl, Auge: eyeUrl };
type Art = Awaited<ReturnType<typeof art>>;

const font = (c: Ctx, style: string, size: number) => void (c.font = `${style} ${size}px ${FONT}`);
/** One line in the middle of x; it gets smaller until it fits. `y` is the middle of the line. */
function line(c: Ctx, text: string, x: number, y: number, max: number, style: string, size: number) {
  font(c, style, size);
  const w = c.measureText(text).width;
  const real = w > max ? (size * max) / w : size;
  font(c, style, real);
  c.textAlign = 'center';
  c.fillText(text, x, y + real * 0.32);
}

interface Run {
  text: string;
  style: string;
}
interface Block {
  runs: Run[];
  before?: number; // room above, in lines
  point?: boolean; // one of a list
}
type Word = Run & { w: number };
function wrap(c: Ctx, runs: Run[], size: number, max: number): { words: Word[]; space: number }[] {
  const lines: { words: Word[]; space: number }[] = [];
  font(c, runs[0]?.style ?? '500', size);
  const space = Math.max(c.measureText(' ').width, size * 0.24);
  let now: Word[] = [];
  let used = 0;
  const words = runs.flatMap((r) =>
    r.text
      .split(/\s+/)
      .filter(Boolean)
      .map((text) => ({ text, style: r.style })),
  );
  for (const word of words) {
    font(c, word.style, size);
    const w = c.measureText(word.text).width;
    if (now.length && used + space + w > max) {
      lines.push({ words: now, space });
      now = [];
      used = 0;
    }
    used += (now.length ? space : 0) + w;
    now.push({ ...word, w });
  }
  lines.push({ words: now, space });
  return lines;
}
/** Text in a box from its top; it gets smaller until it fits, and centred lines are made about equally long. */
function text(c: Ctx, blocks: Block[], x: number, y: number, max: number, height: number, size: number, centred: boolean) {
  const set = (s: number) =>
    blocks.map((b) => {
      const lines = wrap(c, b.runs, s, max - (b.point ? s * 0.8 : 0));
      if (!centred || lines.length < 2) return lines;
      let [low, high] = [max / 2, max];
      for (let i = 0; i < 7; i++) {
        const middle = (low + high) / 2;
        const tried = wrap(c, b.runs, s, middle);
        const wide = tried.some((l) => l.words.length === 1 && l.words[0]!.w > middle);
        if (tried.length > lines.length || wide) low = middle;
        else high = middle;
      }
      return wrap(c, b.runs, s, high);
    });
  const tall = (all: ReturnType<typeof set>, s: number) =>
    all.reduce((sum, lines, i) => sum + (lines.length + (blocks[i]!.before ?? 0)) * s * 1.17, 0);
  const wide = (all: ReturnType<typeof set>) => all.some((ls) => ls.some((l) => l.words.some((w) => w.w > max)));
  let s = size;
  let all = set(s);
  while (s > 14 && (tall(all, s) > height || wide(all))) all = set(--s);
  c.textAlign = 'left';
  let at = y;
  all.forEach((lines, i) => {
    const inset = blocks[i]!.point ? s * 0.8 : 0;
    at += (blocks[i]!.before ?? 0) * s * 1.17;
    if (inset) {
      c.beginPath();
      c.arc(x + s * 0.35, at + s * 0.62, s * 0.12, 0, 7);
      c.fill();
    }
    for (const l of lines) {
      const w = l.words.reduce((sum, v) => sum + v.w, 0) + l.space * (l.words.length - 1);
      let left = centred ? x + (max - w) / 2 : x + inset;
      for (const word of l.words) {
        font(c, word.style, s);
        c.fillText(word.text, left, at + s * 0.9);
        left += word.w + l.space;
      }
      at += s * 1.17;
    }
  });
}
const paragraphs = (value: string, style: string, first?: Run): Block[] =>
  (value.trim() || first ? value.trim().split(/\n+/) : []).map((p, i) => ({
    runs: [...(i === 0 && first ? [first] : []), { text: p, style }],
    before: i ? 0.4 : 0,
  }));

function banner(c: Ctx, a: Art, name: string, y: number, scale: number) {
  const w = 608 * scale;
  c.drawImage(a.banner, (W - w) / 2, y, w, 150 * scale);
  line(c, name, W / 2 + 3 * scale, y + 56 * scale, 480 * scale, '800', 56 * scale);
}

/** Fills a window with a picture. */
function cover(c: Ctx, img: HTMLImageElement, view: View, x: number, y: number, w: number, h: number, round = 0) {
  const scale = Math.max(w / img.width, h / img.height) * view.zoom;
  const [pw, ph] = [img.width * scale, img.height * scale];
  c.save();
  c.beginPath();
  c.roundRect(x, y, w, h, round);
  c.clip();
  c.drawImage(img, x + ((w - pw) / 2) * (1 - view.x), y + ((h - ph) / 2) * (1 - view.y), pw, ph);
  c.restore();
}

/** Somebody who stands behind the table with the numbers. */
function figure(c: Ctx, card: CardData, img: HTMLImageElement | null, bottom: number) {
  if (img) {
    const room = bottom - 180;
    const scale = Math.min(W / img.width, room / img.height) * card.view.zoom;
    const [w, h] = [img.width * scale, img.height * scale];
    c.save();
    c.beginPath();
    c.rect(-W, -H, 3 * W, H + bottom + 90); // below the table nothing of the picture may show
    c.clip();
    c.drawImage(img, (W - w) / 2 + (card.view.x * Math.max(W, w)) / 2, bottom - h + (card.view.y * Math.max(room, h)) / 2, w, h);
    c.restore();
  }
}

function heroFront(c: Ctx, a: Art, card: CardData, img: HTMLImageElement | null) {
  const f = card.fields;
  figure(c, card, img, 740);
  banner(c, a, f.name ?? '', 56, 1);
  const [x, y] = [72, 712];
  c.drawImage(a.table, x, y, 600, 178);
  const [left, right] = [x + 16, x + 582];
  const col = (right - left) / 4;
  const mid = (i: number) => left + (i + 0.5) * col;
  line(c, 'Angriffs-', mid(0), y + 38, col - 8, '800', 24);
  line(c, 'würfel', mid(0), y + 61, col - 8, '800', 24);
  line(c, 'Verteidigungs-', mid(1), y + 39, col - 14, '800', 21);
  line(c, 'würfel', mid(1), y + 60, col - 8, '800', 21);
  line(c, 'Startpunkte', left + 3 * col, y + 31, 2 * col - 16, '800', 24);
  line(c, 'Körperkraft', mid(2), y + 64, col - 12, '800', 24);
  line(c, 'Intelligenz', mid(3), y + 64, col - 12, '800', 24);
  c.fillStyle = '#1c1310';
  for (const [lx, ly, w, h] of [
    [left, y + 82, right - left, 2],
    [left + 2 * col, y + 45, 2 * col, 2],
    [left + col, y + 16, 2, 138],
    [left + 2 * col, y + 16, 2, 138],
    [left + 3 * col, y + 45, 2, 109],
  ] as const)
    c.fillRect(lx, ly, w, h);
  c.fillStyle = INK;
  [f.attack, f.defend, f.body, f.mind].forEach((v, i) => line(c, v ?? '', mid(i), y + 119, col - 24, '900', 62));
  [
    ['Bewegung', f.move],
    ['Startwaffe', f.weapon],
    ['Startrüstung', f.armor],
  ].forEach(([label, value], i) => {
    const base = 918 + i * 34;
    font(c, '800', 30);
    c.textAlign = 'left';
    c.fillText(label!, 92, base);
    const from = 92 + c.measureText(label!).width + 8;
    const start = 436;
    for (let dot = start - 10; dot > from; dot -= 8) {
      c.beginPath();
      c.arc(dot, base - 2, 2, 0, 7);
      c.fill();
    }
    const w = c.measureText(value ?? '').width;
    if (w > 216) font(c, '800', (30 * 216) / w);
    c.fillText(value ?? '', start, base);
  });
}

function heroBack(c: Ctx, a: Art, card: CardData) {
  for (const [x, y, sx, sy] of [
    [54, 54, 1, 1],
    [690, 54, -1, 1],
    [54, 985, 1, -1],
    [690, 985, -1, -1],
  ] as const) {
    c.save();
    c.translate(x, y);
    c.scale(sx, sy);
    c.drawImage(a.knot, 0, 0, 104, 104);
    c.restore();
  }
  banner(c, a, card.fields.name ?? '', 132, 0.84);
  c.globalAlpha = 0.5;
  c.drawImage(a.crest, W / 2 - 75, 780, 150, 150);
  c.globalAlpha = 1;
  const lead = card.fields.lead?.trim();
  const blocks = paragraphs(card.fields.text ?? '', 'italic 700');
  text(c, [...(lead ? [{ runs: [{ text: lead, style: '900' }] }] : []), ...blocks], 112, 312, 520, 455, 42, true);
}

function monsterFront(c: Ctx, a: Art, card: CardData, img: HTMLImageElement | null, sign: HTMLImageElement | null) {
  const f = card.fields;
  const [x, y] = [72, 752];
  figure(c, card, img, y + 28);
  banner(c, a, f.name ?? '', 56, 1);
  if (sign) c.drawImage(sign, 84, y - 122, 132, 132);
  c.drawImage(a.table, x, y, 600, 178);
  const [left, right] = [x + 16, x + 582];
  const col = (right - left) / 5;
  c.fillStyle = '#1c1310';
  c.fillRect(left, y + 82, right - left, 2);
  for (let i = 1; i < 5; i++) c.fillRect(left + i * col, y + 16, 2, 138);
  c.fillStyle = INK;
  const columns: [string, string, string | undefined][] = [
    ['Bewegungs-', 'felder', f.move],
    ['Angriffs-', 'würfel', f.attack],
    ['Verteidigungs-', 'würfel', f.defend],
    ['Körper-', 'kraft', f.body],
    ['Intelligenz', '', f.mind],
  ];
  columns.forEach(([one, two, value], i) => {
    const mid = left + (i + 0.5) * col + (i === 0 ? 4 : i === 4 ? -4 : 0); // away from the torn edge
    line(c, one, mid, y + (two ? 39 : 50), col - 24, '800', 22);
    if (two) line(c, two, mid, y + 61, col - 10, '800', 22);
    line(c, value ?? '', mid, y + 119, col - 20, '900', 62);
  });
  line(c, f.group ?? '', W / 2, y + 206, 540, '800', 32);
}

/** Headings and points, for what everybody wants to look up at the table. */
function overview(c: Ctx, card: CardData) {
  const lines = (card.fields.text ?? '').split('\n').filter((l) => l.trim());
  const blocks = lines.map((l): Block => {
    const [, mark, rest] = /^\s*(#+|[-•*](?=\s))?\s*(.*)$/.exec(l)!;
    if (mark?.startsWith('#')) return { runs: [{ text: rest!, style: '900' }], before: 0.45 };
    return { runs: [{ text: rest!, style: '500' }], point: !!mark, before: mark ? 0.08 : 0.2 };
  });
  line(c, card.fields.name ?? '', W / 2, 104, 560, '800', 52);
  text(c, blocks, 88, 148, 568, 806, 38, false);
}

function gearFront(c: Ctx, a: Art, card: CardData, img: HTMLImageElement | null) {
  const f = card.fields;
  line(c, f.name ?? '', W / 2, 103, 548, '800', 58);
  const [x, y, w, h] = [102, 154, 540, 360];
  if (img) cover(c, img, card.view, x, y, w, h);
  c.drawImage(a.frame, 94, 146, 556, 376);
  const type = f.type?.trim();
  const blocks = paragraphs(f.text ?? '', '500', type ? { text: `${type}:`, style: 'italic 800' } : undefined);
  const flavor = f.flavor?.trim();
  if (flavor && blocks[0]) blocks[0].before = 0.5;
  if (flavor) blocks.unshift({ runs: [{ text: flavor, style: 'italic 700' }] });
  const price = f.price?.trim();
  text(c, [...blocks, ...(price ? [{ runs: [{ text: price, style: '800' }], before: 0.5 }] : [])], 106, 546, 532, 400, 39, false);
}

/** Without a picture of its own a pile shows the coat of arms. */
function pileBack(c: Ctx, a: Art, name: string) {
  c.drawImage(a.crest, W / 2 - 210, 270, 420, 420);
  line(c, name, W / 2, 780, 548, '800', 84);
}

/**
 * Paints one side; `k` is pixels per millimetre, `back` the picture of the pile. With `bleed` the paper goes on beyond the
 * cut: it is mirrored there, so that no edge shows.
 */
export async function paint(
  canvas: HTMLCanvasElement,
  card: Card | CardData,
  side: Side,
  size: Size,
  k: number,
  { bleed = false, back = null, from }: { bleed?: boolean; back?: Back | null; from?: string } = {},
) {
  const a = await art('');
  const pile = side === 'back' ? pileOf(card) : null;
  const wanted = side === 'front' ? card.picture : pile !== null ? (back?.picture ?? null) : null;
  const img = wanted ? await load(pictureUrl(wanted, from)).catch(() => null) : null;
  const signUrl = side === 'front' && card.kind === 'monster' ? SIGNS[card.fields.sign ?? ''] : undefined;
  const sign = signUrl ? await load(signUrl) : null;
  const edge = bleed ? BLEED * k : 0;
  const [w, h] = [size.w * k, size.h * k];
  canvas.width = Math.round(w + 2 * edge);
  canvas.height = Math.round(h + 2 * edge);
  const c = canvas.getContext('2d')!;
  const bare = card.kind === 'held' || card.kind === 'monster' || card.kind === 'uebersicht';
  const ground = pile !== null || !bare ? a.gear : side === 'front' ? a.hero : a.heroBack;
  const whole = pile !== null && img && back && card.kind === 'monster'; // the picture goes to the edge
  c.translate(edge, edge);
  for (const i of bleed ? [-1, 1, 0] : [0])
    for (const j of bleed ? [-1, 1, 0] : [0]) {
      c.save();
      c.translate(i > 0 ? 2 * w : 0, j > 0 ? 2 * h : 0);
      c.scale(i ? -1 : 1, j ? -1 : 1);
      if (whole) cover(c, img, back.view, 0, 0, w, h);
      else if (pile !== null && img) {
        c.fillStyle = '#21130f';
        c.fillRect(0, 0, w, h);
      } else c.drawImage(ground, 0, 0, w, h);
      c.restore();
    }
  if (pile !== null && img && back && !whole) cover(c, img, back.view, 0.045 * w, 0.045 * w, 0.91 * w, h - 0.09 * w, 0.03 * w);
  const scale = Math.min(w / W, h / H);
  c.translate((w - W * scale) / 2, (h - H * scale) / 2);
  c.scale(scale, scale);
  c.fillStyle = INK;
  if (pile !== null) {
    if (!img) pileBack(c, a, pile);
    else if (!whole) banner(c, a, pile, 836, 0.92);
  } else if (side === 'back') heroBack(c, a, card);
  else if (card.kind === 'held') heroFront(c, a, card, img);
  else if (card.kind === 'monster') monsterFront(c, a, card, img, sign);
  else if (card.kind === 'uebersicht') overview(c, card);
  else gearFront(c, a, card, img);
  return { missing: !!wanted && !img };
}
