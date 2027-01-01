/** What the heroes carry and can still find, and what everybody sees for a moment when something happens. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Card } from '../shared/cards.ts';
import { thingOf } from '../shared/quest-objects.ts';
import { type Fig, type Good, MONSTERS, type QuestView, type Scene, nameOf } from '../shared/quest.ts';
import { api } from './common.ts';
import { type Act, Face, called, drawing, faceOf, faceOfKind } from './quest-parts.tsx';
import { Words } from './quest-words.tsx';
import './quest-goods.css';

/** Things whose name says that they are gone after one use. */
const SPENT = /trank|tränke|wasser|öl$|gift|bombe|rolle|fackel|phiole/i;
/** Names everybody knows; the rest comes from the cards of the table. */
const USUAL: { name: string; use?: boolean; heal?: number }[] = [
  { name: 'Heiltrank', use: true, heal: 4 },
  { name: 'Weihwasser', use: true },
  ...['Kurzschwert', 'Breitschwert', 'Streitaxt', 'Handaxt', 'Dolch', 'Armbrust', 'Stab'].map((name) => ({ name })),
  ...['Helm', 'Schild', 'Kettenhemd', 'Plattenrüstung', 'Werkzeugtasche'].map((name) => ({ name })),
];
export const Pic = ({ name }: { name: string }) => {
  const o = thingOf(name);
  return (
    <svg class="dingbild" viewBox={`0 0 ${o?.w ?? 1} ${o?.h ?? 1}`} aria-hidden="true">
      <g dangerouslySetInnerHTML={{ __html: drawing({ kind: 'ding', name, w: o?.w ?? 1, h: o?.h ?? 1 }) }} />
    </svg>
  );
};
const heroes = (q: QuestView) => q.figs.filter((f) => f.side === 'held');
const Heroes = ({ q, not, to }: { q: QuestView; not?: string; to: (id: string) => void }) => (
  <div class="geben">
    {heroes(q)
      .filter((f) => f.id !== not)
      .map((f) => (
        <button key={f.id} onClick={() => to(f.id)}>
          <Face name={faceOf(f)} />
          <span>{called(f)}</span>
        </button>
      ))}
  </div>
);

