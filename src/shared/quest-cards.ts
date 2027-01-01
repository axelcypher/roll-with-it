/** The cards of HeroQuest online: what they do, who wears what, and which of them somebody may look at. */
import type { Backs, Card, CardKind, Size } from './cards.ts';
import type { Fig, Good, Quest } from './quest.ts';

export const GAME_CARDS = ['schatz', 'ausruestung', 'artefakt', 'zauber'] as const satisfies CardKind[];
export type Reach = NonNullable<Fig['reach']>;
/** What the app does by itself. Everything else a card says is for the DM. */
export type Effect =
  | { do: 'gold' | 'hurt'; n: number } // hurt: body points, and the card goes back into the pile
  | { do: 'monster' } // one comes along; the card goes back as well
  | { do: 'keep'; use?: boolean; heal?: number }
  | { do: 'weapon'; attack: number; reach?: Reach } // attack: dice with it in hand
  | { do: 'armor'; defend: number } // defend: dice on top
  | { do: 'text' };
/** What the DM said about a card. Without it a treasure is only read out. */
export interface Rule {
  effect?: Effect;
  n: number; // how many of it lie in the pile of treasures
}
export type Rules = Record<string, Rule>;
export const EFFECTS: Partial<Record<CardKind, Effect['do'][]>> = {
  schatz: ['text', 'gold', 'keep', 'hurt', 'monster'],
  ausruestung: ['keep', 'weapon', 'armor'],
  artefakt: ['keep', 'weapon', 'armor'],
};
/** What the page gets to draw cards: the DM all of them, a player only those that lie open. */
export interface Hand {
  size: Size;
  backs: Backs;
  cards: (Card & { rule?: Rule })[];
}
export const nameOfCard = (c: Pick<Card, 'fields'>) => c.fields.name?.trim() || 'Ohne Namen';
/** In gold; null: nobody sells it. */
export function priceOf(c: Pick<Card, 'kind' | 'fields'>): number | null {
  const n = c.kind === 'ausruestung' ? /\d[\d.]*/.exec(c.fields.price ?? '')?.[0].replaceAll('.', '') : undefined;
  return n ? Number(n) : null;
}

const int = (v: unknown, min: number, max: number) =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : null;
/** Null: this cannot be the effect of such a card. */
export function readEffect(kind: CardKind, v: unknown): Effect | null {
  const e = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  if (!EFFECTS[kind]?.includes(e.do as Effect['do'])) return null;
  switch (e.do) {
    case 'gold':
    case 'hurt': {
      const n = int(e.n, 1, e.do === 'gold' ? 9999 : 20);
      return n ? { do: e.do, n } : null;
    }
    case 'keep': {
      const heal = int(e.heal, 1, 20);
      return { do: 'keep', ...(e.use === true || heal ? { use: true } : {}), ...(heal ? { heal } : {}) };
    }
    case 'weapon': {
      const attack = int(e.attack, 1, 12);
      const reach = (['schraeg', 'fern', 'beides'] as const).find((r) => r === e.reach);
      return attack ? { do: 'weapon', attack, ...(reach ? { reach } : {}) } : null;
    }
    case 'armor': {
      const defend = int(e.defend, 1, 6);
      return defend ? { do: 'armor', defend } : null;
    }
  }
  return { do: e.do as 'monster' | 'text' };
}
const WORDS: Record<string, number> = { ein: 1, eine: 1, einen: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6 };
const COUNT = `(\\d+|${Object.keys(WORDS).reverse().join('|')})`;
const count = (text: string, after: string) => {
  const m = new RegExp(`(?<![\\p{L}\\d])${COUNT}\\s+${after}`, 'iu').exec(text)?.[1]?.toLowerCase();
  return m ? (WORDS[m] ?? Number(m)) : 0;
};
/** Read out of the words on the card. Only a proposal: nothing happens by it until the DM has said that it is right. */
export function guess(c: Pick<Card, 'kind' | 'fields'>): Effect {
  const all = `${c.fields.name ?? ''}. ${c.fields.text ?? ''}`.replace(/\s+/g, ' ');
  const body = count(all, '(?:verlorene[n]? )?(?:Punkte? )?(?:der |deiner )?(?:Körperkraft|Lebenspunkte?)');
  const made = (v: unknown, or: Effect) => readEffect(c.kind, v) ?? or;
  if (c.kind === 'schatz') {
    if (/wandernde/i.test(all)) return { do: 'monster' };
    const gold = count(all, 'Gold');
    if (gold) return made({ do: 'gold', n: gold }, { do: 'text' });
    if (/verlier|Schaden|büßt/i.test(all) && body) return made({ do: 'hurt', n: body }, { do: 'text' });
    if (/trank|wasser|elixier|phiole/i.test(c.fields.name ?? ''))
      return made({ do: 'keep', use: true, heal: body || undefined }, { do: 'text' });
    return { do: 'text' };
  }
  const defend = count(all, '(?:zusätzliche[nr]? |weitere[nr]? )?(?:Verteidigungs|Abwehr)');
  if (defend) return made({ do: 'armor', defend }, { do: 'keep' });
  const attack = count(all, '(?:Angriffs|Kampf)');
  if (attack) {
    const [far, across] = [/Sichtlinie|in Sicht|schieß|Schuss/i.test(all), /diagonal|schräg/i.test(all)];
    return made({ do: 'weapon', attack, reach: far ? 'fern' : across ? 'schraeg' : undefined }, { do: 'keep' });
  }
  return { do: 'keep', ...(/trank|wasser|einmal|wirf .* ab|lege .* ab/i.test(all) ? { use: true } : {}) };
}
export function effectText(e: Effect): string {
  switch (e.do) {
    case 'gold':
      return `${e.n} Gold`;
    case 'hurt':
      return `${e.n} Körperkraft weniger, danach zurück in den Stapel`;
    case 'monster':
      return 'Ein Monster kommt, danach zurück in den Stapel';
    case 'keep':
      return e.heal ? `Behalten, gibt ${e.heal} Körperkraft zurück` : e.use ? 'Behalten, einmal zu benutzen' : 'Behalten';
    case 'weapon':
      return `Waffe, ${e.attack} Angriffswürfel${e.reach ? `, ${REACH[e.reach]}` : ''}`;
    case 'armor':
      return `Rüstung, ${e.defend} Abwehrwürfel mehr`;
    case 'text':
      return 'Nur vorlesen, der DM entscheidet';
  }
}
export const REACH: Record<Reach, string> = { schraeg: 'auch schräg', fern: 'auf alles in Sicht', beides: 'schräg und auf alles in Sicht' };

