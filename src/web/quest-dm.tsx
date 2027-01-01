/** The page of the DM: everything in sight at once, one or two taps for what happens all the time, the rare things under "Mehr". */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { count, outcome, title } from '../shared/quest-dice.ts';
import { type Box, LAID, MORE_LAID, type Piece, fit, grows, labelOf, lay, ownName, wallsAt } from '../shared/quest-lay.ts';
import { abilitiesOf } from '../shared/quest-heroes.ts';
import { HIRED, MORE, SKILLS, skillsOf } from '../shared/quest-monsters.ts';
import {
  FIRST_BOX,
  type Fig,
  ITEMS,
  type Item,
  type Move,
  type QuestOp,
  type QuestView,
  RANKS,
  type Rank,
  STATES,
  diceOf,
  isOpen,
  movesLeft,
  attacked,
  firstTurn,
  lastAttack,
  nextTurn,
  nameOf,
  roomAt,
  sides,
  squareOf,
  squares,
  stacked,
  strikes,
  usesOf,
  openBlow,
  rankOf,
} from '../shared/quest.ts';
import { QUEST_PAGE, useStored } from './common.ts';

import { BlowDice, Result, Tally, hits, useFresh } from './quest-dice.tsx';
import { PingButton, PingText, usePointing } from './quest-ping.tsx';
import { type Hit, QuestMap, type Sq } from './quest-map.tsx';
import {
  Access,
  type Act,
  Adventures,
  Camera,
  Face,
  Field,
  History,
  Kinds,
  Levels,
  Lucks,
  NewGame,
  News,
  Pieces,
  RUBBLE,
  Saves,
  type Send,
  Shots,
  Sides,
  drawing,
  Wants,
  called,
  faceOf,
  faceOfKind,
  hasNews,
  hurt,
  mid,
  ownFace,
  speak,
  story,
  usePhotos,
  useStory,
  when,
} from './quest-parts.tsx';
import { dueNow, whenText } from '../shared/quest-script.ts';
import { roomText } from '../shared/quest-rooms.ts';
import { Bag, GiveCard, Loot } from './quest-goods.tsx';
import { Abilities, MoreHeroes } from './quest-heroes.tsx';
import { PicBar, PicList } from './quest-pics.tsx';
import { RoomCard } from './quest-rooms.tsx';
import { RuleSets } from './quest-rules.tsx';
import { NOW, topicsOf } from '../shared/quest-topics.ts';
import { Settings, askedTopic } from './settings.tsx';
import { EventCard, EventList, ScriptBar, UsesList } from './quest-script.tsx';
import { BackIcon, BookIcon, CameraIcon, Crest, DiceIcon, Divider, Setting, Sign, SwordIcon, Torch, TrimDefs } from './quest-trim.tsx';
import './quest.css';
import './quest-dm.css';
import { Order, Turns, Waits, leftOf } from './quest-online.tsx';
import { onlineOf } from '../shared/quest-online.ts';
import { type For, Mark, Words } from './quest-words.tsx';
import './quest-trim.css';

type Pick = { fig: string; moved?: boolean } | { item: string; at?: Sq } | { sq: Sq; x: number; y: number } | { wall: string } | null;
type Panel =
  | ''
  | 'wurf'
  | 'arten'
  | 'angriff'
  | 'werte'
  | 'koennen'
  | 'mehr'
  | 'zuege'
  | 'foto'
  | 'ablauf'
  | 'ereignis'
  | 'truhen'
  | 'geben'
  | 'dinge'
  | 'treffer'
  | 'raum'
  | 'folge';

const Icon = ({ d, name }: { d: string; name?: string }) => (
  <svg class={name} viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);
const DOOR = 'M6 21V8A6 6 0 0 1 18 8V21ZM3 21H21M14.500 13V14.500';
const brief = (kind: string) =>
  kind.replace('Anderes Monster', 'Anderes').replace('Abscheulichkeit', 'Abscheul.').replace('Schreckenskrieger', 'Krieger');
const Head = ({ f, rank }: { f: Fig; rank?: Rank }) => (
  <b class="fass">
    <Face name={faceOf(f)} />
    <Setting hero={f.side === 'held'} rank={rank} />
  </b>
);
const NOW_DM = [
  ...NOW,
  ['Würfel der App', 'Vorteil Glück Monster Spieler Wahrscheinlichkeit', 'd'] as const,
  ['Goldener Ring', 'Boss Miniboss Elite Krone Werte Spieler ausblenden', 'd'] as const,
  ['Wer ist dran?', 'Zug Zugfolge Reihenfolge zeigen'] as const,
];
const alive = (f: Fig) => f.hp > 0;

/** A figure in the overview: the picture picks it, the heart takes a point away. */
function Stone({
  f,
  rank,
  alone,
  on,
  turn,
  first,
  ask,
  pick,
  hit,
}: {
  f: Fig;
  rank: Rank;
  alone: boolean; // no other of its kind, so no number
  on: boolean;
  turn: boolean;
  first: boolean; // another kind begins here
  ask: boolean;
  pick: () => void;
  hit: () => void;
}) {
  const n = f.side === 'held' ? '' : ownFace(f) ? (!alone && /\d+$/.exec(f.name)?.[0]) || '' : f.short;
  const look = [on && 'an', !f.hp && 'tot', hurt(f) && 'weh', turn && 'zug', first && 'erst'].filter(Boolean).join(' ');
  return (
    <div class={`stein ${look}`}>
      <button
        class="wahlbild"
        aria-pressed={on}
        aria-label={[`${f.name} wählen`, ...(rank ? [RANKS[rank]] : []), ...(f.states ?? []), ...(ask ? ['zu prüfen'] : [])].join(', ')}
        onClick={pick}
      >
        <Head f={f} rank={rank} />
        {n && <i>{n}</i>}
        {!!f.states?.length && (
          <em>
            {f.states.map((s) => (
              <Sign key={s} s={s} />
            ))}
          </em>
        )}
        {ask && <u>?</u>}
        {f.side === 'held' && <span>{f.name}</span>}
      </button>
      <button class="ab" disabled={!f.hp} aria-label={`${f.name}: ein Punkt weniger, jetzt ${f.hp} von ${f.max}`} onClick={hit}>
        {f.hp ? (
          <>
            <span>−</span>
            <svg class="hz" viewBox="0 0 24 22" aria-hidden="true">
              <use href="#herz" />
            </svg>
            <b>{f.hp}</b>
          </>
        ) : (
          <small>{f.side === 'held' ? 'gefallen' : 'besiegt'}</small>
        )}
      </button>
    </div>
  );
}
const Count = ({
  label,
  n,
  min = 0,
  max = 20,
  step = 1,
  set,
}: {
  label: string;
  n: number;
  min?: number;
  max?: number;
  step?: number;
  set: (n: number, was: number) => void;
}) => {
  // taps that are faster than the server count from what is shown, not from what it knows
  const [ahead, setAhead] = useState<number | null>(null);
  const now = ahead ?? n;
  useEffect(() => {
    if (ahead === null) return;
    if (ahead === n) return setAhead(null);
    const t = setTimeout(() => setAhead(null), 1500);
    return () => clearTimeout(t);
  }, [ahead, n]);
  const to = (next: number) => next !== now && (setAhead(next), set(next, now));
  return (
    <div class="zahl">
      <span>{label}</span>
      <button aria-label={`${label}: weniger`} data-oft disabled={now <= min} onClick={() => to(Math.max(min, now - step))}>
        −
      </button>
      <Field
        aria-label={label}
        type="number"
        inputMode="numeric"
        value={String(now)}
        send={(v) => v !== '' && Number.isInteger(Number(v)) && to(Math.max(min, Math.min(max, Number(v))))}
      />
      <button aria-label={`${label}: mehr`} data-oft disabled={now >= max} onClick={() => to(Math.min(max, now + step))}>
        +
      </button>
    </div>
  );
};
const Line = ({ label, to, ...field }: { label: string; to?: For; value: string; send: (v: string) => void; [key: string]: unknown }) => (
  <label class="text">
    <span>{to ? <Mark to={to}>{label}</Mark> : label}</span>
    <Field {...field} />
  </label>
);
const Picture = ({ p }: { p: Piece }) => (
  <svg class="dingbild" viewBox={`0 0 ${p.w} ${p.h}`} aria-hidden="true">
    {p.kind === 'geroell' ? <path d={RUBBLE} fill="#a79f93" /> : <g dangerouslySetInnerHTML={{ __html: drawing(p) }} />}
  </svg>
);

