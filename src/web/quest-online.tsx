/** HeroQuest online, the page of a player: whose turn it is, and everything one's own hero may do right now. */
import { useEffect, useState } from 'preact/hooks';
import { goals, doorsAt, onlineOf, seatsOf, stepsOf, targets, trapsAt, wayTo, watchers } from '../shared/quest-online.ts';
import { SEARCHES, searches } from '../shared/quest-rooms.ts';
import { type Fig, type QuestView, acts, lastAttack, nameOf, openBlow, roomAt } from '../shared/quest.ts';
import { outcome, title } from '../shared/quest-dice.ts';
import { QUEST_API, api, sayError, useStored } from './common.ts';
import { type Hand, nameOfCard } from '../shared/quest-cards.ts';
import { Board } from './quest-board.tsx';
import { Drawn, PlayCard, Shop, Spells, useHand } from './quest-cards.tsx';
import { BlowDice, Result, useFresh } from './quest-dice.tsx';
import { Pic, SceneShow } from './quest-goods.tsx';
import { Abilities } from './quest-heroes.tsx';
import { Access, type Act, Face, Hearts, called, faceOf, hurt } from './quest-parts.tsx';
import { BigPicture } from './quest-pics.tsx';
import { PingButton, PingText, usePointing } from './quest-ping.tsx';
import { Gauges } from './quest-script.tsx';
import { Crest, Setting, Sign, TrimDefs } from './quest-trim.tsx';
import './quest-online.css';

type Sq = [number, number];
const wholeName = (q: QuestView, id: string) => {
  const f = q.figs.find((o) => o.id === id);
  const who = seatsOf(q).seats[id];
  return id === 'monster' ? 'Monster' : f ? called(f) + (who ? ` (${who})` : '') : '';
};
/** Who is on and who comes after, until the round is over. */
export function Order({ q }: { q: QuestView }) {
  const { queue, pause } = onlineOf(q);
  if (!q.turn) return <p class="folge">Das Spiel hat noch nicht begonnen.</p>;
  const chip = (id: string, on = false) => {
    const f = q.figs.find((o) => o.id === id);
    return (
      <li key={id + on} class={on ? 'an' : ''} aria-current={on ? 'step' : undefined}>
        <Face name={f ? faceOf(f) : 'Ork'} />
        <span>
          {f ? called(f) : 'Monster'}
          <small>{on ? 'am Zug' : (seatsOf(q).seats[id] ?? (f ? 'frei' : 'DM'))}</small>
        </span>
      </li>
    );
  };
  return (
    <ol class="folge" aria-label="Reihenfolge in dieser Runde">
      {pause && <li class="pause">Pause</li>}
      {chip(q.turn, true)}
      {queue.map((id) => chip(id))}
    </ol>
  );
}

/** Everything a hero carries, without what belongs to the DM. */
function Mine({ q, f, act, hand }: { q: QuestView; f: Fig; act: Act; hand: Hand }) {
  const [open, setOpen] = useState('');
  const mayGive = q.turn === f.id || onlineOf(q).free;
  const mayWear = mayGive || !q.turn || !!onlineOf(q).shop;
  const cardOf = (id?: string) => hand.cards.find((c) => c.id === id);
  const wearable = (id?: string) => ['weapon', 'armor'].includes(cardOf(id)?.rule?.effect?.do ?? '');
  return (
    <section class="bogen">
      <p class="werte">
        Angriff {f.attack}, Abwehr {f.defend}, Intelligenz {f.mind}, {f.gold ?? 0} Gold
      </p>
      <div class="beutel">
        {(f.bag ?? []).map((g) => (
          <div key={g.id} class={'stueck' + (g.worn ? ' an' : '')}>
            <div>
              {cardOf(g.card) && <PlayCard hand={hand} card={cardOf(g.card)!} width={120} />}
              <button aria-expanded={open === g.id} disabled={!mayGive} onClick={() => setOpen(open === g.id ? '' : g.id)}>
                {!cardOf(g.card) && <Pic name={g.name} />}
                <span>
                  <strong>
                    {g.n > 1 && `${g.n} × `}
                    {g.name}
                  </strong>
                  {g.text && <small>{g.text}</small>}
                </span>
              </button>
              {(g.worn || wearable(g.card)) && (
                <button class="benutzen" disabled={!mayWear} onClick={() => act({ type: 'wear', id: f.id, good: g.id, on: !g.worn })}>
                  {g.worn ? 'Ablegen' : 'Anlegen'}
                </button>
              )}
              {g.use && (
                <button class="benutzen" onClick={() => act({ type: 'spend', id: g.id })}>
                  Benutzen
                </button>
              )}
            </div>
            {open === g.id && (
              <div class="geben">
                {q.figs
                  .filter((o) => o.side === 'held' && o.id !== f.id)
                  .map((o) => (
                    <button key={o.id} onClick={() => (act({ type: 'give', id: g.id, to: o.id }), setOpen(''))}>
                      <Face name={faceOf(o)} />
                      <span>{called(o)}</span>
                    </button>
                  ))}
              </div>
            )}
          </div>
        ))}
      </div>
      {f.gear && <p class="still">{f.gear}</p>}
      <Spells f={f} hand={hand} />
      <Abilities f={f} act={act} once />
    </section>
  );
}

