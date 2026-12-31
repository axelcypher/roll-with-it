/** The page of the game master of one board game, at /heroquest/leitung and so on. */
import { type ComponentChildren, render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { connectCommand } from '../shared/connect.ts';
import { BOARDS, BOARD_NAMES, type Board, type DoorView } from '../shared/doors.ts';
import { ApiError, api, sayError } from './common.ts';
import { PAINTS, Picture } from './games.tsx';
import './player.css';
import './host.css';
import { Qr } from './qr.tsx';
import { NOW, topicsOf } from '../shared/quest-topics.ts';
import { Settings, type Topic } from './settings.tsx';

const GAME: Board = BOARDS.find((g) => location.pathname.startsWith('/' + g)) ?? 'heroquest';
const NAME = BOARD_NAMES[GAME];
const API = `/api/${GAME}/leitung`;
const LOOK: Record<Board, string> = { heroquest: 'hq', killteam: 'kt', bloodbowl: 'bb' };
const IN_GAME: Record<string, string> = {
  killteam: 'Brett berichtigen, Fernseher, frühere Partien, Verlauf',
  bloodbowl: 'Neues Spiel, wer spielt und würfelt, Ansicht, Regeln',
};
const REASONS: Record<string, string> = {
  abgelaufen: 'Die Anmeldung hat zu lange gedauert. Bitte noch einmal versuchen.',
  nicht_erlaubt: 'Dieses Konto darf hier nicht leiten.',
  fehler: 'Die Anmeldung mit dem Konto hat nicht geklappt. Mit dem Code kommst du trotzdem hinein.',
};
const reason = new URLSearchParams(location.search).get('anmeldung') ?? '';
if (reason) history.replaceState(null, '', location.pathname);

type In = NonNullable<DoorView['in']>;
type Attempt = (path: string, body: object, done?: string) => Promise<boolean>;

function Gate({ view, again }: { view: DoorView; again: () => void }) {
  const [error, setError] = useState(REASONS[reason] ?? '');
  const [busy, setBusy] = useState(false);
  const send = async (e: Event) => {
    e.preventDefault();
    const code = new FormData(e.currentTarget as HTMLFormElement).get('code');
    setBusy(true);
    setError('');
    try {
      await api(API + '/login', { code });
      again();
    } catch (x) {
      setError(sayError(x));
      setBusy(false);
    }
  };
  return (
    <section>
      <h2>Anmelden</h2>
      {view.account && (
        <a class="los" href={view.account.url}>
          Mit {view.account.label} anmelden
        </a>
      )}
      {view.setUp ? (
        <form onSubmit={send}>
          <label>
            Leitungscode
            <input name="code" type="password" autocomplete="current-password" maxLength={100} required />
          </label>
          <button class={view.account ? 'knopf' : 'los'} disabled={busy}>
            Mit Code anmelden
          </button>
        </form>
      ) : (
        !view.account && (
          <p>
            Die App hat noch keinen Leitungscode. <a href="/leitung">Hier legst du ihn einmal fest.</a>
          </p>
        )
      )}
      {error && (
        <p class="fehler" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** A button that asks once more before something happens to other people. */
function Sure({ label, text, yes, go }: { label: string; text: string; yes: string; go: () => Promise<unknown> }) {
  const [sure, setSure] = useState(false);
  if (!sure)
    return (
      <button class="knopf" onClick={() => setSure(true)}>
        {label}
      </button>
    );
  return (
    <div class="frage">
      <p>{text}</p>
      <button class="knopf" onClick={() => go().then(() => setSure(false))}>
        {yes}
      </button>
      <button class="knopf" onClick={() => setSure(false)}>
        Nein
      </button>
    </div>
  );
}

function Players({ now, attempt }: { now: In; attempt: Attempt }) {
  const base = now.join.url || location.origin;
  return (
    <section>
      <h2>Mitspielen</h2>
      <div class="bei">
        <Qr text={`${base}/${GAME}?code=${now.join.code}`} />
        <div>
          <p>Handy auf den Code halten, oder</p>
          <p class="adr">
            {base.replace(/^https?:\/\//, '')}/{GAME}
          </p>
          <p>öffnen und das hier eintippen:</p>
          <p class="code">{now.join.code}</p>
        </div>
      </div>
      {now.before && <p>Der alte gemeinsame Beitrittscode öffnet {NAME} auch noch, bis du hier einen neuen Code machst.</p>}
      <Sure
        label="Neuer Beitrittscode"
        text={`Alle, die bei ${NAME} mitspielen, müssen dann neu beitreten. Die anderen Spiele merken davon nichts.`}
        yes="Ja, neuer Code"
        go={() => attempt('/join-code', {}, 'Der neue Code gilt ab jetzt.')}
      />
    </section>
  );
}

function Helper({ ready }: { ready: boolean }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  return (
    <section>
      <h2>Hilfe von der KI</h2>
      <p>
        {ready
          ? 'Ein Rechner mit Claude oder Codex ist verbunden.'
          : 'Gerade ist kein Rechner mit Claude oder Codex verbunden. Alles andere geht trotzdem.'}
      </p>
      {code ? (
        <>
          <p>Auf deinem Rechner im Terminal, gilt 10 Minuten und nur einmal. Der Helfer läuft danach im Hintergrund:</p>
          <pre>{connectCommand(location.origin, code)}</pre>
        </>
      ) : (
        <button
          class="knopf"
          onClick={() =>
            api<{ code: string }>(API + '/pairing', {}).then(
              (r) => (setError(''), setCode(r.code)),
              (e) => setError(sayError(e)),
            )
          }
        >
          Rechner verbinden
        </button>
      )}
      {error && <p class="fehler">{error}</p>}
    </section>
  );
}

function OwnCode({ now, attempt }: { now: In; attempt: Attempt }) {
  const [open, setOpen] = useState(false);
  return (
    <section>
      <h2>Leitungscode für {NAME}</h2>
      <p>
        {now.own
          ? `Es gibt einen eigenen Code. Wer ihn kennt, leitet nur ${NAME} und sonst nichts.`
          : `Noch leitest du ${NAME} mit deinem allgemeinen Leitungscode oder Konto. Mit einem eigenen Code kann jemand nur ${NAME} leiten.`}
      </p>
      {open ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const code = new FormData(e.currentTarget).get('code');
            if (await attempt('/code', { code }, `Der Leitungscode für ${NAME} gilt ab jetzt.`)) setOpen(false);
          }}
        >
          <label>
            Neuer Code, mindestens 8 Zeichen
            <input name="code" type="password" autocomplete="new-password" minLength={8} maxLength={100} required />
          </label>
          <div class="frage">
            <button class="knopf">Festlegen</button>
            <button type="button" class="knopf" onClick={() => setOpen(false)}>
              Abbrechen
            </button>
          </div>
        </form>
      ) : (
        <div class="frage">
          <button class="knopf" onClick={() => setOpen(true)}>
            {now.own ? 'Code ändern' : 'Eigenen Code festlegen'}
          </button>
          {now.own && (
            <Sure
              label="Code abschaffen"
              text={`Wer ${NAME} mit diesem Code leitet, ist dann abgemeldet.`}
              yes="Ja, abschaffen"
              go={() => attempt('/code', { code: '' }, 'Den eigenen Code gibt es nicht mehr.')}
            />
          )}
        </div>
      )}
    </section>
  );
}

/** What this page can do, and below it everything that is set in the game itself. */
const topics = (now: In, attempt: Attempt): Topic[] => [
  ...(now.how === 'lead'
    ? [
        {
          id: 'code',
          name: 'Leitungscode',
          about: now.own ? `Eigener Code für ${NAME}` : 'Allgemeiner Code oder Konto',
          finds: [
            ['Eigener Leitungscode', 'Passwort ändern festlegen abschaffen', '', now.own ? 'Code ändern' : 'Eigenen Code festlegen'],
          ] as const,
          body: () => <OwnCode now={now} attempt={attempt} />,
        },
      ]
    : []),
  ...(now.how === 'lead' && now.helper !== null
    ? [
        {
          id: 'ki',
          name: 'Hilfe von der KI',
          about: now.helper ? 'Ein Rechner ist verbunden' : 'Kein Rechner verbunden',
          finds: [['Rechner verbinden', 'Claude Codex ChatGPT Computer Helfer Terminal', '']] as const,
          body: () => <Helper ready={now.helper!} />,
        },
      ]
    : []),
  ...(GAME === 'heroquest'
    ? [
        { id: 'spiel', name: 'Monster und Zugfolge', about: 'Wer sie führt und wie hart sie spielen', finds: NOW, href: '/heroquest?mehr' },
        ...topicsOf('d').map(({ id, name, about, finds }) =>
          id === 'codes'
            ? {
                id,
                name: 'DM und Kamera',
                about: 'Zugang als DM, Schlüssel für die Kamera',
                finds: finds.slice(1),
                href: '/heroquest?mehr=codes',
              }
            : { id, name, about, finds, href: '/heroquest?mehr=' + id },
        ),
        { id: 'karten', name: 'Karten', about: 'Eigene Karten entwerfen und drucken', href: '/karten' },
      ]
    : [{ id: 'spiel', name: 'Im Spiel', about: IN_GAME[GAME], href: `/${GAME}?mehr` }]),
];

function Frame({ children }: { children: ComponentChildren }) {
  return (
    <main class={'sp leiten ' + LOOK[GAME]}>
      <header>
        <Picture paint={PAINTS[GAME]} light={false} />
        <h1>
          {NAME}
          <small>Spielleitung</small>
        </h1>
      </header>
      {children}
    </main>
  );
}

function App() {
  const [view, setView] = useState<DoorView | null>(null);
  const [message, setMessage] = useState('');
  const load = () =>
    api<DoorView>(API).then(setView, () => {
      if (!view) setTimeout(load, 2500);
    });
  useEffect(() => {
    void load();
    // the computer with the AI comes and goes
    const again = setInterval(() => !document.hidden && void load(), 10_000);
    return () => clearInterval(again);
  }, []);
  if (!view)
    return (
      <Frame>
        <p>Einen Moment …</p>
      </Frame>
    );
  const attempt: Attempt = async (path, body, done = '') => {
    try {
      await api(API + path, body);
      setMessage(done);
      await load();
      return true;
    } catch (e) {
      setMessage(sayError(e));
      if (e instanceof ApiError && e.status === 401) await load();
      return false;
    }
  };
  const now = view.in;
  return (
    <Frame>
      {message && (
        <p class="meldung" role="status">
          {message}
        </p>
      )}
      {now ? (
        <>
          <a class="los" href={'/' + GAME}>
            Zum Spiel
          </a>
          <Players now={now} attempt={attempt} />
          <section>
            <Settings topics={topics(now, attempt)} />
          </section>
        </>
      ) : (
        <Gate view={view} again={load} />
      )}
      <nav>
        {!now && <a href={'/' + GAME}>Ich spiele mit</a>}
        <a href="/?spiel">Anderes Spiel</a>
        {now && now.how !== 'dm' && (
          <button onClick={() => void attempt('/logout', {}, `Du leitest ${NAME} in diesem Browser nicht mehr.`)}>Hier abmelden</button>
        )}
      </nav>
      <p class="ver">Version {view.version}</p>
    </Frame>
  );
}

document.title = `${NAME}, Spielleitung`;
render(<App />, document.getElementById('app')!);
