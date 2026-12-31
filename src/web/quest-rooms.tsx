/** For the DM: somebody looks around in a room. What to read aloud, and what comes to light with one tap. */
import { useState } from 'preact/hooks';
import { labelOf } from '../shared/quest-lay.ts';
import { SEARCHES, type Said, type Search, hiddenAt, roomText, searches } from '../shared/quest-rooms.ts';
import { type QuestView, isOpen, living, nameOf, roomAt, sight } from '../shared/quest.ts';
import { Loot } from './quest-goods.tsx';
import type { Sq } from './quest-map.tsx';
import { type Act, speak } from './quest-parts.tsx';
import { Mark, Words } from './quest-words.tsx';
import './quest-rooms.css';

export function RoomCard({
  q,
  at,
  act,
  top,
  back,
  hand,
  close,
  shown,
}: {
  q: QuestView;
  at: Sq;
  act: Act;
  top: (name: string, small: preact.ComponentChildren) => preact.JSX.Element;
  back: preact.JSX.Element;
  hand: (id: string) => void;
  close: () => void;
  shown: () => void;
}) {
  const [what, setWhat] = useState<string[]>([]); // searches and special things, by name
  const [not, setNot] = useState<string[]>([]); // stays hidden all the same
  const [turned, setTurned] = useState<string[]>([]); // the DM wants the other text
  const [done, setDone] = useState<string[] | null>(null); // texts of what was just uncovered
  const room = roomText(q, at);
  const { items, figs, goods } = hiddenAt(q, at);
  const dark = !isOpen(q, at);
  const place = roomAt(q.board, ...at) < 0 ? 'Gang' : 'Raum';
  const flip = (all: string[], k: string) => (all.includes(k) ? all.filter((x) => x !== k) : [...all, k]);
  const rest = [...items.filter((i) => !i.of), ...figs];
  const groups = [
    ...searches.map((k) => {
      const own = items.filter((i) => i.of === k);
      const lies = k === 'schaetze' ? goods.filter((g) => !room.things.some((t) => t.at?.join() === g.at!.join())) : [];
      return { k: k as string, name: SEARCHES[k][0], own, goods: lies, said: room.search[k] as Said, hint: '' };
    }),
    ...room.things.map((t) => ({
      ...{ k: `+${t.name}`, name: t.name, own: [] as typeof items, said: t.said, hint: t.hint },
      goods: goods.filter((g) => t.at && g.at!.join() === t.at.join()),
    })),
  ];
  const picked = groups.filter((g) => what.includes(g.k));
  const finds = (g: (typeof groups)[number]) =>
    (g.k[0] === '+' ? !!g.said.find : g.own.some((i) => !not.includes(i.id)) || g.goods.length > 0) !== turned.includes(g.k);
  const words = (g: (typeof groups)[number]) => (finds(g) ? g.said.find : g.said.none) ?? '';
  const ids = [...picked.flatMap((g) => g.own), ...(what.includes('*') ? rest : [])].flatMap((x) => (not.includes(x.id) ? [] : [x.id]));
  const zone = new Set(sight(q.board, at).map((s) => s.join()));
  const foes = living(q, 'monster').some((f) => !f.hid && zone.has(f.at.join()));
  const all = ['fallen', 'geheimtueren'];
  const chip = (k: string, name: string, n: number) => (
    <button key={k} aria-pressed={what.includes(k)} onClick={() => (setDone(null), setWhat(flip(what, k)))}>
      {name}
      {n > 0 && <b>{n}</b>}
    </button>
  );
  const go = () => {
    if (dark || ids.length || picked.some((g) => g.k[0] !== '+'))
      act({ type: 'search', at, ids, what: what.filter((k): k is Search => (searches as string[]).includes(k)), room: dark });
    if (!dark && !ids.length) return close(); // nothing turns up, the words were read already
    shown();
    setDone([...(dark ? [room.see] : []), ...picked.map(words)].filter(Boolean));
    setWhat([]);
    setNot([]);
    setTurned([]);
  };
  const aloud = (texts: string[]) => texts.length > 0 && <button onClick={() => speak(texts.join('\n'))}>Vorlesen</button>;
  const now = done ?? [...((dark || !what.length) && room.see ? [room.see] : []), ...picked.map(words)].filter(Boolean);
  const row = (id: string, name: string, note?: string) => (
    <button key={id} class="fund" role="checkbox" aria-checked={!not.includes(id)} onClick={() => setNot(flip(not, id))}>
      <i>{not.includes(id) ? '' : '✓'}</i>
      <span>
        {name}
        {note && (
          <small>
            <Mark to="gm">{note}</Mark>
          </small>
        )}
      </span>
    </button>
  );
  return (
    <>
      {top(
        room.name === place ? `${place} bei ${nameOf(at)}` : room.name,
        dark ? 'Verdeckt. Wähl, was mit aufgedeckt wird' : 'Wonach wird gesucht?',
      )}
      <div class="wahl suchen" role="group" aria-label="Wonach">
        <button
          aria-pressed={all.every((k) => what.includes(k))}
          onClick={() => (
            setDone(null),
            setWhat(all.every((k) => what.includes(k)) ? what.filter((k) => !all.includes(k)) : [...new Set([...what, ...all])])
          )}
        >
          Fallen + Türen
        </button>
        {groups.map((g) => chip(g.k, g.name, g.own.length + g.goods.length))}
        {rest.length > 0 && chip('*', 'Anderes', rest.length)}
      </div>
      <div class="viel raum">
        {done ? (
          done.length ? (
            done.map((t) => (
              <Words to="laut" key={t}>
                {t}
              </Words>
            ))
          ) : (
            <p class="still">Aufgedeckt.</p>
          )
        ) : (
          <>
            {(dark || !what.length) && room.see && <Words to="laut">{room.see}</Words>}
            {!what.length && room.hint && <Words to="gm">{room.hint}</Words>}
            {picked.map((g) => (
              <section key={g.k}>
                <h2>{g.name}</h2>
                {words(g) && <Words to="laut">{words(g)}</Words>}
                {g.said.find && g.said.none && (
                  <button class="link" onClick={() => setTurned(flip(turned, g.k))}>
                    {finds(g) ? 'Text ohne Fund' : 'Text mit Fund'}
                  </button>
                )}
                {g.hint && <Words to="gm">{g.hint}</Words>}
                {g.k === 'schaetze' && foes && (
                  <Words to="gm">Hier stehen noch Monster. Nach den Regeln sucht dann niemand nach Schätzen.</Words>
                )}
                {g.own.map((i) => row(i.id, `${labelOf(i)} ${nameOf(i.at)}`, i.note))}
                {g.goods.length > 0 && <Loot all={g.goods} pick={hand} />}
              </section>
            ))}
            {what.includes('*') && (
              <section>
                <h2>Anderes Verdecktes</h2>
                {rest.map((x) =>
                  'kind' in x && 'w' in x
                    ? row(x.id, `${labelOf(x)} ${nameOf(x.at)}`, x.note)
                    : row(x.id, `${x.name} ${nameOf(x.at!)}`, x.note),
                )}
              </section>
            )}
          </>
        )}
      </div>
      <div class="tasten">
        {back}
        {aloud(now)}
        {done ? (
          <button class="los breit" onClick={close}>
            Fertig
          </button>
        ) : (
          <button class="los breit" disabled={!dark && !what.length} onClick={go}>
            {dark ? `${place} aufdecken` : ids.length || !what.length ? 'Aufdecken' : 'Fertig'}
            {ids.length > 0 && (dark ? ` + ${ids.length}` : `: ${ids.length}`)}
          </button>
        )}
      </div>
    </>
  );
}
