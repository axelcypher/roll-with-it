/** One side of a card on the page. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Back, CardData, Size } from '../shared/cards.ts';
import { type Side, paint } from './card-art.ts';

export const titleOf = (c: CardData) => c.fields.name?.trim() || 'Ohne Namen';

export function CardFace({
  card,
  side,
  size,
  width,
  back = null,
  from,
}: {
  card: CardData;
  side: Side;
  size: Size;
  width: number;
  back?: Back | null;
  from?: string; // where its pictures are
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [missing, setMissing] = useState(false);
  const turn = useRef(Promise.resolve());
  const newest = useRef(0);
  useEffect(() => {
    const mine = ++newest.current;
    // one after the other, and only the newest: painting waits for pictures, and an old one must not come in last
    turn.current = turn.current.then(async () => {
      if (mine !== newest.current || !ref.current) return;
      await paint(ref.current, card, side, size, width / size.w, { back, from }).then(
        (v) => setMissing(v.missing),
        () => setMissing(true),
      );
    });
  }, [card, side, size.w, size.h, width, back, from]);
  return (
    <>
      <canvas
        ref={ref}
        role="img"
        aria-label={`${titleOf(card)}, ${side === 'front' ? 'Vorderseite' : 'Rückseite'}`}
        style={{ aspectRatio: `${size.w} / ${size.h}` }}
      />
      {missing && <small class="warn">Das Bild konnte nicht geladen werden.</small>}
    </>
  );
}
