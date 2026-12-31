import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { KillView, Op } from '../../shared/kill/game.ts';
import { ApiError, api, live, sayError } from '../common.ts';
import { ornament } from '../paint/tomb-trim.js';
import { DEFS, lin } from '../paint/tomb.js';
import { Play } from './play.tsx';
import { Setup } from './setup.tsx';
import { Screen } from './tv.tsx';
import './kill.css';

const TV = new URLSearchParams(location.search).has('tv');

function Join({ done }: { done: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  return (
    <main class="tor">
      <h1>Gruftwelt</h1>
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
        {error && <p class="warn">{error}</p>}
        <button class="haupt">Öffnen</button>
      </form>
      <a class="link" href="/leitung">
        Als Spielleitung anmelden, danach diese Seite neu öffnen
      </a>
      <a class="link" href="/?spiel">
        Anderes Spiel
      </a>
    </main>
  );
}

function App() {
  const [inside, setInside] = useState<boolean | null>(null);
  const [view, setView] = useState<KillView | null>(null);
  const [up, setUp] = useState(true);
  const [problem, setProblem] = useState('');
  const [sent, setSent] = useState(-1); // the step the last tap belongs to
  const [setup, setSetup] = useState(false);
  const check = () => {
    api<{ in: boolean }>('/api/killteam/status').then(
      (v) => setInside(v.in),
      () => setTimeout(check, 2500),
    );
  };
  useEffect(check, []);
  useEffect(() => {
    if (!inside) return;
    return live<KillView>('/api/killteam/live', { data: setView, up: setUp, bye: () => setInside(false) });
  }, [inside]);
  // another step or another game: whatever was wrong is over
  useEffect(() => setProblem(''), [view?.rev, view?.run]);
  if (inside === false) return <Join done={check} />;
  if (!inside || !view) return <p class="tor">Einen Moment …</p>;

  /** One step at a time: a second tap waits until the page shows what the first one did. */
  const act = async (op: Op) => {
    if (sent === view.rev) return;
    setSent(view.rev);
    setProblem('');
    try {
      await api('/api/killteam/op', { ...op, rev: view.rev });
      if (op.do === 'new' || op.do === 'open') setSetup(false);
      // the new state comes over the stream; if it does not, the page must not stay locked
      setTimeout(() => setSent(-1), 1500);
    } catch (e) {
      setSent(-1);
      if (e instanceof ApiError && e.status === 401) setInside(false);
      else setProblem(sayError(e));
    }
  };
  const trouble = up ? problem : 'Keine Verbindung. Ich versuche es weiter.';
  if (TV) return <Screen s={view.game} up={up} />;
  if (setup || !view.game)
    return <Setup view={view} trouble={trouble} act={(op) => void act(op)} back={view.game && (() => setSetup(false))} />;
  return <Play key={view.run} view={view} s={view.game} trouble={trouble} act={(op) => void act(op)} fresh={() => setSetup(true)} />;
}

ornament();
const OCTAGON = 'M20 1H44L63 20V44L44 63H20L1 44V20z';
const RIM = lin('rand', [
  [0, '#e2d6ad'],
  [0.35, '#8d8059'],
  [0.6, '#4a412a'],
  [1, '#b0a274'],
]);
render(
  <>
    <svg class="defs" aria-hidden="true">
      <defs dangerouslySetInnerHTML={{ __html: `${DEFS}${RIM}<clipPath id="okt"><path d="${OCTAGON}"/></clipPath>` }} />
    </svg>
    <App />
  </>,
  document.getElementById('app')!,
);
