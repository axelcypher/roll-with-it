import { render } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { type At, type BowlOp, type BowlView, MARKS, type Man, TEAM, at, beside, blitzWay, inside, isBot, manOf, onField, ownHalf, range, safe, up } from '../../shared/bowl.ts'; // prettier-ignore
import { ApiError, api, live, sayError, useStored } from '../common.ts';
import { ornament, tabSign } from '../paint/bowl-trim.js';
import { HEADS } from '../paint/bowl.js';
import { Camera, type Shot } from '../quest-parts.tsx';
import { Dock, NOTHING, type Pick, mayAct, mayBlock, mayFoul, mayHand, reachOf } from './dock.tsx';
import { Field, type Hints } from './field.tsx';
import { type Act, Board, Dugout, Html, type Look, Title, Tray, marksOf } from './parts.tsx';
import { Sheet } from './sheets.tsx';
import './bowl.css';

const TV = new URLSearchParams(location.search).has('tv');
const TV_SIZE = [1600, 900] as const;

function Join({ done }: { done: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  return (
    <main class="tor">
      <h1 class="slab">Blood Bowl</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          api('/api/play/join', { code }).then(done, (x) => setError(sayError(x)));
        }}
      >
        <label>
          Beitrittscode von Roll with It
          <input
            value={code}
            onInput={(e) => setCode(e.currentTarget.value)}
            autocomplete="off"
            autocapitalize="characters"
            maxLength={12}
            required
          />
        </label>
        {error && <p class="aus">{error}</p>}
        <button class="gross v">Öffnen</button>
      </form>
      <a href="/leitung">Als Spielleitung anmelden, danach diese Seite neu öffnen</a>
      <a href="/?spiel">Anderes Spiel</a>
    </main>
  );
}

/** Size and direction of the page: upright, sideways, or scaled to the big screen. */
function useFrame(turned: boolean) {
  const [[vw, vh], set] = useState([innerWidth, innerHeight]);
  useEffect(() => {
    const read = () => set([innerWidth, innerHeight]);
    addEventListener('resize', read);
    return () => removeEventListener('resize', read);
  }, []);
  const look: Look = TV ? 'tvm' : turned || (vw > vh * 1.05 && vw >= 620) ? 'quer' : 'hoch';
  const turn = look === 'quer' && vw < vh;
  let [w, h] = turn ? [vh, vw] : [vw, vh];
  let move = turn ? `translate(${vw}px, 0) rotate(90deg)` : '';
  if (TV) {
    const k = Math.min(w / TV_SIZE[0], h / TV_SIZE[1]);
    move = `translate(${(w - TV_SIZE[0] * k) / 2}px, ${(h - TV_SIZE[1] * k) / 2}px) scale(${k})`;
    [w, h] = TV_SIZE;
  }
  const side = Math.round(Math.min(400, Math.max(284, w * 0.33)));
  return { look, low: !TV && h < 700, style: `width:${w}px;height:${h}px;--seite:${side}px;transform:${move || 'none'}` };
}
const Shout = ({ view: { ask } }: { view: BowlView }) =>
  ask?.shout ? (
    <div id="ruf" key={ask.id} style={`--rf:${ask.by === 'b' ? '#b32a27' : '#13807e'}`}>
      {ask.shout}
    </div>
  ) : null;