/** With the thing in hand or on the body. What it changes is written down, so that exactly this goes again. */
export function donned(f: Fig, g: Good, e: Effect): Fig | null {
  if (e.do !== 'weapon' && e.do !== 'armor') return null;
  const worn = {
    attack: e.do === 'weapon' ? e.attack - f.attack : 0,
    defend: e.do === 'armor' ? e.defend : 0,
    ...(e.do === 'weapon' ? { hand: true, ...(f.reach ? { was: f.reach } : {}) } : {}),
  };
  return {
    ...f,
    ...{ attack: f.attack + worn.attack, defend: f.defend + worn.defend },
    ...(e.do === 'weapon' ? { reach: e.reach } : {}),
    bag: f.bag!.map((o) => (o.id === g.id ? { ...o, worn } : o)),
  };
}
/**
 * What was put off, handed on or used up since `before` does no longer count. What the DM changes about the attack while a weapon is in
 * hand belongs to that weapon: without it everything is as it was before.
 */
export function doffed(before: Fig[], after: Fig[]): Fig[] {
  let changed = false;
  const figs = after.map((now) => {
    let f = now;
    const old = before.find((o) => o.id === f.id);
    const by = f.attack - (old?.attack ?? f.attack);
    const held = by ? old!.bag?.find((g) => g.worn?.hand) : undefined;
    if (held && f.bag?.some((g) => g.id === held.id && g.worn?.attack === held.worn!.attack)) {
      changed = true;
      f = { ...f, bag: f.bag.map((g) => (g.id === held.id ? { ...g, worn: { ...g.worn!, attack: g.worn!.attack + by } } : g)) };
    }
    const was = old?.bag?.filter((g) => g.worn && !f.bag?.some((o) => o.id === g.id && o.worn));
    if (!was?.length) return f;
    changed = true;
    return was.reduce(
      (o, { worn }) => ({
        ...o,
        attack: Math.max(0, o.attack - worn!.attack),
        defend: Math.max(0, o.defend - worn!.defend),
        ...(worn!.hand ? { reach: worn!.was } : {}),
      }),
      f,
    );
  });
  return changed ? figs : after;
}
/** Every card that is somewhere in the game, as often as it is there. */
export const outside = (q: Pick<Quest, 'figs' | 'away' | 'loot' | 'items'>): string[] =>
  [...[...q.figs, ...q.away].flatMap((f) => f.bag ?? []), ...q.loot, ...q.items.flatMap((i) => i.good ?? [])].flatMap((g) =>
    g.card ? Array<string>(g.n).fill(g.card) : [],
  );
