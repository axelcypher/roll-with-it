import { render } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { announce } from '../shared/announce.ts';
import { dice } from '../shared/dice.ts';
import { ASK, FAST, FOE_CALL, RESULT } from '../shared/words.ts';
import {
  bonusOf,
  damageDice,
  damageOf,
  diceText,
  fill,
  heroDown,
  heroOf,
  outcomeOf,
  resultOf,
  rollBonus,
  sceneDone,
  sceneOf,
  signed,
  weaponOf,
} from '../shared/rules.ts';
import { waitingRoll } from '../shared/state.ts';
import type { Action, Adventure, Mode, Result, Scene, State } from '../shared/types.ts';
import { ABILITY_OF, isTrivial } from '../shared/words.ts';
import type { Entry } from '../shared/views.ts';
import { ApiError, api, sayError, uid, useStored } from './common.ts';
import {
  D20Icon,
  AgainIcon,
  BellIcon,
  DownIcon,
  Logo,
  MicIcon,
  NoteIcon,
  PhoneIcon,
  SendIcon,
  SparkIcon,
  StopIcon,
  TableIcon,
  ThemeIcon,
  UndoIcon,
} from './icons.tsx';
import './lead.css';
import { useMic } from './mic.ts';
import { PORTRAITS } from './paint/portraits.js';
import { Die, type Rolling, Stage, isStill } from './stage.tsx';
import { type Store, useStore } from './store.ts';
import { TablePanel } from './table-panel.tsx';

type Telling = 'lesen' | 'worte' | 'satz';
const TARGETS: Record<number, string> = { 10: '(leicht)', 12: '(machbar)', 15: '(schwer)', 20: '(fast unmöglich)' };

const minutes = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3);
/** Clock, and how long the scene should still take if the evening is near its plan. */
function useClock(scene: Scene) {
  const [now, set] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => set(new Date()), 5000);
    return () => clearInterval(timer);
  }, []);
  const m = now.getHours() * 60 + now.getMinutes();
  const wrap = (n: number) => ((n % 1440) + 1440) % 1440;
  const length = wrap(minutes(scene.end) - minutes(scene.start));
  const left = wrap(minutes(scene.end) - m);
  const text = left > 0 && left <= length + 30 ? `noch ${left} Minuten bis ${scene.end}` : '';
  return { time: now.getTime(), now: now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), left: text };
}

/** What waits for the next roll of this hero, in one word for the portrait. */
function markOf(s: State, name: string) {
  const own = s.waiting.filter((n) => n.who === name);
  if (!own.length) return undefined;
  const text = own.some((n) => !n.mode && !n.dc)
    ? (own.find((n) => !n.mode && !n.dc)!.why.match(/^([^:]{3,14}):/)?.[1] ?? 'Achtung')
    : own.some((n) => n.mode === 2 || (n.dc ?? 0) > 0)
      ? 'Nachteil'
      : 'Vorteil';
  return { text, why: own.map((n) => n.why).join(' ') };
}

function Token(p: {
  name: string;
  portrait: string;
  hp: number;
  max: number;
  on: boolean;
  big?: boolean;
  badge?: string;
  mark?: { text: string; why: string };
  pick: () => void;
  change: (by: number) => void;
}) {
  return (
    <div class={'tk' + (p.on ? ' on' : '') + (p.hp ? '' : ' out') + (p.big ? ' gr' : '')}>
      <button class="kopf" aria-pressed={p.on} aria-label={p.name} onClick={p.pick}>
        <img src={PORTRAITS[p.portrait]} alt="" />
        {p.badge && <em class="nr">{p.badge}</em>}
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="46" />
          <circle class="hp" cx="50" cy="50" r="46" pathLength={100} stroke-dasharray={`${((p.hp / p.max) * 100).toFixed(1)} 100`} />
        </svg>
      </button>
      {p.mark && (
        <span class="merk" title={p.mark.why}>
          {p.mark.text}
        </span>
      )}
      <p>
        <b>{p.name}</b>
        <span class="tp">
          <button aria-label={`${p.name} verliert 1 Trefferpunkt`} onClick={() => p.change(-1)}>
            −
          </button>
          <strong>{p.hp}</strong>
          <small>/{p.max}</small>
          <button aria-label={`${p.name} bekommt 1 Trefferpunkt`} onClick={() => p.change(1)}>
            +
          </button>
        </span>
      </p>
    </div>
  );
}

const angle = (n: number) => ((120 + ((n - 1) * 300) / 19) * Math.PI) / 180;
const NUMBERS = Array.from({ length: 20 }, (_, i) => i + 1);
const PLACES = NUMBERS.map((n) => ({
  left: (50 + 41.5 * Math.cos(angle(n))).toFixed(2) + '%',
  top: (50 + 41.5 * Math.sin(angle(n))).toFixed(2) + '%',
}));

