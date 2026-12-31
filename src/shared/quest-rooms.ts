/** Texts for a room or a stretch of corridor, and what somebody who searches there may find. */
import { type Fig, type Good, ITEMS, type Item, type Quest, isOpen, roomAt, sight, squares } from './quest.ts';

type Sq = [number, number];
/** Read aloud: when something turns up, and when nothing does. */
export interface Said {
  find?: string;
  none?: string;
}
export type Search = 'fallen' | 'geheimtueren' | 'schaetze';
export interface RoomText {
  at?: Sq; // any square of it; without one the texts are for wherever there are no others
  name: string;
  see: string; // when it is uncovered
  hint: string; // for the DM only
  search: Partial<Record<Search, Said>>;
  things: { name: string; at?: Sq; hint: string; said: Said }[]; // something special, like a well
}
/** Name, the kinds of things that turn up, and words for a room that has none of its own. */
export const SEARCHES: Record<Search, [name: string, kinds: string[], said: Required<Said>]> = {
  fallen: [
    'Fallen',
    ['falle'],
    {
      find: 'Halt! Hier stimmt etwas nicht mit dem Boden. Ein Schritt weiter, und es wäre zu spät gewesen.',
      none: 'Ihr tastet Platte für Platte ab. Nichts gibt nach. Hier könnt ihr sicher auftreten.',
    },
  ],
  geheimtueren: [
    'Geheimtüren',
    ['geheimtuer'],
    {
      find: 'Ein kalter Luftzug streicht euch über die Finger. Zwischen den Steinen zeichnet sich ein Spalt ab.',
      none: 'Ihr klopft die Wände ab. Überall antwortet nur dicker, stummer Stein.',
    },
  ],
  schaetze: [
    'Schätze',
    ['schatz', 'truhe', 'ding'],
    {
      find: 'Unter Staub und Spinnweben schimmert etwas. Das hat hier lange niemand mehr berührt.',
      none: 'Ihr durchsucht jeden Winkel. Staub, Scherben, sonst nichts.',
    },
  ],
};
export const searches = Object.keys(SEARCHES) as Search[];

const within = (q: Quest, at: Sq) => new Set(sight(q.board, at).map((s) => s.join()));
/** What is written about this place; what it leaves open comes from the texts for everywhere. */
export function roomText(q: Quest, at: Sq): RoomText {
  const here = within(q, at);
  // along a corridor the nearest one counts
  const far = (r: RoomText) => Math.abs(r.at![0] - at[0]) + Math.abs(r.at![1] - at[1]);
  const own = q.rooms.filter((r) => r.at && here.has(r.at.join())).sort((a, b) => far(a) - far(b))[0];
  const all = q.rooms.find((r) => !r.at);
  return {
    name: own?.name || (roomAt(q.board, ...at) < 0 ? 'Gang' : 'Raum'),
    // an event that waits for this room may have the words already
    see: own?.see || q.script.find((e) => e.text && e.when.seen && here.has(e.when.seen.join()))?.text || '',
    hint: own?.hint ?? '',
    search: Object.fromEntries(searches.map((s) => [s, { ...SEARCHES[s][2], ...all?.search[s], ...own?.search[s] }])),
    things: own?.things ?? [],
  };
}
export interface Found {
  items: (Item & { of: Search | '' })[]; // still hidden; '' = turns up by no search of its own
  figs: Fig[];
  goods: Good[];
}
/** What the DM may uncover here. In the dark, what shows by itself together with the room is left out. */
export function hiddenAt(q: Quest, at: Sq): Found {
  const here = within(q, at);
  return {
    items: q.items.flatMap((i) => {
      const spots = squares(i);
      if (!i.hid || i.kind === 'notiz' || !spots.some((s) => here.has(s.join()))) return [];
      if (ITEMS[i.kind]![3] && !spots.some((s) => isOpen(q, s))) return [];
      return [{ ...i, of: searches.find((s) => SEARCHES[s][1].includes(i.kind)) ?? ('' as const) }];
    }),
    figs: q.figs.filter((f) => f.hid && f.at && f.hp > 0 && here.has(f.at.join()) && isOpen(q, f.at)),
    goods: q.loot.filter((g) => g.at && here.has(g.at.join())),
  };
}
