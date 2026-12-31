/** Reads the events and displays of an adventure. A string says what is wrong with it. */
import { type BoardName } from '../shared/quest-boards.ts';
import { type RoomText, type Said, searches } from '../shared/quest-rooms.ts';
import { type Gauge, type QuestEvent, SIGNS_OF_GAUGES, type Spawn, type When } from '../shared/quest-script.ts';
import { type Good, H, ITEMS, LOOKS, MONSTERS, W, isWall, sides, squareOf } from '../shared/quest.ts';

type Raw = Record<string, unknown>;
const num = (v: unknown, min: number, max: number) =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : null;
const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** Keeps the paragraphs. */
const prose = (v: unknown, max: number) =>
  typeof v === 'string'
    ? v
        .replace(/[^\S\n]+/g, ' ')
        .replace(/ ?\n ?/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .slice(0, max)
    : '';
const DOOR = /^[vh]:(0|[1-9]\d?),(0|[1-9]\d?)$/;
export const isDoor = (board: BoardName, v: unknown): v is string =>
  typeof v === 'string' && DOOR.test(v) && sides(v).every(([x, y]) => x < W && y < H) && isWall(board, ...sides(v));
/** For whoever writes an adventure. */
export const WHEN =
  'start (true), runde (ab dieser), anzeige mit ab (ab diesem Wert), offen und zu (Kante einer Tür), aufgedeckt (Feld), held_auf (Feld), benutzt (Feld einer Truhe, die offen ist, oder einer Falle, die ausgelöst wurde), besiegt (Name oder Art eines Monsters), geschwaecht ({name, kraft}: höchstens noch so viel), gefallen (so viele Helden liegen), nach (id eines Ereignisses, das ausgelöst wurde).';
class Wrong extends Error {}
const no = (why: string): never => {
  throw new Wrong(why);
};
const isRaw = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);

