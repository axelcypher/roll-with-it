import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { askedTopic } from '../settings.tsx';
import { KINDS, type KindId, TOMB, type Side } from '../../shared/kill/data.ts';
import {
  type Deed,
  type Fig,
  type Game,
  type KillView,
  type Op,
  alive,
  fig,
  goalOf,
  grade,
  inches,
  isMove,
  jumpOf,
  kindOf,
  lame,
  mayAct,
  options,
  reachOf,
} from '../../shared/kill/game.ts';
import { BH, BW, DOORS, type Point, hyp } from '../../shared/kill/geo.ts';
import { type Board, type Look, NOTHING, targets } from './board.ts';
import { Rolling, rollingBar } from './dice.tsx';
import { BoardView, Face, Life, Threat, waiting, whose } from './parts.tsx';
import { Strategy, Tomb, tombBar } from './tomb.tsx';

type Tab = 'dw' | 'nec' | 'auftrag' | 'mehr';
const ORDER = { O: 'Offensiv', D: 'Defensiv' };
export type Act = (op: Op) => void;

function Row({ f, s, act, pick }: { f: Fig; s: Game; act: Act; pick: () => void }) {
  const kampf = s.phase === 'kampf';
  const what = f.out ? 'ausgeschaltet' : ORDER[f.order];
  return (
    <div class={'reihe' + (f.out ? ' aus' : '') + (kampf && !f.ready ? ' fertig' : '')}>
      <button class="wer" onClick={pick}>
        <Face {...f} />
        <span>
          <span class="name">{f.name}</span>
          <span class="unter">
            {what}
            {!f.out &&
              kampf &&
              (f.guard ? ', hält Wache' : f.ready ? ', bereit' : s.threat || f.side === 'dw' ? ', war dran' : ', schläft')}
            {!f.out && lame(f) ? ', verletzt' : ''}
          </span>
          <Life f={f} />
        </span>
      </button>
      {s.phase === 'aufbau' ? (
        f.side === 'nec' && (
          <button class="link" onClick={() => act({ do: 'drop', id: f.id })}>
            Entfernen
          </button>
        )
      ) : (
        <span class="wund">
          <button aria-label={`${f.name}: eine Wunde weniger`} disabled={!f.w} onClick={() => act({ do: 'wound', id: f.id, by: -1 })}>
            −
          </button>
          <span>
            <b>{f.w}</b>/{kindOf(f).w}
          </span>
          <button
            aria-label={`${f.name}: eine Wunde mehr`}
            disabled={f.w >= kindOf(f).w}
            onClick={() => act({ do: 'wound', id: f.id, by: 1 })}
          >
            +
          </button>
        </span>
      )}
    </div>
  );
}

function status(s: Game) {
  if (s.phase === 'aufbau')
    return 'Stell alles so auf den Tisch, wie es hier steht. Zum Verschieben erst die Figur antippen, dann die Stelle.';
  if (s.phase === 'verloren') return 'Dein Trupp ist ausgeschaltet.';
  if (s.phase === 'sieg') return 'Der Transponder ist draußen. Auftrag erfüllt.';
  if (s.phase === 'ende') return 'Alle waren dran. Der Wendepunkt ist vorbei.';
  if (s.turn === 'nec') return 'Die Gruft ist dran. Die App wählt, wer zieht.';
  if (s.counter) return 'Du darfst kontern: Wähle jemanden, der schon dran war.';
  return 'Wen aktivierst du? Tippe jemanden an.';
}

