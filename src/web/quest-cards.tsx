/** The cards of HeroQuest online: what lies open for a player, the shop, and for the DM the piles and what every card does. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { type Card, type CardKind, KINDS, SIZE, pileOf } from '../shared/cards.ts';
import {
  EFFECTS,
  type Effect,
  type Hand,
  REACH,
  type Reach,
  effectText,
  guess,
  nameOfCard,
  outside,
  priceOf,
} from '../shared/quest-cards.ts';
import { onlineOf, seatsOf } from '../shared/quest-online.ts';
import type { Fig, QuestView } from '../shared/quest.ts';
import { CardFace } from './card-face.tsx';
import { ONLINE, QUEST_API, api } from './common.ts';
import { type Act, Count, called } from './quest-parts.tsx';
import './quest-cards.css';

type Rows = Hand['cards'];
const NONE: Hand = { size: SIZE, backs: {}, cards: [] };
const FROM = `${QUEST_API}/karten`;
/** Asked for again whenever another card may lie open. */
export function useHand(q: QuestView | null): Hand {
  const [hand, setHand] = useState(NONE);
  const now = q && onlineOf(q);
  const key =
    ONLINE && q && now
      ? JSON.stringify([
          ...[q.dm, seatsOf(q).cards, now.shop, now.drawn?.card, now.wishes.map((w) => w.card), [...new Set(outside(q))].sort()],
          [...q.figs, ...q.away].flatMap((f) => (f.side === 'held' ? (f.spells ?? []).map((s) => s.name) : [])),
        ])
      : '';
  useEffect(() => {
    if (!key) return;
    let on = true;
    let timer: ReturnType<typeof setTimeout>;
    const get = () =>
      api<Hand>(FROM).then(
        (h) => on && setHand(h),
        () => on && (timer = setTimeout(get, 5000)),
      );
    void get();
    return () => ((on = false), clearTimeout(timer));
  }, [key]);
  return hand;
}

/** A card as it lies on the table; a tap makes it big enough to read. */
export function PlayCard({ hand, card, width = 300 }: { hand: Hand; card: Card; width?: number }) {
  const box = useRef<HTMLDialogElement>(null);
  const [big, setBig] = useState(false);
  useEffect(() => {
    if (big) box.current?.showModal();
  }, [big]);
  const face = (w: number) => <CardFace card={card} side="front" size={hand.size} width={w} from={FROM} />;
  return (
    <>
      <button class="spielkarte" aria-label={`${nameOfCard(card)} groß zeigen`} onClick={() => setBig(true)}>
        {face(width)}
      </button>
      {big && (
        <dialog
          ref={box}
          class="grosskarte"
          aria-label={nameOfCard(card)}
          onClose={() => setBig(false)}
          onClick={() => box.current?.close()}
        >
          {face(744)}
          <p>{card.fields.text}</p>
          <button>Schließen</button>
        </dialog>
      )}
    </>
  );
}
/** The card somebody just drew, for everybody to read until the next turn. */
export function Drawn({ q, hand }: { q: QuestView; hand: Hand }) {
  const { drawn } = onlineOf(q);
  const card = hand.cards.find((c) => c.id === drawn?.card);
  const hero = q.figs.find((f) => f.id === drawn?.hero);
  if (!card || !hero) return null;
  return (
    <section class="gezogen" aria-live="polite">
      <PlayCard hand={hand} card={card} />
      <div>
        <p>
          <strong>
            {called(hero)} hat gezogen: {nameOfCard(card)}
          </strong>
        </p>
        <p class="kartentext">{card.fields.text}</p>
      </div>
    </section>
  );
}
/** The spells of a hero with what they say. */
export function Spells({ f, hand }: { f: Fig; hand: Hand }) {
  return (
    <div class="zauberhand">
      {(f.spells ?? []).map((s) => {
        const card = hand.cards.find((c) => c.kind === 'zauber' && nameOfCard(c).slice(0, 40) === s.name);
        return (
          <div key={s.name} class={s.used ? 'weg' : ''}>
            {card && <PlayCard hand={hand} card={card} width={186} />}
            <small>
              {!card && `${s.name}, `}
              {s.used ? 'verbraucht' : 'bereit'}
            </small>
          </div>
        );
      })}
    </div>
  );
}
/** What the heroes may buy while the DM keeps the shop open. */
export function Shop({ q, hand, own, act }: { q: QuestView; hand: Hand; own: Fig[]; act: Act }) {
  const [id, setId] = useState('');
  const who = own.find((f) => f.id === id) ?? own[0];
  if (!onlineOf(q).shop || !who) return null;
  const wares = hand.cards
    .filter((c) => priceOf(c) !== null)
    .sort((a, b) => priceOf(a)! - priceOf(b)! || nameOfCard(a).localeCompare(nameOfCard(b), 'de'));
  return (
    <section class="laden">
      <h2>Der Laden ist offen</h2>
      {own.length > 1 && (
        <div class="wahl">
          {own.map((f) => (
            <button key={f.id} aria-pressed={f === who} onClick={() => setId(f.id)}>
              {called(f)}
            </button>
          ))}
        </div>
      )}
      <p>
        {called(who)} hat {who.gold ?? 0} Gold.
      </p>
      <div class="auslage">
        {wares.map((c) => (
          <div key={c.id}>
            <PlayCard hand={hand} card={c} width={220} />
            <button
              class="benutzen"
              aria-label={`${nameOfCard(c)} für ${priceOf(c)} Gold kaufen`}
              disabled={(who.gold ?? 0) < priceOf(c)!}
              onClick={() => act({ type: 'buy', id: who.id, card: c.id })}
            >
              Kaufen, {priceOf(c)} Gold
            </button>
          </div>
        ))}
      </div>
      {!wares.length && <p class="still">Es gibt noch keine Karten mit einem Preis.</p>}
    </section>
  );
}

