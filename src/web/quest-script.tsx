/** Displays of a scenario for everybody, and for the DM its texts and events. */
import { Fragment } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  type Gauge,
  type QuestEvent,
  type Spawn,
  ahead,
  coming,
  dueNow,
  effects,
  isDue,
  spawnName,
  valueOf,
  whenText,
} from '../shared/quest-script.ts';
import { labelOf } from '../shared/quest-lay.ts';
import { type QuestView, USES, nameOf, usesOf } from '../shared/quest.ts';
import { Loot } from './quest-goods.tsx';
import { type Act, speak } from './quest-parts.tsx';
import { Mark, Words } from './quest-words.tsx';
import './quest-script.css';

const SHAPES: Record<string, string> = {
  glocke:
    'M12 2.500A1.800 1.800 0 0 1 13.800 4.300C17 5.200 18.500 8 18.500 11.500C18.500 15 19.500 16.500 21 18H3C4.500 16.500 5.500 15 5.500 11.500C5.500 8 7 5.200 10.200 4.300A1.800 1.800 0 0 1 12 2.500ZM9.500 19.200H14.500A2.500 2.500 0 0 1 9.500 19.200Z',
  kette:
    'M12 1C15 1 16.500 3 16.500 5.500S15 10 12 10 7.500 8 7.500 5.500 9 1 12 1ZM12 3.500C10.700 3.500 10 4.300 10 5.500S10.700 7.500 12 7.500 14 6.700 14 5.500 13.300 3.500 12 3.500ZM12 14C15 14 16.500 16 16.500 18.500S15 23 12 23 7.500 21 7.500 18.500 9 14 12 14ZM12 16.500C10.700 16.500 10 17.300 10 18.500S10.700 20.500 12 20.500 14 19.700 14 18.500 13.300 16.500 12 16.500ZM10.700 8.500H13.300V15.500H10.700Z',
  schluessel:
    'M7.500 2A5.500 5.500 0 0 1 12.700 9.300L21.500 18V22H17.500V19.500H15V17H12.500L9.300 12.700A5.500 5.500 0 1 1 7.500 2ZM6.500 4.800A1.700 1.700 0 1 0 6.500 8.200 1.700 1.700 0 1 0 6.500 4.800Z',
  siegel:
    'M12 1.500L14.500 3.500L17.700 3.300L18.500 6.400L21.200 8.200L20 11.200L21.200 14.200L18.500 16L17.700 19.100L14.500 18.900L12 21L9.500 18.900L6.300 19.100L5.500 16L2.800 14.200L4 11.200L2.800 8.200L5.500 6.400L6.300 3.300L9.500 3.500ZM12 7A4.300 4.300 0 1 0 12 15.600 4.300 4.300 0 1 0 12 7Z',
  uhr: 'M12 2A10 10 0 1 1 12 22 10 10 0 1 1 12 2ZM10.800 6V13L15.500 16.200L16.900 14.200L13.200 11.700V6Z',
  totenkopf:
    'M12 2C6.500 2 3.500 5.500 3.500 10C3.500 13 5 15 7 16.200V21.500H17V16.200C19 15 20.500 13 20.500 10C20.500 5.500 17.500 2 12 2ZM8.500 8.500A2.200 2.200 0 1 1 8.500 12.900 2.200 2.200 0 1 1 8.500 8.500ZM15.500 8.500A2.200 2.200 0 1 1 15.500 12.900 2.200 2.200 0 1 1 15.500 8.500ZM12 13L13.300 16H10.700Z',
  ziel: 'M5 2H7.500V3.500H20L17 8L20 12.500H7.500V22H5Z',
};
const Shape = ({ s, on = true }: { s: string; on?: boolean }) => (
  <svg class={on ? '' : 'leer'} viewBox="0 0 24 24" aria-hidden="true">
    <path d={SHAPES[s] ?? SHAPES.uhr} fill-rule="evenodd" />
  </svg>
);
export const gaugeText = (g: Gauge, round: number) => {
  const n = valueOf(g, round);
  return g.text ? g.text : g.max === 1 ? (n ? 'ja' : 'noch nicht') : g.max ? `${n} von ${g.max}` : String(n);
};
/** One display. Small numbers are drawn one by one, so that everybody sees from afar how much is left. */
export function GaugeRow({ g, round }: { g: Gauge; round: number }) {
  const n = valueOf(g, round);
  const first = useRef(n);
  const more = n > first.current;
  const row = !g.text && g.max > 1 && g.max <= 20;
  return (
    <div class="anzeige" role="group" aria-label={`${g.name}: ${gaugeText(g, round)}`}>
      <span>{g.name}</span>
      {g.text ? (
        <b class="satz">{g.text}</b>
      ) : g.max === 1 ? (
        <Shape s={g.sign} on={n > 0} />
      ) : (
        <>
          <b key={n} class={more ? 'schlag' : ''}>
            {n}
            {g.max > 0 && <small>/{g.max}</small>}
          </b>
          {row ? (
            <i>
              {Array.from({ length: g.max }, (_, k) => (
                <Shape key={k} s={g.sign} on={k < n} />
              ))}
            </i>
          ) : (
            <Shape s={g.sign} />
          )}
        </>
      )}
    </div>
  );
}
/** What everybody may see. The server leaves out the rest, on the page of the DM it is left out here. */
export const Gauges = ({ q }: { q: QuestView }) => {
  const all = q.gauges.filter((g) => g.all);
  return all.length ? (
    <section class="anzeigen" aria-label="Anzeigen">
      {all.map((g) => (
        <GaugeRow key={g.id} g={g} round={q.round} />
      ))}
    </section>
  ) : null;
};

