/** Cards of one's own for the board game. They have nothing to do with the board itself. */
import { createHash, randomUUID } from 'node:crypto';
import { type Backs, type Card, SIZE, type Size, readBack, readCard, readSize } from '../shared/cards.ts';
import type { Db } from './db.ts';
import { type Ctx, HEADERS, type Handler, Refused, body, json, readJson } from './web.ts';

const MAX_CARDS = 500;
const MAX_PILES = 100;
const MAX_PICTURE = 12 * 1024 * 1024;

const typeOf = (b: Buffer): string | null => {
  if (b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (b.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
};

/** `need` refuses whoever may not come in, and gives a check for after the body of the request has arrived. */
export function cardRoutes(db: Db, need: (c: Ctx) => () => unknown): Record<string, Handler> {
  const size = (): Size => {
    try {
      return readSize(JSON.parse(db.get('card_size') ?? '{}')) ?? SIZE;
    } catch {
      return SIZE;
    }
  };
  const backs = (): Backs => JSON.parse(db.get('card_backs') ?? '{}') as Backs;
  const inside = async <T>(c: Ctx, read: () => Promise<T>): Promise<T> => {
    const may = need(c);
    const v = await read();
    if (!may()) throw new Refused(401, 'Bitte neu anmelden.');
    return v;
  };
  return {
    'GET /api/karten': (c) => {
      need(c);
      json(c.res, 200, {
        size: size(),
        backs: backs(),
        cards: db.cards().map(({ id, rev, json: j }) => ({ ...JSON.parse(j), id, rev }) as Card),
      });
    },
    'POST /api/karten/save': async (c) => {
      const v = await inside(c, () => readJson(c.req));
      const card = readCard(v.card);
      if (!card) throw new Refused(400, 'Das ist keine Karte.');
      if (card.picture && !db.hasPicture(card.picture)) throw new Refused(400, 'Dieses Bild ist nicht auf dem Server.');
      if (v.id === undefined) {
        if (db.cards().length >= MAX_CARDS) throw new Refused(409, `Mehr als ${MAX_CARDS} Karten gehen nicht.`);
        const id = randomUUID();
        db.addCard(id, JSON.stringify(card));
        return json(c.res, 200, { id, rev: 1 });
      }
      const [id, rev] = [String(v.id), Number(v.rev)];
      if (!db.saveCard(id, rev, JSON.stringify(card))) throw new Refused(409, 'Diese Karte wurde inzwischen woanders geändert.');
      json(c.res, 200, { id, rev: rev + 1 });
    },
    /** A card that was taken away stays in the database and can come back. */
    'POST /api/karten/gone': async (c) => {
      const v = await inside(c, () => readJson(c.req));
      if (!db.cardGone(String(v.id), v.gone === true)) throw new Refused(404, 'Diese Karte gibt es nicht.');
      json(c.res, 200, {});
    },
    'POST /api/karten/size': async (c) => {
      const next = readSize(await inside(c, () => readJson(c.req)));
      if (!next) throw new Refused(400, 'Die Breite muss zwischen 40 und 100 mm liegen, die Höhe zwischen 55 und 150 mm.');
      db.set('card_size', JSON.stringify(next));
      json(c.res, 200, next);
    },
    /** The picture on the back of all cards of one pile; without one the back is the drawn one again. */
    'POST /api/karten/back': async (c) => {
      const next = readBack(await inside(c, () => readJson(c.req)));
      if (!next) throw new Refused(400, 'Der Stapel braucht einen Namen.');
      const { pile, picture, view } = next;
      if (picture && !db.hasPicture(picture)) throw new Refused(400, 'Dieses Bild ist nicht auf dem Server.');
      const all = Object.entries(backs()).filter(([k]) => k !== pile);
      if (picture && all.length >= MAX_PILES) throw new Refused(409, `Mehr als ${MAX_PILES} Rückseiten gehen nicht.`);
      if (picture) all.push([pile, { picture, view }]);
      db.set('card_backs', JSON.stringify(Object.fromEntries(all)));
      json(c.res, 200, {});
    },
    'POST /api/karten/picture': async (c) => {
      const data = await inside(c, () => body(c.req, MAX_PICTURE));
      const type = typeOf(data);
      if (!type) throw new Refused(400, 'Das Bild muss PNG, JPEG oder WebP sein.');
      const id = createHash('sha256').update(data).digest('hex');
      db.addPicture(id, type, data);
      json(c.res, 200, { id });
    },
    'GET /api/karten/picture': (c) => {
      need(c);
      const p = db.picture(c.url.searchParams.get('id') ?? '');
      if (!p) throw new Refused(404, 'Dieses Bild gibt es nicht.');
      c.res.writeHead(200, { ...HEADERS, 'content-type': p.type, 'cache-control': 'private, max-age=31536000, immutable' }).end(p.data);
    },
  };
}