function Screen({ view, up: online }: { view: BowlView; up: boolean }) {
  const { b, ask } = view;
  const { style } = useFrame(false);
  const marks = [...new Set(b.men.filter(onField).flatMap(marksOf))];
  const news = [...b.log].reverse().slice(0, ask ? 2 : 4);
  return (
    <main id="spiel" class="tvm" style={style}>
      <Board b={b} look="tvm" />
      <Field b={b} look="tvm" zoom={false} ask={ask} hints={{ go: [], ring: [], hit: [] }} />
      <Shout view={view} />
      <aside id="seite">
        {ask ? (
          <div>
            <Title ask={ask.roll ? { ...ask, title: `${TEAM[ask.by].short} würfeln` } : ask} />
            <Tray b={b} ask={ask} />
          </div>
        ) : (
          <div>
            <div class="titelb">
              {b.phase === 'toss' || b.phase === 'over'
                ? 'Blood Bowl'
                : `${TEAM[b.setup ?? b.on].short} ${b.setup ? 'stellen auf' : 'am Zug'}`}
            </div>
            {!online && <p class="perg">Keine Verbindung. Ich versuche es weiter.</p>}
          </div>
        )}
        <Dugout b={b} side="b" tv />
        <Dugout b={b} side="n" tv />
        {news.length > 0 && (
          <div class="bericht">
            <b>Zuletzt</b>
            {news.map((l, i) => (
              <div key={i}>{l.t}</div>
            ))}
          </div>
        )}
        {!ask && marks.length > 0 && (
          <div class="letzt">
            {marks.map((k) => (
              <i key={k} class="mk" style={{ background: MARKS[k]![1] }}>
                {MARKS[k]![0]}
              </i>
            ))}
          </div>
        )}
      </aside>
    </main>
  );
}

