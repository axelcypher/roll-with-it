/** The chat room to practise in: models play the heroes, the game master talks to them beside the usual page. */
import { render } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { MAX_SAY, type Pace, type RoomView, type Said } from '../shared/views.ts';
import { api, inGame, live, sayError, uid, useStored } from './common.ts';
import { D20Icon, DownIcon, Logo, MicIcon, SendIcon, StopIcon, ThemeIcon } from './icons.tsx';
import './lead.css';
import { useMic } from './mic.ts';
import { PORTRAITS } from './paint/portraits.js';
import './room.css';
import { Stage } from './stage.tsx';

const PACES: [Pace, string][] = [
  ['calm', 'Ruhig'],
  ['normal', 'Normal'],
  ['wild', 'Wild'],
];
const PAUSED: Record<Exclude<RoomView['paused'], ''>, string> = {
  hand: 'Pause. Niemand redet und nichts wird verbraucht. Was du jetzt fragst, beantworten sie danach.',
  silence: 'Von dir kam acht Minuten nichts, deshalb warten alle. Schreib etwas, dann geht es weiter.',
  limit:
    'Die Bremse hat gegriffen, damit dein Abo nicht leer wird. In einer Stunde sind wieder Antworten frei, spätestens morgen Mittag. Schreib dann einfach weiter.',
  trouble: 'Die KI-Spieler antworten gerade nicht.',
};
/** Whoever was interrupted: only what was said to the end, if there is a whole sentence. */
const whole = (m: Said) => (m.cut && m.text.match(/^.*[.!?…](?=\s)/)?.[0]) || m.text.replace(/ –$/, '');
type Try = (fn: () => Promise<unknown>) => Promise<boolean>;

function Choice<T extends string>(p: { label: string; value: T; options: [T, string][]; pick: (v: T) => void }) {
  return (
    <div class="seg" role="group" aria-label={p.label}>
      {p.options.map(([v, t]) => (
        <button key={v} class={v === p.value ? 'op on' : 'op'} aria-pressed={v === p.value} onClick={() => p.pick(v)}>
          {t}
        </button>
      ))}
    </div>
  );
}

/** Appears word by word while it is being said. */
function Speech({ m }: { m: Said }) {
  const start = useRef(0);
  const [, again] = useState(0);
  const on = m.live;
  if (on && !start.current) start.current = performance.now() - on.gone;
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => again((n) => n + 1), 90);
    return () => clearInterval(timer);
  }, [!!on]);
  if (!on) return <>{m.text.replace(/ –$/, '\u00a0–')}</>;
  const words = m.text.split(' ');
  const part = Math.min(1, (performance.now() - start.current) / on.ms);
  return (
    <>
      {words.slice(0, Math.max(1, Math.ceil(words.length * part))).join(' ')}
      <i class="stift" aria-hidden="true" />
    </>
  );
}

