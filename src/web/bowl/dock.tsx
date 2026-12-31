/** The panel below the pitch: the open question, the picked figure, or whose turn it is. */
import { useEffect, useState } from 'preact/hooks';
import {
  type At, type Bowl, type BowlView, COMPASS, FACE, type Face, type Man, type Prompt, type Side, TEAM, type Way, badLineup, between, blitzWay, canBlock, canSecure,
  carrier, catchMod, catchable, beside, chance, foes, free, isBot, loose, manOf, nameOf, need, onField, passMod, pitchOf, power, range, ready, safe, spot, stat, team, unused, up,
  ways,
} from '../../shared/bowl.ts'; // prettier-ignore
import { blockDie, die } from '../paint/bowl.js';
import { type Act, Crest, Html, type Look, Medal, Title, Token, Tray, Values, marksOf, where } from './parts.tsx';
import { MARKS } from '../../shared/bowl.ts';

export type Mode = '' | 'pass' | 'hand' | 'put' | 'ball';
/** What a second tap or a button would do. */
export type Plan = { to: At } | { at: string } | null;
export interface Pick {
  id: string | null;
  mode: Mode;
  plan: Plan;
}
export const NOTHING: Pick = { id: null, mode: '', plan: null };

/** Whether somebody at this page may move this figure now. */
export function mayAct(b: Bowl, m: Man): boolean {
  if (!onField(m) || isBot(b, m.side)) return false;
  if (b.phase === 'setup') return false;
  if (b.phase === 'shift' || b.phase === 'charge') {
    const s = b.shift!;
    if (m.side !== s.side || (b.phase === 'charge' && m.done)) return false;
    return s.moved.includes(m.id) ? s.how !== 'step' : s.left > 0 && free(b, m);
  }
  return b.phase === 'play' && m.side === b.on && !m.done && m.down !== 'stunned';
}
export const mayBlock = (b: Bowl, m: Man, v: Man) => b.phase === 'play' && canBlock(m, v) && unused(m) && b.act !== m.id;
export const mayFoul = (b: Bowl, m: Man, v: Man) =>
  b.phase === 'play' &&
  !b.used.foul &&
  !(b.blitzed && b.act === m.id) &&
  up(m) &&
  onField(v) &&
  !!v.down &&
  v.side !== m.side &&
  beside(m, v);
const mayPass = (b: Bowl, m: Man) => b.phase === 'play' && carrier(b) === m && up(m) && !(b.blitzed && b.act === m.id);
export const mayHand = (b: Bowl, m: Man, to: Man) => to.side === m.side && to !== m && beside(m, to) && onField(to) && catchable(to);

const Button = ({ children, tap, main, off }: { children: preact.ComponentChildren; tap: () => void; main?: boolean; off?: boolean }) => (
  <button class={'gross' + (main ? ' v' : '')} disabled={off} onClick={tap}>
    {children}
  </button>
);
const Note = ({ children }: { children: preact.ComponentChildren }) => <p class="perg">{children && <span>{children}</span>}</p>;