const groups = (q: QuestView, e: QuestEvent) =>
  e.spawn.flatMap((s) => {
    const n = coming(q, e, s);
    return n ? [`${n} ${spawnName(s)}`] : [];
  });
const brief = (q: QuestView, e: QuestEvent) => [...groups(q, e), ...effects(q, e)].join(', ') || (e.text ? 'Text zum Vorlesen' : 'Hinweis');

const usesText = (q: QuestView) =>
  Object.entries(USES)
    .flatMap(([kind, [name, done]]) => {
      const all = q.items.filter((i) => i.kind === kind);
      return all.length ? [`${name}: ${all.filter((i) => i.used).length} von ${all.length} ${done}`] : [];
    })
    .join(', ');

/** On the page of the DM, above the heroes: the displays with a button each way, and what comes next. */
export function ScriptBar({
  q,
  act,
  open,
  list,
  hand,
}: {
  q: QuestView;
  act: Act;
  open: (id: string) => void;
  list: (panel: 'ablauf' | 'truhen') => void;
  hand: (id: string) => void;
}) {
  const uses = usesText(q);
  if (!q.script.length && !q.gauges.length && !q.loot.length && !uses) return null;
  const next = ahead(q)[0];
  const due = dueNow(q).length;
  return (
    <section class="ablauf" aria-label="Szenario">
      {q.gauges.map((g) => {
        const n = valueOf(g, q.round);
        const by = (step: number) => act({ type: 'gauge', id: g.id, by: step });
        return (
          <div class="takt" key={g.id}>
            <Shape s={g.sign} on={n > 0 || !!g.text} />
            <span>
              {g.name}
              <small>
                {' '}
                <Mark to={g.all ? 'alle' : 'gm'}>{g.all ? 'für alle' : 'nur du'}</Mark>
              </small>
            </span>
            {g.text ? (
              <b class="satz">{g.text}</b>
            ) : g.max === 1 ? (
              <button class="haken" aria-pressed={n > 0} aria-label={`${g.name}: ${n ? 'ja' : 'nein'}`} onClick={() => by(n ? -n : 1)}>
                {n ? '✓' : ''}
              </button>
            ) : (
              <>
                <button data-oft aria-label={`${g.name}: eins weniger`} disabled={!n} onClick={() => by(-1)}>
                  −
                </button>
                <b>
                  {n}
                  {g.max > 0 && <small>/{g.max}</small>}
                </b>
                <button data-oft aria-label={`${g.name}: eins mehr`} onClick={() => by(1)}>
                  +
                </button>
              </>
            )}
          </div>
        );
      })}
      {q.script.length > 0 && (
        <div class="naechstes">
          {next && (
            <button onClick={() => open(next.e.id)}>
              <small>
                Als Nächstes: {whenText(q, { gauge: next.e.when.gauge, from: next.at })}, noch {next.left}
              </small>
              <span>
                <strong>{next.e.name}</strong> {brief(q, next.e)}
              </span>
            </button>
          )}
          <button class="link" onClick={() => list('ablauf')}>
            {due ? `Texte und Ereignisse, ${due} fällig` : 'Texte und Ereignisse'}
          </button>
        </div>
      )}
      {q.loot.length > 0 && <Loot all={q.loot} pick={hand} />}
      {uses && (
        <button class="link" onClick={() => list('truhen')}>
          {uses}
        </button>
      )}
    </section>
  );
}

/** Which chests are open and which traps went off. */
export const UsesList = ({ q, act, look }: { q: QuestView; act: Act; look: (id: string) => void }) => (
  <div class="viel">
    {[
      ...Object.entries(USES).map(([kind, [name]]) => [name, q.items.filter((i) => i.kind === kind)] as const),
      ['Anderes', q.items.filter((i) => !USES[i.kind] && usesOf(i))] as const,
    ].map(([name, all]) => {
      return (
        all.length > 0 && (
          <Fragment key={name}>
            <h2>{name}</h2>
            {all.map((i) => (
              <div class="sicht" key={i.id}>
                <button class="was" onClick={() => look(i.id)}>
                  <span>
                    {labelOf(i)} {nameOf(i.at)}
                  </span>
                  <small>
                    {[
                      i.used ? usesOf(i)![0] : i.kind === 'truhe' ? 'zu' : i.kind === 'falle' ? 'noch nicht ausgelöst' : '',
                      i.hid && 'verdeckt',
                    ]
                      .filter(Boolean)
                      .join(', ')}{' '}
                    {i.note && <Mark to="gm">{i.note}</Mark>}
                  </small>
                </button>
                <button class="link" onClick={() => act({ type: 'use', id: i.id, on: !i.used })}>
                  {usesOf(i)![i.used ? 2 : 1]}
                </button>
              </div>
            ))}
          </Fragment>
        )
      );
    })}
  </div>
);

