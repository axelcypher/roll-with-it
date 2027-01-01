/** What happened at the HeroQuest board, step by step, for looking at a game afterwards. Full of secrets of the DM. */
import { type Fig, type Good, type Item, type Move, type Quest, W, nameOf } from '../shared/quest.ts';
import { type Gauge, valueOf } from '../shared/quest-script.ts';
import type { Db, StepRow } from './db.ts';
import type { Change } from './quest-undo.ts';

const PAGE = 40_000; // characters of steps in one answer
const LABELS: Record<string, string> = {
  ...{ at: 'Feld', hp: 'Kraft', max: 'Kraft voll', mind: 'Intelligenz', move: 'Bewegung', attack: 'Angriff', defend: 'Verteidigung' },
  ...{ hid: 'verdeckt', states: 'Zustand', gold: 'Gold', gear: 'Ausrüstung', bag: 'Tasche', spells: 'Zauber', used: 'verbraucht' },
  ...{ name: 'Name', note: 'Notiz' },
};
const OTHERS: Partial<Record<keyof Quest, string>> = {
  ...{ want: 'Monster führt', fog: 'Verdecken', board: 'Brettseite', level: 'Schwierigkeit', luck: 'Würfelglück' },
  ...{ away: 'Helden, die aussetzen', plain: 'Ringe versteckt', rules: 'Regeln', script: 'Ereignisliste', rooms: 'Raumtexte' },
  ...{ loot: 'Noch zu finden', pics: 'Bilder' },
};
const MISSING =
  'Nicht gespeichert sind freie Würfe ohne Angriff (auch Bewegungswürfel) und alles, was am Tisch passiert und niemand eingibt. aenderungen ist leer, wo nur ein Text festgehalten wurde.';

const edge = (key: unknown) =>
  String(key).replace(/^([vh]):(\d+),(\d+)$/, (_, side: string, x: string, y: string) => {
    const [a, b] = [Number(x), Number(y)];
    return `${nameOf([a, b])}/${nameOf(side === 'v' ? [a + 1, b] : [a, b + 1])}`;
  });
const square = (key: unknown) => nameOf(String(key).split(',').map(Number) as [number, number]);

function value(f: string, v: unknown): string {
  if (v === undefined || v === null || v === '') return 'nichts';
  if (f === 'at') return nameOf(v as [number, number]);
  if (f === 'bag') return (v as Good[]).map((g) => `${g.n}x ${g.name}`).join(', ') || 'nichts';
  if (f === 'spells') return (v as NonNullable<Fig['spells']>).map((s) => s.name + (s.used ? ' (verbraucht)' : '')).join(', ') || 'nichts';
  if (Array.isArray(v) && v.every((o) => typeof o === 'string')) return v.join(', ') || 'nichts';
  if (typeof v === 'boolean') return v ? 'ja' : 'nein';
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}

/** One change in words. `round` is the one before the step, `to` the one after. */
function told(c: Change, name: (id: unknown) => string, event: (id: string) => string, round: number, to: number): string[] {
  const { k, id, f, a, b } = c;
  switch (k) {
    case 'figs':
    case 'items': {
      if (f !== undefined) return [`${name(id)}: ${LABELS[f] ?? f} ${value(f, a)} → ${value(f, b)}`];
      const thing = (b ?? a) as Fig & Item;
      return [`${name(id)} ${b ? 'dazu' : 'weg'}${thing.at ? ` (${nameOf(thing.at)})` : ''}`];
    }
    case 'doors':
      return [`Tür ${edge(b ?? a)} ${b ? 'offen' : 'zu'}`];
    case 'blocks':
      return [`${square(b ?? a)} ${b ? 'gesperrt' : 'frei'}`];
    case 'open': {
      const [was, is] = [String(a), String(b)];
      const all = (digit: string) => [...is].flatMap((d, i) => (d !== was[i] && d === digit ? [nameOf([i % W, Math.floor(i / W)])] : []));
      const [shown, hidden] = [all('1'), all('0')];
      return [...(shown.length ? [`Aufgedeckt: ${shown.join(' ')}`] : []), ...(hidden.length ? [`Verdeckt: ${hidden.join(' ')}`] : [])];
    }
    case 'round':
      return [`Runde ${a} → ${b}`];
    case 'turn':
      return [`Am Zug: ${b === 'monster' ? 'Monster' : b ? name(b) : 'niemand'}`];
    case 'plan': {
      if (!b) return ['Zugplan der Monster beendet'];
      const moves = (b as NonNullable<Quest['plan']>).moves.map((m: Move) => {
        const does = `${name(m.id)} ${nameOf(m.from)} nach ${nameOf(m.to)}${m.target ? `, greift ${name(m.target)} an` : ''}`;
        return does + (m.skip ? ' (ausgelassen)' : m.done ? ' (erledigt)' : '');
      });
      return [`Zugplan der Monster: ${moves.join('; ')}`];
    }
    case 'gauges': {
      const before = (a ?? []) as Gauge[];
      const says = (g: Gauge | undefined, r: number) => (g ? g.text || String(valueOf(g, r)) : 'nichts');
      return ((b ?? []) as Gauge[]).flatMap((g) => {
        const old = before.find((o) => o.id === g.id);
        return says(old, round) === says(g, to) ? [] : [`Anzeige ${g.name}: ${says(old, round)} → ${says(g, to)}`];
      });
    }
    case 'fired': {
      const before = (a ?? {}) as Quest['fired'];
      return Object.entries((b ?? {}) as Quest['fired']).flatMap(([id, { n, at }]) => {
        const old = before[id];
        if (n > (old?.n ?? 0)) return [`Ereignis „${event(id)}“ ausgelöst (${n}. Mal)`];
        return old?.at === at ? [] : [`Ereignis „${event(id)}“ ausgelassen`];
      });
    }
    case 'blow': {
      const blow = b as Quest['blow'];
      return [blow ? `Abwehr offen: ${blow.who} trifft ${blow.name}` : 'Abwehr erledigt'];
    }
    // the dice are in the text of the step, the last turns in the plan
    case 'rolls':
    case 'log':
      return [];
  }
  return [`${OTHERS[k] ?? k}${typeof b === 'string' || typeof b === 'boolean' ? `: ${value(k, b)}` : ' geändert'}`];
}