// --- a question ---
const TYPED: Face[] = ['down', 'both', 'push', 'stumble', 'pow'];
const VALUE: Record<Face, number> = { down: 1, both: 2, push: 3, stumble: 5, pow: 6 };
/** For real dice: one tap for each die, the last one sends them. */
function Pad({ ask, look, send }: { ask: Prompt; look: Look; send: (v: string) => void }) {
  const [got, setGot] = useState<number[]>([]);
  const { n, sides } = ask.roll!;
  useEffect(() => setGot([]), [ask.id]);
  const add = (v: number) => {
    const all = [...got, v];
    if (all.length < n) setGot(all);
    else send(all.join());
  };
  const face = (v: number) => TYPED.find((f) => VALUE[f] === v)!;
  const picture = (v: number) => (sides === 'block' ? blockDie(face(v), FACE[face(v)]) : die(v));
  const [main, ...rest] = (ask.text ?? '').split('\n');
  const says = (
    <div class="wuerfel">
      {n > 1 &&
        Array.from({ length: n }, (_, i) =>
          got[i] ? <Html key={i} html={picture(got[i])} /> : <span key={i} class="platz" aria-label={`Würfel ${i + 1} fehlt`} />,
        )}
      <p>
        {main}
        <small>
          {rest.join(' ')}{' '}
          {sides === 8
            ? 'Tipp die Zahl vom W8 an.'
            : sides === 'block'
              ? 'Tipp an, was die Würfel zeigen.'
              : sides === 3
                ? 'Tipp an, was der W6 zeigt.'
                : 'Tipp an, was gefallen ist.'}
        </small>
      </p>
    </div>
  );
  const own = (
    <div class="kn-r">
      {got.length > 0 && <Button tap={() => setGot(got.slice(0, -1))}>Letzten weg</Button>}
      {ask.buttons?.map(([t, v]) => (
        <Button key={v} tap={() => send(v)}>
          {t}
        </Button>
      ))}
    </div>
  );
  if (sides === 8) {
    // the arrows point the way they point on this page
    const tall = look === 'hoch';
    const cells = [-1, 0, 1].flatMap((sy) => [-1, 0, 1].map((sx) => (tall ? [-sy, sx] : [sx, sy])));
    return (
      <div class="rose">
        <div class="kompass">
          {cells.map(([dx, dy], i) => {
            const v = COMPASS.findIndex(([x, y]) => x === dx && y === dy) + 1;
            if (!v) return <span key={i} class="nabe" />;
            const [r, c] = [Math.floor(i / 3) - 1, (i % 3) - 1];
            return (
              <button key={i} onClick={() => add(v)} aria-label={`W8 zeigt ${v}`}>
                <svg viewBox="0 0 24 24" style={{ transform: `rotate(${(Math.atan2(r, c) * 180) / Math.PI + 90}deg)` }} aria-hidden="true">
                  <path d="M12 0l6 7H6z" fill="currentColor" />
                </svg>
                {v}
              </button>
            );
          })}
        </div>
        <div>
          {says}
          {own}
        </div>
      </div>
    );
  }
  const values = sides === 'block' ? TYPED.map((f) => VALUE[f]) : Array.from({ length: sides }, (_, i) => i + 1);
  return (
    <>
      {says}
      <div class="tasten">
        {values.map((v) => (
          <button key={v} onClick={() => add(v)} aria-label={sides === 'block' ? FACE[face(v)] : String(v)}>
            {sides === 3 ? <b class="slab">{`${2 * v - 1}–${2 * v}`}</b> : <Html html={picture(v)} />}
          </button>
        ))}
      </div>
      {own}
    </>
  );
}
function Question({ b, ask, look, act }: { b: Bowl; ask: Prompt; look: Look; act: Act }) {
  const send = (value: string) => act({ type: 'answer', id: ask.id, value });
  if (ask.roll) return <Pad ask={ask} look={look} send={send} />;
  return (
    <>
      <Title ask={ask} />
      {(ask.text || ask.dice || ask.who) && <Tray b={b} ask={ask} pick={send} />}
      <div class="kn-r">
        {ask.buttons?.map(([t, v], i) => (
          <Button key={v} main={!i} tap={() => send(v)}>
            {t}
          </Button>
        ))}
      </div>
    </>
  );
}

