/** What a step changed on the HeroQuest board, small enough to keep, and how to take it back while others go on playing. */
import { type Fig, type Item, type Quest, covered, isOpen } from '../shared/quest.ts';

/** `a` before, `b` after. With an id it is about a figure or an item, with a field about one value of it. */
export interface Change {
  k: keyof Quest;
  id?: string;
  f?: string;
  a?: unknown;
  b?: unknown;
  n?: number; // where it stood in the list
}
const SETS = ['doors', 'blocks'] as const;
const PLAIN = [
  'away',
  'round',
  'turn',
  'want',
  'fog',
  'board',
  'level',
  'luck',
  'plain',
  'rules',
  'plan',
  'log',
  'script',
  'rooms',
  'gauges',
  'fired',
  'loot',
  'pics',
  'blow',
  'online',
] as const;
const COUNTS = ['hp', 'mind', 'gold'];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
type Thing = (Fig | Item) & Record<string, unknown>;

export function diff(a: Quest, b: Quest): Change[] {
  const all: Change[] = [];
  for (const k of ['figs', 'items'] as const) {
    if (a[k] === b[k]) continue;
    const [was, is] = [a[k] as Thing[], b[k] as Thing[]];
    was.forEach((t, n) => {
      const now = is.find((o) => o.id === t.id);
      if (!now) return all.push({ k, id: t.id, a: t, n });
      if (now === t) return;
      for (const f of new Set([...Object.keys(t), ...Object.keys(now)]))
        if (!same(t[f], now[f])) all.push({ k, id: t.id, f, a: t[f], b: now[f] });
    });
    for (const t of is) if (!was.some((o) => o.id === t.id)) all.push({ k, id: t.id, b: t });
  }
  for (const k of SETS) {
    for (const v of a[k]) if (!b[k].includes(v)) all.push({ k, a: v });
    for (const v of b[k]) if (!a[k].includes(v)) all.push({ k, b: v });
  }
  if (a.open !== b.open) all.push({ k: 'open', a: a.open, b: b.open });
  for (const r of b.rolls) if (r.foe && !a.rolls.some((o) => o.id === r.id)) all.push({ k: 'rolls', id: r.id });
  for (const k of PLAIN) if (!same(a[k], b[k])) all.push({ k, a: a[k], b: b[k] });
  return all;
}

/** Null: somebody changed the same thing since. */
export function takeBack(q: Quest, changes: Change[]): Quest | null {
  let next = { ...q } as Quest & Record<string, unknown>;
  // back to the other side of the board: whatever was put on this one goes, it has no place there
  const side = changes.find((c) => c.k === 'board');
  if (side) {
    const open = changes.find((c) => c.k === 'open')?.b as string | undefined;
    next = { ...next, ...{ doors: [], blocks: [], items: [], plan: null, unsure: [], maybe: {}, gone: [], flip: undefined } };
    next = { ...next, open: open ?? q.open, figs: q.figs.map((f) => (f.at ? { ...f, at: null } : f)) };
  }
  // the highest value first, the points are measured by it
  const sorted = [...changes].sort((x, y) => Number(y.f === 'max') - Number(x.f === 'max'));
  for (const { k, id, f, a, b, n } of sorted) {
    if (k === 'figs' || k === 'items') {
      const list = next[k] as Thing[];
      const now = list.find((t) => t.id === id);
      const put = (to: Thing[]) => ((next as Record<string, unknown>)[k] = to);
      if (f === undefined) {
        if (b) put(list.filter((t) => t !== now));
        else if (!now) put(list.toSpliced(n ?? list.length, 0, a as Thing));
        continue;
      }
      if (!now) {
        if (side) continue;
        return null;
      }
      let to = a;
      if (COUNTS.includes(f) && typeof now[f] === 'number') {
        const top = f === 'hp' ? (now as Fig).max : Infinity;
        to = Math.max(0, Math.min(top, (now[f] as number) + Number(a ?? 0) - Number(b ?? 0)));
      } else if (!same(now[f], b)) return null;
      put(list.map((t) => (t === now ? { ...t, [f]: to } : t)));
    } else if (k === 'rolls') {
      next.rolls = next.rolls.map((r) => (r.id === id ? { ...r, undone: true } : r)); // it was rolled, it only does not count
    } else if (k === 'doors' || k === 'blocks') {
      next[k] = b ? next[k].filter((v) => v !== b) : [...new Set([...next[k], a as string])];
    } else if (k === 'open') {
      next.open = [...next.open].map((c, i) => ((a as string)[i] !== (b as string)[i] ? (a as string)[i] : c)).join('');
    } else {
      if (!same(next[k], b)) return null;
      (next as Record<string, unknown>)[k] = a;
    }
  }
  if (side && next.fog) next.figs = next.figs.map((f) => (f.side === 'monster' && f.at && !f.hid && !isOpen(next, f.at) ? covered(f) : f));
  return next;
}