/** What the hero whose turn it is can do, as buttons. Whatever does not go is not offered, and a line says why. */
function Turn({ q, f, act, to, clear }: { q: QuestView; f: Fig; act: Act; to: Sq | null; clear: () => void }) {
  const now = onlineOf(q);
  const at = f.at;
  const may = now.acts > 0 || now.free;
  const way = to && wayTo(q, f, to, stepsOf(q));
  const foes = targets(q, f);
  const guarded = at ? watchers(q, at).length > 0 : false;
  const room = !!at && roomAt(q.board, ...at) >= 0;
  const spells = (f.spells ?? []).filter((s) => !s.used);
  const walking = now.left > 0 || now.free;
  const end = (
    <div class="ende">
      <button disabled={now.wishes.length > 0} onClick={() => act({ type: 'end', id: f.id })}>
        Zug beenden
      </button>
    </div>
  );
  if (!f.hp || !at)
    return (
      <div class="zug">
        <p class="still">
          {called(f)} {f.hp ? 'steht noch nicht auf dem Brett. Der DM stellt den Helden auf.' : 'ist gefallen.'}
        </p>
        {q.turn === f.id && end}
      </div>
    );
  return (
    <div class="zug">
      <h2>Bewegung</h2>
      {!now.rolled && !now.free && !now.walked && (
        <button class="los" onClick={() => act({ type: 'stride', id: f.id })}>
          {f.move ? `Losgehen, ${f.move} Felder` : 'Bewegung würfeln'}
          {now.extra ? `, dazu ${now.extra > 0 ? now.extra : `${-now.extra} weniger`}` : ''}
        </button>
      )}
      {walking ? (
        way && way.length > 0 ? (
          <button class="los" onClick={() => (act({ type: 'walk', id: f.id, to: to! }), clear())}>
            Nach {nameOf(to!)} gehen, {way.length === 1 ? 'ein Feld' : `${way.length} Felder`}
          </button>
        ) : (
          <p>{now.free ? 'Tipp auf ein Feld.' : `Noch ${now.left} ${now.left === 1 ? 'Feld' : 'Felder'}. Tipp auf ein helles Feld.`}</p>
        )
      ) : (
        (now.rolled || now.walked) && <p class="still">Deine Bewegung ist vorbei.</p>
      )}
      <div class="wege">
        {doorsAt(q, f).map((d) => (
          <button key={d.key} onClick={() => act({ type: 'open', id: f.id, key: d.key })}>
            {d.shut ? 'Tür öffnen' : 'Durch die Tür sehen'}, {nameOf(d.to)}
          </button>
        ))}
      </div>
      <h2>{now.free ? 'Aktionen' : now.acts === 1 ? 'Eine Aktion' : now.acts ? `${now.acts} Aktionen` : 'Keine Aktion mehr'}</h2>
      {may && (
        <>
          <div class="wege">
            {foes.map((o) => (
              <button
                key={o.id}
                class="los"
                onClick={() =>
                  act({ type: 'fight', id: f.id, to: o.id, attack: f.attack, defend: o.defend, after: lastAttack(q.rolls, f.id) })
                }
              >
                {called(o)} angreifen, {f.attack} Würfel
              </button>
            ))}
            {!guarded &&
              searches
                .filter((s) => s !== 'schaetze' || room)
                .map((s) => (
                  <button key={s} onClick={() => act({ type: 'seek', id: f.id, what: s })}>
                    Nach {s === 'schaetze' ? 'Schätzen' : SEARCHES[s][0]} suchen
                  </button>
                ))}
            {trapsAt(q, f).map((t) => (
              <button key={t.id} onClick={() => act({ type: 'disarm', id: f.id, trap: t.id })}>
                Falle auf {nameOf(t.at)} entschärfen
              </button>
            ))}
            {spells.map((s) => (
              <button key={s.name} onClick={() => act({ type: 'cast', id: f.id, name: s.name })}>
                Zaubern: {s.name}
              </button>
            ))}
          </div>
          {guarded && <p class="still">Solange hier Monster stehen, könnt ihr nicht suchen.</p>}
          {now.walked && now.left > 0 && !now.free && <p class="still">Nach der Aktion ist deine Bewegung vorbei.</p>}
        </>
      )}
      {q.turn === f.id && end}
    </div>
  );
}