/** Choosing something new: names everybody knows, the cards of this table, or words of one's own. */
export function AddGood({ to, act, label = 'Gegenstand dazu' }: { to: string; act: Act; label?: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [cards, setCards] = useState<{ name: string; text?: string; use?: boolean; heal?: number }[]>([]);
  useEffect(() => {
    if (!open || cards.length) return;
    api<{ cards: Card[] }>('/api/karten').then(
      (r) =>
        setCards(
          r.cards
            .filter((c) => ['ausruestung', 'artefakt', 'schatz'].includes(c.kind) && c.fields.name)
            .map((c) => ({ name: c.fields.name!, text: c.fields.text, use: SPENT.test(c.fields.name!) })),
        ),
      () => {},
    );
  }, [open]);
  const add = (g: { name: string; text?: string; use?: boolean; heal?: number }) => {
    act({ type: 'good', to, name: g.name.slice(0, 40), text: g.text?.slice(0, 200), use: g.use, heal: g.heal });
    setName('');
    setOpen(false);
  };
  if (!open)
    return (
      <button class="link" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  const all = [...cards, ...USUAL.filter((u) => !cards.some((c) => c.name === u.name))];
  const found = all.filter((g) => g.name.toLowerCase().includes(name.trim().toLowerCase()));
  return (
    <form
      class="dazu"
      onSubmit={(e) => {
        e.preventDefault();
        const own = name.trim();
        if (own) add(all.find((g) => g.name.toLowerCase() === own.toLowerCase()) ?? { name: own, use: SPENT.test(own) });
      }}
    >
      <input
        aria-label="Name des Gegenstands"
        maxLength={40}
        placeholder="Suchen oder eigener Name"
        value={name}
        onInput={(e) => setName(e.currentTarget.value)}
      />
      <div class="wahl">
        {found.map((g) => (
          <button type="button" key={g.name} onClick={() => add(g)}>
            {g.name}
          </button>
        ))}
        {name.trim() && !found.some((g) => g.name.toLowerCase() === name.trim().toLowerCase()) && <button>„{name.trim()}“ nehmen</button>}
        <button type="button" class="link" onClick={() => setOpen(false)}>
          Abbrechen
        </button>
      </div>
    </form>
  );
}

/** What somebody carries. A tap on it offers whom to hand it to. */
export function Bag({ q, f, act }: { q: QuestView; f: Fig; act: Act }) {
  const [open, setOpen] = useState('');
  return (
    <div class="beutel">
      {(f.bag ?? []).map((g) => (
        <div key={g.id} class={'stueck' + (g.worn ? ' an' : '')}>
          <div>
            <button aria-expanded={open === g.id} onClick={() => setOpen(open === g.id ? '' : g.id)}>
              <Pic name={g.name} />
              <span>
                <strong>
                  {g.n > 1 && `${g.n} × `}
                  {g.name}
                </strong>
                {g.text && <small>{g.text}</small>}
              </span>
            </button>
            {g.worn && (
              <button class="benutzen" onClick={() => act({ type: 'wear', id: f.id, good: g.id, on: false })}>
                Ausziehen
              </button>
            )}
            {g.use && (
              <button class="benutzen" onClick={() => act({ type: 'spend', id: g.id })}>
                Benutzen
              </button>
            )}
          </div>
          {open === g.id && (
            <>
              <Heroes q={q} not={f.id} to={(to) => (act({ type: 'give', id: g.id, to }), setOpen(''))} />
              <div class="wahl">
                {f.at && (
                  <button class="link" onClick={() => act({ type: 'give', id: g.id, to: 'feld' })}>
                    Ablegen
                  </button>
                )}
                <button class="link" onClick={() => act({ type: 'goodset', id: g.id, use: !g.use })}>
                  {g.use ? 'Bleibt nach dem Benutzen' : 'Wird verbraucht'}
                </button>
                <button class="link" onClick={() => act({ type: 'give', id: g.id, to: 'weg' })}>
                  Weg damit
                </button>
              </div>
            </>
          )}
        </div>
      ))}
      <AddGood to={f.id} act={act} />
    </div>
  );
}

/** For the DM: whoever is tapped gets it. */
export const GiveCard = ({ q, g, act, close }: { q: QuestView; g: Good; act: Act; close: () => void }) => (
  <div class="viel">
    {g.text && (
      <Words to="alle" says={q.loot.includes(g) ? 'Das lesen alle, sobald es ein Held hat' : 'Das lesen alle'}>
        {g.text}
      </Words>
    )}
    {g.note && <Words to="gm">{g.note}</Words>}
    <Heroes q={q} to={(to) => (act({ type: 'give', id: g.id, to }), close())} />
    <div class="wahl">
      {q.loot.includes(g) && g.at && (
        <button class="link" onClick={() => (act({ type: 'give', id: g.id, to: 'feld' }), close())}>
          Auf {nameOf(g.at)} hinlegen
        </button>
      )}
      <button class="link" onClick={() => (act({ type: 'give', id: g.id, to: 'weg' }), close())}>
        Streichen
      </button>
    </div>
  </div>
);
/** For the DM: what is still to be found, one tap away. */
export const Loot = ({ all, pick }: { all: Good[]; pick: (id: string) => void }) => (
  <div class="beute" role="group" aria-label="Zu vergeben">
    {all.map((g) => (
      <button key={g.id} onClick={() => pick(g.id)}>
        <Pic name={g.name} />
        <span>
          {g.n > 1 && `${g.n} × `}
          {g.name}
        </span>
      </button>
    ))}
  </div>
);

const SIGNS: Record<string, string> = { glocke: 'Glocke', feuer: 'Lagerfeuer', dunkel: 'Knochen', sieg: 'Krone', beben: 'Säule' };
/** Goes away by itself, and at a tap. Not for what happened before the page came up. */
export function SceneShow({ q, ms = 5200 }: { q: QuestView; ms?: number }) {
  const [now, setNow] = useState<Scene | null>(null);
  const known = useRef(q.scene?.id);
  useEffect(() => {
    if (q.scene?.id === known.current) return;
    known.current = q.scene?.id;
    setNow(q.scene);
    const t = setTimeout(() => setNow(null), ms);
    return () => clearTimeout(t);
  }, [q.scene?.id]);
  if (!now) return null;
  const hero = q.figs.find((f) => f.id === now.hero);
  const sign = now.sign || SIGNS[now.look];
  return (
    <div class={`szene ${now.look}`} key={now.id} role="status" onClick={() => setNow(null)}>
      <i class="strahlen" />
      <i class="funken" />
      <div>
        {sign && <span class="szenebild">{Object.hasOwn(MONSTERS, sign) ? <Face name={faceOfKind(sign)} /> : <Pic name={sign} />}</span>}
        {hero && (
          <span class="empfang">
            <Face name={faceOf(hero)} />
            {called(hero)}
          </span>
        )}
        <strong>{now.title}</strong>
        {now.text && <p>{now.text}</p>}
      </div>
    </div>
  );
}
/** What was not there when the page came up. */
export function useNew(ids: string[]): (id: string) => string {
  const first = useRef<Set<string> | null>(null);
  first.current ??= new Set(ids);
  return (id) => (first.current!.has(id) ? '' : ' neu');
}