function Acting({ s, look, note, choose, act }: { s: Game; look: Look; note: string; choose: (k: Deed) => void; act: Act }) {
  const a = s.act!;
  const f = fig(s, a.id);
  const T = targets(s, look.mode);
  const free = !a.did.length && !a.counter;
  const g = look.ghost;
  const every = options(s, f);
  const all = every.filter((x) => !x.why);
  const no = every.filter((x) => x.why);
  let hint = s.note;
  if (note) hint = note;
  else if (look.mode === 'shoot') hint = 'Auf wen? Tippe das Ziel an.';
  else if (look.mode === 'fight') hint = 'Gegen wen?';
  else if (g) {
    if (!g.legs.length) hint = 'Über das Teleportfeld. Wer dort steht, tauscht den Platz.';
    else {
      const door = Math.round(g.len - g.legs.reduce((n, l) => n + l, 0));
      hint = g.legs.length > 1 ? `Strecken ${g.legs.join(' + ')} Zoll, jede aufgerundet` : `Gerade Strecke, ${inches(g.legs[0]!)}`;
      hint += door > 0 ? `, Tür ${door} Zoll.` : '.';
    }
  } else if (look.mode) hint = `Tippe ins helle Feld, wohin es gehen soll${look.jump ? ', oder auf das andere Teleportfeld' : ''}.`;
  return (
    <>
      <div class="kopf">
        <Face {...f} />
        <div>
          <h2>{f.name}</h2>
          <span class="unter">
            {a.counter
              ? 'kontert, höchstens 2 Zoll'
              : `${free ? '' : ORDER[f.order] + ', '}${f.w} von ${kindOf(f).w} Wunden, Schutz ${kindOf(f).save}+`}
          </span>
        </div>
        <span class="ap" role="img" aria-label={`${a.ap} von ${a.max} Aktionspunkten`}>
          {Array.from({ length: a.max }, (_, i) => (
            <i key={i} class={i < a.ap ? 'an' : ''} />
          ))}
          <b>AP</b>
        </span>
      </div>
      {free && look.mode !== 'shoot' && (
        <div class="wahl">
          {(['O', 'D'] as const).map((o) => (
            <button key={o} aria-pressed={f.order === o} onClick={() => f.order !== o && act({ do: 'order', order: o })}>
              {ORDER[o]}befehl
            </button>
          ))}
        </div>
      )}
      {hint && <p class="wink">{hint}</p>}
      {T.length > 0
        ? T.map(({ e, d, dark, cover }) => (
            <button key={e.id} class="list" onClick={() => act({ do: 'deed', k: look.mode!, at: e.id })}>
              <b>
                {e.name}
                {look.mode === 'shoot' && <span>{inches(d)}</span>}
              </b>
              <small>
                {e.w} Wunden{look.mode === 'shoot' && (dark ? ', Sicht verdeckt' : cover ? ', in Deckung' : ', frei zu sehen')}
              </small>
            </button>
          ))
        : null}
      {!T.length && (
        <div class="aktionen">
          {all.map((x) => (
            <button key={x.k} aria-pressed={look.mode === x.k} onClick={() => choose(x.k)}>
              <b>{x.n}</b>
              <em>{x.c} AP</em>
              {x.text && <small>{x.text}</small>}
            </button>
          ))}
        </div>
      )}
      {!T.length && !!no.length && <p class="wz">Geht gerade nicht: {no.map((x) => `${x.n} (${x.why})`).join(', ')}.</p>}
    </>
  );
}

