import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { bonusOf, signed } from '../shared/rules.ts';
import type { Hero, Weapon } from '../shared/types.ts';
import type { PlayerView } from '../shared/views.ts';
import { ApiError, api, dice, live, sayError, uid, useStored } from './common.ts';
import { D20Icon, Logo, ThemeIcon } from './icons.tsx';
import { PORTRAITS } from './paint/portraits.js';
import './player.css';
import { Die, type Rolling, Stage, isStill } from './stage.tsx';

interface Rolled {
  title: string;
  n: number;
  text: string;
}
const plus = (n: number, bonus: number) => `${n} ${bonus < 0 ? '−' : '+'} ${Math.abs(bonus)} = ${n + bonus}`;

function Sheet({ view, light, setLight, bye }: { view: PlayerView; light: boolean; setLight: (v: boolean) => void; bye: () => void }) {
  const me = view.me!;
  const { hero, ask } = me;
  const [send, setSend] = useStored('schicken', true);
  const [rolled, setRolled] = useState<Rolled | null>(null);
  const [rolling, setRolling] = useState<Rolling | null>(null);
  const [sent, setSent] = useState<'' | 'yes' | 'no'>('');
  const [error, setError] = useState('');
  const [hp, setHp] = useState(me.hp);
  const top = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const asked = useRef('');
  useEffect(() => setHp(me.hp), [me.hp]);
  useEffect(() => () => clearTimeout(timer.current), []);
  // a new request: make room for it
  useEffect(() => {
    if (!ask || asked.current === ask.id) return;
    asked.current = ask.id;
    if (!rolling) setRolled(null);
    navigator.vibrate?.(60);
  }, [ask?.id]);

  const tell = async (body: object) => {
    const step = { ...body, key: uid() }; // the same key again: the server counts it once
    for (let tries = 0; ; tries++) {
      try {
        await api('/api/play/do', step);
        setError('');
        return true;
      } catch (e) {
        const own = e instanceof ApiError && e.own;
        if (own && (e as ApiError).status === 401) bye();
        if (own || tries === 2) return false;
        await new Promise((r) => setTimeout(r, 700));
      }
    }
  };
  const show = (r: Rolled, report?: object) => {
    clearTimeout(timer.current);
    setRolled(r);
    setSent('');
    if ((top.current?.getBoundingClientRect().top ?? 0) < -120) top.current?.scrollIntoView({ behavior: isStill() ? 'auto' : 'smooth' });
    const done = async () => {
      setRolling(null);
      if (report && send) setSent((await tell({ type: 'roll', ...report })) ? 'yes' : 'no');
      else if (report) setSent('no');
    };
    if (isStill()) return void done();
    setRolling({ n: r.n, from: performance.now(), ms: 1100 });
    timer.current = window.setTimeout(done, 1100);
  };
  /** Two dice with advantage or disadvantage, but only for the roll that was asked for. */
  const d20 = (forAsk: boolean) => {
    const a = dice(20);
    if (!forAsk || !ask?.mode) return { n: a };
    const b = dice(20);
    return { n: ask.mode === 1 ? Math.max(a, b) : Math.min(a, b), both: [a, b] as [number, number] };
  };
  const pair = (both?: [number, number]) =>
    both ? `${both.join(' und ')}, es zählt die ${ask?.mode === 1 ? 'höhere' : 'niedrigere'}: ` : '';
  const check = (skill: string) => {
    const { n, both } = d20(ask?.skill === skill);
    show({ title: skill, n, text: pair(both) + plus(n, bonusOf(hero, skill)) }, { label: skill, n, both });
  };
  const attack = (w: Weapon) => {
    const { n, both } = d20(ask?.skill === 'Angriff');
    let damage = w.plus;
    for (let i = 0; i < w.dice[0] * (n === 20 ? 2 : 1); i++) damage += dice(w.dice[1]);
    const text =
      n === 20 ? `Volltreffer, ${damage} Schaden` : n === 1 ? 'Geht immer daneben' : `${plus(n, w.bonus)}, bei Treffer ${damage} Schaden`;
    show({ title: w.name, n, text: pair(both) + text }, { label: w.name, n, both, damage });
  };
  const plain = (faces: number) => {
    const n = dice(faces);
    show({ title: 'W' + faces, n, text: `Eine ${n} von ${faces}` });
  };
  const big = () => {
    // with a belt or a table leg it is no weapon of the sheet
    if (ask?.skill === 'Angriff')
      attack(hero.weapons.find((w) => w.name === ask.weapon) ?? { name: 'Angriff', bonus: hero.attack, dice: [1, 4], plus: 0 });
    else if (ask) check(ask.skill);
    else {
      const { n } = d20(false);
      show({ title: 'W20', n, text: `Eine ${n}` }, { label: 'W20', n });
    }
  };
  const change = (by: number) => {
    setHp(Math.max(0, Math.min(hero.hp, hp + by)));
    tell({ type: 'hp', by }).then((ok) => !ok && (setHp(me.hp), setError('Das kam nicht an. Sag es der Spielleitung.')));
  };
  const skills = [...Object.keys(hero.skills), ...Object.keys(hero.abilities)];
  const extra = ask && ask.skill !== 'Angriff' && !skills.includes(ask.skill) ? [ask.skill] : [];
  const uses = (name: string) => me.uses[name] ?? 0;

  return (
    <div class={light ? 'sp light' : 'sp'} ref={top}>
      <Stage art={view.art} light={light} far={false} />
      <div class="dim" aria-hidden="true" />
      <div class="top">
        <b>Roll with It</b>
        <button class="ib" aria-label={light ? 'Dunkle Ansicht' : 'Helle Ansicht'} onClick={() => setLight(!light)}>
          <ThemeIcon />
        </button>
      </div>
      <div class="wer">
        <div class="kopf">
          <img src={PORTRAITS[hero.portrait]} alt="" />
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="46.500" />
            <circle class="hp" cx="50" cy="50" r="46.500" pathLength={100} stroke-dasharray={`${((hp / hero.hp) * 100).toFixed(1)} 100`} />
          </svg>
        </div>
        <div class="nm">
          <h1 class="name">{hero.name}</h1>
          <p>{hero.sub}</p>
          <div class="tp">
            <button aria-label="Einen Trefferpunkt verlieren" onClick={() => change(-1)}>
              −
            </button>
            <p>
              <b>{hp}</b>/{hero.hp} TP
            </p>
            <button aria-label="Einen Trefferpunkt bekommen" onClick={() => change(1)}>
              +
            </button>
          </div>
        </div>
      </div>
      {error && <p class="fehler">{error}</p>}
      <div class="wuerf" aria-live="polite">
        <button class="w20" aria-label={ask ? `${ask.skill} würfeln` : 'W20 würfeln'} onClick={big}>
          <Die n={rolled?.n ?? null} rolling={rolling} result={null} light={light} />
        </button>
        <div>
          <h1>{rolling ? 'Der Würfel rollt' : rolled ? rolled.title : ask ? 'Du bist dran' : hero.name + ' wartet'}</h1>
          <p>
            {rolling
              ? ''
              : rolled
                ? rolled.text
                : ask
                  ? `Gefragt ist ${ask.skill}${ask.mode === 1 ? ' mit Vorteil' : ask.mode === 2 ? ' mit Nachteil' : ''}. Tipp auf den Würfel.`
                  : 'Wenn du würfeln sollst, steht es hier.'}
          </p>
          {rolled && !rolling && sent && (
            <p class={sent === 'yes' ? 'ok' : 'laut'}>
              {sent === 'yes' && <i />}
              <span>{sent === 'yes' ? 'Liegt bei der Spielleitung' : 'Sag das Ergebnis laut an'}</span>
            </p>
          )}
        </div>
      </div>
      <div class="v3">
        <p>
          <b>{hero.armor}</b>Rüstung
        </p>
        <p>
          <b>{signed(hero.initiative)}</b>Initiative
        </p>
        <p>
          <b>{hero.speed}</b>Bewegung
        </p>
      </div>
      {hero.weapons.length > 0 && <h2>Angreifen</h2>}
      {hero.weapons.map((w) => (
        <button key={w.name} class="ro" onClick={() => attack(w)}>
          <b>{signed(w.bonus)}</b>
          <span>
            {w.name}
            <small>
              {w.dice[0]}W{w.dice[1]}
              {w.plus ? signed(w.plus) : ''} Schaden{w.note ? ', ' + w.note : ''}
            </small>
          </span>
          <D20Icon />
        </button>
      ))}
      <h2>Etwas versuchen</h2>
      <div class="sks">
        {[...extra, ...skills].map((k) => (
          <button key={k} class={ask?.skill === k ? 'sk dr' : 'sk'} onClick={() => check(k)}>
            <span>{k}</span>
            <b>{signed(bonusOf(hero, k))}</b>
          </button>
        ))}
      </div>
      {hero.talents.length > 0 && <h2>Besondere Talente</h2>}
      {hero.talents.map((t) => (
        <div key={t.name} class="ab">
          <span>
            {t.name}
            <small>{t.text}</small>
          </span>
          <div class="bx">
            {Array.from({ length: t.uses }, (_, i) => {
              const used = i < uses(t.name);
              return (
                <button
                  key={i}
                  class={used ? 'u' : ''}
                  aria-label={`${t.name}, ${i + 1}. Mal ${used ? 'verbraucht' : 'frei'}`}
                  aria-pressed={used}
                  onClick={() =>
                    tell({ type: 'use', talent: t.name, used: used ? i : i + 1 }).then(
                      (ok) => !ok && setError('Das kam nicht an. Sag es der Spielleitung.'),
                    )
                  }
                >
                  <i />
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <h2>Andere Würfel</h2>
      <div class="sks">
        {[4, 6, 8, 10, 12].map((f) => (
          <button key={f} class="sk" onClick={() => plain(f)}>
            W{f}
          </button>
        ))}
      </div>
      <button class={send ? 'sw on' : 'sw'} role="switch" aria-checked={send} onClick={() => setSend(!send)}>
        <span>Würfe an die Spielleitung schicken</span>
        <i aria-hidden="true" />
      </button>
      <button class="link" onClick={() => api('/api/play/hero', { name: null }).catch(() => setError('Keine Verbindung.'))}>
        Andere Figur wählen
      </button>
    </div>
  );
}

function Choose({ view }: { view: PlayerView }) {
  const [error, setError] = useState('');
  return (
    <div class="sp">
      <Stage art={view.art} light={false} far={false} />
      <div class="dim" aria-hidden="true" />
      <div class="top">
        <b>Roll with It</b>
      </div>
      <h1 class="gross">Wen spielst du?</h1>
      {error && <p class="fehler">{error}</p>}
      {view.heroes.map((h) => (
        <button key={h.name} class="figur" onClick={() => api('/api/play/hero', { name: h.name }).catch((e) => setError(sayError(e)))}>
          <img src={PORTRAITS[h.portrait]} alt="" />
          <span>
            {h.name}
            <small>
              {h.sub}
              {h.taken ? ', schon vergeben' : ''}
            </small>
          </span>
        </button>
      ))}
    </div>
  );
}

function Join({ done }: { done: () => void }) {
  const fromLink = new URLSearchParams(location.search).get('code') ?? '';
  const [code, setCode] = useState(fromLink);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await api('/api/play/join', { code });
      history.replaceState(null, '', '/');
      done();
    } catch (e) {
      setError(sayError(e));
      setBusy(false);
    }
  };
  useEffect(() => {
    if (fromLink) send();
  }, []);
  return (
    <div class="sp tor">
      <Stage art="village" light={false} far={false} />
      <div class="dim" aria-hidden="true" />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <div class="top">
          <span class="marke">
            <Logo />
            <b>Roll with It</b>
          </span>
        </div>
        <h1>Schön, dass du mitspielst</h1>
        <label>
          <span>Beitrittscode von der Spielleitung</span>
          <input
            value={code}
            onInput={(e) => setCode(e.currentTarget.value)}
            autocomplete="off"
            autocapitalize="characters"
            spellcheck={false}
            maxLength={12}
            required
          />
        </label>
        {error && (
          <p class="fehler" role="alert">
            {error}
          </p>
        )}
        <button class="los" disabled={busy}>
          Mitspielen
        </button>
        <a class="link" href="/leitung">
          Ich leite das Spiel
        </a>
      </form>
    </div>
  );
}

function Playing({ out }: { out: () => void }) {
  const [view, setView] = useState<PlayerView | null>(null);
  const [up, setUp] = useState(true);
  const [light, setLight] = useStored('hell', false);
  useEffect(() => live<PlayerView>('/api/play/live', { data: setView, up: setUp, bye: out }), []);
  if (!view) return <p class="lade">Einen Moment …</p>;
  return (
    <>
      {!up && <p class="weg">Keine Verbindung. Würfeln geht weiter, sag das Ergebnis laut an.</p>}
      {view.me ? (
        <Sheet key={view.me.hero.name} view={view as PlayerView & { me: { hero: Hero } }} light={light} setLight={setLight} bye={out} />
      ) : (
        <Choose view={view} />
      )}
    </>
  );
}

function App() {
  const [status, setStatus] = useState<boolean | null>(null);
  const check = () => {
    setStatus(null);
    api<{ in: boolean }>('/api/play/status').then(
      (v) => setStatus(v.in),
      () => setTimeout(check, 2500),
    );
  };
  useEffect(check, []);
  if (status == null) return <p class="lade">Einen Moment …</p>;
  return status ? <Playing out={check} /> : <Join done={check} />;
}

render(<App />, document.getElementById('app')!);