function Talk({ view, take }: { view: RoomView; take?: (m: Said) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const size = useRef('');
  const [below, setBelow] = useState(false);
  const down = () => box.current?.scrollTo({ top: box.current.scrollHeight });
  useLayoutEffect(() => {
    const e = box.current!;
    // also while somebody is still talking and the text grows
    const watch = new ResizeObserver(() => (stick.current ? down() : setBelow(true)));
    watch.observe(e.firstElementChild!);
    watch.observe(e);
    return () => watch.disconnect();
  }, []);
  const own = view.messages.findLast((m) => !m.who && m.kind === 'say')?.id;
  // whoever says something wants to see what comes of it
  useLayoutEffect(() => {
    stick.current = true;
    setBelow(false);
    down();
  }, [own]);
  const { faces } = view;
  // the last words of everybody can be taken over at a glance, older ones when pointed at
  const latest = new Set(view.players.map((p) => view.messages.findLast((m) => m.who === p.name && m.kind === 'say')?.id));
  return (
    <div class="verlauf">
      <div
        class="rolle"
        ref={box}
        tabIndex={0}
        role="log"
        aria-label="Gespräch am Tisch"
        onScroll={(e) => {
          const t = e.currentTarget;
          // the window became smaller: nobody scrolled
          const now = `${t.clientWidth}x${t.clientHeight}`;
          const same = size.current === now;
          size.current = now;
          if (!same && stick.current) return down();
          stick.current = t.scrollHeight - t.scrollTop - t.clientHeight < 60;
          if (stick.current) setBelow(false);
        }}
      >
        <div class="zeilen">
          {view.messages.map((m, i) => {
            const before = view.messages[i - 1];
            const same = before?.who === m.who && before.kind !== 'info';
            if (m.kind === 'info')
              return (
                <p key={m.id} class="nebenbei">
                  {m.text}
                </p>
              );
            if (!m.who)
              return (
                <div key={m.id} class="du">
                  {!same && <b>Du</b>}
                  <p>{m.text}</p>
                </div>
              );
            return (
              <div key={m.id} class={same ? 'sp gleich' : 'sp'}>
                {!same && faces[m.who] && <img src={PORTRAITS[faces[m.who]!]} alt="" />}
                <div>
                  {!same && <b>{m.who}</b>}
                  {m.kind === 'roll' ? (
                    <p class="wurf">
                      <D20Icon />
                      <span>{m.text}</span>
                    </p>
                  ) : (
                    <p>
                      <Speech m={m} />
                    </p>
                  )}
                </div>
                {take && m.kind === 'say' && !m.live && (
                  <button
                    class={latest.has(m.id) ? 'mini nimm letzte' : 'mini nimm'}
                    title={`Als Vorhaben von ${m.who} auf die Leitungsseite geben`}
                    onClick={() => take(m)}
                  >
                    Übernehmen
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {below && (
        <button
          class="mini unten"
          onClick={() => {
            stick.current = true;
            setBelow(false);
            down();
          }}
        >
          <DownIcon />
          Neues unten
        </button>
      )}
    </div>
  );
}

function Players({ view }: { view: RoomView }) {
  const { used } = view;
  return (
    <aside class="runde" aria-label="Spieler">
      {view.players.map((p) => (
        <div key={p.name} class={`platz ${p.doing}${p.hp ? '' : ' liegt'}`}>
          <div class="kopf">
            <img src={PORTRAITS[p.portrait]} alt="" />
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <circle cx="50" cy="50" r="46.500" />
              <circle
                class="hp"
                cx="50"
                cy="50"
                r="46.500"
                pathLength={100}
                stroke-dasharray={`${((p.hp / p.max) * 100).toFixed(1)} 100`}
              />
            </svg>
          </div>
          <div>
            <h2>{p.name}</h2>
            <p>
              {p.model}, {p.character}
            </p>
            <p class="tut">
              {p.ask
                ? `Wurf offen: ${p.ask}`
                : p.doing === 'talks'
                  ? 'redet'
                  : p.doing === 'thinks'
                    ? 'holt Luft'
                    : `${p.hp} von ${p.max} TP`}
            </p>
          </div>
        </div>
      ))}
      <p class="zaehler">
        Heute verbraucht: {used.claude} von {used.claudeMax} Antworten bei Claude, {used.codex} von {used.codexMax} bei Codex.
      </p>
    </aside>
  );
}

function Computer({ view, attempt }: { view: RoomView; attempt: Try }) {
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const windows = /win/i.test(navigator.platform);
  const names = { claude: 'Claude Code', codex: 'Codex' };
  if (view.can.length === 2) return <p class="bereit">Claude Code und Codex sind bereit.</p>;
  if (view.can.length)
    return (
      <p class="bereit">
        Nur {names[view.can[0]!]} ist bereit. Die Übung geht trotzdem, die anderen Plätze übernimmt dann auch {names[view.can[0]!]}.
      </p>
    );
  if (view.helpElsewhere !== null)
    return (
      <div class="anschluss">
        <p>
          {view.helpElsewhere
            ? `Deine Helfer sind gerade im Spiel „${view.helpElsewhere}“.`
            : 'Die Helfer sind gerade in einem anderen Spiel.'}
        </p>
        {view.helpElsewhere && (
          <button class="mini" onClick={() => attempt(() => api('/api/lead/help-here', {}))}>
            Hierher holen
          </button>
        )}
      </div>
    );
  const command = `${windows ? 'curl.exe' : 'curl'} -fsSO ${location.origin}/helfer.mjs\nnode helfer.mjs --stopp\nnode helfer.mjs --start ${location.origin} ${code}`;
  return (
    <div class="anschluss">
      <p>
        Noch ist kein Rechner da, der die Spieler spielt. Es braucht einen, auf dem Claude Code oder Codex mit deinem Abo angemeldet ist,
        zum Beispiel diesen hier. War er schon verbunden, starte den Helfer dort neu.
      </p>
      {code ? (
        <>
          <p>Im Terminal, gilt 10 Minuten und nur einmal:</p>
          <pre>{command}</pre>
          {'clipboard' in navigator && (
            <button class="mini" onClick={() => navigator.clipboard.writeText(command).then(() => setCopied(true))}>
              {copied ? 'Kopiert' : 'Kopieren'}
            </button>
          )}
        </>
      ) : (
        <button class="mini" onClick={() => attempt(async () => setCode((await api<{ code: string }>('/api/lead/pairing', {})).code))}>
          Rechner verbinden
        </button>
      )}
    </div>
  );
}

function Start({ view, attempt, look, back }: { view: RoomView; attempt: Try; look: () => void; back: boolean }) {
  const [own, setOwn] = useState(true);
  const [pace, setPace] = useState<Pace>(view.pace);
  const [busy, setBusy] = useState(false);
  const { titles } = view;
  return (
    <div class="los">
      <h1>Üben mit KI-Spielern</h1>
      {back && <p class="zurueck">Die Übung ist zu Ende. Dein richtiger Abend ist wieder da, so wie vorher.</p>}
      <p class="worum">
        Du leitest wie am echten Abend, nur sitzen Modelle aus deinen Abos am Tisch. Sie sehen dasselbe wie sonst die Handys. Dein Abend
        wird beiseitegelegt und kommt nach der Übung unverändert zurück.
      </p>
      {titles.own !== titles.demo && (
        <div class="wahl">
          <h2>Abenteuer</h2>
          <Choice
            label="Abenteuer"
            value={own ? 'own' : 'demo'}
            options={[
              ['own', titles.own],
              ['demo', titles.demo],
            ]}
            pick={(v) => setOwn(v === 'own')}
          />
        </div>
      )}
      <div class="wahl">
        <h2>Wie es am Tisch zugeht</h2>
        <Choice label="Wie es am Tisch zugeht" value={pace} options={PACES} pick={setPace} />
      </div>
      <div class="wahl">
        <h2>Wer die Spieler spielt</h2>
        <Computer view={view} attempt={attempt} />
      </div>
      <div class="fuss">
        <button
          class="solid"
          disabled={busy || !view.can.length}
          onClick={async () => {
            setBusy(true);
            await attempt(() => api('/api/room/start', { own, pace }));
            setBusy(false);
          }}
        >
          Übung beginnen
        </button>
        {view.messages.length > 1 && (
          <button class="link" onClick={look}>
            Letzte Übung nachlesen
          </button>
        )}
      </div>
    </div>
  );
}

function Composer({ view, attempt }: { view: RoomView; attempt: Try }) {
  const [text, setText] = useState('');
  const [sent, setSent] = useState('');
  const [asked, setAsked] = useState('');
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const mic = useMic((t) => {
    setText((old) => (old.trim() ? old.trim() + ' ' + t : t));
    field.current?.focus({ preventScroll: true });
  });
  useLayoutEffect(() => {
    const e = field.current!;
    e.style.height = 'auto';
    e.style.height = Math.min(180, e.scrollHeight) + 'px';
  }, [text]);
  const say = async () => {
    if (!text.trim() || busy) return field.current?.focus();
    setBusy(true);
    if (await attempt(() => api('/api/room/say', { text }))) setText('');
    setBusy(false);
    field.current?.focus();
  };
  const { reading } = view;
  const fresh = reading && reading.id !== sent ? reading : null;
  return (
    <div class="eingabe">
      {fresh && (
        <div class="vorlage">
          <p>{fresh.text}</p>
          {fresh.ask && asked !== fresh.id && (
            <button
              class="mini"
              title={fresh.ask}
              onClick={async () => {
                if (await attempt(() => api('/api/room/say', { text: fresh.ask }))) setAsked(fresh.id);
              }}
            >
              Erst nachfragen
            </button>
          )}
          <button
            class="mini"
            onClick={async () => {
              if (await attempt(() => api('/api/room/say', { text: fresh.text }))) setSent(fresh.id);
            }}
          >
            {fresh.ask ? 'Ansagen' : 'Vorlesen'}
          </button>
        </div>
      )}
      {(mic.error || mic.state !== 'off') && (
        <p class={'hoer' + (mic.state === 'on' ? ' an' : '')} role="status">
          {mic.state === 'on' ? (
            <>
              <i /> Das Mikrofon hört zu, {mic.seconds} s. Tipp auf das Quadrat, wenn alles gesagt ist.
            </>
          ) : mic.state === 'busy' ? (
            'Einen Moment, ich schreibe mit.'
          ) : (
            mic.error
          )}
        </p>
      )}
      {text.length >= MAX_SAY && <p class="hoer">Mehr als {MAX_SAY} Zeichen gehen nicht auf einmal. Schick das schon einmal ab.</p>}
      <form
        class={'inp' + (mic.state === 'on' ? ' hoert' : '')}
        onSubmit={(e) => {
          e.preventDefault();
          say();
        }}
      >
        <textarea
          ref={field}
          rows={1}
          aria-label="Was sagst du als Spielleitung?"
          placeholder="Sag etwas zur Runde"
          maxLength={MAX_SAY}
          value={text}
          onInput={(e) => setText(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
            e.preventDefault();
            say();
          }}
        />
        {view.ears === 'ready' && (
          <button
            type="button"
            class={'mik' + (mic.state === 'on' ? ' an' : '')}
            aria-label={mic.state === 'on' ? 'Aufnahme beenden' : 'Mit dem Mikrofon sprechen'}
            aria-pressed={mic.state === 'on'}
            disabled={mic.state === 'busy'}
            onClick={mic.toggle}
          >
            {mic.state === 'on' ? <StopIcon /> : <MicIcon />}
          </button>
        )}
        <button class="pri" aria-label="Sagen">
          <SendIcon />
        </button>
      </form>
    </div>
  );
}

function Room({ out }: { out: () => void }) {
  const [view, setView] = useState<RoomView | null>(null);
  const [up, setUp] = useState(true);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [sure, setSure] = useState(false);
  const [look, setLook] = useState(false);
  const [back, setBack] = useState(false);
  const [light, setLight] = useStored('hell', false);
  useEffect(() => live<RoomView>('/api/room/live', { data: (v) => (inGame(v.game), setView(v)), up: setUp, bye: out }), []);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(''), 6000);
    return () => clearTimeout(timer);
  }, [note]);
  if (!view) return <p class="lade">Einen Moment …</p>;
  const attempt: Try = async (fn) => {
    try {
      await fn();
      setError('');
      return true;
    } catch (e) {
      setError(sayError(e));
      return false;
    }
  };
  const take = async (m: Said) => {
    const op = { type: 'act', id: uid(), at: Date.now(), who: m.who, text: whole(m) };
    if (await attempt(() => api('/api/lead/op', { key: uid(), op, for: view.table })))
      setNote(`Liegt als Vorhaben von ${m.who} auf der Leitungsseite.`);
  };
  const set = (body: object) => attempt(() => api('/api/room/set', body));
  return (
    <div class={`rw raum a-${view.art}${light ? ' light' : ''}${view.active ? ' spielt' : ''}`}>
      <Stage art={view.art} light={light} far />
      <div class="dim" aria-hidden="true" />
      <header>
        <div class="logo">
          <Logo />
          <b>Roll with It</b>
        </div>
        {view.active && (
          <div class="regler">
            {sure ? (
              <>
                <span>Übung beenden und den richtigen Abend zurückholen?</span>
                <button
                  class="mini"
                  onClick={() => {
                    setSure(false);
                    attempt(() => api('/api/room/end', {})).then(setBack);
                  }}
                >
                  Ja, beenden
                </button>
                <button class="mini" onClick={() => setSure(false)}>
                  Nein
                </button>
              </>
            ) : (
              <>
                <Choice label="Wie es am Tisch zugeht" value={view.pace} options={PACES} pick={(pace) => set({ pace })} />
                <button class="mini" onClick={() => set({ paused: !view.paused })}>
                  {view.paused ? 'Weiter' : 'Pause'}
                </button>
                <button class="mini" onClick={() => setSure(true)}>
                  Beenden
                </button>
              </>
            )}
          </div>
        )}
        <a class="link" href="/leitung" target="leitung">
          Leitungsseite
        </a>
        <button class="ib" aria-label={light ? 'Dunkle Ansicht' : 'Helle Ansicht'} onClick={() => setLight(!light)}>
          <ThemeIcon />
        </button>
      </header>
      {!up && <p class="weg">Keine Verbindung zum Server. Ich versuche es weiter.</p>}
      {error && (
        <p class="weg" role="alert">
          {error}{' '}
          <button class="link" onClick={() => setError('')}>
            Verstanden
          </button>
        </p>
      )}
      {view.active ? (
        <div class="tafel">
          <Players view={view} />
          <section>
            <Talk key="jetzt" view={view} take={take} />
            <div class="stand" role="status">
              {view.paused ? (
                <p>
                  {PAUSED[view.paused]} {view.trouble}
                </p>
              ) : !view.can.length ? (
                <p>
                  Der Rechner mit den Spielern ist weg. Starte dort den Helfer neu, mit <code>node helfer.mjs --start</code>. Danach geht es
                  von selbst weiter.
                </p>
              ) : note ? (
                <p>{note}</p>
              ) : view.rolled ? (
                <p>{view.rolled} hat gewürfelt. Übernimm die Zahl auf der Leitungsseite.</p>
              ) : (
                view.saving && <p class="leise">Alle reden jetzt etwas weniger, damit dein Abo für diese Stunde reicht.</p>
              )}
            </div>
            <Composer view={view} attempt={attempt} />
          </section>
        </div>
      ) : look ? (
        <div class="tafel nach">
          <section>
            <Talk key="damals" view={view} />
            <button class="mini" onClick={() => setLook(false)}>
              Zurück
            </button>
          </section>
        </div>
      ) : (
        <Start view={view} attempt={attempt} look={() => setLook(true)} back={back} />
      )}
    </div>
  );
}

function App() {
  const [status, setStatus] = useState<boolean | null>(null);
  const check = () => {
    setStatus(null);
    api<{ in: boolean }>('/api/room/status').then(
      (v) => setStatus(v.in),
      () => setTimeout(check, 2500),
    );
  };
  useEffect(check, []);
  // the sign-in happens on the page of the game master; whoever comes back from there is let in
  useEffect(() => {
    const back = () => !document.hidden && status === false && check();
    addEventListener('focus', back);
    return () => removeEventListener('focus', back);
  }, [status]);
  if (status == null) return <p class="lade">Einen Moment …</p>;
  if (status) return <Room out={check} />;
  return (
    <div class="rw tor">
      <Stage art="village" light={false} far={false} />
      <div class="dim" aria-hidden="true" />
      <form>
        <div class="logo">
          <Logo />
          <b>Roll with It</b>
        </div>
        <h1>Üben mit KI-Spielern</h1>
        <p>Melde dich zuerst auf der Leitungsseite an und komm dann hierher zurück.</p>
        <a class="mini" href="/leitung" target="leitung">
          Zur Leitungsseite
        </a>
      </form>
    </div>
  );
}

render(<App />, document.getElementById('app')!);