export function readScript(m: Raw, board: BoardName): { gauges: Gauge[]; script: QuestEvent[]; rooms: RoomText[]; loot: Good[] } | string {
  try {
    return read(m, board);
  } catch (e) {
    if (e instanceof Wrong) return e.message;
    throw e;
  }
}
function read(m: Raw, board: BoardName) {
  const rows = (o: Raw, key: string, max: number, where = '') => {
    const v = o[key] ?? [];
    if (!Array.isArray(v) || v.length > max) no(`${where}${key} muss eine Liste mit höchstens ${max} Einträgen sein`);
    return v as unknown[];
  };
  const only = (o: Raw, keys: string[], where: string) => {
    const odd = Object.keys(o).find((k) => !keys.includes(k));
    if (odd) no(`${where}: „${odd.slice(0, 30)}“ kenne ich nicht`);
  };
  const ids = new Set<string>();
  const gauges = rows(m, 'anzeigen', 12).map((v, i): Gauge => {
    const where = `anzeigen ${i + 1}`;
    if (!isRaw(v)) return no(`${where} ist kein Objekt`);
    only(v, ['id', 'name', 'zeichen', 'wert', 'von', 'je_runde', 'text', 'alle'], where);
    const [id, name] = [line(v.id, 30), line(v.name, 30)];
    if (!id || !name || ids.has(id)) no(`${where}: id oder name fehlt oder kommt doppelt vor`);
    ids.add(id);
    const sign = v.zeichen === undefined ? 'uhr' : String(v.zeichen);
    if (!SIGNS_OF_GAUGES.includes(sign)) no(`${where}: zeichen ist eins von ${SIGNS_OF_GAUGES.join(', ')}`);
    const int = (key: string, min: number, max: number) =>
      v[key] === undefined ? 0 : (num(v[key], min, max) ?? no(`${where}: ${key} stimmt nicht`));
    const text = line(v.text, 120);
    return {
      ...{ id, name, sign, base: int('wert', 0, 999), per: int('je_runde', -20, 20), max: int('von', 0, 999) },
      ...(text ? { text } : {}),
      all: v.alle === true,
    };
  });

  const events = rows(m, 'ereignisse', 80);
  const known = new Set(events.map((v) => (isRaw(v) ? line(v.id, 30) : '')));
  if (known.has('') || known.size !== events.length) no('ereignisse: Jedes braucht eine eigene id');
  const spot = (v: unknown, where: string) => squareOf(v) ?? no(`${where}: Feld wie C4`);
  const wall = (v: unknown, where: string) => (isDoor(board, v) ? v : no(`${where}: Kante wie v:9,9 zwischen zwei Räumen`));
  const gauge = (v: unknown, where: string) =>
    ids.has(String(v)) ? String(v) : no(`${where}: Die Anzeige „${line(v, 30)}“ gibt es nicht`);
  const when = (v: unknown, where: string): When => {
    if (v === undefined) return {};
    if (!isRaw(v)) return no(`${where} ist kein Objekt`);
    only(
      v,
      ['start', 'anzeige', 'runde', 'ab', 'offen', 'zu', 'aufgedeckt', 'held_auf', 'benutzt', 'besiegt', 'geschwaecht', 'gefallen', 'nach'],
      where,
    );
    const w: When = {};
    if (v.start === true) w.start = true;
    if (v.anzeige !== undefined) {
      w.gauge = gauge(v.anzeige, where);
      w.from = num(v.ab, 0, 999) ?? no(`${where}: zu anzeige gehört ab`);
    } else if (v.runde !== undefined) w.from = num(v.runde, 1, 999) ?? no(`${where}: runde ist eine Zahl`);
    if (v.offen !== undefined) w.open = wall(v.offen, where);
    if (v.zu !== undefined) w.shut = wall(v.zu, where);
    if (v.aufgedeckt !== undefined) w.seen = spot(v.aufgedeckt, where);
    if (v.held_auf !== undefined) w.on = spot(v.held_auf, where);
    if (v.benutzt !== undefined) w.used = spot(v.benutzt, where);
    if (v.besiegt !== undefined) w.dead = line(v.besiegt, 24) || no(`${where}: besiegt ist ein Name`);
    if (v.geschwaecht !== undefined) {
      const g = isRaw(v.geschwaecht) ? v.geschwaecht : {};
      w.weak = {
        name: line(g.name, 24) || no(`${where}: geschwaecht braucht name`),
        hp: num(g.kraft, 0, 20) ?? no(`${where}: geschwaecht braucht kraft`),
      };
    }
    if (v.gefallen !== undefined) w.fallen = num(v.gefallen, 1, 20) ?? no(`${where}: gefallen ist eine Zahl`);
    if (v.nach !== undefined)
      w.after = known.has(String(v.nach)) ? String(v.nach) : no(`${where}: Das Ereignis „${line(v.nach, 30)}“ gibt es nicht`);
    return w;
  };
  if (Array.isArray(m.dinge)) for (const d of m.dinge) if (isRaw(d) && d.anzeige !== undefined) gauge(d.anzeige, 'dinge');
  const scene = (v: unknown, where: string): Pick<QuestEvent, 'scene'> => {
    if (v === undefined) return {};
    if (!isRaw(v)) return no(`${where}: zeigen ist kein Objekt`);
    only(v, ['titel', 'text', 'bild', 'wirkung'], `${where}, zeigen`);
    const look = v.wirkung === undefined ? 'licht' : String(v.wirkung);
    if (!LOOKS.includes(look)) no(`${where}, zeigen: wirkung ist eins von ${LOOKS.join(', ')}`);
    const [title, text, sign] = [line(v.titel, 60) || no(`${where}, zeigen: titel fehlt`), line(v.text, 200), line(v.bild, 40)];
    return { scene: { title, look, ...(text ? { text } : {}), ...(sign ? { sign } : {}) } };
  };
  const loot = rows(m, 'gegenstaende', 40).map((v, i): Good => {
    const where = `gegenstaende ${i + 1}`;
    if (!isRaw(v)) return no(`${where} ist kein Objekt`);
    only(v, ['name', 'text', 'notiz', 'feld', 'anzahl', 'verbrauchbar', 'heilt', 'anzeige', 'nur_hier'], where);
    const [text, note, heal] = [line(v.text, 200), line(v.notiz, 300), num(v.heilt, 1, 20)];
    return {
      ...{ id: `g${i}`, name: line(v.name, 40) || no(`${where}: name fehlt`) },
      n: v.anzahl === undefined ? 1 : (num(v.anzahl, 1, 20) ?? no(`${where}: anzahl stimmt nicht`)),
      ...(text ? { text } : {}),
      ...(note ? { note } : {}),
      ...(v.verbrauchbar === true || heal ? { use: true } : {}),
      ...(heal ? { heal } : {}),
      ...(v.feld === undefined ? {} : { at: spot(v.feld, where) }),
      ...(v.anzeige === undefined ? {} : { counts: gauge(v.anzeige, where) }),
      ...(v.nur_hier === true ? { only: true } : {}),
    };
  });
  const script = (events as Raw[]).map((v): QuestEvent => {
    const id = line(v.id, 30);
    const where = `Ereignis „${id}“`;
    only(
      v,
      [
        ...['id', 'name', 'text', 'hinweis', 'wann', 'jede', 'monster', 'werte', 'tueren', 'dinge'],
        ...['gesperrt', 'frei', 'aufdecken', 'anzeigen', 'zeigen'],
      ],
      where,
    );
    const list = (key: string, max = 20) => rows(v, key, max, `${where}: `);
    const raw = (key: string) => list(key).map((o) => (isRaw(o) ? o : no(`${where}: ${key} braucht Objekte`)));
    const w = when(v.wann, `${where}, wann`);
    const every = v.jede === undefined ? 0 : (num(v.jede, 1, 99) ?? no(`${where}: jede ist eine Zahl`));
    if (every && w.from === undefined) no(`${where}: jede braucht in wann eine runde oder anzeige`);
    return {
      ...{
        id,
        name: line(v.name, 60) || no(`${where}: name fehlt`),
        text: prose(v.text, 2000),
        hint: prose(v.hinweis, 800),
        when: w,
        every,
      },
      spawn: raw('monster').map((s): Spawn => {
        if (!Object.hasOwn(MONSTERS, String(s.art))) no(`${where}: Die Monsterart „${line(s.art, 30)}“ kenne ich nicht`);
        const at = (Array.isArray(s.felder) ? s.felder.slice(0, 20) : [s.feld]).map((f) => spot(f, where));
        if (!at.length) no(`${where}: Dem Monster fehlt ein Feld`);
        const n = s.anzahl === undefined ? at.length : (num(s.anzahl, 0, 20) ?? no(`${where}: anzahl stimmt nicht`));
        const { feld: _, felder: __, anzahl: ___, mehr, hoechstens, wenn, ...row } = s;
        return {
          ...{ row, at, n, more: num(mehr, 0, 10) ?? 0, most: num(hoechstens, 0, 60) ?? 0 },
          ...(wenn === undefined ? {} : { when: when(wenn, `${where}, wenn`) }),
        };
      }),
      values: raw('werte').map((o) => {
        const to = [
          ['attack', 'angriff'],
          ['defend', 'abwehr'],
          ['move', 'bewegung'],
          ['mind', 'intelligenz'],
        ] as const;
        return {
          name: line(o.name, 24) || no(`${where}: werte braucht name`),
          to: Object.fromEntries(to.flatMap(([k, key]) => (num(o[key], 0, 20) === null ? [] : [[k, o[key]]]))),
          hp: num(o.kraft_dazu, -20, 20) ?? 0,
        };
      }),
      doors: raw('tueren').map((d) => ({ key: wall(d.kante, where), to: d.zu === true ? 'zu' : 'offen' })),
      items: raw('dinge').map((d) => {
        if (!Object.hasOwn(ITEMS, String(d.art)) || !(/tuer$/.test(String(d.art)) ? isDoor(board, d.kante) : squareOf(d.feld)))
          no(`${where}: Bei dinge stimmt art, feld oder kante nicht`);
        if (d.anzeige !== undefined) gauge(d.anzeige, `${where}, dinge`);
        return d;
      }),
      blocks: list('gesperrt').map((f) => spot(f, where).join()),
      free: list('frei').map((f) => spot(f, where).join()),
      reveal: list('aufdecken').map((f) => spot(f, where)),
      ...scene(v.zeigen, where),
      gauges: raw('anzeigen').map((c) => {
        const text = line(c.text, 120);
        const [by, to] = [num(c.um, -999, 999), num(c.auf, 0, 999)];
        return {
          id: gauge(c.id, where),
          ...(by === null ? {} : { by }),
          ...(to === null ? {} : { to }),
          ...(text ? { text } : {}),
          ...(typeof c.alle === 'boolean' ? { all: c.alle } : {}),
        };
      }),
    };
  });
  const said = (v: unknown, where: string): Said => {
    if (v === undefined) return {};
    if (!isRaw(v)) return no(`${where} braucht fund und leer`);
    only(v, ['fund', 'leer'], where);
    const [find, none] = [prose(v.fund, 1200), prose(v.leer, 1200)];
    return { ...(find ? { find } : {}), ...(none ? { none } : {}) };
  };
  const rooms = rows(m, 'raeume', 60).map((v, i): RoomText => {
    if (!isRaw(v)) return no(`raeume ${i + 1} ist kein Objekt`);
    const name = line(v.name, 40);
    const where = `Raum „${name || i + 1}“`;
    only(v, ['feld', 'name', 'aufdecken', 'notiz', ...searches, 'besonderes'], where);
    return {
      ...(v.feld === undefined ? {} : { at: spot(v.feld, where) }),
      ...{ name, see: prose(v.aufdecken, 2000), hint: prose(v.notiz, 800) },
      search: Object.fromEntries(searches.flatMap((s) => (v[s] === undefined ? [] : [[s, said(v[s], `${where}, ${s}`)]]))),
      things: rows(v, 'besonderes', 8, `${where}: `).map((o) => {
        if (!isRaw(o)) return no(`${where}: besonderes braucht Objekte`);
        only(o, ['name', 'feld', 'fund', 'leer', 'notiz'], `${where}, besonderes`);
        return {
          name: line(o.name, 40) || no(`${where}, besonderes: name fehlt`),
          ...(o.feld === undefined ? {} : { at: spot(o.feld, where) }),
          hint: prose(o.notiz, 800),
          said: said({ fund: o.fund, leer: o.leer }, where),
        };
      }),
    };
  });
  return { gauges, script, rooms, loot };
}
