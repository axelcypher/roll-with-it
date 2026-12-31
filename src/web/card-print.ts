/** Puts cards on sheets of A4, with marks to cut along, and the backs on the page after them. */
import { A4, BLEED, type Card, type Size, sheetOf } from '../shared/cards.ts';
import { type Jpeg, type PdfPage, pdfOf } from '../shared/pdf.ts';
import { type Side, paint } from './card-art.ts';

const K = 600 / 25.4; // 600 dots per inch

export async function printCards(cards: Card[], size: Size, backs: boolean, step: (part: number) => void): Promise<Blob> {
  const { spots, backs: turned, marks } = sheetOf(size);
  const canvas = document.createElement('canvas');
  const known = new Map<string, Jpeg>();
  const total = new Set(cards.map((c) => c.id)).size * (backs ? 2 : 1);
  const jpeg = async (card: Card, side: Side): Promise<Jpeg> => {
    const key = side === 'back' && card.kind === 'ausruestung' ? 'ausruestung' : `${card.id} ${side}`;
    const old = known.get(key);
    if (old) return old;
    const { missing } = await paint(canvas, card, side, size, K, true);
    if (missing) throw new Error(`Das Bild von „${card.fields.name}“ konnte nicht geladen werden.`);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
    if (!blob) throw new Error('Der Speicher dieses Geräts reicht nicht. Drucke weniger Karten auf einmal.');
    const made = { data: new Uint8Array(await blob.arrayBuffer()), w: canvas.width, h: canvas.height };
    known.set(key, made);
    step(known.size / total);
    return made;
  };
  const pages: PdfPage[] = [];
  for (let from = 0; from < cards.length; from += spots.length) {
    const here = cards.slice(from, from + spots.length);
    for (const side of backs ? (['front', 'back'] as const) : (['front'] as const)) {
      const page: PdfPage = { images: [], lines: marks };
      for (const [i, card] of here.entries()) {
        const { x, y } = (side === 'front' ? spots : turned)[i]!;
        page.images.push({ jpeg: await jpeg(card, side), x: x - BLEED, y: y - BLEED, w: size.w + 2 * BLEED, h: size.h + 2 * BLEED });
      }
      pages.push(page);
    }
  }
  canvas.width = canvas.height = 0;
  return new Blob([pdfOf(pages, A4)], { type: 'application/pdf' });
}