export function Play({ view, s, trouble, act, fresh }: { view: KillView; s: Game; trouble: string; act: Act; fresh: () => void }) {
  const [look, setLook] = useState<Look>(NOTHING);
  const [tab, setTab] = useState<Tab>(askedTopic === null ? 'dw' : 'mehr');
  const [note, setNote] = useState('');
  const [fix, setFix] = useState(false);
  const board = useRef<Board | null>(null);
  const panel = useRef<HTMLElement>(null);
  const change = (l: Partial<Look>) => setLook((o) => ({ ...o, ...l }));
  const quiet = !s.act && !s.dice && !s.npo;
  const byHand = quiet && (s.phase === 'aufbau' || fix);

  // a new step: what was planned on the old one is over, and the board shows who is busy now
  const scene = [s.act?.id, s.npo?.id, s.dice?.a, s.dice?.b].join();
  const shown = useRef('');
  useEffect(() => {
    setNote('');
    setLook((o) => {
      let zoom = o.zoom;
      if (shown.current !== scene) {
        const at = (id: string) => fig(s, id);
        const e = s.npo?.end?.e;
        zoom = null;
        if (s.dice) zoom = board.current!.focus(at(s.dice.a), at(s.dice.b));
        else if (s.npo) zoom = board.current!.focus(at(s.npo.id), e ? at(e) : undefined);
      }
      return { ...NOTHING, zoom };
    });
    shown.current = scene;
    if (!quiet) setFix(false);
  }, [view.rev]);
  // a new part of the turn starts at the top
  const page = [scene, s.phase, s.dice?.st, look.mode, tab].join();
  useEffect(() => panel.current?.scrollTo(0, 0), [page]);

  const choose = (k: Deed) => {
    const f = fig(s, s.act!.id);
    if (look.mode === k) return change({ ...NOTHING, zoom: look.zoom });
    if (isMove(k)) {
      const reach = reachOf(s, f, k);
      return change({ ...NOTHING, mode: k, reach, jump: jumpOf(s, f, k), zoom: board.current!.focus(f) });
    }
    if (k === 'shoot' || k === 'fight') return change({ ...NOTHING, mode: k, zoom: k === 'fight' ? board.current!.focus(f) : null });
    act({ do: 'deed', k });
  };
  const pick = (f: Fig) => {
    setNote('');
    if (byHand && !f.out) return change({ held: look.held === f.id ? null : f.id });
    if (mayAct(s, f)) return act({ do: 'begin', id: f.id });
    if (f.out) return;
    if (quiet) setTab(f.side);
    change({ zoom: { k: 1.9, x: f.x, y: f.y } });
    if (s.phase === 'kampf' && f.side === 'dw' && s.turn === 'dw' && !f.ready && !s.counter)
      setNote(`${f.name} war in diesem Wendepunkt schon dran.`);
  };
  const tap = ([x, y]: Point, b: Board) => {
    if (s.dice || s.npo) return;
    if (look.reach && isMove(look.mode)) {
      const to = goalOf(s, fig(s, s.act!.id), look.mode, look.reach, x, y);
      setNote(typeof to === 'string' ? to : '');
      return change({ ghost: typeof to === 'string' ? null : to });
    }
    const [d, f] = alive(s)
      .map((g) => [hyp(g.x - x, g.y - y), g] as const)
      .sort((p, q) => p[0] - q[0])[0] ?? [99, null];
    const hit = f && d <= Math.max(f.r, 24 / b.scale) ? f : null;
    if (byHand) {
      if (look.held && hit?.id !== look.held) return act({ do: 'place', id: look.held, x, y });
      if (hit) return pick(hit);
      const o = fix && DOORS.find((q) => hyp(q.x - x, q.y - y) < Math.max(1, 22 / b.scale));
      return o ? act({ do: 'hatch', id: o.id }) : undefined;
    }
    if (!hit) return;
    if (targets(s, look.mode).some((t) => t.e.id === hit.id)) return act({ do: 'deed', k: look.mode!, at: hit.id });
    if (!s.act?.did.length) pick(hit);
  };
  const lens = () => {
    const f = s.act ? fig(s, s.act.id) : s.npo ? fig(s, s.npo.id) : null;
    change({ zoom: look.zoom ? null : { k: 1.9, x: f?.x ?? BW / 2, y: f?.y ?? BH / 2 } });
  };

  const list = (side: Side) => {
    const L = [...alive(s, side), ...s.figs.filter((f) => f.side === side && f.out)];
    return (
      <>
        <p class="wink">
          {note ||
            (look.held
              ? `Tippe aufs Brett, wo ${fig(s, look.held).name} steht.`
              : fix
                ? 'Figur antippen, dann die Stelle. Portale und Bruchstellen gehen durch Antippen auf und zu.'
                : s.note || status(s))}
        </p>
        {L.map((f) => (
          <Row key={f.id} f={f} s={s} act={act} pick={() => pick(f)} />
        ))}
        {side === 'nec' && quiet && (
          <>
            <h3>{s.phase === 'aufbau' ? 'Andere Figuren da?' : 'Einen Necron dazustellen'}</h3>
            <p class="knoepfe">
              {TOMB.map((k: KindId) => (
                <button key={k} class="link" onClick={() => act({ do: 'add', kind: k })}>
                  {KINDS[k].n}
                </button>
              ))}
            </p>
          </>
        )}
      </>
    );
  };
  const rest = Math.max(0, s.marks.filter((m) => !m.gone).length - 1);
  const tabs = (
    <>
      <nav role="tablist">
        {(
          [
            ['dw', 'Trupp'],
            ['nec', 'Gruft'],
            ['auftrag', 'Auftrag'],
            ['mehr', 'Mehr'],
          ] as const
        ).map(([k, n]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => (setTab(k), setNote(''))}>
            {n}
          </button>
        ))}
      </nav>
      {(tab === 'dw' || tab === 'nec') && list(tab)}
      {tab === 'auftrag' && (
        <>
          <h3>Den Transponder bergen</h3>
          <p>
            {s.found
              ? 'Der Transponder ist gefunden. Bring ihn mit einer Bewegung bis an die untere Brettkante.'
              : `An einem der Marker liegt er. Marker bergen, W3 würfeln: Ab ${rest + 1} hast du ihn.`}
          </p>
          <h3>Bedrohung {s.threat} von 15</h3>
          <p>
            Lärm weckt die Gruft: Schießen, Kämpfen, Durchbrüche und manche Portale. In jedem neuen Wendepunkt kommen so viele Necrons dazu,
            wie die Stufe hoch ist, jetzt {grade(s)}. Ab Stufe 3 kommen Ereignisse dazu. Ein Rundenlimit hat dieser Auftrag nicht.
          </p>
          {s.phase !== 'aufbau' && (
            <p class="knoepfe">
              <button class="link" disabled={!quiet || !s.threat} onClick={() => act({ do: 'threat', by: -1 })}>
                Bedrohung senken
              </button>
              <button class="link" disabled={!quiet || s.threat >= 15} onClick={() => act({ do: 'threat', by: 1 })}>
                Bedrohung erhöhen
              </button>
            </p>
          )}
        </>
      )}
      {tab === 'mehr' && (
        <>
          {s.phase !== 'aufbau' && (
            <button
              class="gross"
              onClick={() => {
                setFix(!fix);
                change({ held: null, zoom: null });
                setTab('dw');
              }}
            >
              {fix ? 'Berichtigen beenden' : 'Brett berichtigen: Figuren und Türen'}
            </button>
          )}
          <a class="gross" href="/killteam?tv">
            Ansicht für den Fernseher
          </a>
          <button class="gross" onClick={fresh}>
            Neue oder frühere Partie
          </button>
          <a class="gross" href="/killteam/leitung">
            Spielleitung: Codes und Anmeldung
          </a>
          <a class="gross" href="/?spiel">
            Anderes Spiel
          </a>
          <h3>Verlauf</h3>
          <ul class="log">
            {s.log.map((l, i) => (
              <li key={s.log.length - i}>{l}</li>
            ))}
          </ul>
        </>
      )}
    </>
  );

  const bar = () => {
    if (s.dice) return rollingBar(s, act);
    if (s.npo) return tombBar(s, act);
    if (look.held || fix)
      return (
        <button onClick={() => (look.held ? change({ held: null }) : setFix(false))}>
          {look.held ? 'Doch nicht' : 'Berichtigen beenden'}
        </button>
      );
    if (s.phase === 'aufbau')
      return (
        <button class="haupt" onClick={() => act({ do: 'start' })}>
          Alles steht
        </button>
      );
    if (s.phase === 'strategie')
      return (
        <button class="haupt" onClick={() => act({ do: 'fight' })}>
          Gefecht beginnen
        </button>
      );
    if (s.phase === 'ende')
      return (
        <button class="haupt" onClick={() => act({ do: 'next' })}>
          Nächster Wendepunkt
        </button>
      );
    if (s.phase !== 'kampf')
      return (
        <button class="haupt" onClick={fresh}>
          Neue Partie
        </button>
      );
    const g = look.ghost;
    if (g)
      return (
        <>
          <button onClick={() => change({ ghost: null })}>Abbrechen</button>
          <button class="haupt" onClick={() => act({ do: 'move', k: look.mode, x: g.x, y: g.y })}>
            {g.legs.length ? `Bewegen, ${inches(g.len)}` : 'Teleportieren'}
          </button>
        </>
      );
    if (s.act?.did.length)
      return (
        <button class="haupt" onClick={() => act({ do: 'end' })}>
          {s.act.ap ? 'Fertig, Rest verfällt' : 'Aktivierung beenden'}
        </button>
      );
    if (s.act)
      return (
        <>
          <button onClick={() => act({ do: 'cancel' })}>Anderer</button>
          <button onClick={() => act({ do: 'end' })}>Nichts tun</button>
        </>
      );
    if (s.turn === 'nec')
      return (
        <button class="haupt" onClick={() => act({ do: 'tomb' })}>
          Gruft ziehen lassen
        </button>
      );
    return s.counter ? <button onClick={() => act({ do: 'skip' })}>Nicht kontern</button> : null;
  };
  const foot = bar();
  const main = useMemo(
    () => <BoardView s={s} look={look} zoom={(zoom) => change({ zoom })} tap={tap} made={(b) => (board.current = b)} />,
    [s, look, fix],
  );
  return (
    <main class={'spiel' + (quiet ? '' : ' eng')}>
      <header>
        <div class="sturz">
          <h1>Gruftwelt</h1>
          <p>Wendepunkt {s.tp}</p>
        </div>
        <button aria-label="Letzten Schritt zurücknehmen" disabled={!view.back} onClick={() => act({ do: 'undo' })}>
          <svg viewBox="0 0 24 24">
            <path d="M9 6L4 11l5 5M4 11h10a6 6 0 010 12" />
          </svg>
        </button>
      </header>
      <section class={'feld' + (look.zoom ? ' nah' : '')}>
        {main}
        <button class="lupe" aria-label={look.zoom ? 'Ganzes Brett' : 'Näher heran'} onClick={lens}>
          <svg viewBox="0 0 24 24">
            <circle cx="10" cy="10" r="6" />
            <path d="M15 15l6 6M7 10h6" />
            <path class="plus" d="M10 7v6" />
          </svg>
        </button>
      </section>
      <div class="pegel">
        <span class={'zug ' + (s.phase === 'kampf' ? s.turn : '')}>{whose(s)}</span>
        <span>
          Bereit <b class="dw">{waiting(s, 'dw')}</b> : <b class="nec">{waiting(s, 'nec')}</b>, {s.cp} BP
        </span>
        <span>Bedrohung {s.threat}</span>
        <Threat s={s} />
        <span>Stufe {grade(s)}</span>
      </div>
      <section class="tafel" ref={panel} aria-live="polite">
        {trouble && <p class="warn">{trouble}</p>}
        {s.dice ? (
          <Rolling s={s} act={act} />
        ) : s.npo ? (
          <Tomb s={s} act={act} />
        ) : s.phase === 'strategie' && !fix ? (
          <Strategy s={s} act={act} fix={() => (setFix(true), setTab('nec'))} />
        ) : s.act ? (
          <Acting s={s} look={look} note={note} choose={choose} act={act} />
        ) : (
          tabs
        )}
      </section>
      {foot && <footer class="leiste">{foot}</footer>}
    </main>
  );
}