// --- the picked figure ---
const percent = (...needs: number[]) => Math.round(needs.reduce((p, z) => p * ((7 - z) / 6), 1) * 100);
function rolls(w: Way) {
  const all = [
    w.dodges.length && `${w.dodges.length}× Ausweichen (${w.dodges.map((z) => z + '+').join(', ')})`,
    w.jumps.length && `${w.jumps.length}× Springen (${w.jumps.map((z) => z + '+').join(', ')})`,
    w.rushes && `${w.rushes}× Rennen`,
    w.pick && `Ball aufheben (${w.pick}+)`,
  ].filter(Boolean);
  return all.join(', ');
}
const diceText = (n: number, who: Side) => `${n === 1 ? '1 Würfel' : `${n} Würfel, ${TEAM[who].short} wählen`}`;
export function passText(b: Bowl, m: Man, to: At) {
  const r = range(b, m, to);
  if (!r) return null;
  const throwNeed = need(stat(m, 'pa'), passMod(b, m, to));
  const c = b.men.find((o) => onField(o) && o.x === to.x && o.y === to.y);
  const catcher = c && c !== m && c.side === m.side && catchable(c) ? c : undefined;
  const near = between(b, m, to).length;
  const catchNeed = catcher ? need(stat(catcher, 'ag'), catchMod(b, catcher)) : 0;
  return (
    `${r[0]} nach ${catcher ? nameOf(catcher) : spot(to)}: Werfen ${throwNeed}+` +
    (catcher ? `, Fangen ${catchNeed}+. Klappt zu ${percent(throwNeed, catchNeed)} %.` : '. Dort steht kein Fänger.') +
    (near ? ` ${near === 1 ? 'Ein Gegner kann' : `${near} Gegner können`} abfangen.` : '')
  );
}
interface Actions {
  text: preact.ComponentChildren;
  buttons: preact.ComponentChildren;
}
function actions(b: Bowl, m: Man, p: Pick, set: (p: Partial<Pick>) => void, act: Act, reach: Map<string, Way>): Actions {
  const { id } = m;
  const back = <Button tap={() => set({ mode: '', plan: null })}>Doch nicht</Button>;
  if (p.mode === 'put') return { text: `Tipp das neue Feld für ${nameOf(m)} an.`, buttons: back };
  if (p.mode === 'ball') return { text: 'Tipp an, wo der Ball liegt oder wer ihn hat.', buttons: back };
  if (b.unsure.includes(id)) {
    const twins = b.men.filter((o) => o !== m && o.side === m.side && o.kind === m.kind && onField(o) && b.unsure.includes(o.id));
    return {
      text: 'Auf dem Foto war diese Figur nicht sicher zu erkennen. Steht sie richtig?',
      buttons: (
        <>
          <Button main tap={() => act({ type: 'sure' })}>
            {b.unsure.length > 1 ? 'Alle stehen richtig' : 'Steht richtig'}
          </Button>
          <Button tap={() => set({ mode: 'put', plan: null })}>Umsetzen</Button>
          {twins.slice(0, 2).map((o) => (
            <Button key={o.id} tap={() => act({ type: 'swap', id, to: o.id })}>
              Ist Nr. {o.no}
            </Button>
          ))}
        </>
      ),
    };
  }
  if (b.phase === 'setup' && b.setup === m.side && !isBot(b, m.side)) {
    if (!ready(b, m.side).includes(m)) return { text: 'Kann diesen Drive nicht spielen.', buttons: null };
    return {
      text: 'Tipp ein Feld hinter der eigenen Linie an.',
      buttons: onField(m) ? <Button tap={() => act({ type: 'lay', id })}>Auf die Bank</Button> : null,
    };
  }
  if (!onField(m))
    return {
      text: { reserve: 'Wartet in der Reserve.', ko: 'K. o., wacht vor dem nächsten Anstoß auf 4+ auf.', out: `${m.fate || 'Verletzt'}.`, field: '' }[m.box],
      buttons: null,
    }; // prettier-ignore
  if (!mayAct(b, m)) {
    const text =
      b.phase === 'shift' || b.phase === 'charge'
        ? m.side === b.shift!.side && 'Darf sich jetzt nicht bewegen.'
        : b.phase === 'play' &&
          (m.side !== b.on
            ? 'Ist gerade nicht am Zug.'
            : isBot(b, m.side)
              ? 'Den führt die KI.'
              : m.done
                ? 'War in diesem Zug schon dran.'
                : m.down === 'stunned' && 'Stunned: setzt diesen Zug aus.');
    return { text: text || '', buttons: null };
  }
  if (b.phase === 'shift')
    return { text: b.shift!.how === 'step' ? 'Tipp ein Feld daneben an.' : 'Tipp ein Feld hinter der eigenen Linie an.', buttons: null };

  const stop = <Button tap={() => act({ type: 'done', id })}>Fertig</Button>;
  if (p.mode === 'pass') {
    if (!p.plan || !('to' in p.plan)) return { text: 'Tipp an, wohin der Ball soll.', buttons: back };
    const { to } = p.plan;
    return {
      text: passText(b, m, to),
      buttons: (
        <>
          <Button main tap={() => act({ type: 'pass', id, ...to })}>
            Passen
          </Button>
          {back}
        </>
      ),
    };
  }
  if (p.mode === 'hand') {
    const to = p.plan && 'at' in p.plan ? manOf(b, p.plan.at) : undefined;
    if (!to) return { text: 'Tipp einen Mitspieler direkt daneben an.', buttons: back };
    const z = need(stat(to, 'ag'), catchMod(b, to));
    return {
      text: `Übergabe an ${nameOf(to)}: Fangen ${z}+. Klappt zu ${percent(z)} %.`,
      buttons: (
        <>
          <Button main tap={() => act({ type: 'hand', id, to: to.id })}>
            Übergeben
          </Button>
          {back}
        </>
      ),
    };
  }
  if (p.plan && 'at' in p.plan) {
    const v = manOf(b, p.plan.at)!;
    if (v.down) {
      if (!mayFoul(b, m, v)) return { text: `${nameOf(v)} liegt.`, buttons: back };
      return {
        text: `Foul gegen ${nameOf(v)}: Rüstung ${stat(v, 'av')}+. Bei einem Pasch fliegt ${nameOf(m)} vom Platz und der Zug endet.`,
        buttons: (
          <>
            <Button main tap={() => act({ type: 'foul', id, to: v.id })}>
              Foulen
            </Button>
            {back}
          </>
        ),
      };
    }
    const w = blitzWay(b, m, v);
    const near = mayBlock(b, m, v);
    const k = power(b, m, v, w?.path.at(-1) ?? m);
    const how = w && rolls(w);
    return {
      text:
        `${near ? '' : 'Blitz gegen '}${nameOf(v)}: ${diceText(k.n, k.who)}. Stärke ${k.a} gegen ${k.v}.` +
        (w && !near && how ? ` Vorher ${how}, das klappt zu ${chance(w)} %.` : ''),
      buttons: (
        <>
          {near && (
            <Button main tap={() => act({ type: 'block', id, to: v.id })}>
              Blocken
            </Button>
          )}
          {w && (
            <Button main={!near} tap={() => act({ type: 'blitz', id, to: v.id })}>
              Blitzen
            </Button>
          )}
          {back}
        </>
      ),
    };
  }
  if (p.plan) {
    const { to } = p.plan;
    const w = reach.get(to.x + ',' + to.y);
    if (!w) return { text: 'So weit kommt er nicht.', buttons: back };
    const o = loose(b);
    const sure = o && o.x === to.x && o.y === to.y && b.phase === 'play' && canSecure(b, m);
    return {
      text: `Nach ${spot(to)}${safe(w) ? ', ohne Wurf.' : `: ${rolls(w)}. Klappt zu ${chance(w)} %.`}${sure ? ` Oder sichern: ${b.weather === 11 ? 3 : 2}+, danach ist er fertig.` : ''}`,
      buttons: (
        <>
          <Button main tap={() => act({ type: 'move', id, ...to })}>
            Laufen
          </Button>
          {sure && <Button tap={() => act({ type: 'secure', id })}>Ball sichern</Button>}
          {back}
        </>
      ),
    };
  }
  const has = carrier(b) === m;
  const near = foes(b, m, m.side).filter((v) => mayBlock(b, m, v));
  const lying = team(b, m.side === 'b' ? 'n' : 'b').find((v) => mayFoul(b, m, v));
  return {
    text: `${m.down ? 'Liegt. Tipp ein Feld an oder lass ihn aufstehen.' : near.length ? 'Tipp einen Gegner oder ein Feld an.' : 'Tipp ein Feld an.'} Orange heißt: mit Wurf.`,
    buttons: (
      <>
        {m.down === 'prone' && (
          <Button main tap={() => act({ type: 'stand', id })}>
            Aufstehen
          </Button>
        )}
        {mayPass(b, m) && !b.used.pass && <Button tap={() => set({ mode: 'pass', plan: null })}>Passen</Button>}
        {mayPass(b, m) && !b.used.hand && <Button tap={() => set({ mode: 'hand', plan: null })}>Übergeben</Button>}
        {!has && near[0] && (
          <Button main tap={() => set({ plan: { at: near[0]!.id } })}>
            Block gegen Nr. {near[0].no}
          </Button>
        )}
        {!has && lying && <Button tap={() => set({ plan: { at: lying.id } })}>Foul gegen Nr. {lying.no}</Button>}
        {stop}
      </>
    ),
  };
}
export const reachOf = (b: Bowl, m: Man | undefined) =>
  m && mayAct(b, m) && (b.phase === 'play' || b.phase === 'charge') ? ways(b, m) : new Map<string, Way>();

