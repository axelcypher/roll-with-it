/** Settings in a fixed order: topics to open one by one, and a search that leads straight to the place. */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import './settings.css';

export interface Topic {
  id: string;
  name: string;
  about: string; // what is in it, or how it stands now
  finds?: readonly (readonly [label: string, words: string, who?: string, at?: string])[];
  body?: () => ComponentChildren;
  href?: string; // it lives on another page
  go?: () => void; // or it opens by itself
}

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
/** Brings the place into sight and lets it glow for a moment. */
const show = (root: HTMLElement, label: string) => {
  const all = [...root.querySelectorAll<HTMLElement>('h2, h3, summary, button, a, label')];
  const el =
    all.find((e) => e.textContent!.trim() === label) ?? all.find((e) => e.textContent!.toLowerCase().includes(label.toLowerCase()));
  if (!el) return;
  for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true;
  el.scrollIntoView({ block: 'center' });
  el.classList.add('gefunden');
  setTimeout(() => el.classList.remove('gefunden'), 2400);
};

export function Settings({
  topics,
  now,
  nowFinds = [],
  start = '',
}: {
  topics: Topic[];
  now?: ComponentChildren; // what is needed in the middle of the game, always in sight
  nowFinds?: Topic['finds'];
  start?: string;
}) {
  const [open, setOpen] = useState(start);
  const [text, setText] = useState('');
  const [aim, setAim] = useState<{ label: string } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const topic = topics.find((t) => t.id === open && t.body);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return void (first.current = false);
    if (!aim) root.current!.scrollIntoView({ block: 'nearest' });
  }, [open]);
  useEffect(() => {
    if (aim) show(root.current!, aim.label);
  }, [aim]);
  const go = (t: Topic | null, label = '') => {
    setText('');
    setOpen(t?.id ?? '');
    setAim(label ? { label } : null);
  };
  const words = plain(text).split(/\s+/).filter(Boolean);
  const fits = (...s: string[]) => words.every((w) => plain(s.join(' ')).includes(w));
  type Hit = [Topic | null, label: string, at: string];
  const hits: Hit[] = !words.length
    ? []
    : [
        ...nowFinds.filter(([l, w]) => fits(l, w)).map(([l, , , at]): Hit => [null, l, at ?? l]),
        ...topics.flatMap((t) => {
          const inside = (t.finds ?? []).filter(([l, w]) => fits(l, w)).map(([l, , , at]): Hit => [t, l, at ?? l]);
          return inside.length || !fits(t.name, t.about) ? inside : [[t, '', ''] as Hit];
        }),
      ];
  const row = (key: string, name: string, small: string, act: (() => void) | string) => {
    const inner = (
      <>
        <strong>{name}</strong>
        <small>{small}</small>
      </>
    );
    return typeof act === 'string' ? (
      <a key={key} class="fach" href={act}>
        {inner}
      </a>
    ) : (
      <button key={key} type="button" class="fach" onClick={act}>
        {inner}
      </button>
    );
  };
  if (topic)
    return (
      <div class="ordnung" ref={root}>
        <p class="wo">
          <button type="button" class="rauf" onClick={() => go(null)}>
            Alle Einstellungen
          </button>
          <strong>{topic.name}</strong>
        </p>
        {topic.body!()}
      </div>
    );
  return (
    <div class="ordnung" ref={root}>
      <input
        class="finden"
        type="search"
        aria-label="Einstellung suchen"
        placeholder="Einstellung suchen"
        value={text}
        onInput={(e) => setText(e.currentTarget.value)}
      />
      {words.length ? (
        <div role="group" aria-label="Gefunden">
          {hits.map(([t, l, at]) =>
            row(`${t?.id}/${l}`, l || t!.name, t ? (l ? t.name : t.about) : 'Im Spiel', t?.href ?? t?.go ?? (() => go(t, at))),
          )}
          {!hits.length && <p class="still">Dazu gibt es hier nichts. Versuch ein anderes Wort.</p>}
        </div>
      ) : (
        <>
          {now && <div class="schnell">{now}</div>}
          <div class="faecher" role="group" aria-label="Alle Einstellungen">
            {topics.map((t) => row(t.id, t.name, t.about, t.href ?? t.go ?? (() => go(t))))}
          </div>
        </>
      )}
    </div>
  );
}
/** The topic a link on another page asks for with ?mehr=…, '' for the list of them, null for none. It counts once. */
const query = new URLSearchParams(location.search);
export const askedTopic = query.get('mehr');
if (askedTopic !== null) {
  query.delete('mehr');
  history.replaceState(null, '', location.pathname + (query.size ? '?' + query : ''));
}