const TABS = [['feld', 'Feld', 'field'], ['bank', 'Bank', 'bank'], ['verlauf', 'Verlauf', 'log'], ['mehr', 'Mehr', 'more']] as const; // prettier-ignore
const UNDER: Record<string, string> = { spieler: 'bank', neu: 'mehr', stand: '' };
function Table({
  view,
  trouble,
  act,
  quiet,
  send,
}: {
  view: BowlView;
  trouble: string;
  act: Act;
  quiet: () => void;
  send: (s: Shot | null) => void;
}) {
  const { b, ask, busy } = view;
  const [light, setLight] = useStored('bb-hell', false);
  const [turned, setTurned] = useStored('bb-quer', false);
  const { look, low, style } = useFrame(turned);
  const [tab, setTab] = useState('feld');
  const [who, setWho] = useState<string | null>(null);
  const [pick, setPick] = useState<Pick>(NOTHING);
  const [zoom, setZoom] = useState(true);
  const [camera, setCamera] = useState(false);
  const set = (p: Partial<Pick>) => setPick((o) => ({ ...o, ...p }));
  const man = pick.id ? manOf(b, pick.id) : undefined;
  const reach = useMemo(() => reachOf(b, busy ? undefined : man), [b, pick.id, busy]);
  const large = look === 'hoch' ? zoom : !zoom;

  // whoever is done or was taken off is not picked any more, and a plan holds for one step
  const step = `${b.phase}|${b.on}|${b.setup}|${b.half}`;
  useEffect(() => setPick(NOTHING), [step]);
  const shown = JSON.stringify([man?.x, man?.y, man?.box, man?.done, man?.down, b.act, b.ball]);
  useEffect(() => {
    if (!pick.id || busy) return;
    const over = man!.done && man!.side === b.on && (b.phase === 'play' || b.phase === 'charge');
    set(over ? NOTHING : { plan: null, mode: '' });
  }, [shown, busy]);
  // a question is answered on the pitch or below it
  useEffect(() => {
    if (ask?.squares) setTab('feld');
  }, [ask?.id]);

  const open = (to: string, id?: string) => {
    setTab(to);
    if (id) setWho(id);
  };
  const place = (id: string, mode: 'put' | 'ball') => {
    setTab('feld');
    setPick({ id, mode, plan: null });
  };
  const tap = (o: At) => {
    if (ask) {
      if (ask.squares?.some((s) => s.x === o.x && s.y === o.y)) act({ type: 'answer', id: ask.id, value: `${o.x},${o.y}` });
      return;
    }
    if (busy) return;
    const there = at(b, o.x, o.y);
    if (man && pick.mode === 'put') {
      if (there && there !== man) return;
      act({ type: 'put', id: man.id, ...o });
      return setPick({ id: man.id, mode: '', plan: null });
    }
    if (pick.mode === 'ball') {
      act({ type: 'ball', ...o });
      return setPick(NOTHING);
    }
    if (man && b.phase === 'setup' && b.setup === man.side && !isBot(b, man.side)) {
      if (there?.side !== man.side && ownHalf(b, man.side, o)) {
        act({ type: 'lay', id: man.id, ...o });
        return setPick(NOTHING);
      }
    } else if (
      man &&
      b.phase === 'shift' &&
      mayAct(b, man) &&
      (!there || (b.shift!.how === 'lay' && there.side === man.side && there !== man))
    ) {
      if (b.shift!.how === 'step' ? beside(man, o) : ownHalf(b, man.side, o)) {
        act({ type: 'lay', id: man.id, ...o });
        return setPick(NOTHING);
      }
    } else if (man && mayAct(b, man)) {
      if (pick.mode === 'pass') return range(b, man, o) ? set({ plan: { to: o } }) : undefined;
      if (pick.mode === 'hand') return there && mayHand(b, man, there) ? set({ plan: { at: there.id } }) : undefined;
      if (there && there.side !== man.side && (mayFoul(b, man, there) || mayBlock(b, man, there) || (up(there) && blitzWay(b, man, there))))
        return set({ plan: { at: there.id } });
      if (!there && reach.has(o.x + ',' + o.y)) {
        const { plan } = pick;
        if (plan && 'to' in plan && plan.to.x === o.x && plan.to.y === o.y) return act({ type: 'move', id: man.id, ...o });
        return set({ plan: { to: o } });
      }
    }
    setPick(there && there !== man ? { ...NOTHING, id: there.id } : NOTHING);
  };

  const hints: Hints = { man: ask ? undefined : man, go: [], ring: [], hit: [] };
  if (man && !ask && !busy && !pick.mode) {
    const all: At[] = [];
    if (b.phase === 'setup' && b.setup === man.side && !isBot(b, man.side)) {
      for (let x = 0; x < 26; x++) for (let y = 0; y < 15; y++) if (ownHalf(b, man.side, { x, y }) && !at(b, x, y)) all.push({ x, y });
    } else if (b.phase === 'shift' && mayAct(b, man)) {
      const near = b.shift!.how === 'step';
      for (let x = 0; x < 26; x++)
        for (let y = 0; y < 15; y++) {
          const o = { x, y };
          if (inside(b, o) && !at(b, x, y) && (near ? beside(man, o) : ownHalf(b, man.side, o))) all.push(o);
        }
    }
    hints.go = [...all.map((o) => ({ ...o, risky: false })), ...[...reach.values()].map((w) => ({ x: w.x, y: w.y, risky: !safe(w) }))];
    if (mayAct(b, man) && b.phase !== 'shift')
      hints.hit = b.men.filter((v) => v.side !== man.side && up(v) && (mayBlock(b, man, v) || blitzWay(b, man, v)));
    const { plan } = pick;
    if (plan && 'to' in plan) hints.way = reach.get(plan.to.x + ',' + plan.to.y);
    if (plan && 'at' in plan) {
      const v = manOf(b, plan.at)!;
      hints.target = v;
      if (up(v)) hints.way = blitzWay(b, man, v);
    }
  } else if (man && !ask && (pick.mode === 'pass' || pick.mode === 'hand')) {
    const fits = (m: Man) =>
      m !== man && m.side === man.side && onField(m) && (pick.mode === 'hand' ? mayHand(b, man, m) : up(m) && !!range(b, man, m));
    hints.ring = b.men.filter(fits);
    if (pick.plan) hints.target = 'to' in pick.plan ? pick.plan.to : manOf(b, pick.plan.at);
  }
  const sheet = tab !== 'feld';
  return (
    <main id="spiel" class={look + (low ? ' knapp' : '') + (light ? ' hell' : '') + (ask ? ' frage' : '')} style={style}>
      <h1 class="nur">Blood Bowl am Tisch</h1>
      <Board b={b} look={look} open={() => setTab(tab === 'stand' ? 'feld' : 'stand')} />
      <Field b={b} look={look} zoom={large} ask={ask} hints={hints} tap={tap} />
      <Shout view={view} />
      {!sheet && (
        <div id="ecke">
          {view.undo && (
            <button class="rund" aria-label="Rückgängig" onClick={() => act({ type: 'undo' })}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M9 4L4 9l5 5M4 9h10a5.500 5.500 0 0 1 0 11H9" />
              </svg>
            </button>
          )}
          <button class="rund" aria-label="Feld größer oder kleiner" onClick={() => setZoom(!zoom)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round">
              <circle cx="10" cy="10" r="7" />
              <path d={'M15.500 15.500L22 22M7 10h6' + (large ? '' : 'M10 7v6')} />
            </svg>
          </button>
        </div>
      )}
      {trouble && (
        <p id="meldung" class="perg" role="alert">
          <span>{trouble}</span>
          <button aria-label="Schließen" onClick={quiet}>
            ×
          </button>
        </p>
      )}
      <Dock {...{ view, look, pick, reach, set, act, open }} sheet={(id) => open('spieler', id)} photo={() => setCamera(true)} />
      <nav id="tabs">
        {TABS.map(([k, name, sign]) => (
          <button key={k} aria-current={k === tab || k === UNDER[tab] ? 'page' : undefined} onClick={() => setTab(k)}>
            <Html html={tabSign(sign)} />
            {name}
          </button>
        ))}
      </nav>
      {sheet && (
        <section id="blatt" key={tab + who}>
          <Sheet {...{ view, tab, who, act, open, place, light, setLight, turned, setTurned }} />
        </section>
      )}
      {camera && (
        <Camera
          close={() => setCamera(false)}
          take={(shot) => {
            setCamera(false);
            send(shot);
          }}
        />
      )}
    </main>
  );
}

function App() {
  const [inside, setInside] = useState<boolean | null>(null);
  const [view, setView] = useState<BowlView | null>(null);
  const [online, setOnline] = useState(true);
  const [problem, setProblem] = useState('');
  const [hidden, setHidden] = useState(''); // a trouble of the server that was read
  const sending = useRef(false);
  const check = () => {
    api<{ in: boolean }>('/api/bloodbowl/status').then(
      (v) => setInside(v.in),
      () => setTimeout(check, 2500),
    );
  };
  useEffect(check, []);
  useEffect(() => {
    if (!inside) return;
    return live<BowlView>('/api/bloodbowl/live', { data: setView, up: setOnline, bye: () => setInside(false) });
  }, [inside]);
  useEffect(() => setHidden(''), [view?.trouble]);
  if (inside === false) return <Join done={check} />;
  if (!inside || !view) return <p class="tor">Einen Moment …</p>;
  if (TV) return <Screen view={view} up={online} />;

  const post = async (path: string, body: object, more?: RequestInit) => {
    if (sending.current) return;
    sending.current = true;
    setProblem('');
    try {
      await api(path, body, more);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setInside(false);
      else setProblem(sayError(e));
    } finally {
      sending.current = false;
    }
  };
  const trouble = !online ? 'Keine Verbindung. Ich versuche es weiter.' : problem || (view.trouble !== hidden ? view.trouble : '');
  return (
    <Table
      view={view}
      trouble={trouble}
      act={(op: BowlOp) => void post('/api/bloodbowl/op', { ...op, n: view.n })}
      quiet={() => {
        setProblem('');
        setHidden(view.trouble);
      }}
      send={(shot) => {
        if (shot) void post('/api/bloodbowl/photo', shot, { signal: AbortSignal.timeout(60_000) });
        else setProblem('Das Bild ließ sich nicht lesen. Mach noch eins.');
      }}
    />
  );
}

ornament();
const heads = Object.entries(HEADS).map(([k, v]) => `<symbol id="k-${k}" viewBox="0 -4 100 100">${v}</symbol>`);
render(
  <>
    <svg class="nur" width="0" height="0" aria-hidden="true">
      <defs dangerouslySetInnerHTML={{ __html: heads.join('') }} />
    </svg>
    <App />
  </>,
  document.getElementById('app')!,
);