export function Desk({ q, up, problem, act, send }: { q: QuestView; up: boolean; problem: string; act: Act; send: Send }) {
  const [light, setLight] = useStored('hell', false);
  const [mine, setMine] = useStored('mein-held', '');
  const [loud, setLoud] = useStored('vorlesen', false);
  const [fixed, setFixed] = useStored('kamera', true);
  const [pick, setPick] = useState<Pick>(null);
  const [chapter, setChapter] = useState(askedTopic ?? ''); // of the settings, where a link from the page of the host leads to
  const [asked, setPanel] = useState<Panel>(askedTopic === null ? '' : 'mehr');
  const [adding, setAdding] = useState(''); // kind of monster every tap puts down
  const [search, setSearch] = useState('');
  const [aim, setAim] = useState<{ id: string; to: string; attack: number; defend: number; plan?: string } | null>(null); // who attacks whom, before the dice fall
  const [spell, setSpell] = useState('');
  const [plus, setPlus] = useState<[number, number]>([0, 0]); // dice more or less for the next attack
  const [folded, setFolded] = useState<string[]>(() => q.figs.filter((f) => !f.hp).map((f) => f.id));
  const [more, setMore] = useState<'' | 'tot' | 'hid'>('');
  const [whole, setWhole] = useState(false);
  const [refit, setRefit] = useState(0);
  const [event, setEvent] = useState(''); // the one that is open
  const [good, setGood] = useState(''); // on its way to somebody
  const [spot, setSpot] = useState<Sq>([0, 0]); // a square of the room somebody looks around in
  const [first, setFirst] = useState(''); // the monster whose move comes next
  const [say, setSay] = useState<{ text: string; n: number } | null>(null);
  const [lens, setLens] = useState<'' | 'zwischendurch' | 'zug'>(''); // the camera is open, and for what
  const photos = usePhotos(q, send, fixed);
  const fresh = useFresh(q, 5000);
  const pointing = usePointing(act);
  const blow = openBlow(q);
  useStory(q, loud);

  const tell = (text: string) => setSay((s) => ({ text, n: (s?.n ?? 0) + 1 }));
  useEffect(() => {
    if (!say) return;
    const t = setTimeout(() => setSay(null), 2600);
    return () => clearTimeout(t);
  }, [say]);
  // what happened is said once the server has it, whoever did it
  const last = useRef({ step: q.undo?.id ?? 0, roll: q.rolls.at(-1)?.id });
  useEffect(() => {
    const [step, roll] = [q.undo?.id ?? 0, q.rolls.at(-1)?.id];
    if (roll !== last.current.roll) setSay(null);
    else if (step > last.current.step && !blow) tell(q.undo!.text);
    last.current = { step, roll };
  });
  // whoever fell stays in the list until the next round, so that nothing jumps under a finger
  useEffect(() => setFolded(q.figs.filter((f) => !f.hp).map((f) => f.id)), [q.round, q.run, q.plan?.id]);
  useEffect(() => {
    setFirst('');
    if (q.plan) (shut(), setRefit((n) => n + 1));
  }, [q.plan?.id]);
  // a thing that was just put down is picked, so that it can be pulled larger at once
  const before = useRef<Set<string> | null>(null);
  useEffect(() => {
    const made = before.current && q.items.find((i) => !before.current!.has(i.id));
    if (!made) return;
    before.current = null;
    setPick({ item: made.id });
  }, [q.items]);

  const read = (id: string) => (setPick(null), setAdding(''), setEvent(id), setPanel('ereignis'));
  const hand = (id: string) => (setPick(null), setAdding(''), setGood(id), setPanel('geben'));
  const around = (at: Sq) => (setPick(null), setAdding(''), setSpot(at), setPanel('raum'));
  const shut = () => (setPick(null), setPanel(''), setAdding(''), setPlus([0, 0]));
  const fig = pick && 'fig' in pick ? q.figs.find((f) => f.id === pick.fig) : undefined;
  const item = pick && 'item' in pick ? q.items.find((i) => i.id === pick.item) : undefined;
  const wall = pick && 'wall' in pick ? pick.wall : '';
  const sq = pick && 'sq' in pick ? pick.sq : null;
  const ground = sq ?? (pick && 'item' in pick ? pick.at : null) ?? (item && !item.edge && item.w * item.h === 1 ? item.at : null); // where something is put
  const opened = q.script.find((e) => e.id === event);
  const striker = q.figs.find((f) => f.id === aim?.id && f.hp > 0);
  const struck = q.figs.find((f) => f.id === aim?.to && f.hp > 0);
  const lost =
    (['werte', 'koennen', 'angriff'].includes(asked) && !fig && !item && !wall) ||
    (asked === 'ereignis' && !opened) ||
    (asked === 'treffer' && !(striker && struck));
  const panel = lost ? '' : asked;
  const busy = !!(fig || item || wall || sq || panel || adding);
  // once there is room below again, the overview is back at its top
  useEffect(() => {
    const el = document.querySelector('.dm main');
    if (!busy && el && el.scrollHeight - el.clientHeight < 130) el.scrollTo({ top: 0 });
  }, [busy]);

  // while turns are kept, the heroes stand in their order
  const heroes = q.figs.filter((f) => f.side === 'held').sort((a, b) => (q.turn ? 0 : Number(b.id === mine) - Number(a.id === mine)));
  const doorAt = (key: string) => q.items.find((i) => i.edge === key);
  const place = (s: Sq) => (roomAt(q.board, ...s) < 0 ? 'Gang' : 'Raum');
  const solid = (at: Sq) =>
    q.blocks.includes(at.join()) || q.items.some((i) => !i.edge && ITEMS[i.kind]![2] && squares(i).some((s) => s.join() === at.join()));

  const set = (f: Fig, to: Extract<QuestOp, { type: 'set' }>['to']) => act({ type: 'set', id: f.id, to });
  const points = (f: Fig, by: number) => act({ type: 'hp', id: f.id, by });
  const alter = (i: Item, to: Partial<Item>) => act({ type: 'itemset', id: i.id, to });
  const undone = useRef({ id: 0, until: 0 });
  const undo = () => {
    // a second tap before the answer would ask for the same step
    if (!q.undo || (undone.current.id === q.undo.id && performance.now() < undone.current.until)) return;
    undone.current = { id: q.undo.id, until: performance.now() + 1500 };
    act({ type: 'undo', id: q.undo.id });
    tell(`Zurück: ${q.undo.text}`);
  };
  const choose = (id: string) => (setAdding(''), setPanel(''), setPlus([0, 0]), setPick({ fig: id }));
  const put = (kind: string, at?: Sq) => act({ type: 'add', side: 'monster', kind, at });
  const reveal = (at: Sq, on: boolean, one = false) => {
    act({ type: 'reveal', at, on, one });
    if (on) setRefit((n) => n + 1);
    // words that belong to the room are there at once
    if (on && !one && q.rooms.some((r) => r.see && r.see === roomText(q, at).see)) around(at);
    else setPick(null);
  };
  /** Whatever a photo left open, by its name in `unsure`. */
  const visit = (id: string) => {
    setPanel('');
    setAdding('');
    if (q.figs.some((f) => f.id === id)) return choose(id);
    const i = q.items.find((o) => o.id === id);
    if (i) return setPick(i.edge ? { wall: i.edge } : { item: id });
    if (q.doors.includes(id)) return setPick({ wall: id });
    const at = id.split(',').map(Number) as Sq;
    setPick({ sq: at, x: at[0] + 0.5, y: at[1] + 0.5 });
  };
  /** One question is answered, here comes the next. */
  const settle = (id: string, op: QuestOp) => {
    act(op);
    const next = q.unsure.find((u) => u !== id);
    if (next) visit(next);
    else shut();
  };
  const check = (id: string, ok: boolean, closed = false) => settle(id, { type: 'check', id, ok, shut: closed });

  const foes = (f: Fig) =>
    q.figs
      .filter((o) => o.side !== f.side && !o.hid && alive(o) && o.at)
      .map((o) => ({
        o,
        d: f.at ? Math.abs(o.at![0] - f.at[0]) + Math.abs(o.at![1] - f.at[1]) : 99,
        by: !!f.at && strikes(q, f, f.at, o.at!),
      }))
      .sort((a, b) => Number(b.by) - Number(a.by) || a.d - b.d);
  /** `sure`: the button said already who attacks whom. */
  const fight = (f: Fig, foe: Fig, sure = false) => {
    // attacked by hand, but as planned: that is this move
    const move = left.find((m) => m.id === f.id && m.target === foe.id && [m.from.join(), m.to.join()].includes(f.at?.join() ?? ''));
    const from = move?.first === 'ziehen' ? move.to : f.at;
    const [a, d] = plus;
    const dice = {
      attack: Math.max(1, Math.min(12, diceOf(q, f, from, foe.at) + a)),
      defend: Math.max(0, Math.min(12, foe.defend + d)),
    };
    shut();
    if (blow) return tell(`Erst wehrt ${blow.name} ab`);
    const next = { id: f.id, to: foe.id, plan: move && q.plan?.id, ...dice };
    if (!sure) return (setAim(next), setPanel('treffer'));
    act({ type: 'fight', ...next, after: lastAttack(q.rolls, f.id) });
  };
  const lying = (p: Piece, at: Sq) => {
    if (p.kind === 'geroell') return (act({ type: 'block', key: at.join() }), setPick(null));
    const box = lay(q, p, at);
    if (!box) return tell(`Hier ist kein Platz für: ${p.name}`);
    before.current = new Set(q.items.map((i) => i.id));
    act({ type: 'item', kind: p.kind, name: ownName(p), ...box });
  };

  /** A tap on the board: what lies there decides what is offered below. */
  const tap = ({ fig: hit, at, x, y }: Hit) => {
    if (adding) {
      const taken = q.figs.some((f) => alive(f) && f.at?.join() === at.join());
      return hit && taken ? choose(hit.id) : solid(at) ? tell(`${nameOf(at)} ist besetzt`) : put(adding, at);
    }
    if (hit) return fig?.id === hit.id ? shut() : choose(hit.id);
    setPanel('');
    const near = wallsAt(q, x, y);
    const close = (key: string) => Math.hypot(mid(key)[0] - x, mid(key)[1] - y) < 0.75;
    const known = near.find((n) => n.d < 0.5 && (doorAt(n.key) || q.doors.includes(n.key)) && close(n.key));
    if (known && (!fig || known.d < 0.3)) {
      const open = q.doors.includes(known.key);
      setPick({ wall: known.key });
      // an unsure door is looked at first, and one that only the DM knows never opens by a slip
      if (doorAt(known.key)?.hid || q.unsure.includes(known.key) || q.unsure.includes(doorAt(known.key)?.id ?? '')) return;
      return act({ type: 'door', key: known.key, to: open ? 'zu' : 'offen' });
    }
    const thing = stacked(q.items)
      .reverse()
      .find((i) => !i.edge && squares(i).some((s) => s.join() === at.join()));
    if (thing && (!fig || solid(at))) return setPick({ item: thing.id, at });
    if (fig && pick && 'fig' in pick && !pick.moved && alive(fig)) {
      if (solid(at)) return tell(`${nameOf(at)} ist besetzt`);
      if (q.unsure.includes(fig.id)) return settle(fig.id, { type: 'set', id: fig.id, to: { at } });
      set(fig, { at });
      return setPick({ fig: fig.id, moved: true });
    }
    if (fig) return setPick(null);
    if (near[0] && near[0].d < 0.2 && sides(near[0].key).some((s) => isOpen(q, s))) return setPick({ wall: near[0].key });
    setPick(sq?.join() === at.join() ? null : { sq: at, x, y });
  };
  const drop = (id: string, at: Sq, there?: Fig) => {
    const f = q.figs.find((o) => o.id === id);
    if (f) {
      if (there && there.side !== f.side) return fight(f, there);
      if (there || solid(at)) return tell(`${nameOf(at)} ist besetzt`);
      if (f.at?.join() !== at.join()) set(f, { at });
      return shut();
    }
    const i = q.items.find((o) => o.id === id);
    const box = i && fit(q, i, { at, w: i.w, h: i.h });
    if (!i || !box) return tell('Dort ist kein Platz');
    if (box.at.join() !== i.at.join()) alter(i, box);
    setPick(null);
  };

  const left = q.plan ? movesLeft(q.plan.moves, q.figs) : [];
  const now = left.find((m) => m.id === first) ?? left[0];
  const done = (m: Move, stay = false) => act({ type: 'done', id: m.id, plan: q.plan!.id, stay });
  const standing = heroes.filter(alive);
  const turning = q.figs.find((f) => f.id === q.turn && alive(f));
  const queue = q.online ? onlineOf(q).queue : [];
  const following = q.online ? q.figs.find((f) => f.id === queue.find((id) => id !== 'monster')) : q.figs.find((f) => f.id === nextTurn(q));

  const seen = q.figs.filter((f) => !f.hid && f.side === 'monster');
  const monsters = seen.filter((f) => f.hp || !folded.includes(f.id));
  const kinds = [...new Set(monsters.map((f) => f.kind ?? ''))];
  const sorted = kinds.flatMap((k) => monsters.filter((f) => (f.kind ?? '') === k));
  const dead = seen.filter((f) => !monsters.includes(f));
  const hidden = q.figs.filter((f) => f.hid);
  const dim = standing.filter((f) => f.at && !isOpen(q, f.at));
  const offered = [...new Set([...kinds.filter(Boolean), ...Object.keys(FIRST_BOX)])];
  const stone = (f: Fig, i = 0, list: Fig[] = []) => (
    <Stone
      key={f.id}
      f={f}
      rank={rankOf(q, f)}
      alone={monsters.filter((o) => o.kind === f.kind).length < 2}
      on={fig?.id === f.id}
      turn={q.turn === f.id || now?.id === f.id}
      ask={q.unsure.includes(f.id)}
      first={f.side === 'monster' && i > 0 && list[i - 1]!.kind !== f.kind}
      pick={() => (fig?.id === f.id ? shut() : choose(f.id))}
      hit={() => points(f, -1)}
    />
  );

  const due = dueNow(q);
  const news = hasNews(q, up, problem, photos);
  // when something else stands below, the second half of a double tap does not count for it
  const shows = [
    panel,
    panel && event,
    adding,
    JSON.stringify(pick),
    now?.id,
    q.turn,
    q.want,
    onlineOf(q).wishes[0]?.id,
    blow?.id,
    news,
    fig && foes(fig).map((o) => o.by && o.o.id),
  ].join('|');
  const lock = useRef({ shows, plan: !!now, until: 0 });
  useLayoutEffect(() => {
    if (lock.current.shows === shows) return;
    lock.current = { shows, plan: !!now, until: performance.now() + (lock.current.plan && !now ? 900 : 350) };
  }, [shows]);
  const guard = (e: Event) => {
    if ((e.target as Element).closest('[data-oft]')) return; // may be tapped fast
    if (performance.now() < lock.current.until) (e.stopPropagation(), e.preventDefault());
  };

  const back = (
    <button class="rund" data-oft aria-label={q.undo ? `Rückgängig: ${q.undo.text}` : 'Rückgängig'} disabled={!q.undo} onClick={undo}>
      <BackIcon />
    </button>
  );
  const top = (name: string, small: preact.ComponentChildren, face?: preact.ComponentChildren, right?: preact.ComponentChildren) => (
    <>
      {q.online && <Waits q={q} act={act} look={around} />}
      <div class="wen">
        {face}
        <p>
          <strong>{name}</strong>
          <small>{small}</small>
        </p>
        {right}
        <button class="zu" aria-label="Schließen" onClick={() => (panel && pick ? setPanel('') : shut())}>
          ×
        </button>
      </div>
    </>
  );
  const goal = (f: Fig, foe: Fig) => (
    <button key={foe.id} class="ziel" aria-label={`${f.name} greift ${foe.name} an`} onClick={() => fight(f, foe)}>
      <Face name={faceOf(foe)} />
      <span>{called(foe)}</span>
    </button>
  );
  const photo = (moment: 'zwischendurch' | 'zug') => {
    if (panel === 'foto') setPanel('');
    if (photos.camera) void send({ cam: true, when: moment === 'zug' ? undefined : moment });
    else setLens(moment);
  };

  const wen = q.turn ? '' : firstTurn(q.figs);
  const to = (next: Panel) => () => setPanel(next);
  const shelf: Record<string, { now: string; body: () => preact.ComponentChildren }> = {
    helden: {
      now: `${heroes.length} dabei${q.away.length ? `, ${q.away.length} setzt aus`.replace(/(\d\d+|[2-9]) setzt/, '$1 setzen') : ''}`,
      body: () => (
        <>
          <h2>Wer spielt mit?</h2>
          <p class="still">Antippen lässt jemanden aussetzen oder holt ihn zurück, mit allem, was er hat.</p>
          <div class="wahl">
            {heroes.map((f) => (
              <button key={f.id} aria-pressed onClick={() => act({ type: 'away', id: f.id, on: true })}>
                {f.name}
              </button>
            ))}
            {q.away.map((f) => (
              <button key={f.id} aria-pressed={false} onClick={() => act({ type: 'away', id: f.id, on: false })}>
                {f.name}, setzt aus
              </button>
            ))}
          </div>
          <h2>Helden und Söldner dazu</h2>
          <div class="wahl">
            {['Anderer Held', ...Object.keys(HIRED)].map((k) => (
              <button key={k} class="link" onClick={() => act({ type: 'add', side: 'held', kind: k === 'Anderer Held' ? 'Held' : k })}>
                {k}
              </button>
            ))}
          </div>
          <p class="still">Söldner kosten je 75 Gold.</p>
          <MoreHeroes figs={[...q.figs, ...q.away]} act={act} />
        </>
      ),
    },
    brett: {
      now: q.fog ? 'Verdeckt, Dinge, Seite' : 'Aufgedeckt, Dinge, Seite',
      body: () => (
        <>
          <h2>Aufdecken</h2>
          <p class="still">{q.fog ? 'Die Spieler sehen nur, was entdeckt ist.' : 'Die Spieler sehen das ganze Brett.'}</p>
          {q.fog ? (
            <button
              class="link"
              onClick={() => confirm('Das ganze Brett und alle Monster für alle zeigen?') && act({ type: 'fog', on: false })}
            >
              Alles zeigen
            </button>
          ) : (
            <button class="link" onClick={() => act({ type: 'fog', on: true })}>
              Brett verdecken
            </button>
          )}
          <Sides q={q} act={act} />
          <h2>Dinge auf dem Brett</h2>
          {!q.items.length && <p class="still">Noch nichts. Tipp auf ein Feld, um etwas hinzulegen.</p>}
          {q.items.map((i) => (
            <button key={i.id} class="zeile2" onClick={() => (setPanel(''), setPick(i.edge ? { wall: i.edge } : { item: i.id }))}>
              <span>{labelOf(i)}</span>
              <small>
                {[nameOf(i.at), i.used && usesOf(i)?.[0], i.hid ? 'verdeckt' : 'sichtbar'].filter(Boolean).join(', ')}{' '}
                {i.note && <Mark to="gm">{i.note}</Mark>}
              </small>
            </button>
          ))}
        </>
      ),
    },
    abenteuer: {
      now: 'Texte, aufbauen, neu',
      body: () => (
        <>
          <h2>Im laufenden Spiel</h2>
          <div class="wahl">
            <button class="link" onClick={to('ablauf')}>
              Texte und Ereignisse
            </button>
            <button class="link" onClick={to('truhen')}>
              Truhen und Fallen
            </button>
          </div>
          <PicList q={q} act={act} />
          <Adventures q={q} act={act} />
          <h2>Neu beginnen</h2>
          <NewGame q={q} act={act} />
          <h2>Karten</h2>
          <a class="link" href="/karten">
            Eigene Karten
          </a>
        </>
      ),
    },
    stand: {
      now: q.saves[0] ? `Gesichert ${when(q.saves[0].at)}` : 'Noch nichts gesichert',
      body: () => (
        <>
          <Saves q={q} act={act} />
          <Shots q={q} />
          <History q={q} />
        </>
      ),
    },
    regeln: { now: q.rules.name, body: () => <RuleSets q={q} act={act} /> },
    ansicht: {
      now: light ? 'Helle Ansicht' : 'Dunkle Ansicht',
      body: () => (
        <>
          <h2>Bildschirm</h2>
          <div class="wahl">
            <button class="link" onClick={() => setLight(!light)}>
              {light ? 'Dunkle Ansicht' : 'Helle Ansicht'}
            </button>
            <a class="link" href={QUEST_PAGE + '?tv'} target="_blank" rel="noreferrer">
              Für den Fernseher
            </a>
          </div>
          <h2>Ton und Kamera</h2>
          <div class="wahl">
            <button aria-pressed={loud} onClick={() => setLoud(!loud)}>
              Züge vorlesen
            </button>
            {q.cam > 0 && (
              <button aria-pressed={fixed} onClick={() => setFixed(!fixed)}>
                Feste Kamera nehmen
              </button>
            )}
          </div>
        </>
      ),
    },
    codes: { now: 'Mitspieler, DM, Kamera', body: () => <Access q={q} /> },
  };
  const menu = () => (
    <>
      {top('Einstellungen', 'Oben fürs laufende Spiel, darunter nach Themen')}
      <div class="viel">
        <Settings
          start={chapter}
          nowFinds={q.online ? NOW_DM.filter(([l]) => l !== 'Wer führt die Monster?' && l !== 'Wer ist dran?') : NOW_DM}
          topics={topicsOf('d').map((t) => ({
            ...t,
            about: shelf[t.id]!.now,
            body: shelf[t.id]!.body,
            finds: t.finds.filter(
              ([l]) =>
                !(q.online && l === 'Feste Kamera') &&
                !(l === 'Fotos' && !q.shots.length) &&
                !(l === 'Feste Kamera nehmen' && !q.cam) &&
                !(l === 'Gelöschte Abenteuer' && !q.maps.some((m) => m.gone)) &&
                l !== (q.fog ? 'Brett verdecken' : 'Alles zeigen'),
            ),
          }))}
          now={
            <>
              {!q.online && <Wants q={q} act={act} />}
              <Levels q={q} act={act} />
              <Lucks q={q} act={act} />
              <h2>Goldener Ring</h2>
              <div class="wahl">
                <button aria-pressed={!q.plain} onClick={() => act({ type: 'plain', on: false })}>
                  Alle sehen ihn
                </button>
                <button aria-pressed={!!q.plain} onClick={() => act({ type: 'plain', on: true })}>
                  Nur ich
                </button>
              </div>
              <p class="still">Er zeigt Miniboss und Boss, auch den Spielern und auf dem Fernseher, aber keine Werte.</p>
              {!q.online && (
                <>
                  <h2>Wer ist dran?</h2>
                  <div class="wahl">
                    <button aria-pressed={!q.turn} onClick={() => q.turn && act({ type: 'turn', to: '' })}>
                      Nicht zeigen
                    </button>
                    <button aria-pressed={!!q.turn} onClick={() => wen && act({ type: 'turn', to: wen })}>
                      Zeigen
                    </button>
                  </div>
                </>
              )}
            </>
          }
        />
      </div>
    </>
  );

  const kindsPanel = () => {
    const take = (k: string) => {
      setSearch('');
      setPanel('');
      if (ground) return (put(k, ground), setPick(null));
      setPick(null);
      setAdding(k);
    };
    const others = Object.keys(MORE).filter((k) => k.toLowerCase().includes(search.trim().toLowerCase()));
    const button = (k: string) => (
      <button key={k} onClick={() => take(k)}>
        <Face name={faceOfKind(k)} />
        <span>{brief(k)}</span>
      </button>
    );
    return (
      <>
        {top('Welches Monster?', ground ? `Es kommt auf ${nameOf(ground)}` : 'Danach stellt jeder Tipp aufs Brett eines auf')}
        <div class="arten5">{offered.map(button)}</div>
        <input
          class="suche"
          type="search"
          aria-label="Monster suchen"
          placeholder="Weitere Monster suchen"
          value={search}
          onInput={(e) => setSearch(e.currentTarget.value)}
        />
        <div class="arten5">{others.map(button)}</div>
        {!others.length && <p class="still">Keins heißt so. Nimm „Anderes“ und gib ihm einen Namen.</p>}
      </>
    );
  };

  const dicePanel = () => {
    const who = fig?.side === 'monster' ? fig : undefined;
    return (
      <>
        {top(
          'Würfeln',
          who
            ? `Für ${called(who)}, zählt nicht als Angriff. Tipp auf die Anzahl`
            : 'Helden würfeln selbst, dieser Wurf zählt für niemanden',
        )}
        <div class="reihe">
          <span>Kampf</span>
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <button key={n} data-oft aria-label={`${n} Kampfwürfel werfen`} onClick={() => act({ type: 'roll', n, id: who?.id })}>
              {n}
            </button>
          ))}
        </div>
        <div class="reihe rot">
          <span>Bewegung</span>
          {[1, 2, 3].map((n) => (
            <button key={n} data-oft aria-label={`${n} rote Würfel werfen`} onClick={() => act({ type: 'roll', n, red: true })}>
              {n}
            </button>
          ))}
        </div>
        {q.rolls.length > 0 && (
          <ul class="wurfliste">
            {q.rolls
              .slice(-8)
              .reverse()
              .map((r) => (
                <li key={r.id} class={r.undone ? 'weg' : ''}>
                  {title(r)}: <strong>{outcome(r)}</strong>
                </li>
              ))}
          </ul>
        )}
      </>
    );
  };

  const valuesPanel = (f: Fig) => {
    const spells = f.spells ?? [];
    const value = (label: string, key: 'max' | 'mind' | 'attack' | 'defend' | 'move', min = 0) => (
      <Count label={label} n={f[key]} min={min} set={(n) => set(f, { [key]: n })} />
    );
    return (
      <>
        {top(called(f), 'Werte', <Head f={f} rank={rankOf(q, f)} />)}
        <div class="viel">
          {value('Körperkraft, höchstens', 'max', 1)}
          {value('Intelligenz', 'mind')}
          {value('Angriff', 'attack')}
          {value('Abwehr', 'defend')}
          {f.side === 'monster' && value('Bewegung', 'move')}
          {q.online && f.side === 'held' && (
            <>
              <h2>Seine Waffe trifft</h2>
              <div class="wahl">
                {(
                  [
                    [null, 'Nur daneben'],
                    ['schraeg', 'Auch schräg'],
                    ['fern', 'Auch fern'],
                    ['beides', 'Schräg und fern'],
                  ] as const
                ).map(([reach, label]) => (
                  <button key={label} aria-pressed={(f.reach ?? null) === reach} onClick={() => set(f, { reach })}>
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}
          {f.side === 'held' && (
            <>
              <Count label="Gold" n={f.gold ?? 0} max={9999} step={25} set={(n, was) => act({ type: 'gold', id: f.id, by: n - was })} />
              {spells.map((s, i) => (
                <div class="zauber" key={s.name}>
                  <button
                    aria-pressed={s.used}
                    onClick={() => set(f, { spells: spells.map((x, n) => (n === i ? { ...x, used: !x.used } : x)) })}
                  >
                    <span>{s.name}</span>
                    <small>{s.used ? 'verbraucht' : 'bereit'}</small>
                  </button>
                  <button
                    class="link"
                    aria-label={`${s.name} streichen`}
                    onClick={() => set(f, { spells: spells.filter((_, n) => n !== i) })}
                  >
                    Streichen
                  </button>
                </div>
              ))}
              <form
                class="text"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (spell.trim()) set(f, { spells: [...spells, { name: spell.trim(), used: false }] });
                  setSpell('');
                }}
              >
                <span>Zauber dazu</span>
                <input
                  aria-label="Zauber dazu"
                  maxLength={40}
                  placeholder="Name auf der Karte"
                  value={spell}
                  onInput={(e) => setSpell(e.currentTarget.value)}
                />
              </form>
              <h2>Gegenstände</h2>
              <Bag q={q} f={f} act={act} />
              <Line label="Ausrüstung, frei geschrieben" long maxLength={600} value={f.gear ?? ''} send={(gear) => set(f, { gear })} />
            </>
          )}
          <Line label="Name" maxLength={24} value={f.name} send={(name) => set(f, { name })} />
          <Line
            label="Feld"
            maxLength={3}
            autocapitalize="characters"
            placeholder="J10"
            value={f.at ? nameOf(f.at) : ''}
            send={(v) => {
              const at = squareOf(v);
              if (at) set(f, { at });
            }}
          />
          {f.side === 'monster' && (
            <>
              <h2>Goldener Ring</h2>
              <div class="wahl">
                {(
                  [
                    [null, 'Nach Werten'],
                    ['', 'Kein Ring'],
                    ['mini', 'Miniboss'],
                    ['boss', 'Boss'],
                  ] as const
                ).map(([rank, label]) => (
                  <button key={label} aria-pressed={(f.rank ?? null) === rank} onClick={() => set(f, { rank })}>
                    {label}
                  </button>
                ))}
              </div>
              <p class="still">
                Nach Werten: Gold, sobald ein Wert vom Standard abweicht, Boss ab 3 Punkten mehr bei Körperkraft, Angriff und Abwehr
                zusammen. {q.plain ? 'Das siehst nur du.' : 'Den Ring sehen alle, ausblenden geht unter „Mehr“.'}
              </p>
              <Line to="gm" label="Notiz, nur für dich" maxLength={300} value={f.note ?? ''} send={(note) => set(f, { note })} />
              <Kinds f={f} act={act} />
            </>
          )}
          {skillsOf(f.kind) && <p class="still">{skillsOf(f.kind)}</p>}
          <div class="wahl">
            {f.side === 'monster' && (
              <button class="link" onClick={() => act({ type: 'show', id: f.id, on: !!f.hid })}>
                {f.hid ? 'Allen zeigen' : 'Vor den Spielern verstecken'}
              </button>
            )}
            {f.side === 'held' && (
              <button class="link" onClick={() => setMine(mine === f.id ? '' : f.id)}>
                {mine === f.id ? 'Nicht mehr mein Held' : 'Das ist mein Held'}
              </button>
            )}
            {f.at && (
              <button class="link" onClick={() => set(f, { at: null })}>
                Vom Brett nehmen
              </button>
            )}
            {f.side === 'held' && (
              <button class="link" onClick={() => (act({ type: 'away', id: f.id, on: true }), shut())}>
                Aussetzen
              </button>
            )}
            <button class="link" onClick={() => (act({ type: 'drop', id: f.id }), shut())}>
              Ganz entfernen
            </button>
          </div>
        </div>
      </>
    );
  };

  const canPanel = (f: Fig) => (
    <>
      {top(called(f), 'Fähigkeiten, antippen heißt verbraucht', <Head f={f} rank={rankOf(q, f)} />)}
      <div class="viel">
        <Abilities f={f} act={act} />
      </div>
      <div class="tasten">{back}</div>
    </>
  );
  const did = (f: Fig) => attacked(q, f.id);
  const figPanel = (f: Fig) => {
    const can = abilitiesOf(f);
    const beside = foes(f).filter((o) => o.by);
    const doubt = q.unsure.includes(f.id);
    const other = doubt ? q.maybe?.[f.id] : undefined;
    const states = f.states ?? [];
    const sure = (at: Sq) => settle(f.id, { type: 'set', id: f.id, to: { at } });
    return (
      <>
        {top(
          called(f),
          doubt ? (
            <span class="wichtig">
              {f.at
                ? `Vom Foto: ${nameOf(f.at)}${other ? ` oder ${nameOf(other)}` : ''}? Sonst tipp aufs Feld.`
                : 'Wo steht die Figur? Tipp aufs Feld.'}
            </span>
          ) : (
            <>
              Angriff&nbsp;{f.attack}, Abwehr&nbsp;{f.defend}
              <br />
              {[rankOf(q, f) && RANKS[rankOf(q, f)], f.at ? nameOf(f.at) : 'nicht auf dem Brett', f.hid && 'verdeckt']
                .filter(Boolean)
                .join(', ')}{' '}
              {f.note && <Mark to="gm">{f.note}</Mark>}
            </>
          ),
          <Head f={f} rank={rankOf(q, f)} />,
          <span class="kraft">
            <button data-oft aria-label="Ein Punkt weniger" disabled={!f.hp} onClick={() => points(f, -1)}>
              −
            </button>
            <b>
              {f.hp}
              <small>/{f.max}</small>
            </b>
            <button data-oft aria-label="Ein Punkt mehr" disabled={f.hp >= f.max} onClick={() => points(f, 1)}>
              +
            </button>
          </span>,
        )}
        {doubt && f.side === 'monster' && <Kinds f={f} act={act} />}
        {alive(f) && !doubt && (
          <>
            <p class="still">{did(f) ? 'Hat in dieser Runde schon angegriffen. Noch einmal angreifen:' : `Wen greift ${called(f)} an?`}</p>
            <div class="ziele">
              <SwordIcon />
              {beside.slice(0, 3).map(({ o }) => goal(f, o))}
              <button class="anderes" onClick={() => setPanel('angriff')}>
                {beside.length ? 'Anderes Ziel' : 'Angriff auf …'}
              </button>
            </div>
            {lies(f.at)}
            <div class="zust" role="group" aria-label="Zustand">
              {[...new Set([...STATES, ...states])].map((s) => (
                <button
                  key={s}
                  aria-pressed={states.includes(s)}
                  onClick={() => set(f, { states: states.includes(s) ? states.filter((x) => x !== s) : [...states, s] })}
                >
                  <Sign s={s} />
                  {s}
                </button>
              ))}
            </div>
          </>
        )}
        {can.length > 0 && !doubt && (
          <button class="kann" onClick={() => setPanel('koennen')}>
            <strong>Fähigkeiten</strong>
            {can.map((x) => (
              <span key={x.name} class={f.used?.includes(x.name) ? 'weg' : ''}>
                {x.name}
              </span>
            ))}
          </button>
        )}
        <div class="tasten">
          {back}
          {doubt && f.at && (
            <button class="los" onClick={() => sure(f.at!)}>
              {other ? nameOf(f.at) : 'Stimmt so'}
            </button>
          )}
          {other && (
            <button class="los" onClick={() => sure(other)}>
              {nameOf(other)}
            </button>
          )}
          {!doubt && (
            <button class="rund" aria-label="Würfeln" onClick={() => setPanel('wurf')}>
              <DiceIcon />
            </button>
          )}
          {f.side === 'held' && f.at && !doubt && <button onClick={() => around(f.at!)}>Umsehen</button>}
          <button onClick={() => setPanel('werte')}>Werte</button>
          {alive(f) && !doubt && (
            <button class={f.side === 'held' ? 'leicht' : ''} onClick={() => points(f, -f.hp)}>
              {f.side === 'held' ? 'Gefallen' : 'Besiegt'}
            </button>
          )}
        </div>
      </>
    );
  };

  const noteFields = (i: Item) => (
    <>
      {i.kind !== 'notiz' && <Line to="alle" label="Name, lesen alle" maxLength={40} value={i.name} send={(name) => alter(i, { name })} />}
      <Line to="gm" label="Notiz, nur für dich" maxLength={300} value={i.note ?? ''} send={(note) => alter(i, { note })} />
    </>
  );
  /** What lies on a square, also under a figure, so that everything stays within reach. */
  const lies = (at: Sq | null | undefined, but?: Item) => {
    const all = at ? q.items.filter((o) => o !== but && !o.edge && squares(o).some((s) => s.join() === at.join())) : [];
    if (!all.length) return null;
    return (
      <div class="wahl liegt">
        <span class="still">{but ? 'Hier liegt auch:' : 'Hier liegt:'}</span>
        {all.map((o) => (
          <button key={o.id} class="link" onClick={() => (setPanel(''), setPick({ item: o.id, at: at! }))}>
            {o.kind === 'notiz' && o.note ? (
              <Mark to="gm">{`Notiz: ${o.note.slice(0, 20)}${o.note.length > 20 ? ' …' : ''}`}</Mark>
            ) : (
              labelOf(o)
            )}
          </button>
        ))}
      </div>
    );
  };
  const monstersFor = (at: Sq) => (
    <div>
      {offered.map((k) => (
        <button key={k} onClick={() => (put(k, at), setPick(null))}>
          <Face name={faceOfKind(k)} />
          <span>{brief(k)}</span>
        </button>
      ))}
      <button onClick={() => setPanel('arten')}>
        <span class="dingbild mehr">…</span>
        <span>Weitere</span>
      </button>
    </div>
  );
  const itemPanel = (i: Item) => {
    const use = usesOf(i);
    const here = q.loot.filter((g) => g.at && squares(i).some((s) => s.join() === g.at!.join()));
    const counts = q.gauges.find((g) => g.id === i.counts);
    const doubt = q.unsure.includes(i.id);
    return (
      <>
        {top(
          labelOf(i),
          <>
            {doubt && <span class="wichtig">Vom Foto, nicht sicher. </span>}
            {i.hid && 'Nur du siehst es. '}
            {i.note && <Mark to="gm">{i.note} </Mark>}
            {counts && !i.used && `${use ? use[1] : 'Entfernen'} zählt bei „${counts.name}“. `}
            {grows(i) ? 'Ziehen versetzt, an der Ecke ziehen ändert die Größe.' : 'Zum Versetzen ziehen.'}
          </>,
        )}
        {panel === 'werte' && (
          <div class="viel">
            {noteFields(i)}
            {i.kind !== 'notiz' && <Pieces i={i} act={act} />}
            <Line
              label="Feld links oben"
              maxLength={3}
              value={nameOf(i.at)}
              send={(v) => {
                const at = squareOf(v);
                if (at) alter(i, { at });
              }}
            />
            <Count label="Breite" n={i.w} min={1} max={6} set={(w) => alter(i, { w })} />
            <Count label="Höhe" n={i.h} min={1} max={6} set={(h) => alter(i, { h })} />
          </div>
        )}
        {doubt && (
          <div class="regal">
            <div>
              {LAID.filter((p) => !['geroell', 'notiz'].includes(p.kind)).map((p) => (
                <button
                  key={p.name}
                  aria-pressed={p.kind === i.kind && ownName(p) === i.name}
                  onClick={() => alter(i, { kind: p.kind, name: ownName(p) })}
                >
                  <Picture p={p} />
                  <span>{p.brief ?? p.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {here.length > 0 && <Loot all={here} pick={hand} />}
        {lies(ground, i)}
        {!panel && !doubt && ground && !solid(ground) && !q.figs.some((f) => alive(f) && f.at?.join() === ground.join()) && (
          <div class="regal">
            {monstersFor(ground)}
            <div>
              <button class="dazu" onClick={() => setPick({ sq: ground, x: ground[0] + 0.5, y: ground[1] + 0.5 })}>
                Etwas anderes dazulegen
              </button>
            </div>
          </div>
        )}
        <div class="tasten">
          {back}
          {i.good && (
            <button class="los" onClick={() => hand(i.good!.id)}>
              Geben
            </button>
          )}
          {doubt && (
            <button class="los" onClick={() => check(i.id, true)}>
              Stimmt so
            </button>
          )}
          {use && !doubt && (
            <button class={i.used ? '' : 'los'} onClick={() => act({ type: 'use', id: i.id, on: !i.used })}>
              {use[i.used ? 2 : 1]}
            </button>
          )}
          {i.w !== i.h && (
            <button
              onClick={() => {
                const box: Box | null = fit(q, i, { at: i.at, w: i.h, h: i.w });
                if (box) alter(i, box);
                else tell('Gedreht ist kein Platz');
              }}
            >
              Drehen
            </button>
          )}
          {i.kind !== 'notiz' && !doubt && (
            <button onClick={() => act({ type: 'show', id: i.id, on: !!i.hid })}>{i.hid ? 'Zeigen' : 'Verstecken'}</button>
          )}
          {!doubt && (
            <button aria-expanded={panel === 'werte'} onClick={() => setPanel(panel ? '' : 'werte')}>
              Notiz
            </button>
          )}
          <button onClick={() => (doubt ? check(i.id, false) : (act({ type: 'itemdrop', id: i.id }), shut()))}>Entfernen</button>
        </div>
      </>
    );
  };

  const wallPanel = (key: string) => {
    const i = doorAt(key);
    const open = q.doors.includes(key);
    const doubt = q.unsure.find((u) => u === key || u === i?.id);
    const behind = sides(key).find((s) => !isOpen(q, s));
    const to = (t: 'offen' | 'zu' | 'geheim' | 'weg') => act({ type: 'door', key, to: t });
    const name = i ? labelOf(i).replace('Geschlossene ', '') : 'Tür';
    const known = !!i || open;
    return (
      <>
        {top(
          known ? `${name}, ${open ? 'offen' : 'zu'}` : 'Wand',
          <>
            {doubt && <span class="wichtig">Vom Foto, nicht sicher. </span>}
            {i?.hid && 'Nur du siehst es. '}
            {i?.note && <Mark to="gm">{i.note} </Mark>}
            {known ? sides(key).map(nameOf).join(' und ') : `Zwischen ${sides(key).map(nameOf).join(' und ')}. Was ist hier?`}
          </>,
        )}
        {panel === 'werte' && i && <div class="viel">{noteFields(i)}</div>}
        {known && doubt ? (
          <div class="tasten">
            {back}
            <button class="los" onClick={() => check(doubt, true)}>
              Stimmt so
            </button>
            <button onClick={() => (open ? check(doubt, true, true) : settle(doubt, { type: 'door', key, to: 'offen' }))}>
              {open ? 'Ist zu' : 'Ist offen'}
            </button>
            <button onClick={() => check(doubt, false)}>Entfernen</button>
          </div>
        ) : known ? (
          <>
            {open && behind && (
              <div class="tasten">
                <button class="los" onClick={() => reveal(behind, true)}>
                  {place(behind)} aufdecken
                </button>
                <button onClick={() => around(behind)}>Auswählen</button>
              </div>
            )}
            <div class="tasten">
              {back}
              <button onClick={() => to(open ? 'zu' : 'offen')}>{open ? 'Schließen' : 'Öffnen'}</button>
              {i && !open && (
                <button onClick={() => act({ type: 'show', id: i.id, on: !!i.hid })}>{i.hid ? 'Zeigen' : 'Verstecken'}</button>
              )}
              {i && (
                <button aria-expanded={panel === 'werte'} onClick={() => setPanel(panel ? '' : 'werte')}>
                  Notiz
                </button>
              )}
              <button onClick={() => (to('weg'), shut())}>Entfernen</button>
            </div>
          </>
        ) : (
          <div class="tasten">
            {back}
            <button onClick={() => to('offen')}>Offene Tür</button>
            <button onClick={() => to('zu')}>Tür, zu</button>
            <button onClick={() => to('geheim')}>Geheimtür</button>
          </div>
        )}
      </>
    );
  };

  const squarePanel = (at: Sq, x: number, y: number) => {
    const open = isOpen(q, at);
    const key = at.join();
    const near = wallsAt(q, x, y)[0];
    if (q.blocks.includes(key)) {
      const doubt = q.unsure.includes(key);
      return (
        <>
          {top(`Geröll auf ${nameOf(at)}`, doubt ? 'Vom Foto, nicht sicher.' : 'Hier geht niemand durch.')}
          <div class="tasten">
            {back}
            {doubt && (
              <button class="los" onClick={() => check(key, true)}>
                Stimmt so
              </button>
            )}
            <button onClick={() => (doubt ? check(key, false) : (act({ type: 'block', key }), shut()))}>Entfernen</button>
          </div>
        </>
      );
    }
    return (
      <>
        {top(`Feld ${nameOf(at)}`, open ? 'Was steht hier?' : 'Verdeckt. Was du hier hinstellst, siehst nur du.')}
        {!open && (
          <div class="tasten">
            <button class="los" onClick={() => reveal(at, true)}>
              {place(at)} aufdecken
            </button>
            <button onClick={() => around(at)}>Auswählen</button>
            <button onClick={() => reveal(at, true, true)}>Nur dieses Feld</button>
          </div>
        )}
        {open && (
          <div class="tasten">
            <button onClick={() => around(at)}>Umsehen, {place(at)} untersuchen</button>
          </div>
        )}
        {lies(at)}
        <div class="regal">
          {monstersFor(at)}
          <div class="alle">
            {near && (
              <button onClick={() => setPick({ wall: near.key })}>
                <Icon name="dingbild tor" d={DOOR} />
                <span>Tür</span>
              </button>
            )}
            <button onClick={() => setPanel('dinge')}>
              <Picture p={MORE_LAID[0]!} />
              <span>Mehr</span>
            </button>
            {LAID.map((p) => (
              <button key={p.name} onClick={() => lying(p, at)}>
                <Picture p={p} />
                <span>{p.brief ?? p.name}</span>
              </button>
            ))}
          </div>
        </div>
        {open && q.fog && (
          <div class="tasten">
            {back}
            <button onClick={() => reveal(at, false)}>{place(at)} verdecken</button>
            <button onClick={() => reveal(at, false, true)}>Nur dieses Feld verdecken</button>
          </div>
        )}
      </>
    );
  };

  const attackPanel = (f: Fig) => {
    const all = foes(f);
    return (
      <>
        {top(
          called(f),
          f.side === 'held'
            ? 'greift an. Tipp auf das Ziel, dann auf seine Totenköpfe.'
            : 'greift an. Tipp auf das Ziel, gewürfelt wird erst danach.',
          <Head f={f} rank={rankOf(q, f)} />,
        )}
        <Count label="Angriff, Würfel" n={Math.max(1, f.attack + plus[0])} min={1} max={12} set={(n) => setPlus([n - f.attack, plus[1]])} />
        <Count label="Abwehr, mehr oder weniger" n={plus[1]} min={-6} max={6} set={(n) => setPlus([plus[0], n])} />
        {skillsOf(f.kind) && <p class="still">{skillsOf(f.kind)}</p>}
        <div class="ziele viele">{all.map(({ o }) => goal(f, o))}</div>
        {!all.length && <p class="still">Auf dem Brett steht kein Gegner.</p>}
      </>
    );
  };

  const nameIn = (id: string | null) => {
    const f = q.figs.find((x) => x.id === id);
    return f ? called(f) : '';
  };
  const movesPanel = () => (
    <>
      {top('Alle Züge', 'Tipp an, wer als Nächstes dran ist')}
      <div class="viel">
        {q.plan!.tell && (
          <Words to="alle" says="Das sehen alle. Du kannst es auch vorlesen">
            {q.plan!.tell}
          </Words>
        )}
        {left.map((m) => (
          <div key={m.id} class="zauber">
            <button onClick={() => (setFirst(m.id), setPanel(''))}>
              <span>{nameIn(m.id)}</span>
              <small>
                {[
                  q.figs.find((f) => f.id === m.id)!.at?.join() !== m.to.join() && `nach ${nameOf(m.to)}`,
                  m.target && `greift ${nameIn(m.target)} an`,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </small>
            </button>
            <button class="link" onClick={() => done(m, true)}>
              Auslassen
            </button>
          </div>
        ))}
        {q
          .plan!.moves.filter((m) => m.done)
          .map((m) => (
            <div key={m.id} class="zauber">
              <button aria-pressed onClick={() => done(m)}>
                <span>{nameIn(m.id)}</span>
                <small>{m.skip ? 'ausgelassen' : 'gemacht'}, antippen nimmt es zurück</small>
              </button>
            </div>
          ))}
        <p class="still">
          {q.plan!.by === 'einfache Regeln' ? 'Nach einfachen Regeln, ohne KI.' : `Von ${q.plan!.by}.`} {q.plan!.note} {q.trouble}
        </p>
        <div class="wahl">
          <button class="link" onClick={() => speak(story(q))}>
            Vorlesen
          </button>
          <button aria-pressed={loud} onClick={() => setLoud(!loud)}>
            Immer vorlesen
          </button>
          {!q.online && (
            <button class="link" disabled={photos.busy} onClick={() => photo('zwischendurch')}>
              Foto vom Brett
            </button>
          )}
        </div>
      </div>
      <div class="tasten">
        {back}
        <button onClick={() => (act({ type: 'accept', plan: q.plan!.id }), shut())}>Alle nur ziehen</button>
        <button onClick={() => (act({ type: 'dismiss' }), shut())}>Verwerfen</button>
      </div>
    </>
  );
  const movePanel = (m: Move) => {
    const f = q.figs.find((o) => o.id === m.id)!;
    const foe = q.figs.find((o) => o.id === m.target);
    const go = f.at?.join() !== m.to.join();
    const way = `zieht nach ${nameOf(m.to)}`;
    const blow = foe && `greift ${foe.name} ${m.hit ? 'noch einmal ' : SKILLS[f.kind ?? '']?.twice ? 'zweimal ' : ''}an`;
    const said = m.first === 'angreifen' ? [blow, go && way] : [go && way, blow];
    return (
      <>
        <div class="wen">
          <Head f={f} rank={rankOf(q, f)} />
          <p class="zugsatz">
            <strong>{called(f)}</strong> {said.filter(Boolean).join(m.first === 'angreifen' ? ', dann ' : ' und ')}
            <small>
              {left.length === 1 ? 'Letzter Zug' : `Noch ${left.length} Züge`}
              {m.say && `. ${m.say}`}
            </small>
          </p>
        </div>
        <div class="tasten">
          {back}
          <button onClick={() => setPanel('zuege')}>Liste</button>
          <button onClick={() => done(m, !(foe && go))}>{foe && go ? 'Nur ziehen' : 'Auslassen'}</button>
          <button class="los breit" onClick={() => (foe ? fight(f, foe, true) : done(m))}>
            {foe ? (go ? 'Ziehen, würfeln' : 'Würfeln') : 'Ziehen'}
          </button>
        </div>
      </>
    );
  };

  /** What comes next for everybody at the table. */
  const onward = () => {
    if (q.online) {
      const next = (
        <button class={q.turn === 'monster' ? '' : 'los breit'} onClick={() => act({ type: 'turn', to: 'next' })}>
          {!q.turn
            ? 'Spiel beginnen'
            : !queue.length
              ? 'Nächste Runde'
              : queue[0] === 'monster'
                ? 'Weiter: Monster'
                : `Weiter: ${following?.name}`}
        </button>
      );
      return q.turn === 'monster' && seen.some((f) => alive(f) && f.at) ? (
        <>
          {next}
          <button class="los breit" onClick={() => (shut(), act({ type: 'suggest' }))}>
            Züge vorschlagen
          </button>
        </>
      ) : (
        next
      );
    }
    const monsters = (
      <button class="los breit" disabled={photos.waiting} onClick={() => (shut(), void send({}))}>
        Monster sind dran
      </button>
    );
    const next = (label: string, main = true) => (
      <button class={main ? 'los breit' : ''} onClick={() => act({ type: 'turn', to: 'next' })}>
        {label}
      </button>
    );
    const heroic = q.turn && q.turn !== 'monster';
    if (heroic && following) return next(`Weiter: ${following.name}`);
    if (heroic) return q.want === 'hand' ? next('Monster sind dran') : monsters;
    if (q.turn === 'monster')
      return q.want === 'hand' ? (
        next('Nächste Runde')
      ) : (
        <>
          {next('Weiter', false)}
          {monsters}
        </>
      );
    if (q.want !== 'hand') return monsters;
    return (
      <button class="los breit" onClick={() => act({ type: 'round', by: 1 })}>
        Nächste Runde
      </button>
    );
  };
  // at most one line that asks for something
  const hint = news ? (
    <div class="tasten hinweis" role={problem || photos.left ? 'alert' : 'status'}>
      <News {...{ q, up, problem, photos, act }} />
    </div>
  ) : q.online && onlineOf(q).wishes.length ? (
    <Waits q={q} act={act} look={around} />
  ) : due.length ? (
    <div class="tasten hinweis" role="status">
      <p>{due.length > 1 ? `${due.length} Ereignisse fällig` : `Fällig: ${due[0]!.name}`}</p>
      <button class="los" onClick={() => read(due[0]!.id)}>
        Ansehen
      </button>
    </div>
  ) : dim.length ? (
    <div class="tasten hinweis">
      <p>{dim.map((f) => f.name).join(', ')} im Dunkeln</p>
      <button class="los" onClick={() => dim.forEach((f) => act({ type: 'reveal', at: f.at!, on: true }))}>
        Aufdecken
      </button>
    </div>
  ) : q.unsure.length ? (
    <div class="tasten hinweis">
      <p>Vom Foto: {q.unsure.length} zu prüfen</p>
      <button class="los" onClick={() => visit(q.unsure[0]!)}>
        Prüfen
      </button>
    </div>
  ) : null;
  const blowPanel = () => (
    <>
      <div class="wen">
        <p class="zugsatz">
          <strong>{blow!.name}</strong> wehrt ab: {hits(blow!)}
          <small>Wie viele weiße Schilde? Oder auf der Spielerseite würfeln.</small>
        </p>
        {back}
      </div>
      <Tally face="weiss" max={count(blow!.white, 'kopf')} set={(shields) => act({ type: 'guard', id: blow!.id, shields })} />
    </>
  );
  const near = turning ? foes(turning).filter((o) => o.by) : [];
  const idle = () => (
    <>
      {hint}
      {blow ? (
        blowPanel()
      ) : q.plan && now ? (
        movePanel(now)
      ) : q.plan ? (
        <div class="tasten">
          {back}
          <button onClick={() => setPanel('zuege')}>Liste</button>
          <button class="los breit" onClick={() => act({ type: 'accept', plan: q.plan!.id })}>
            Alle dran, nächste Runde
          </button>
        </div>
      ) : (
        <>
          {q.online && turning && (
            <div class="ziele">
              <strong>{turning.name}</strong>
              <span class="still">{leftOf(q)}</span>
            </div>
          )}
          {!q.online && turning && (
            <div class="ziele">
              <strong>{turning.name}</strong>
              {did(turning) ? (
                <span class="still">hat schon angegriffen</span>
              ) : near.length ? (
                <>
                  <SwordIcon />
                  {near.slice(0, 3).map(({ o }) => goal(turning, o))}
                </>
              ) : (
                <span class="still">ist dran</span>
              )}
            </div>
          )}
          <div class="tasten">
            {back}
            <button class="rund" aria-label="Würfeln" onClick={() => setPanel('wurf')}>
              <DiceIcon />
            </button>
            {q.online ? (
              <button onClick={() => setPanel('folge')}>Zugfolge</button>
            ) : (
              <button
                class="rund"
                aria-label="Foto vom Brett"
                disabled={photos.busy}
                onClick={() => (q.want === 'hand' ? photo('zwischendurch') : setPanel('foto'))}
              >
                <CameraIcon />
              </button>
            )}
            {onward()}
          </div>
        </>
      )}
    </>
  );
  const strike = (skulls?: number) => (act({ type: 'fight', ...aim!, skulls, after: lastAttack(q.rolls, aim!.id) }), shut());
  const dock = () => {
    if (panel === 'mehr') return menu();
    if (panel === 'folge')
      return (
        <>
          {top('Zugfolge', 'Alles, was du an der Reihenfolge ändern kannst')}
          <Turns q={q} act={act} />
        </>
      );
    if (panel === 'arten') return kindsPanel();
    if (panel === 'wurf') return dicePanel();
    if (panel === 'treffer' && aim && striker && struck)
      return (
        <>
          {top(
            `${called(striker)} greift ${called(struck)} an`,
            [
              did(striker) && 'Hat in dieser Runde schon angegriffen.',
              striker.side === 'held' ? 'Wie viele Totenköpfe zeigen die echten Würfel?' : `${aim.attack} Würfel gegen ${aim.defend}`,
            ]
              .filter(Boolean)
              .join(' '),
            <Head f={striker} rank={rankOf(q, striker)} />,
          )}
          {striker.side === 'held' ? (
            <Tally face="kopf" max={Math.max(6, aim.attack)} set={strike} />
          ) : (
            <div class="tasten">
              {back}
              <button class="los breit" onClick={() => strike()}>
                Würfeln
              </button>
            </div>
          )}
        </>
      );
    if (panel === 'foto')
      return (
        <>
          {top('Foto vom Brett', q.seen || 'Es wird gelesen, wer wo steht.')}
          <div class="tasten">
            <button disabled={photos.busy} onClick={() => photo('zwischendurch')}>
              Nur lesen
            </button>
            <button class="los" disabled={photos.waiting} onClick={() => photo('zug')}>
              Foto + Monsterzug
            </button>
          </div>
        </>
      );
    if (panel === 'zuege' && q.plan) return movesPanel();
    if (panel === 'ablauf')
      return (
        <>
          {top('Texte und Ereignisse', 'Tipp eins an, dann kannst du es vorlesen und auslösen')}
          <EventList q={q} act={act} open={read} />
        </>
      );
    const giving = [...q.loot, ...q.items.flatMap((i) => i.good ?? [])].find((g) => g.id === good);
    if (panel === 'geben' && giving)
      return (
        <>
          {top(giving.name, 'Wer bekommt es? Alle sehen es dann kurz auf ihrer Seite')}
          <GiveCard q={q} g={giving} act={act} close={shut} />
        </>
      );
    if (panel === 'raum')
      return <RoomCard {...{ q, act, top, back, hand }} key={spot.join()} at={spot} close={shut} shown={() => setRefit((n) => n + 1)} />;
    if (panel === 'dinge' && sq)
      return (
        <>
          {top(`Mehr Dinge für ${nameOf(sq)}`, 'Viele haben zwei Zustände, etwa zu und offen')}
          <div class="viel regal">
            <div class="alle">
              {MORE_LAID.map((p) => (
                <button key={p.name} onClick={() => (setPanel(''), lying(p, sq))}>
                  <Picture p={p} />
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      );
    if (panel === 'truhen')
      return (
        <>
          {top('Truhen und Fallen', 'Offene Truhen und ausgelöste Fallen sehen alle auf dem Brett')}
          <UsesList q={q} act={act} look={(id) => (setPanel(''), setPick({ item: id }))} />
        </>
      );
    if (panel === 'ereignis' && opened)
      return (
        <>
          {top(opened.name, whenText(q, opened.when, opened.every))}
          <EventCard q={q} e={opened} act={act} back={back} close={shut} />
        </>
      );
    if (adding)
      return (
        <>
          {top(adding, skillsOf(adding) || 'Jeder Tipp aufs Brett stellt eines auf', <Face name={faceOfKind(adding)} />)}
          <div class="tasten">
            {back}
            <button onClick={() => setPanel('arten')}>Andere Art</button>
            <button data-oft onClick={() => put(adding)}>
              Ohne Feld
            </button>
            <button class="los" onClick={shut}>
              Fertig
            </button>
          </div>
        </>
      );
    if (fig)
      return panel === 'werte'
        ? valuesPanel(fig)
        : panel === 'koennen'
          ? canPanel(fig)
          : panel === 'angriff'
            ? attackPanel(fig)
            : figPanel(fig);
    if (item) return itemPanel(item);
    if (wall) return wallPanel(wall);
    if (sq && pick && 'sq' in pick) return squarePanel(sq, pick.x, pick.y);
    return idle();
  };

  const mark = item
    ? { x: item.at[0], y: item.at[1], w: item.w, h: item.h }
    : sq
      ? { x: sq[0], y: sq[1], w: 1, h: 1 }
      : wall
        ? wall[0] === 'v'
          ? { x: mid(wall)[0] - 0.22, y: mid(wall)[1] - 0.5, w: 0.44, h: 1 }
          : { x: mid(wall)[0] - 0.5, y: mid(wall)[1] - 0.22, w: 1, h: 0.44 }
        : null;
  const lines = Number(!!hint) + Number(!!now || (!q.plan && !!turning));
  return (
    <div
      class={['hq dm', light && 'light', busy && 'tut', ['mehr', 'ablauf', 'ereignis', 'dinge', 'folge'].includes(panel) && 'gross']
        .filter(Boolean)
        .join(' ')}
      style={`--zeilen:${lines}`}
    >
      <TrimDefs />
      <header>
        <a class="zurueck" href="/?spiel" aria-label="Zur Auswahl der Spiele">
          ‹
        </a>
        <h1>
          <Crest />
          DM{q.online && <span>&nbsp;online</span>}
        </h1>
        <div class="runde">
          <button aria-label="Eine Runde zurück" disabled={q.round < 2} onClick={() => act({ type: 'round', by: -1 })}>
            −
          </button>
          <span>Runde {q.round}</span>
          <button aria-label="Nächste Runde" onClick={() => act({ type: 'round', by: 1 })}>
            +
          </button>
        </div>
        <button
          class="link"
          aria-expanded={panel === 'mehr'}
          onClick={() => (setPick(null), setAdding(''), setChapter(''), setPanel(panel === 'mehr' ? '' : 'mehr'))}
        >
          <BookIcon />
          Mehr
        </button>
        {q.online && <Order q={q} />}
      </header>
      <QuestMap
        {...{ q, square: mark, moves: left, now, whole, setWhole, tap, drop }}
        picked={fig?.id ?? ''}
        aim={!!adding || (!!fig && !(pick as { moved?: boolean }).moved)}
        refit={String(refit)}
        sized={item && grows(item) ? item : undefined}
        resize={alter}
        point={pointing.on ? pointing.point : undefined}
        corner={<PingButton on={pointing.on} flip={pointing.flip} kind="naeher" />}
      >
        <PingText on={pointing.ask} />
        <div class="melder" aria-live="polite">
          {say ? (
            <p key={say.n}>{say.text}</p>
          ) : blow ? (
            <div class="wurfband" key={blow.id}>
              <BlowDice b={blow} />
            </div>
          ) : (
            fresh && (
              <div class="wurfband" key={fresh.id}>
                <Result r={fresh} />
              </div>
            )
          )}
        </div>
      </QuestMap>
      <main>
        <ScriptBar q={q} act={act} open={read} list={(to) => (setPick(null), setAdding(''), setPanel(to))} hand={hand} />
        <PicBar q={q} act={act} />
        <section class="helden" aria-label="Helden">
          {heroes.map((f) => stone(f))}
        </section>
        <Divider />
        <section class="monster" aria-label="Monster">
          {sorted.map(stone)}
          <div class="stein plus">
            <button aria-label="Monster dazu" onClick={() => (setPick(null), setAdding(''), setPanel('arten'))}>
              <span>+</span>
            </button>
          </div>
        </section>
        <div class="falten">
          {dead.length > 0 && (
            <button aria-expanded={more === 'tot'} onClick={() => setMore(more === 'tot' ? '' : 'tot')}>
              {dead.length} besiegt
            </button>
          )}
          {hidden.length > 0 && (
            <button aria-expanded={more === 'hid'} onClick={() => setMore(more === 'hid' ? '' : 'hid')}>
              {hidden.length} verdeckt
            </button>
          )}
        </div>
        {more && <section class="monster leise">{(more === 'tot' ? dead : hidden).map(stone)}</section>}
        {q.seen && <p class="still gelesen">{q.seen}</p>}
        <div class="fackeln">
          <Torch />
          <Torch />
        </div>
      </main>
      <div class="dock" onClickCapture={guard}>
        {dock()}
      </div>
      {lens && (
        <Camera
          close={() => setLens('')}
          take={(shot) => {
            setLens('');
            void photos.take(shot, lens === 'zug' ? undefined : lens);
          }}
        />
      )}
    </div>
  );
}