function Ring(p: {
  adv: Adventure;
  scene: Scene;
  a: Action;
  rolling: Rolling | null;
  phone: ReturnType<typeof waitingRoll>;
  light: boolean;
  roll: (n: number, ms: number) => void;
}) {
  const { adv, scene, a, rolling, phone } = p;
  const results = NUMBERS.map((n) => resultOf(adv, scene, a, n));
  const name = (r: Result) => (a.foeTurn ? (r === 's' ? 'Trifft' : 'Daneben') : RESULT[r]);
  const zones = (['s', 'h', 'k'] as const)
    .map((r) => {
      const own = NUMBERS.filter((n) => results[n - 1] === r);
      // a fight has two islands (1 and 20), so every run of numbers gets its own arc
      const runs: number[][] = [];
      for (const n of own) {
        const last = runs.at(-1);
        if (last && last.at(-1) === n - 1) last.push(n);
        else runs.push([n]);
      }
      return { r, runs };
    })
    .filter((z) => z.runs.length);
  const point = (q: number) => `${(100 + 97 * Math.cos(q)).toFixed(2)} ${(100 + 97 * Math.sin(q)).toFixed(2)}`;
  const arc = (run: number[]) => {
    const from = angle(run[0]!) - 0.115;
    const to = angle(run.at(-1)!) + 0.115;
    return `M${point(from)}A97 97 0 ${to - from > Math.PI ? 1 : 0} 1 ${point(to)}`;
  };
  const die = rolling?.n ?? a.die;
  const bonus = a.foeTurn ? (scene.foe?.bonus ?? 0) : rollBonus(heroOf(adv, a.who), a);
  const told = a.die != null && !rolling;
  return (
    <section class="wurf" aria-label="Würfelergebnis">
      <div class="kreis">
        <svg class="bogen" viewBox="0 0 200 200" aria-hidden="true">
          {zones.flatMap((z) => z.runs.map((run) => <path key={z.r + run[0]} class={'z ' + z.r} d={arc(run)} />))}
        </svg>
        <div class="schein" />
        <button class="w20" aria-label={told ? 'Noch einmal hier würfeln' : 'Hier würfeln'} onClick={() => p.roll(dice(20), 1150)}>
          <Die n={a.die} rolling={rolling} result={told ? results[a.die! - 1]! : null} light={p.light} />
        </button>
        <div class="dg">
          {NUMBERS.map((n) => (
            <button
              key={n}
              class={`c ${results[n - 1]}${die === n ? ' on' : ''}${phone?.n === n ? ' ph' : ''}`}
              style={PLACES[n - 1]}
              aria-label={`${n} gewürfelt: ${name(results[n - 1]!)}`}
              onClick={() => p.roll(n, 520)}
            >
              {n}
            </button>
          ))}
        </div>
        <div class="unter">
          {told ? (
            <>
              <b>
                {a.die} {bonus < 0 ? '−' : '+'} {Math.abs(bonus)} = {a.die! + bonus}
              </b>
              <span>{a.foeTurn ? `gegen Rüstung ${heroOf(adv, a.who).armor}` : `gegen Ziel ${a.target}`}</span>
            </>
          ) : (
            <>
              <span>Zahl antippen</span>
              <span>oder den Würfel</span>
            </>
          )}
        </div>
      </div>
      <div class="leg">
        {zones.map((z) => (
          <p key={z.r} class={'z ' + z.r}>
            <b>{name(z.r)}</b>
            <span>{z.runs.map((run) => (run.length === 1 ? run[0] : `${run[0]} bis ${run.at(-1)}`)).join(', ')}</span>
          </p>
        ))}
      </div>
    </section>
  );
}

function Lines({ lines, read, setRead }: { lines: string[]; read: number; setRead: (n: number) => void }) {
  return (
    <div class="zeilen">
      {lines.map((t, i) => (
        <button key={i} class={i <= read ? 'ln rd' : 'ln'} onClick={() => setRead(read === i ? i - 1 : i)}>
          {t}
        </button>
      ))}
    </div>
  );
}