function Figure(p: {
  b: Bowl;
  m: Man;
  pick: Pick;
  busy: boolean;
  reach: Map<string, Way>;
  set: (p: Partial<Pick>) => void;
  act: Act;
  sheet: () => void;
}) {
  const { b, m, set } = p;
  const { text, buttons } = p.busy ? { text: '', buttons: null } : actions(b, m, p.pick, set, p.act, p.reach);
  return (
    <>
      <div class="kopf">
        <Medal m={m} />
        <div class="dat">
          <div class="oben">
            <div>
              <b>{nameOf(m)}</b>
              <small>
                {[where(m), ...marksOf(m).map((k) => MARKS[k]![0]), m.veteran === 'ready' && 'Veteran', carrier(b) === m && 'hat den Ball']
                  .filter(Boolean)
                  .join(', ')}
              </small>
            </div>
            <button class="werk" aria-label="Figur ändern" onClick={p.sheet}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round">
                <path d="M3 21L5 15 17 3 21 7 9 19ZM14 6L18 10" />
              </svg>
            </button>
            <button class="werk" aria-label="Schließen" onClick={() => set(NOTHING)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round">
                <path d="M5 5L19 19M19 5L5 19" />
              </svg>
            </button>
          </div>
          <Values m={m} />
        </div>
      </div>
      {text && <Note>{text}</Note>}
      <div class="kn-r">{buttons}</div>
    </>
  );
}

// --- nobody is picked ---
export interface DockProps {
  view: BowlView;
  look: Look;
  pick: Pick;
  reach: Map<string, Way>;
  set: (p: Partial<Pick>) => void;
  act: Act;
  sheet: (id: string) => void;
  open: (tab: string) => void;
  photo: () => void;
}
const Head = ({ side, title, text }: { side: Side; title: string; text: string }) => (
  <div class="kopf">
    <Crest side={side} />
    <p>
      <b class="slab">{title}</b>
      <small>{text}</small>
    </p>
  </div>
);
function Idle({ view, set, act, open, photo }: DockProps) {
  const { b, busy, reading } = view;
  const last = b.log.at(-1)?.t;
  if (busy) return <><Head side={b.on} title={TEAM[b.on].short} text={isBot(b, b.on) ? 'Die KI spielt …' : 'Einen Moment …'} /><Note>{last}</Note></>; // prettier-ignore
  if (b.phase === 'toss')
    return (
      <>
        <Head
          side="b"
          title={b.size === 'sevens' ? 'Blood Bowl Sevens' : 'Blood Bowl'}
          text={`${b.bot.length === 2 ? 'Die KI führt beide Teams' : b.bot ? `Die KI führt die ${TEAM[b.bot as Side].short}` : 'Zwei Spieler'}, ${b.virtual ? 'die App würfelt' : 'echte Würfel'}`}
        />
        <Note>Wer bekommt den ersten Ball?</Note>
        <div class="kn-r vier">
          <Button main tap={() => act({ type: 'toss', side: '' })}>
            Auslosen
          </Button>
          <Button tap={() => act({ type: 'toss', side: 'b' })}>Barons</Button>
          <Button tap={() => act({ type: 'toss', side: 'n' })}>Nightmares</Button>
          <Button tap={() => open('neu')}>Ändern</Button>
        </div>
      </>
    );
  if (b.phase === 'over')
    return (
      <>
        <Head side={b.score.n > b.score.b ? 'n' : 'b'} title="Abpfiff" text={`${b.score.b} : ${b.score.n}`} />
        <Note>{b.score.b === b.score.n ? 'Unentschieden.' : `${TEAM[b.score.b > b.score.n ? 'b' : 'n'].name} gewinnen.`}</Note>
        <div class="kn-r">
          <Button main tap={() => open('neu')}>
            Neues Spiel
          </Button>
          <Button tap={() => open('verlauf')}>Verlauf</Button>
        </div>
      </>
    );
  if (b.phase === 'setup' && b.setup && isBot(b, b.setup))
    return (
      <>
        <Head side={b.setup} title={`${TEAM[b.setup].short} stellen auf`} text="Die KI führt dieses Team" />
        <div class="kn-r">
          <Button main tap={() => act({ type: 'lineup' })}>
            Aufstellen
          </Button>
          <Button tap={() => act({ type: 'ready' })}>Weiter</Button>
        </div>
      </>
    );
  if (b.phase === 'setup' && b.setup) {
    const s = b.setup;
    const bank = ready(b, s).filter((m) => !onField(m));
    const bad = badLineup(b, s);
    return (
      <>
        <Head
          side={s}
          title={`${TEAM[s].short} stellen auf`}
          text={`${team(b, s).length} von ${Math.min(pitchOf(b).max, ready(b, s).length)} auf dem Feld, ${s === b.kicker ? 'treten' : 'bekommen'} den Ball`}
        />
        {bank.length > 0 ? (
          <div class="leute">
            {bank.map((m) => (
              <button key={m.id} aria-label={nameOf(m)} onClick={() => set({ ...NOTHING, id: m.id })}>
                <Token m={m} />
              </button>
            ))}
          </div>
        ) : (
          <Note>{bad || 'So passt es.'}</Note>
        )}
        {bank.length > 0 && team(b, s).length > 0 && bad && <small class="mut">{bad}</small>}
        <div class="kn-r">
          <Button main={!!bad} tap={() => act({ type: 'lineup' })}>
            Standard-Aufstellung
          </Button>
          <Button main={!bad} off={!!bad} tap={() => act({ type: 'ready' })}>
            Fertig
          </Button>
        </div>
      </>
    );
  }
  if (b.shift) {
    const { side, left, how } = b.shift;
    return (
      <>
        <Head side={side} title={`${TEAM[side].short} dürfen noch`} text={left === 1 ? '1 freier Spieler' : `${left} freie Spieler`} />
        <Note>
          {how === 'step'
            ? 'Jeder ein Feld weit.'
            : how === 'lay'
              ? 'Neu aufstellen, hinter der eigenen Linie.'
              : 'Loslaufen, einer davon darf blitzen.'}{' '}
          Tipp einen Spieler an.
        </Note>
        <div class="kn-r">
          <Button main tap={() => act({ type: 'endTurn' })}>
            Fertig, der Ball fällt
          </Button>
        </div>
      </>
    );
  }
  const waiting = team(b, b.on).filter((m) => !m.done && m.down !== 'stunned').length;
  const bot = isBot(b, b.on);
  const snap = (
    <Button off={reading} tap={photo}>
      {reading ? 'Foto wird gelesen …' : 'Foto vom Feld'}
    </Button>
  );
  return (
    <>
      <Head
        side={b.on}
        title={`${TEAM[b.on].short} am Zug`}
        text={waiting === 1 ? '1 Spieler war noch nicht dran' : `${waiting} Spieler waren noch nicht dran`}
      />
      <Note>{last || 'Tipp einen Spieler an.'}</Note>
      <div class="kn-r">
        {snap}
        {bot ? (
          <Button main tap={() => act({ type: 'botTurn' })}>
            KI spielt den Zug
          </Button>
        ) : (
          <Button main={!waiting} tap={() => act({ type: 'endTurn' })}>
            Zug beenden
          </Button>
        )}
      </div>
    </>
  );
}

export function Dock(p: DockProps) {
  const { view, pick } = p;
  const { b, ask } = view;
  const m = pick.id ? manOf(b, pick.id) : undefined;
  return (
    <section id="dock" aria-live="polite">
      {ask ? (
        <Question key={ask.id} b={b} ask={ask} look={p.look} act={p.act} />
      ) : m ? (
        <Figure key={m.id} {...{ b, m, pick, busy: view.busy, reach: p.reach, set: p.set, act: p.act }} sheet={() => p.sheet(m.id)} />
      ) : (
        <Idle {...p} />
      )}
    </section>
  );
}
