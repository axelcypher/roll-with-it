/**
 * Paints cards on a canvas: the same painter makes the preview and the print, so that both look alike.
 * Everything is laid out on 744 × 1039 units; a card of another shape keeps its content in the middle.
 */
import { BLEED, type Card, type CardData, type Size } from '../shared/cards.ts';
import bannerUrl from './cards/banner.svg?url';
import crestUrl from './cards/crest.svg?url';
import frameUrl from './cards/frame.svg?url';
import gearUrl from './cards/gear.jpg?url';
import heroBackUrl from './cards/hero-back.jpg?url';
import heroUrl from './cards/hero.jpg?url';
import knotUrl from './cards/knot.svg?url';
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
export const pictureUrl = (id: string) => `/api/karten/picture?id=${id}`;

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
      const lines = wrap(c, b.runs, s, max);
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
    at += (blocks[i]!.before ?? 0) * s * 1.17;
    for (const l of lines) {
      const w = l.words.reduce((sum, v) => sum + v.w, 0) + l.space * (l.words.length - 1);
      let left = centred ? x + (max - w) / 2 : x;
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

function heroFront(c: Ctx, a: Art, card: CardData, img: HTMLImageElement | null) {
  const f = card.fields;
  if (img) {
    const bottom = 740;
    const scale = Math.min(W / img.width, 560 / img.height) * card.view.zoom;
    const [w, h] = [img.width * scale, img.height * scale];
    c.save();
    c.beginPath();
    c.rect(-W, -H, 3 * W, H + bottom + 90); // below the table nothing of the picture may show
    c.clip();
    c.drawImage(img, (W - w) / 2 + (card.view.x * Math.max(W, w)) / 2, bottom - h + (card.view.y * Math.max(560, h)) / 2, w, h);
    c.restore();
  }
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

function gearFront(c: Ctx, a: Art, card: CardData, img: HTMLImageElement | null) {
  const f = card.fields;
  line(c, f.name ?? '', W / 2, 103, 548, '800', 58);
  const [x, y, w, h] = [102, 154, 540, 360];
  if (img) {
    const scale = Math.max(w / img.width, h / img.height) * card.view.zoom;
    const [pw, ph] = [img.width * scale, img.height * scale];
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    c.drawImage(img, x + ((w - pw) / 2) * (1 - card.view.x), y + ((h - ph) / 2) * (1 - card.view.y), pw, ph);
    c.restore();
  }
  c.drawImage(a.frame, 94, 146, 556, 376);
  const type = f.type?.trim();
  const blocks = paragraphs(f.text ?? '', '500', type ? { text: `${type}:`, style: 'italic 800' } : undefined);
  const price = f.price?.trim();
  text(c, [...blocks, ...(price ? [{ runs: [{ text: price, style: '800' }], before: 0.5 }] : [])], 106, 546, 532, 400, 39, false);
}

/** All pieces of equipment have the same back, so that nobody can tell them apart in a pile. */
function gearBack(c: Ctx, a: Art) {
  c.drawImage(a.crest, W / 2 - 210, 270, 420, 420);
  line(c, 'Ausrüstung', W / 2, 780, 548, '800', 84);
}

/**
 * Paints one side; `k` is pixels per millimetre. With `bleed` the paper goes on beyond the cut: it is mirrored there,
 * so that no edge shows.
 */
export async function paint(canvas: HTMLCanvasElement, card: Card | CardData, side: Side, size: Size, k: number, bleed = false) {
  const a = await art('');
  const img = side === 'front' && card.picture ? await load(pictureUrl(card.picture)).catch(() => null) : null;
  const edge = bleed ? BLEED * k : 0;
  const [w, h] = [size.w * k, size.h * k];
  canvas.width = Math.round(w + 2 * edge);
  canvas.height = Math.round(h + 2 * edge);
  const c = canvas.getContext('2d')!;
  const ground = card.kind === 'ausruestung' ? a.gear : side === 'front' ? a.hero : a.heroBack;
  c.translate(edge, edge);
  for (const i of bleed ? [-1, 1, 0] : [0])
    for (const j of bleed ? [-1, 1, 0] : [0]) {
      c.save();
      c.translate(i > 0 ? 2 * w : 0, j > 0 ? 2 * h : 0);
      c.scale(i ? -1 : 1, j ? -1 : 1);
      c.drawImage(ground, 0, 0, w, h);
      c.restore();
    }
  const scale = Math.min(w / W, h / H);
  c.translate((w - W * scale) / 2, (h - H * scale) / 2);
  c.scale(scale, scale);
  c.fillStyle = INK;
  if (card.kind === 'held') side === 'front' ? heroFront(c, a, card, img) : heroBack(c, a, card);
  else side === 'front' ? gearFront(c, a, card, img) : gearBack(c, a);
  return { missing: !!card.picture && side === 'front' && !img };
}