function Select<T extends string | number>(p: { label: string; id: string; value: T; options: [T, string][]; pick: (v: string) => void }) {
  return (
    <label>
      <span>{p.label}</span>
      <select id={p.id} value={p.value} onChange={(e) => p.pick(e.currentTarget.value)}>
        {p.options.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
}

function AskView(p: { adv: Adventure; scene: Scene; a: Action; hp: number; adjust: (patch: Partial<Action>) => void; edit: () => void }) {
  const { adv, scene, a, adjust } = p;
  const [open, setOpen] = useState(false);
  const hero = heroOf(adv, a.who);
  const foe = a.foe == null ? null : scene.foes[a.foe];
  const said = a.foeTurn ? fill(scene.foe?.call ?? FOE_CALL, adv, scene, a) : ASK[a.ask % ASK.length];
  const lines = announce(adv, scene, a);
  const skills = [
    'Angriff',
    ...Object.keys(hero.skills),
    ...Object.keys(ABILITY_OF).filter((k) => !(k in hero.skills)),
    ...Object.keys(hero.abilities),
  ];
  const easier = [20, 15, 12, 10].find((n) => n < a.target);
  const harder = [10, 12, 15, 20].find((n) => n > a.target);
  const targets = [...new Set([10, 12, 15, 20, a.target])].sort((x, y) => x - y);
  const targetName = (n: number) => TARGETS[n] ?? (a.skill === 'Angriff' && n === scene.foeArmor ? 'Rüstung' : 'angepasst');
  return (
    <>
      {!a.foeTurn && (
        <button class="tat" title="Noch einmal ändern" onClick={p.edit}>
          {a.who}: „{a.text}“
        </button>
      )}
      <p class="lab">{a.foeTurn ? 'Sag das laut' : 'Frag zuerst nach, das verschafft dir Zeit'}</p>
      <p class="say">„{said}“</p>
      {!a.foeTurn && (
        <button class="mini" onClick={() => adjust({ ask: (a.ask + 1) % ASK.length })}>
          <AgainIcon />
          <span>Andere Frage</span>
        </button>
      )}
      <div class="an2">
        {!!a.guess && !a.foeTurn && (
          <div class="eher">
            <p class="hin">{a.guess === 2 ? 'Unsicher, welcher Wurf passt. Eher:' : 'Oder eher:'}</p>
            {a.guess === 2 && (
              <button class="mini vor" onClick={() => adjust({ sure: true })}>
                Geht ohne Wurf
              </button>
            )}
            {FAST.map(([t, skill]) => (
              <button key={skill} class="mini" onClick={() => adjust({ skill })}>
                {t}
              </button>
            ))}
          </div>
        )}
        <p class="lab zwei">{a.foeTurn ? 'Dann würfelst du selbst' : 'Dann sag an, worauf es ankommt'}</p>
        <div class="ann">
          {lines.filter(Boolean).map((t, i) => (
            <p key={i}>{t}</p>
          ))}
        </div>
        {a.tired && (
          <p class="hin alt">
            <span>Den Trick gab es schon einmal. Deshalb liegt die Zielzahl 5 höher.</span>
            <button class="mini" onClick={() => adjust({ tired: false })}>
              Das ist etwas Neues
            </button>
          </p>
        )}
        {a.why && <p class="hin">{a.why}</p>}
        {a.foeTurn && (
          <p class="lab klein">
            {foe && scene.foes.length > 1 ? `${foe.name} greift ${a.who} an. ` : ''}Unten antippen, wer angreift und wen es trifft.
          </p>
        )}
        {p.hp === 0 && !a.foeTurn && <p class="hin">{a.who} ist mit 0 TP ausgeschaltet. Erst muss jemand helfen.</p>}
        {!a.foeTurn && (
          <div class="stufe">
            <button class="mini anp" aria-expanded={open} onClick={() => setOpen(!open)}>
              <span>
                {weaponOf(hero, a)?.name ?? a.skill} {signed(rollBonus(hero, a))} gegen Ziel {a.target}
              </span>
              <DownIcon />
            </button>
            <button class="mini" disabled={!easier} onClick={() => adjust({ target: easier })}>
              Leichter
            </button>
            <button class="mini" disabled={!harder} onClick={() => adjust({ target: harder })}>
              Schwerer
            </button>
            {a.skill !== 'Angriff' && a.guess !== 2 && (
              <button class="mini" onClick={() => adjust({ sure: true })}>
                Geht ohne Wurf
              </button>
            )}
          </div>
        )}
        {open && !a.foeTurn && (
          <div class="wahl">
            <Select
              id="wurf"
              label="Wurf"
              value={a.skill}
              options={skills.map((k) => [k, `${k} ${signed(bonusOf(hero, k))}`])}
              pick={(skill) => adjust({ skill })}
            />
            <Select
              id="ziel"
              label="Ziel"
              value={a.target}
              options={targets.map((n) => [n, `${n} ${targetName(n)}`])}
              pick={(v) => adjust({ target: +v })}
            />
            <Select
              id="umst"
              label="Umstände"
              value={a.mode}
              options={[
                [0, 'normal'],
                [1, 'Vorteil'],
                [2, 'Nachteil'],
              ]}
              pick={(v) => adjust({ mode: +v as Mode })}
            />
            {a.skill === 'Angriff' && hero.weapons.length > 0 && (
              <Select
                id="waffe"
                label="Waffe"
                value={a.weapon == null ? '' : String(a.weapon)}
                options={[...hero.weapons.map((w, i) => [String(i), w.name] as [string, string]), ['', 'etwas anderes']]}
                pick={(v) => adjust({ weapon: v === '' ? null : +v })}
              />
            )}
            <label>
              <span>Womit</span>
              <input
                id="womit"
                placeholder="dem Gürtel"
                autocomplete="off"
                maxLength={80}
                value={a.tool}
                onChange={(e) => adjust({ tool: e.currentTarget.value.trim() })}
              />
            </label>
            {scene.foes.length > 0 && (
              <Select
                id="wen"
                label="Wen"
                value={a.foe == null ? '' : String(a.foe)}
                options={[['', 'niemanden'], ...scene.foes.map((f, i) => [String(i), f.name] as [string, string])]}
                pick={(v) => adjust({ foe: v === '' ? null : +v })}
              />
            )}
          </div>
        )}
      </div>
    </>
  );
}

function TellView(p: {
  adv: Adventure;
  heroes: Adventure['heroes'];
  falls: string[];
  won: boolean;
  scene: Scene;
  a: Action;
  telling: Telling;
  setTelling: (t: Telling) => void;
  adjust: (patch: Partial<Action>) => void;
}) {
  const { adv, scene, a, adjust, telling } = p;
  const [read, setRead] = useState(-1);
  useEffect(() => setRead(-1), [a.id, a.die, a.source, a.variant]);
  const o = outcomeOf(adv, scene, a)!;
  const own = a.source !== 'kit';
  const back = a.example == null ? 'kit' : 'prepared';
  return (
    <>
      <h1 class="res">
        {a.sure
          ? o.result === 's'
            ? 'Klappt nicht'
            : 'Klappt ohne Wurf'
          : a.foeTurn
            ? o.result === 's'
              ? 'Trifft'
              : 'Daneben'
            : RESULT[o.result]}
      </h1>
      {telling === 'lesen' && <Lines lines={[...o.lines, ...p.falls]} read={read} setRead={setRead} />}
      {telling === 'worte' && (
        <dl class="cue">
          {[
            ['Man sieht', o.see],
            ['Man hört', o.hear],
            ['Danach', o.after],
          ].map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {telling === 'satz' && <p class="say">{o.one}</p>}
      <p class="q">{p.falls.length && p.won ? 'Auf einmal ist es ganz still. Was macht ihr?' : o.question}</p>
      <div class="art">
        <div class="seg" role="group" aria-label="Wie willst du erzählen?">
          {(
            [
              ['lesen', 'Vorlesen'],
              ['worte', 'Stichworte'],
              ['satz', 'Ein Satz'],
            ] as const
          ).map(([k, t]) => (
            <button key={k} class={telling === k ? 'op on' : 'op'} aria-pressed={telling === k} onClick={() => p.setTelling(k)}>
              {t}
            </button>
          ))}
        </div>
        {a.sure && (
          <button class="mini" onClick={() => adjust({ sure: false })}>
            Doch würfeln
          </button>
        )}
        {a.heal && (
          <Select
            id="heil"
            label="Für"
            value={a.heal}
            options={p.heroes.map((h) => [h.name, h.name] as [string, string])}
            pick={(heal) => adjust({ heal })}
          />
        )}
        {!own && !a.heal && !(a.sure && (a.key != null || isTrivial(a.text))) && (
          <button class="mini" onClick={() => adjust({ variant: a.variant + 1 })}>
            Andere Fassung
          </button>
        )}
        {a.source === 'ai' && (
          <button class="mini" onClick={() => adjust({ source: back })}>
            Fassung ohne KI
          </button>
        )}
        {a.source !== 'ai' && a.ai.status === 'ready' && (
          <button class="mini neu" onClick={() => adjust({ source: 'ai' })}>
            Fassung von {a.ai.by} ist da
          </button>
        )}
        <p class="src">{a.source === 'ai' ? `Text von ${a.ai.by}` : a.source === 'prepared' ? 'Vorbereiteter Text' : ''}</p>
      </div>
    </>
  );
}

function Helper({ a, at }: { a: Action; at: State['ai'] }) {
  const [, tick] = useState(0);
  const waiting = at && a.ai.status === 'wait';
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [waiting]);
  if (!at || a.foeTurn) return null;
  if (waiting)
    return (
      <p class="astra">
        <i />
        <span>
          {a.ai.by} schreibt seit {Math.max(0, Math.round((Date.now() - a.at) / 1000))} s. Du kannst sofort weitermachen.
        </span>
      </p>
    );
  if (a.ai.status === 'ready' && a.die == null && !a.sure)
    return (
      <p class="astra da">
        <i />
        <span>{a.ai.by} ist fertig, alle drei Ausgänge liegen bereit.</span>
      </p>
    );
  return null;
}

function Table({ store, adv, s, out }: { store: Store; adv: Adventure; s: State; out: () => void }) {
  const scene = sceneOf(adv, s);
  const a = s.action;
  const view = store.view!;
  const [light, setLight] = useStored('hell', false);
  const [telling, setTelling] = useStored<Telling>('erzaehlen', 'lesen');
  const [panel, setPanel] = useState<'' | 'notes' | 'table'>('');
  const [picked, setPicked] = useState('');
  const [foePicked, setFoePicked] = useState<number | null>(null);
  const [input, setInput] = useState('');
  const [note, setNote] = useState('');
  const [idea, setIdea] = useState<{ i: number; id: string; own: boolean } | null>(null);
  const [again, setAgain] = useState(false);
  const [read, setRead] = useState(-1);
  const [rolling, setRolling] = useState<(Rolling & { id: string }) | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const rollTimer = useRef(0);
  const clock = useClock(scene);

  const heroes = adv.heroes.filter((h) => !s.away.includes(h.name));
  const upright = heroes.find((h) => (s.hp[h.name] ?? h.hp) > 0) ?? heroes[0]!;
  const who = a?.who ?? (heroes.some((h) => h.name === picked) ? picked : upright.name);
  const phase = a ? ((a.die != null || a.sure) && !rolling ? 'tell' : 'ask') : idea ? 'help' : 'open';
  const outcome = phase === 'tell' ? outcomeOf(adv, scene, a!) : null;
  const phone = useMemo(() => waitingRoll(adv, s), [adv, s]);
  const ended = useMemo(() => sceneDone(adv, s), [adv, s]);
  const art = (ended && !s.action && ended.art) || scene.art;
  const last = s.undos[0]?.scene === s.scene ? s.undos[0] : undefined;
  const foes = s.foes[s.scene] ?? [];
  const seen = s.seen[s.scene] && !again;
  const early = s.rolls.find((r) => clock.time - r.at < 60_000 && heroes.some((h) => h.name === r.who));

  const mic = useMic((text) => {
    setInput((old) => (old.trim() ? old.trim() + ' ' + text : text));
    field.current?.focus({ preventScroll: true });
  });

  // the control is gone in this phase, so the microphone must be off too
  useEffect(() => {
    if (phase === 'tell') mic.cancel();
  }, [phase]);

  // on a big screen everything fits without scrolling: a long text gets a little smaller
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const e = main.current;
      const text = e?.querySelector<HTMLElement>('.text');
      if (!e || !text) return;
      text.style.zoom = '';
      if ((root.current?.clientWidth ?? 0) <= 820) return;
      for (let z = 0.95; z >= 0.7 && document.documentElement.scrollHeight > innerHeight; z -= 0.05) text.style.zoom = z.toFixed(2);
    };
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  });

  const top = () =>
    requestAnimationFrame(() => {
      const e = root.current;
      if (e && e.getBoundingClientRect().top < 0) e.scrollIntoView({ block: 'start' });
    });
  useEffect(() => {
    setRead(-1);
    setIdea(null);
    setAgain(false);
    setFoePicked(null);
    mic.clear();
    top();
  }, [s.scene]);
  // another device of the game master moved on
  useEffect(() => {
    if (rolling && a?.id !== rolling.id) {
      clearTimeout(rollTimer.current);
      setRolling(null);
    }
  }, [a?.id]);
  useEffect(() => () => clearTimeout(rollTimer.current), []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setPanel('');
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', light ? '#eef2fa' : '#0a0f26');
  }, [light]);

  const adjust = (patch: Partial<Action>) => a && store.do({ type: 'adjust', id: a.id, patch });
  const act = (text: string, name = who, example?: number) => {
    if (!text.trim()) return field.current?.focus();
    store.do({ type: 'act', id: uid(), at: Date.now(), who: name, text, example });
    setInput('');
    setIdea(null);
    mic.clear();
    field.current?.blur();
    top();
  };
  const roll = (n: number, ms: number, phoneId?: string) => {
    if (!a) return;
    clearTimeout(rollTimer.current);
    // from here on this text is on screen, also when an answer arrives while the die is still rolling
    const source = a.ai.status === 'ready' && a.die == null ? 'ai' : a.source;
    const done = () => {
      setRolling(null);
      store.do({ type: 'roll', id: a.id, n, phone: phoneId, source });
      top();
    };
    if (isStill()) return done();
    setRolling({ id: a.id, n, from: performance.now(), ms });
    rollTimer.current = window.setTimeout(done, ms);
  };
  const finish = (apply: boolean) => {
    if (!a) return;
    store.do({ type: 'finish', id: a.id, apply, note: uid() });
    setPicked(a.who);
    setAgain(false);
    top();
  };
  const tellTwist = (x: (typeof scene.ideas)[number]) => store.do({ type: 'twist', read: [...x.lines, x.question] });
  const nextIdea = () => {
    const id = uid();
    setIdea({ i: idea ? idea.i + 1 : s.turn, id, own: false });
    setRead(-1);
    if (s.ai) store.do({ type: 'idea', id, at: Date.now() });
    tellTwist(ideas[(idea ? idea.i + 1 : s.turn) % ideas.length]!);
    top();
  };
  const pickHero = (name: string) => {
    setPicked(name);
    setFoePicked(null);
    if (a && a.die == null) store.do({ type: 'who', id: a.id, who: name });
  };
  const pickFoe = (i: number) => {
    setFoePicked(foePicked === i ? null : i);
    if (a && a.die == null) adjust({ foe: i });
  };

  // nobody who lies in the snow does anything any more
  const beaten = scene.foes.filter((f, i) => foes[i] === 0).map((f) => f.name);
  const standing = scene.ideas.filter((x) => !beaten.some((n) => x.lines.join(' ').includes(n) || x.question.includes(n)));
  const ideas = standing.length ? standing : scene.ideas;
  const fromHelper = idea && s.idea?.id === idea.id ? s.idea : null;
  const shownIdea = idea && (idea.own && fromHelper?.idea ? fromHelper.idea : ideas[idea.i % ideas.length]!);
  const damageOn =
    !!a &&
    !!outcome &&
    (a.foeTurn ? outcome.result === 's' : outcome.result !== 's' && (!!a.heal || (a.skill === 'Angriff' && a.foe != null)));
  const drops = !!a && !!outcome?.effect?.self && (s.hp[a.who] ?? 0) + outcome.effect.self <= 0;
  // whoever has no hit points left after this
  const falls = (a?.key != null || a?.example != null ? [] : (outcome?.effect?.foes ?? []))
    .filter(([i, by]) => foes[i]! > 0 && foes[i]! + by <= 0)
    .map(([i]) => scene.foes[i]!.name)
    .slice(0, 6);
  const fall = falls.length
    ? [
        `${new Intl.ListFormat('de').format(falls)} ${falls.length > 1 ? 'geben' : 'gibt'} auf und ${falls.length > 1 ? 'stehen' : 'steht'} nicht mehr auf.`,
      ]
    : [];
  const down = useMemo(() => heroDown(adv, s), [adv, s]);
  const wakeUp = () => {
    for (const h of heroes) store.do({ type: 'hp', who: h.name, by: Math.ceil(h.hp / 2) });
  };
  const counter = scene.counter;
  const done = s.counters[s.scene] ?? 0;

  return (
    <div class={`rw a-${art} s-${phase}${light ? ' light' : ''}${outcome ? ' r-' + outcome.result : ''}`} ref={root}>
      <Stage art={art} light={light} far={phase === 'ask' || phase === 'tell'} />
      <div class="dim" aria-hidden="true" />
      <header>
        <div class="logo">
          <Logo />
          <b>Roll with It</b>
        </div>
        <nav aria-label="Szenen">
          {adv.scenes.map((x, i) => (
            <button
              key={i}
              class={'sg' + (i === s.scene ? ' on' : i < s.scene ? ' past' : '')}
              aria-current={i === s.scene ? 'step' : undefined}
              aria-label={x.name}
              title={x.name}
              onClick={() => i !== s.scene && store.do({ type: 'scene', scene: i })}
            >
              <i />
              <span>{x.name}</span>
            </button>
          ))}
        </nav>
        <div class="rechts">
          <p class="uhr">
            <b>{clock.now}</b> {clock.left}
          </p>
          <button
            class={s.ai ? 'sw on' : 'sw'}
            role="switch"
            aria-checked={s.ai}
            aria-label="Hilfe von der KI"
            onClick={() => store.do({ type: 'ai', on: !s.ai })}
          >
            <i aria-hidden="true" class={s.ai && !view.helpers.length ? 'leer' : ''} />
            <span>{!s.ai ? 'KI aus' : (view.helpers[0] ?? (view.helpElsewhere === null ? 'Keine KI-Hilfe' : 'KI im anderen Spiel'))}</span>
          </button>
          <button
            class="ib"
            aria-label="Merkzettel"
            aria-expanded={panel === 'notes'}
            onClick={() => setPanel(panel === 'notes' ? '' : 'notes')}
          >
            <NoteIcon />
            {s.notes.length > 0 && <em>{s.notes.length}</em>}
          </button>
          <button
            class="ib"
            aria-label="Tisch einrichten"
            aria-expanded={panel === 'table'}
            onClick={() => setPanel(panel === 'table' ? '' : 'table')}
          >
            <TableIcon />
          </button>
          <button class="ib" aria-label={light ? 'Dunkle Ansicht' : 'Helle Ansicht'} onClick={() => setLight(!light)}>
            <ThemeIcon />
          </button>
        </div>
      </header>
      {store.problem && (
        <p class="weg" role="alert">
          {store.problem}{' '}
          <button class="link" onClick={() => store.clearProblem()}>
            Verstanden
          </button>
        </p>
      )}
      {!store.up && <p class="weg">Keine Verbindung zum Server. Du kannst weitermachen, es wird nachgetragen.</p>}

      {view.practice && (
        <p class="weg uebt">
          Du übst gerade, dein richtiger Abend liegt sicher beiseite.{' '}
          <a class="link" href="/uebung" target="uebung">
            Zum Chatroom
          </a>
        </p>
      )}

      {panel === 'notes' && (
        <aside class="memo">
          <h2>Merkzettel</h2>
          <div class="liste">
            {s.notes.map((n) => (
              <div key={n.id} class={n.fresh ? 'nt neu' : 'nt'}>
                <p>{n.text}</p>
                <button aria-label={`Notiz löschen: ${n.text}`} onClick={() => store.do({ type: 'noteDel', id: n.id })}>
                  ×
                </button>
              </div>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (note.trim()) store.do({ type: 'note', id: uid(), text: note });
              setNote('');
            }}
          >
            <input
              id="notiz"
              aria-label="Neue Notiz"
              placeholder="Notiz, dann Enter"
              maxLength={300}
              autocomplete="off"
              value={note}
              onInput={(e) => setNote(e.currentTarget.value)}
            />
          </form>
        </aside>
      )}
      {panel === 'table' && <TablePanel adv={adv} s={s} view={view} store={store} close={() => setPanel('')} out={out} />}

      <main ref={main}>
        <section class="text" aria-live="polite">
          {phase === 'open' && (
            <>
              <p class="lab">
                {ended
                  ? adv.scenes[s.scene + 1]
                    ? 'Die Szene ist geschafft'
                    : 'Das Abenteuer ist geschafft'
                  : down
                    ? 'Jemand braucht Hilfe'
                    : seen
                      ? 'Es geht weiter. Wer macht was?'
                      : 'So fängt die Szene an'}
              </p>
              <h1>{scene.name}</h1>
              {last && !again && (
                <p class="war">
                  <span>{last.text}</span>
                  <button class="mini" onClick={() => store.do({ type: 'undo', id: last.id })}>
                    <UndoIcon />
                    <span>Rückgängig</span>
                  </button>
                </p>
              )}
              {down && !ended && (
                <>
                  <Lines lines={down.lines} read={read} setRead={setRead} />
                  {!down.name && (
                    <>
                      <p class="q">Ihr wacht langsam auf. Was macht ihr als Erstes?</p>
                      <button class="solid gap" onClick={wakeUp}>
                        Alle mit halben Trefferpunkten aufwachen lassen
                      </button>
                    </>
                  )}
                </>
              )}
              {down?.name && !ended && (
                <>
                  <p class="q">{down.name} liegt am Boden. Wer hilft?</p>
                  <p class="hin">
                    Ein Heiltrank oder Heilzauber klappt ohne Wurf. Schreib zum Beispiel: Ich gebe {down.name} einen Heiltrank.
                  </p>
                </>
              )}
              {ended && (
                <>
                  <Lines lines={ended.lines} read={read} setRead={setRead} />
                  <p class="q">{ended.question}</p>
                  {adv.scenes[s.scene + 1] && (
                    <button class="solid gap" onClick={() => store.do({ type: 'scene', scene: s.scene + 1 })}>
                      Weiter zu „{adv.scenes[s.scene + 1]!.name}“
                    </button>
                  )}
                </>
              )}
              {!seen && !ended && !down && <Lines lines={scene.open} read={read} setRead={setRead} />}
              {!ended && (
                <dl>
                  {scene.facts.map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {seen && !ended && (
                <div class="weiter2">
                  <button class="mini" onClick={() => setAgain(true)}>
                    Szenenanfang noch einmal zeigen
                  </button>
                  {adv.scenes[s.scene + 1] && (
                    <button class="mini" onClick={() => store.do({ type: 'scene', scene: s.scene + 1 })}>
                      Nächste Szene: {adv.scenes[s.scene + 1]!.name}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
          {phase === 'help' && shownIdea && (
            <>
              <p class="lab">Das passiert plötzlich</p>
              <Lines lines={shownIdea.lines} read={read} setRead={setRead} />
              <p class="q">{shownIdea.question}</p>
              <div class="art">
                <button
                  class="mini"
                  onClick={() => {
                    setIdea(null);
                    setRead(-1);
                  }}
                >
                  Zurück zur Szene
                </button>
                {fromHelper?.idea && !idea!.own && (
                  <button
                    class="mini neu"
                    onClick={() => {
                      setIdea({ ...idea!, own: true });
                      tellTwist(fromHelper.idea!);
                      setRead(-1);
                    }}
                  >
                    Einfall von {fromHelper.by} ist da
                  </button>
                )}
              </div>
            </>
          )}
          {phase === 'ask' && (
            <AskView
              key={a!.id}
              adv={adv}
              scene={scene}
              a={a!}
              hp={s.hp[a!.who] ?? 1}
              adjust={adjust}
              edit={() => (setInput(a!.text), field.current?.focus())}
            />
          )}
          {phase === 'tell' && (
            <TellView
              heroes={heroes}
              falls={fall}
              won={falls.length >= foes.filter((hp) => hp > 0).length}
              adv={adv}
              scene={scene}
              a={a!}
              telling={telling}
              setTelling={setTelling}
              adjust={adjust}
            />
          )}
          {a?.spends && <Spend adv={adv} s={s} a={a} />}
          {a && <Helper a={a} at={s.ai} />}
        </section>
        {a && !a.sure && <Ring adv={adv} scene={scene} a={a} rolling={rolling} phone={phone} light={light} roll={roll} />}
      </main>

      <footer>
        <div class="gr1" role="group" aria-label="Wer handelt?">
          {heroes.map((h) => (
            <Token
              key={h.name}
              name={h.name}
              portrait={h.portrait}
              hp={s.hp[h.name] ?? h.hp}
              max={h.hp}
              on={h.name === who}
              pick={() => pickHero(h.name)}
              mark={markOf(s, h.name)}
              change={(by) => store.do({ type: 'hp', who: h.name, by })}
            />
          ))}
        </div>
        {phase === 'tell' && a && outcome ? (
          <div class="mitte folge">
            <div class="was">
              <p>
                {outcome.after}
                {damageOn && a.die === 20 && ' Eine 20 verdoppelt die Schadenswürfel.'}
                {drops && ` ${a.who} geht zu Boden.`}
              </p>
              {damageOn && (
                <label>
                  <span>
                    {a.heal ? 'Heilung' : 'Schaden'} {diceText(damageDice(adv, scene, a))}
                    {!a.foeTurn && !a.heal && (outcome.result === 'h' || a.all) && ', zählt halb'}
                  </span>
                  <input
                    id="schaden"
                    inputMode="numeric"
                    autocomplete="off"
                    placeholder={String(damageOf(adv, scene, a))}
                    value={a.damage ?? ''}
                    onInput={(e) => {
                      const n = parseInt(e.currentTarget.value, 10);
                      adjust({ damage: Number.isNaN(n) ? null : Math.max(0, Math.min(999, n)) });
                    }}
                  />
                  <button
                    type="button"
                    class="mini rund"
                    aria-label={a.heal ? 'Heilung würfeln' : 'Schaden würfeln'}
                    title={a.heal ? 'Heilung würfeln' : 'Schaden würfeln'}
                    onClick={() => {
                      const d = damageDice(adv, scene, a);
                      let sum = d.plus;
                      for (let i = 0; i < d.count; i++) sum += dice(d.faces);
                      adjust({ damage: Math.max(1, sum) });
                    }}
                  >
                    <D20Icon />
                  </button>
                </label>
              )}
            </div>
            <div class="tun">
              <button class="mini" onClick={() => finish(false)}>
                Ohne Folge
              </button>
              <button class="solid" onClick={() => finish(true)}>
                Übernehmen und weiter
              </button>
            </div>
          </div>
        ) : (
          <div class="mitte">
            {phase === 'open' && !ended && (
              <div class="exs">
                {scene.examples.map(
                  (e, i) =>
                    !s.used.some((u) => u.text === e.text) && (
                      <button key={i} class="mini" onClick={() => act(e.text, e.who, i)}>
                        {e.who}: „{e.text}“
                      </button>
                    ),
                )}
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
            {phone && !rolling && (
              <button class="mini hdy" onClick={() => roll(phone.n, 520, phone.id)}>
                <PhoneIcon />
                <span>
                  {phone.who} hat {phone.both ? phone.both.join(' und ') : 'eine ' + phone.n} gewürfelt
                </span>
                <b>Übernehmen</b>
              </button>
            )}
            {!a && early && (
              <p class="hoer">
                <PhoneIcon />
                <span>
                  {early.who} hat schon gewürfelt: {early.label}, {early.n}. Schreib auf, was {early.who} vorhat, dann kannst du den Wurf
                  übernehmen.
                </span>
              </p>
            )}
            <form
              class={'inp' + (mic.state === 'on' ? ' hoert' : '')}
              onSubmit={(e) => {
                e.preventDefault();
                act(input);
              }}
            >
              <input
                id="vorhaben"
                ref={field}
                aria-label="Was hat die Figur vor?"
                autocomplete="off"
                enterKeyHint="go"
                maxLength={500}
                placeholder={`Was hat ${who} vor?`}
                value={input}
                onInput={(e) => setInput(e.currentTarget.value)}
              />
              {view.ears === 'ready' && (
                <button
                  type="button"
                  class={'mik' + (mic.state === 'on' ? ' an' : '')}
                  aria-label={mic.state === 'on' ? 'Aufnahme beenden' : 'Mit dem Mikrofon mitschreiben'}
                  aria-pressed={mic.state === 'on'}
                  disabled={mic.state === 'busy'}
                  onClick={mic.toggle}
                >
                  {mic.state === 'on' ? <StopIcon /> : <MicIcon />}
                </button>
              )}
              <button class="pri" aria-label="Los">
                <SendIcon />
              </button>
            </form>
            {!a && (
              <button class="mini idee" aria-label={idea ? 'Etwas anderes' : 'Mir fällt nichts ein'} onClick={nextIdea}>
                <SparkIcon />
                <span>{idea ? 'Etwas anderes' : 'Mir fällt nichts ein'}</span>
              </button>
            )}
            {a && (
              <button class="mini idee weiter" onClick={() => finish(false)}>
                Abbrechen
              </button>
            )}
          </div>
        )}
        <div class="gr2">
          {counter && (
            <div class="bells" role="group" aria-label={counter.name}>
              {Array.from({ length: counter.max }, (_, i) => (
                <button
                  key={i}
                  class={i < done ? 'bl on' : 'bl'}
                  aria-label={`${counter.name}: ${i + 1}`}
                  title={`${counter.name}: ${done} von ${counter.max}`}
                  onClick={() => store.do({ type: 'counter', to: done === i + 1 ? i : i + 1 })}
                >
                  <BellIcon />
                </button>
              ))}
            </div>
          )}
          {scene.foes.length > 0 && (
            <>
              {!ended && (
                <button class="mini dran" onClick={() => (store.do({ type: 'foeTurn', id: uid(), at: Date.now() }), setIdea(null), top())}>
                  Gegner ist dran
                </button>
              )}
              <div class="foes" role="group" aria-label="Gegner">
                {scene.foes.map((f, i) => (
                  <Token
                    key={i}
                    name={f.name}
                    portrait={f.portrait}
                    hp={foes[i] ?? f.hp}
                    max={f.hp}
                    big={scene.foes.length === 1}
                    badge={scene.foes.length === 1 ? undefined : (f.name.match(/\d+$/)?.[0] ?? f.name[0])}
                    on={foePicked === i || (phase === 'ask' && a!.foe === i)}
                    pick={() => pickFoe(i)}
                    change={(by) => store.do({ type: 'foeHp', scene: s.scene, foe: i, by })}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </footer>
    </div>
  );
}

/** What the plan uses up, and whether there is anything left of it. */
function Spend({ adv, s, a }: { adv: Adventure; s: State; a: Action }) {
  const talent = heroOf(adv, a.who).talents.find((t) => t.name === a.spends);
  if (!talent) return null;
  const left = talent.uses - (s.uses[a.who + '|' + talent.name] ?? 0);
  return (
    <p class={left > 0 ? 'rest' : 'rest leer'}>
      {left > 0 ? `Verbraucht ${talent.name}, danach noch ${left - 1} übrig.` : `${talent.name} ist bei ${a.who} schon verbraucht.`}
    </p>
  );
}

function Live({ out }: { out: () => void }) {
  const store = useStore(out);
  const s = store.state;
  if (!s || !store.adventure) return <p class="lade">Einen Moment …</p>;
  // a rehearsal is another table: half a sentence from the real evening does not belong there
  return <Table key={String(store.view?.practice)} store={store} adv={store.adventure} s={s} out={out} />;
}

const REASONS = new Map(
  Object.entries({
    abgelaufen: 'Die Anmeldung hat zu lange gedauert. Bitte noch einmal versuchen.',
    nicht_erlaubt: 'Dieses Konto darf hier nicht leiten.',
    fehler: 'Die Anmeldung mit dem Konto hat nicht geklappt. Mit dem Code kommst du trotzdem hinein.',
  }),
);
/** Why the way over the account did not work; said once, a reload does not repeat it. */
const query = new URLSearchParams(location.search);
const reason = query.get('anmeldung');
const refused = REASONS.get(reason ?? '') ?? '';
if (reason || query.has('spiele')) history.replaceState(null, '', location.pathname);

/** `back`: somebody with the code asks for more games, and for those an account is needed. */
function Gate({ setUp, account, done, back }: Pick<Entry, 'setUp' | 'account'> & { done: () => void; back?: boolean }) {
  const [first, setFirst] = useState(!setUp);
  const [byCode, setByCode] = useState(!account);
  const [error, setError] = useState(refused);
  const [busy, setBusy] = useState(false);
  const send = async (e: Event) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget as HTMLFormElement);
    setBusy(true);
    setError('');
    try {
      const code = String(data.get('code') ?? '');
      if (first) await api('/api/lead/setup', { setup: data.get('setup'), code });
      else await api('/api/lead/login', { code });
      done();
    } catch (x) {
      setError(x instanceof ApiError ? x.message : sayError(x));
      setBusy(false);
    }
  };
  return (
    <div class="rw tor">
      <Stage art="village" light={false} far={false} />
      <div class="dim" aria-hidden="true" />
      <form onSubmit={send}>
        <div class="logo">
          <Logo />
          <b>Roll with It</b>
        </div>
        <h1>{first && byCode ? 'Dein Leitungscode' : 'Für die Spielleitung'}</h1>
        <p>
          {!byCode
            ? back
              ? 'Mehrere Spiele gibt es nur mit einem Konto.'
              : 'Hier stehen alle Geheimnisse des Abends.'
            : first
              ? 'Leg fest, womit du dich hier anmeldest. Den Einrichtungscode findest du dort, wo die App eingerichtet wurde.'
              : 'Hier stehen alle Geheimnisse des Abends. Melde dich mit deinem Leitungscode an.'}
        </p>
        {byCode && first && (
          <label>
            <span>Einrichtungscode</span>
            <input name="setup" autocomplete="off" autocapitalize="characters" required />
          </label>
        )}
        {byCode && (
          <label>
            <span>{first ? 'Neuer Leitungscode, mindestens 6 Zeichen' : 'Leitungscode'}</span>
            <input
              name="code"
              type="password"
              autocomplete={first ? 'new-password' : 'current-password'}
              minLength={first ? 6 : 1}
              required
            />
          </label>
        )}
        {error && (
          <p class="fehler" role="alert">
            {error}
          </p>
        )}
        {byCode ? (
          <button key="send" class="solid" disabled={busy}>
            {first ? 'Festlegen' : 'Anmelden'}
          </button>
        ) : (
          <a key="account" class="solid" href={account!.url}>
            Mit {account!.label} anmelden
          </a>
        )}
        {account &&
          (byCode ? (
            <a key="other" class="link" href={account.url}>
              Mit {account.label} anmelden
            </a>
          ) : (
            <button key="way" type="button" class="link" onClick={() => (setByCode(true), setError(''))}>
              {setUp ? 'Mit Leitungscode anmelden' : 'Mit Einrichtungscode beginnen'}
            </button>
          ))}
        {byCode && setUp && (
          <button key="first" type="button" class="link" onClick={() => (setFirst(!first), setError(''))}>
            {first ? 'Zurück zur Anmeldung' : 'Code vergessen?'}
          </button>
        )}
        {back ? (
          <button key="back" type="button" class="link" onClick={done}>
            Zurück zum offenen Spiel
          </button>
        ) : (
          <a class="link" href="/">
            Ich spiele mit
          </a>
        )}
      </form>
    </div>
  );
}

/** Every account has its own games; this is the way from one to another. */
function Games({ entry, done, again }: { entry: Entry; done: () => void; again: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState('');
  const list = entry.games ?? [];
  const send = async (path: string, body: object, then: () => void) => {
    setBusy(true);
    setError('');
    try {
      await api(path, body);
      then();
    } catch (x) {
      setError(sayError(x));
      setBusy(false);
    }
  };
  return (
    <div class="rw tor">
      <Stage art="village" light={false} far={false} />
      <div class="dim" aria-hidden="true" />
      <div class="spiele">
        <div class="logo">
          <Logo />
          <b>Roll with It</b>
        </div>
        <h1>Deine Spiele</h1>
        {!list.length && <p>Noch leitest du hier kein Spiel. Ein neues beginnt mit dem kleinen Abenteuer zum Üben.</p>}
        <ul>
          {list.map((g) => (
            <li key={g.id}>
              <button class="auf" disabled={busy || g.title === null} onClick={() => send('/api/account/open', { id: g.id }, done)}>
                <b>{g.title ?? 'Nicht lesbar'}</b>
                <span>
                  {g.open
                    ? 'Gerade offen'
                    : g.created
                      ? 'Angelegt am ' + new Date(g.created).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })
                      : 'Das erste Spiel'}
                </span>
              </button>
              {g.created &&
                (sure === g.id ? (
                  <span class="sicher">
                    Für immer löschen?
                    <button class="mini" disabled={busy} onClick={() => send('/api/account/delete', { id: g.id }, again)}>
                      Ja, löschen
                    </button>
                    <button class="mini" onClick={() => setSure('')}>
                      Nein
                    </button>
                  </span>
                ) : (
                  <button class="link" aria-label={`${g.title ?? 'Nicht lesbares Spiel'} löschen`} onClick={() => setSure(g.id)}>
                    Löschen
                  </button>
                ))}
            </li>
          ))}
        </ul>
        {error && (
          <p class="fehler" role="alert">
            {error}
          </p>
        )}
        <button class="solid" disabled={busy} onClick={() => send('/api/account/new', {}, done)}>
          Neues Spiel
        </button>
        {entry.free && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send('/api/account/claim', { code: new FormData(e.currentTarget).get('code') }, done);
            }}
          >
            <label>
              <span>Hier läuft schon ein Spiel mit Leitungscode. Gib ihn ein, dann gehört es zu deinem Konto.</span>
              <input name="code" type="password" autocomplete="current-password" required />
            </label>
            <button class="mini" disabled={busy}>
              Spiel übernehmen
            </button>
          </form>
        )}
        {entry.in && (
          <button class="link" onClick={done}>
            Zurück zum offenen Spiel
          </button>
        )}
        <button class="link" onClick={() => send('/api/lead/logout', {}, done)}>
          Abmelden
        </button>
      </div>
    </div>
  );
}

function App() {
  const [status, setStatus] = useState<Entry | null>(null);
  const [failed, setFailed] = useState(false);
  const [list, setList] = useState(query.has('spiele'));
  const check = () => {
    setStatus(null);
    api<Entry>('/api/lead/status').then(
      (v) => (setFailed(false), setStatus(v)),
      () => {
        setFailed(true);
        setTimeout(check, 3000);
      },
    );
  };
  useEffect(check, []);
  if (!status) return <p class="lade">{failed ? 'Der Server antwortet nicht. Ich versuche es weiter.' : 'Einen Moment …'}</p>;
  if (status.games && (list || !status.in)) {
    // a game was opened: from now on the page shows it, until somebody asks for the list again
    return <Games entry={status} again={check} done={() => (setList(false), check())} />;
  }
  if (status.in && !(list && status.account)) return <Live out={check} />;
  return (
    <Gate
      key={String(status.setUp)}
      setUp={status.setUp}
      account={status.account}
      back={status.in}
      done={() => (setList(false), check())}
    />
  );
}

render(<App />, document.getElementById('app')!);