export function Table({ q, up, act, problem }: { q: QuestView; up: boolean; act: Act; problem: string }) {
  const [light, setLight] = useStored('hell', false);
  const [name, setName] = useStored('name', '');
  const [near, setNear] = useState(false);
  const [to, setTo] = useState<Sq | null>(null);
  const now = onlineOf(q);
  const hand = useHand(q);
  const { seats, mine, only } = seatsOf(q);
  const blow = openBlow(q);
  const fresh = useFresh(q, 9000);
  const own = q.figs.filter((f) => mine.includes(f.id));
  const [chosen, choose] = useState('');
  const on = now.free ? (own.find((f) => f.id === chosen) ?? own[0]) : own.find((f) => f.id === q.turn);
  const pointing = usePointing(act, (on ?? own[0])?.id);
  const ready = !!on && !now.pause && !blow;
  const reach = ready && on.hp && stepsOf(q) ? goals(q, on, stepsOf(q)) : new Map<string, number>();
  const way = to && ready && on.hp ? wayTo(q, on, to, stepsOf(q)) : null;
  // the way somebody thought of is old as soon as anything about the turn changes
  useEffect(() => setTo(null), [q.turn, now.left, now.acts, on?.at?.join()]);
  const tap = (at: Sq) => {
    if (!ready || !reach.has(at.join()) || at.join() === on.at?.join()) return setTo(null);
    if (to?.join() === at.join()) {
      act({ type: 'walk', id: on.id, to: at });
      return setTo(null);
    }
    setTo(at);
  };
  const heroes = q.figs.filter((f) => f.side === 'held');
  const free = heroes.filter((f) => !seats[f.id]);
  const turning = q.figs.find((f) => f.id === q.turn);
  const defends = blow && mine.includes(blow.to);
  return (
    <div class={'hq sp on' + (light ? ' light' : '')}>
      <TrimDefs />
      <SceneShow q={q} />
      <header>
        {!only && (
          <a class="zurueck" href="/?spiel" aria-label="Zur Auswahl der Spiele">
            ‹
          </a>
        )}
        <h1>
          <Crest />
          HeroQuest<span>&nbsp;online</span>
        </h1>
        <div class="runde">
          <span>Runde {q.round}</span>
        </div>
        <Gauges q={q} />
      </header>
      <Order q={q} />
      <div class="oben">
        <div class="bild frei">
          <Board
            {...{ q, picked: q.turn, tool: 'wahl', kind: '', near, setNear, act }}
            pick={() => {}}
            placed={() => {}}
            point={pointing.on ? pointing.point : tap}
            marks={{
              go: [...reach.keys()].filter((k) => k !== on?.at?.join()),
              way: way && on?.at ? [on.at, ...way] : [],
              foes: ready && on.hp && (now.acts || now.free) ? targets(q, on).map((f) => f.id) : [],
            }}
          />
          <PingText on={pointing.ask} />
          <BigPicture q={q} />
          <div class="ruhig">
            <PingButton on={pointing.on} flip={pointing.flip} kind="lupe" />
            <button class="lupe" aria-label={near ? 'Ganzes Brett' : 'Näher heran'} aria-pressed={near} onClick={() => setNear(!near)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d={
                    'M10.500 17A6.500 6.500 0 1 0 10.500 4A6.500 6.500 0 0 0 10.500 17ZM15.500 15.500L21 21M7.500 10.500H13.500' +
                    (near ? '' : 'M10.500 7.500V13.500')
                  }
                />
              </svg>
            </button>
          </div>
        </div>
      </div>
      <main>
        {(!up || problem) && (
          <p class="warn" role="alert">
            {up ? problem : 'Keine Verbindung. Ich versuche es weiter.'}
          </p>
        )}
        {now.pause && <p class="jetzt">Der DM macht gerade Pause.</p>}
        {only && !mine.length && <p class="jetzt">Gerade spielst du keinen Helden. Der DM kann dir deinen wieder geben.</p>}
        {!only && !mine.length && (
          <section class="platz">
            <h2>Welchen Helden spielst du?</h2>
            <label>
              Dein Name, so sehen ihn die anderen
              <input value={name} maxLength={20} autocomplete="nickname" onInput={(e) => setName(e.currentTarget.value)} />
            </label>
            {free.map((f) => (
              <button key={f.id} onClick={() => act({ type: 'seat', id: f.id, on: true, name })}>
                <Face name={faceOf(f)} />
                <span>{called(f)}</span>
              </button>
            ))}
            {!free.length && <p class="still">Alle Helden sind vergeben. Der DM kann einen frei geben.</p>}
          </section>
        )}
        <div aria-live="polite">
          {blow ? <BlowDice b={blow} /> : fresh && <Result r={fresh} key={fresh.id} />}
          {blow && !defends && (
            <p class="jetzt">
              {blow.name} wehrt ab{seats[blow.to] ? `, ${seats[blow.to]} würfelt` : ''}.
            </p>
          )}
        </div>
        {defends && (
          <div class="zug">
            <button class="los" disabled={now.pause} onClick={() => act({ type: 'guard', id: blow.id })}>
              Abwehr für {blow.name} würfeln, {blow.defend} Würfel
            </button>
          </div>
        )}
        <Drawn q={q} hand={hand} />
        {now.wishes.map((w) => (
          <p key={w.id} class="offen">
            {wholeName(q, w.hero)} {w.text}. Der DM entscheidet.
          </p>
        ))}
        {ready ? (
          <>
            <p class="jetzt">{now.free ? `Die Zugregeln gelten gerade nicht. Du spielst ${called(on)}.` : `Du bist dran: ${called(on)}`}</p>
            {now.free && own.length > 1 && (
              <div class="wahl">
                {own.map((f) => (
                  <button key={f.id} aria-pressed={f === on} onClick={() => (setTo(null), choose(f.id))}>
                    {called(f)}
                  </button>
                ))}
              </div>
            )}
            <Turn q={q} f={on} act={act} to={to} clear={() => setTo(null)} />
          </>
        ) : (
          turning && !blow && !now.pause && !on && <p class="jetzt">{wholeName(q, q.turn)} ist am Zug.</p>
        )}
        {q.turn === 'monster' && !blow && !now.pause && <p class="jetzt">Die Monster sind am Zug.</p>}
        {!now.pause && <Shop q={q} hand={hand} own={own} act={act} />}
        {own.map((f) => (
          <div key={f.id}>
            <div class={'fig' + (f.hp ? '' : ' tot') + (hurt(f) ? ' weh' : '') + (q.turn === f.id ? ' an' : '')}>
              <span class="wer">
                <span class="fass">
                  <Face name={faceOf(f)} />
                  <Setting hero />
                </span>
                <span>
                  <strong>{called(f)}</strong>
                  <small>
                    {(f.states ?? []).map((s) => (
                      <Sign key={s} s={s} />
                    ))}
                    {[f.hp ? 'dein Held' : 'gefallen', ...(f.states ?? [])].join(', ')}
                  </small>
                  <Hearts f={f} />
                </span>
              </span>
              <b>
                {f.hp}
                <small>/{f.max}</small>
              </b>
            </div>
            <Mine q={q} f={f} act={act} hand={hand} />
          </div>
        ))}
        {heroes.some((f) => !mine.includes(f.id)) && <h2>{own.length ? 'Die anderen' : 'Die Helden'}</h2>}
        {heroes
          .filter((f) => !mine.includes(f.id))
          .map((f) => (
            <div key={f.id} class={'fig klein' + (f.hp ? '' : ' tot') + (hurt(f) ? ' weh' : '') + (q.turn === f.id ? ' an' : '')}>
              <span class="wer">
                <Face name={faceOf(f)} />
                <span>
                  <strong>{called(f)}</strong>
                  <small>{[f.hp ? '' : 'gefallen', seats[f.id] ?? 'frei', ...(f.states ?? [])].filter(Boolean).join(', ')}</small>
                </span>
              </span>
              <b>
                {f.hp}
                <small>/{f.max}</small>
              </b>
            </div>
          ))}
        {own.length > 0 && (
          <>
            <h2>Nur würfeln</h2>
            <p class="still">Wenn der DM dich um einen Wurf bittet. Er zählt für nichts anderes.</p>
            {(['Kampf', 'Rot'] as const).map((kind) => (
              <div key={kind} class={'reihe' + (kind === 'Rot' ? ' rot' : '')}>
                <span>{kind}</span>
                {[1, 2, 3, 4].map((n) => (
                  <button
                    key={n}
                    aria-label={`${n} ${kind === 'Rot' ? 'rote Würfel' : 'Kampfwürfel'} werfen`}
                    onClick={() => act({ type: 'roll', n, red: kind === 'Rot', id: (on ?? own[0])!.id })}
                  >
                    {n}
                  </button>
                ))}
              </div>
            ))}
          </>
        )}
        {q.rolls.length > 0 && (
          <>
            <h2>Letzte Würfe</h2>
            <ul class="wurfliste">
              {q.rolls
                .slice(-6)
                .reverse()
                .map((r) => (
                  <li key={r.id} class={r.undone ? 'weg' : ''}>
                    {title(r)}: <strong>{outcome(r)}</strong>
                  </li>
                ))}
            </ul>
          </>
        )}
        <details>
          <summary>Mehr</summary>
          <div class="wahl">
            {!only &&
              mine.length > 0 &&
              free.map((f) => (
                <button key={f.id} class="link" onClick={() => act({ type: 'seat', id: f.id, on: true, name })}>
                  {called(f)} auch spielen
                </button>
              ))}
            {(only ? [] : own).map((f) => (
              <button
                key={f.id}
                class="link"
                onClick={() => confirm(`${called(f)} abgeben?`) && act({ type: 'seat', id: f.id, on: false })}
              >
                {called(f)} abgeben
              </button>
            ))}
            <button class="link" onClick={() => setLight(!light)}>
              {light ? 'Dunkle Ansicht' : 'Helle Ansicht'}
            </button>
          </div>
          {!only && <Access q={q} />}
        </details>
      </main>
    </div>
  );
}

// --- the page of the DM ---

/** One line over the buttons: what somebody waits for, or what the hero can still do. */
export function Waits({ q, act, look, hand }: { q: QuestView; act: Act; look: (at: Sq) => void; hand: Hand }) {
  const wish = onlineOf(q).wishes[0];
  if (!wish) return null;
  const card = hand.cards.find((c) =>
    wish.card
      ? c.id === wish.card
      : wish.spell !== undefined && c.kind === 'zauber' && wish.text === `zaubert: ${nameOfCard(c).slice(0, 40)}`,
  );
  const hero = q.figs.find((f) => f.id === wish.hero);
  return (
    <div class="tasten hinweis wunsch" role="status">
      <p>
        {hero ? called(hero) : ''} {wish.text}
        {card?.fields.text && <small>{card.fields.text}</small>}
      </p>
      {wish.at && (
        <button class="link" onClick={() => look(wish.at!)}>
          Ansehen
        </button>
      )}
      {(wish.act || wish.spell !== undefined) && (
        <button class="link" onClick={() => act({ type: 'wishdone', id: wish.id, back: true })}>
          Geht nicht
        </button>
      )}
      <button class="los" onClick={() => act({ type: 'wishdone', id: wish.id })}>
        Erledigt
      </button>
    </div>
  );
}
/** What is left of the turn, in words. */
export const leftOf = (q: QuestView) => {
  const now = onlineOf(q);
  if (now.pause) return 'Pause';
  if (now.free) return 'Zugregeln aus';
  const extra = now.extra ? ` (dazu ${now.extra > 0 ? now.extra : `${-now.extra} weniger`})` : '';
  const steps = now.rolled ? `${now.left} Felder` : now.walked ? 'Bewegung vorbei' : `noch nicht gewürfelt${extra}`;
  return `${steps}, ${now.acts === 1 ? 'eine Aktion' : now.acts ? `${now.acts} Aktionen` : 'keine Aktion mehr'}`;
};
/** Friends who are not at home: the door from outside, and a link for everybody. */
function Friends({ q }: { q: QuestView }) {
  const { guests } = seatsOf(q);
  const [link, setLink] = useState<{ hero: string; url: string } | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState('');
  if (!guests) return null;
  const ask = (path: string, body: object) =>
    api<{ link?: string }>(`${QUEST_API}/${path}`, body).then(
      (v) => (setProblem(''), v),
      (e) => (setProblem(sayError(e)), null),
    );
  const heroes = [...q.figs, ...q.away].filter((f) => f.side === 'held');
  return (
    <>
      <h2>Freunde von außen</h2>
      <div class="wahl">
        <button aria-pressed={!guests.until} onClick={() => ask('abend', { on: false })}>
          Zu
        </button>
        <button aria-pressed={!!guests.until} onClick={() => ask('abend', { on: true })}>
          {guests.until
            ? `Offen bis ${new Date(guests.until).toLocaleTimeString('de', { hour: '2-digit', minute: '2-digit' })}`
            : 'Für zwölf Stunden öffnen'}
        </button>
      </div>
      <p class="still">
        Jeder Link gehört zu einem Helden. Wer ihn hat, spielt diesen Helden, solange offen ist. Schick ihn deshalb nur dieser Person.
      </p>
      {problem && (
        <p class="warn" role="alert">
          {problem}
        </p>
      )}
      {heroes.map((f) => {
        const i = guests.invites.find((o) => o.hero === f.id);
        const name = (names[f.id] ?? i?.name ?? '').trim();
        const make = async () => {
          if (i && !confirm(`Der alte Link von ${i.name} gilt dann nicht mehr. Neuen Link machen?`)) return;
          const v = await ask('einladen', { hero: f.id, name });
          if (v?.link) setLink({ hero: f.id, url: v.link });
        };
        return (
          <div key={f.id} class="gast">
            <strong>{called(f)}</strong>
            {i && (
              <span>
                {i.name}, {i.here ? 'ist da' : 'gerade nicht da'}
              </span>
            )}
            <input
              aria-label={`Wer spielt ${called(f)}?`}
              placeholder="Name der Person"
              maxLength={20}
              value={names[f.id] ?? i?.name ?? ''}
              onInput={(e) => setNames({ ...names, [f.id]: e.currentTarget.value })}
            />
            <button class="link" disabled={!name} onClick={make}>
              {i ? 'Neuer Link' : 'Einladen'}
            </button>
            {i && (
              <button
                class="link"
                onClick={() => confirm(`${i.name} ausladen? Der Link gilt dann nicht mehr.`) && ask('ausladen', { id: i.id })}
              >
                Ausladen
              </button>
            )}
            {link?.hero === f.id && i && (
              <label>
                Der Link wird nur jetzt gezeigt
                <input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} />
                <button class="link" onClick={() => navigator.clipboard?.writeText(link.url)}>
                  Kopieren
                </button>
              </label>
            )}
          </div>
        );
      })}
    </>
  );
}
/** The order of this round and everything the DM may change about the turns. */
export function Turns({ q, act }: { q: QuestView; act: Act }) {
  const now = onlineOf(q);
  const { seats } = seatsOf(q);
  const [always, setAlways] = useState(false);
  const { queue } = now;
  const swap = (i: number, by: number) => {
    const next = [...queue];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    act({ type: 'order', queue: next, always });
  };
  const heroes = q.figs.filter((f) => f.side === 'held');
  const on = heroes.find((f) => f.id === q.turn);
  return (
    <div class="viel zugfolge">
      {on && (
        <>
          <h2>{wholeName(q, on.id)} ist am Zug</h2>
          <p class="still">{leftOf(q)}</p>
          <div class="wahl">
            <button class="link" onClick={() => act({ type: 'grant', what: 'aktion' })}>
              Noch eine Aktion
            </button>
            {[1, 3, -1].map((n) => (
              <button key={n} class="link" data-oft onClick={() => act({ type: 'grant', what: 'felder', n })}>
                {n > 0 ? `${n} ${n === 1 ? 'Feld' : 'Felder'} mehr` : 'Ein Feld weniger'}
              </button>
            ))}
          </div>
        </>
      )}
      <h2>Danach in dieser Runde</h2>
      {!q.turn && <p class="still">Noch ist niemand am Zug.</p>}
      <ol>
        {queue.map((id, i) => (
          <li key={id}>
            <span>{wholeName(q, id)}</span>
            <button data-oft aria-label={`${wholeName(q, id)} früher`} disabled={!i} onClick={() => swap(i, -1)}>
              ↑
            </button>
            <button data-oft aria-label={`${wholeName(q, id)} später`} disabled={i === queue.length - 1} onClick={() => swap(i, 1)}>
              ↓
            </button>
            <button class="link" onClick={() => act({ type: 'turn', to: id })}>
              Jetzt
            </button>
            <button class="link" onClick={() => act({ type: 'order', queue: queue.filter((o) => o !== id) })}>
              Auslassen
            </button>
          </li>
        ))}
      </ol>
      <div class="wahl">
        <button aria-pressed={!always} onClick={() => setAlways(false)}>
          Umstellen nur für diese Runde
        </button>
        <button aria-pressed={always} onClick={() => setAlways(true)}>
          Auch für die nächsten
        </button>
      </div>
      <h2>Noch einen Zug</h2>
      <div class="wahl">
        {heroes
          .filter((f) => acts(f) && q.turn && !queue.includes(f.id))
          .map((f) => (
            <button key={f.id} class="link" onClick={() => act({ type: 'grant', what: 'zug', id: f.id })}>
              {called(f)}
            </button>
          ))}
      </div>
      <h2>Regeln für die Züge</h2>
      <div class="wahl">
        <button aria-pressed={now.pause} onClick={() => act({ type: 'pause', on: !now.pause })}>
          Pause
        </button>
        <button aria-pressed={now.free} onClick={() => act({ type: 'free', on: !now.free })}>
          Alle dürfen ohne Reihenfolge ziehen
        </button>
      </div>
      <Friends q={q} />
      <h2>Wer spielt wen?</h2>
      {heroes.map((f) => (
        <div key={f.id} class="sitz">
          <span>
            {called(f)}: {seats[f.id] ?? 'noch frei'}
          </span>
          {seats[f.id] && (
            <button class="link" onClick={() => act({ type: 'seat', id: f.id, on: false })}>
              Frei geben
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