// --- the page of the DM ---

const NAMES: Record<Effect['do'], string> = {
  ...{ text: 'Nur vorlesen', gold: 'Gold', keep: 'Behalten', hurt: 'Schaden', monster: 'Monster kommt', weapon: 'Waffe', armor: 'Rüstung' },
};
const FRESH: Record<Effect['do'], Effect> = {
  text: { do: 'text' },
  gold: { do: 'gold', n: 25 },
  keep: { do: 'keep' },
  hurt: { do: 'hurt', n: 1 },
  monster: { do: 'monster' },
  weapon: { do: 'weapon', attack: 2 },
  armor: { do: 'armor', defend: 1 },
};
/** What a card does. Until the DM has said so, what the app reads out of its words is only a proposal. */
function Says({ c, act }: { c: Rows[number]; act: Act }) {
  const [open, setOpen] = useState(false);
  const said = c.rule?.effect;
  const e = said ?? guess(c);
  const kinds = EFFECTS[c.kind];
  if (!kinds) return null;
  const set = (effect: Effect) => act({ type: 'cardset', cards: [{ id: c.id, effect }] });
  return (
    <li>
      <button aria-expanded={open} onClick={() => setOpen(!open)}>
        <strong>{nameOfCard(c)}</strong>
        <small>
          {said ? '' : 'Vorschlag: '}
          {effectText(e)}
          {c.kind === 'schatz' && `, ${c.rule?.n ?? 1} im Stapel`}
        </small>
      </button>
      {!said && (
        <button class="link" onClick={() => set(e)}>
          Stimmt
        </button>
      )}
      {open && (
        <div class="viel">
          {c.fields.text && <p class="kartentext">{c.fields.text}</p>}
          <div class="wahl">
            {kinds.map((k) => (
              <button key={k} aria-pressed={e.do === k} onClick={() => set(e.do === k ? e : FRESH[k])}>
                {NAMES[k]}
              </button>
            ))}
          </div>
          {e.do === 'gold' && <Count label="Gold" n={e.n} min={5} max={9999} step={5} set={(n) => set({ ...e, n })} />}
          {e.do === 'hurt' && <Count label="Körperkraft weniger" n={e.n} min={1} max={20} set={(n) => set({ ...e, n })} />}
          {e.do === 'weapon' && (
            <>
              <Count label="Angriffswürfel" n={e.attack} min={1} max={12} set={(attack) => set({ ...e, attack })} />
              <div class="wahl">
                {([undefined, 'schraeg', 'fern', 'beides'] as (Reach | undefined)[]).map((reach) => (
                  <button key={reach ?? ''} aria-pressed={e.reach === reach} onClick={() => set({ ...e, reach })}>
                    {reach ? `Trifft ${REACH[reach]}` : 'Trifft nur daneben'}
                  </button>
                ))}
              </div>
            </>
          )}
          {e.do === 'armor' && <Count label="Abwehrwürfel mehr" n={e.defend} min={1} max={6} set={(defend) => set({ ...e, defend })} />}
          {e.do === 'keep' && (
            <>
              <div class="wahl">
                <button aria-pressed={!e.use} onClick={() => set({ do: 'keep' })}>
                  Bleibt
                </button>
                <button aria-pressed={!!e.use} onClick={() => set({ ...e, use: true })}>
                  Wird verbraucht
                </button>
              </div>
              {e.use && (
                <Count
                  label="Körperkraft zurück"
                  n={e.heal ?? 0}
                  max={20}
                  set={(heal) => set({ do: 'keep', use: true, ...(heal ? { heal } : {}) })}
                />
              )}
            </>
          )}
          {c.kind === 'schatz' && (
            <Count label="So oft im Stapel" n={c.rule?.n ?? 1} max={20} set={(n) => act({ type: 'cardset', cards: [{ id: c.id, n }] })} />
          )}
        </div>
      )}
    </li>
  );
}
export function Piles({ q, hand, act }: { q: QuestView; hand: Hand; act: Act }) {
  const now = onlineOf(q);
  const pile = seatsOf(q).pile ?? { left: 0, all: 0 };
  const heroes = q.figs.filter((f) => f.side === 'held');
  const [to, setTo] = useState('');
  const [find, setFind] = useState('');
  const hero = heroes.find((f) => f.id === to) ?? heroes.find((f) => f.id === q.turn) ?? heroes[0];
  const of = (...kinds: CardKind[]) => hand.cards.filter((c) => kinds.includes(c.kind));
  const spells = [...new Set(of('zauber').map((c) => pileOf(c)!))].sort((a, b) => a.localeCompare(b, 'de'));
  const give = of('artefakt', 'ausruestung', 'schatz').filter((c) => nameOfCard(c).toLowerCase().includes(find.trim().toLowerCase()));
  const open = hand.cards.filter((c) => EFFECTS[c.kind] && !c.rule?.effect);
  if (!hand.cards.length)
    return (
      <div class="viel stapel">
        <p>
          Noch gibt es keine Karten. Leg sie unter <a href="/karten">Eigene Karten</a> an, dann liegen sie hier im Stapel, im Laden und auf
          der Hand. Ohne Karten entscheidest du bei Schätzen und Zaubern selbst.
        </p>
      </div>
    );
  return (
    <div class="viel stapel">
      <h2>Laden</h2>
      <div class="wahl">
        <button aria-pressed={!now.shop} onClick={() => act({ type: 'shop', on: false })}>
          Zu
        </button>
        <button aria-pressed={!!now.shop} onClick={() => act({ type: 'shop', on: true })}>
          Offen, alle dürfen Ausrüstung kaufen
        </button>
      </div>
      <h2>Schatzkarten</h2>
      <p class="still">
        {pile.all ? `${pile.left} von ${pile.all} liegen im Stapel.` : 'Es gibt keine.'} Wer nach Schätzen sucht, zieht von selbst. Was das
        Abenteuer in einem Raum versteckt hat, kommt zuerst. Neue Karten kommen beim nächsten Mischen dazu.
      </p>
      {pile.all > 0 && (
        <button class="link" onClick={() => act({ type: 'shuffle' })}>
          Alle zurücklegen und neu mischen
        </button>
      )}
      <h2>Einem Helden geben</h2>
      <div class="wahl">
        {heroes.map((f) => (
          <button key={f.id} aria-pressed={f === hero} onClick={() => setTo(f.id)}>
            {called(f)}
          </button>
        ))}
      </div>
      {hero && (
        <>
          <div class="wahl">
            {pile.all > 0 && (
              <button class="link" onClick={() => act({ type: 'deal', id: hero.id })}>
                Schatzkarte ziehen
              </button>
            )}
            {spells.map((p) => (
              <button key={p} class="link" onClick={() => act({ type: 'learn', id: hero.id, pile: p })}>
                {p}
              </button>
            ))}
          </div>
          <input
            aria-label="Karte suchen"
            placeholder="Artefakt, Ausrüstung oder Schatz suchen"
            value={find}
            onInput={(e) => setFind(e.currentTarget.value)}
          />
          <div class="wahl">
            {give.slice(0, find.trim() ? 30 : 12).map((c) => (
              <button key={c.id} class="link" onClick={() => act({ type: 'deal', id: hero.id, card: c.id })}>
                {nameOfCard(c)}
              </button>
            ))}
          </div>
        </>
      )}
      <h2>Was die Karten bewirken</h2>
      {open.length > 0 && (
        <>
          <p class="still">
            {open.length} {open.length === 1 ? 'Karte ist' : 'Karten sind'} noch nicht geprüft. Bis dahin wird nur vorgelesen, und du
            entscheidest.
          </p>
          <button
            class="link"
            onClick={() =>
              confirm(`Alle ${open.length} Vorschläge übernehmen?`) &&
              act({ type: 'cardset', cards: open.map((c) => ({ id: c.id, effect: guess(c) })) })
            }
          >
            Alle Vorschläge stimmen
          </button>
        </>
      )}
      {(['schatz', 'ausruestung', 'artefakt'] as const).map(
        (k) =>
          of(k).length > 0 && (
            <details key={k}>
              <summary>
                {KINDS[k].label}, {of(k).length}
              </summary>
              <ul>
                {of(k).map((c) => (
                  <Says key={c.id} c={c} act={act} />
                ))}
              </ul>
            </details>
          ),
      )}
    </div>
  );
}