/** Every text and event, those that wait for the DM first. */
export function EventList({ q, act, open }: { q: QuestView; act: Act; open: (id: string) => void }) {
  const due = dueNow(q);
  const rest = q.script.filter((e) => !due.includes(e));
  const past = rest.filter((e) => q.fired[e.id] && !e.every);
  const row = (e: QuestEvent) => (
    <button key={e.id} class="zeile2" onClick={() => open(e.id)}>
      <span>{e.name}</span>
      <small>{q.fired[e.id] && !e.every ? (q.fired[e.id]!.n ? 'erledigt' : 'ausgelassen') : whenText(q, e.when, e.every)}</small>
    </button>
  );
  const part = (name: string, all: QuestEvent[]) =>
    all.length > 0 && (
      <>
        <h2>{name}</h2>
        {all.map(row)}
      </>
    );
  return (
    <div class="viel">
      {part('Jetzt fällig', due)}
      {part(
        'Kommt noch',
        rest.filter((e) => !past.includes(e)),
      )}
      {part('Schon gewesen', past)}
      {q.gauges.length > 0 && <h2>Wer sieht welche Anzeige?</h2>}
      {q.gauges.map((g) => (
        <div class="sicht" key={g.id}>
          <span>{g.name}</span>
          <div class="wahl">
            <button aria-pressed={g.all} onClick={() => act({ type: 'gauge', id: g.id, all: true })}>
              Alle
            </button>
            <button aria-pressed={!g.all} onClick={() => act({ type: 'gauge', id: g.id, all: false })}>
              Nur du
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

/** One event: what to read aloud, and what happens at a tap. How many monsters come can be changed before. */
export function EventCard({
  q,
  e,
  act,
  back,
  close,
}: {
  q: QuestView;
  e: QuestEvent;
  act: Act;
  back: preact.JSX.Element;
  close: () => void;
}) {
  const [counts, setCounts] = useState<Record<number, number>>({});
  const times = q.fired[e.id]?.n ?? 0;
  useEffect(() => setCounts({}), [e.id, times]);
  const due = isDue(q, e);
  const count = (s: Spawn, i: number) => counts[i] ?? coming(q, e, s);
  const more = effects(q, { ...e, scene: undefined });
  const acts = e.spawn.length > 0 || more.length > 0 || !!e.scene;
  // groups that wait for something else stay out of the way, unless somebody asked for them
  const shown = e.spawn.map((s, i) => ({ s, i })).filter(({ s, i }) => count(s, i) > 0 || counts[i] !== undefined || !s.when);
  const fire = () => {
    act({ type: 'event', id: e.id, counts: e.spawn.map(count) });
    close();
  };
  return (
    <>
      <div class="viel ereignis">
        {e.text && <Words to="laut">{e.text}</Words>}
        {e.hint && <Words to="gm">{e.hint}</Words>}
        {e.scene && (
          <Words to="alle" says="Das sehen alle, sobald du auslöst">
            <b>{e.scene.title}</b>
            {e.scene.text && `\n${e.scene.text}`}
          </Words>
        )}
        {shown.map(({ s, i }) => (
          <div class="kommt" key={i}>
            <span>
              <strong>{spawnName(s)}</strong>
              <small>
                auf {s.at.map(nameOf).join(', ')}
                {s.most > 0 && `, höchstens ${s.most} zugleich`}
              </small>
            </span>
            <button
              data-oft
              aria-label={`${spawnName(s)}: einer weniger`}
              disabled={!count(s, i)}
              onClick={() => setCounts({ ...counts, [i]: count(s, i) - 1 })}
            >
              −
            </button>
            <b>{count(s, i)}</b>
            <button
              data-oft
              aria-label={`${spawnName(s)}: einer mehr`}
              disabled={count(s, i) >= 20}
              onClick={() => setCounts({ ...counts, [i]: count(s, i) + 1 })}
            >
              +
            </button>
          </div>
        ))}
        {more.length > 0 && (
          <Words to="gm" says="Passiert beim Auslösen, nur für dich">
            {more.join('\n')}
          </Words>
        )}
      </div>
      <div class="tasten">
        {back}
        {e.text && <button onClick={() => speak(e.text)}>Vorlesen</button>}
        {due && acts && (
          <button
            onClick={() => {
              act({ type: 'event', id: e.id, skip: true });
              close();
            }}
          >
            Auslassen
          </button>
        )}
        {(acts || due) && (
          <button class="los breit" onClick={fire}>
            {!acts ? 'Erledigt' : times && !e.every ? 'Noch einmal' : 'Auslösen'}
          </button>
        )}
      </div>
    </>
  );
}