/** Everything since a quest was set up or an older state was loaded. `id` is the step it began with, 0 = from before all of them. */
function parts(db: Db) {
  const starts = db.stepStarts();
  const first = db.stepSpan(0, starts[0]?.id ?? Infinity);
  const all = [...(first.n ? [{ id: 0, text: 'Vor dem ersten Abenteuer' }] : []), ...starts];
  return all.map(({ id, text }, i) => ({ id, text, next: all[i + 1]?.id ?? Infinity }));
}
const when = (at: number) => new Date(at).toISOString();

type Thing = (Fig | Item) & { kind?: string };
const figure = (f: Fig) => ({
  ...{ name: f.name, seite: f.side, feld: f.at && nameOf(f.at), kraft: f.hp, voll: f.max },
  ...{ angriff: f.attack, verteidigung: f.defend },
  ...(f.hid ? { verdeckt: true } : {}),
});

/** The figures a game began with: as they were in the end, with the first value every change knew of them. */
function atFirst(rows: StepRow[], changes: Map<number, Change[]>, end: Quest | null): Fig[] {
  const figs = new Map((end?.figs ?? []).map((f) => [f.id, f]));
  for (const r of rows.toReversed())
    for (const c of changes.get(r.id)!) {
      if (c.k !== 'figs' || !c.id) continue;
      const now = figs.get(c.id);
      if (c.f) now && figs.set(c.id, { ...now, [c.f]: c.a });
      else if (c.a) figs.set(c.id, c.a as Fig);
      else figs.delete(c.id);
    }
  return [...figs.values()];
}

export function story(db: Db, now: Quest, a: { spiel?: unknown; ab?: unknown }): object {
  const all = parts(db);
  if (a.spiel === undefined)
    return {
      spiele: all.map((p) => {
        const { n, first, last } = db.stepSpan(p.id, p.next);
        return { spiel: p.id, titel: p.text, beginn: when(first), ende: when(last), schritte: n };
      }),
    };
  const part = all.find((p) => p.id === a.spiel);
  if (!part) return { status: 'unbekannt', grund: 'Dieses spiel gibt es nicht. Ohne spiel kommt die Liste.' };
  const rows = db.stepsOf(part.id, part.next);
  // whoever begins anew keeps the old game first
  const saved = part.next === Infinity ? null : db.savedBefore(part.next);
  const end = part.next === Infinity ? now : saved ? (JSON.parse(saved) as Quest) : null;
  const changes = new Map(rows.map((r) => [r.id, r.changes ? (JSON.parse(r.changes) as Change[]) : []]));

  const first = atFirst(rows, changes, end);
  // a number that is free again goes to the next monster, so the names go along with the steps
  const names = new Map<unknown, string>();
  const named = (t: Thing) => names.set(t.id, t.name || t.kind || t.id);
  for (const t of [...(end?.away ?? []), ...(end?.items ?? []), ...(end?.figs ?? []), ...first]) named(t as Thing);
  const events = new Map((end?.script ?? []).map((e) => [e.id, e.name]));

  const turned = (r: StepRow) => changes.get(r.id)!.find((c) => c.k === 'round');
  let round = Number(rows.map(turned).find((c) => c)?.a ?? end?.round ?? 1);
  const from = typeof a.ab === 'number' ? a.ab : 0;
  const steps: object[] = [];
  let size = 0;
  let more: number | null = null;
  for (const r of rows) {
    const to = turned(r);
    const called = new Map(names);
    for (const c of changes.get(r.id)!) if ((c.k === 'figs' || c.k === 'items') && !c.f) named((c.b ?? c.a) as Thing);
    const before = Number(to?.a ?? round);
    const after = Number(to?.b ?? before);
    round = r.undone ? before : after;
    const name = new Map(names);
    for (const c of changes.get(r.id)!) if (c.k === 'figs' && c.f === 'name') names.set(c.id, String(c.b));
    if (r.undone) called.forEach((v, id) => names.set(id, v));
    if (r.id < from) continue;
    const step = {
      ...{ id: r.id, zeit: when(r.at), runde: before, wer: r.by, text: r.text },
      aenderungen: changes.get(r.id)!.flatMap((c) =>
        told(
          c,
          (id) => name.get(id) ?? String(id),
          (id) => events.get(id) ?? id,
          before,
          after,
        ),
      ),
      ...(r.undone ? { zurueckgenommen: true } : {}),
    };
    size += JSON.stringify(step).length;
    if (steps.length && size > PAGE) {
      more = r.id;
      break;
    }
    steps.push(step);
  }
  return {
    ...{ spiel: part.id, titel: part.text },
    ...(from <= (rows[0]?.id ?? 0) ? { anfang: { figuren: first.map(figure) } } : {}),
    ...{ schritte: steps, weiter: more },
    ...(more === null && end ? { endstand: { runde: end.round, figuren: end.figs.map(figure) } } : {}),
    hinweis: MISSING,
  };
}
