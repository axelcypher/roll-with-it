/** HeroQuest beside the real board: body points, photos of every round, and the moves of the monsters. */
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { thingOf } from '../shared/quest-objects.ts';
import { HIRED, MORE, skillsOf } from '../shared/quest-monsters.ts';
import {
  FIRST_BOX,
  type Fig,
  H,
  ITEMS,
  stacked,
  type QuestOp,
  type QuestView,
  STATES,
  W,
  isWall,
  nameOf,
  squareOf,
  firstTurn,
  openBlow,
  RANKS,
  shownRank,
} from '../shared/quest.ts';
import { ApiError, api, live, sayError, useStored } from './common.ts';
import { Door } from './door.tsx';
import { paintBoard } from './paint/board.js';
import { FACES } from './paint/faces.js';
import { BlowDice, Dicer, type Duel, Result, hits, useFresh, usual } from './quest-dice.tsx';
import { RuleSets } from './quest-rules.tsx';
import { NOW, topicsOf } from '../shared/quest-topics.ts';
import { Settings, askedTopic } from './settings.tsx';
import { outcome, title } from '../shared/quest-dice.ts';
import { Desk } from './quest-dm.tsx';
import { Bag, SceneShow, useNew } from './quest-goods.tsx';
import { Abilities, Away, MoreHeroes } from './quest-heroes.tsx';
import { Gauges } from './quest-script.tsx';
import {
  Access,
  type Act,
  Face,
  Faces,
  Field,
  Hearts,
  Kinds,
  Levels,
  MoveRow,
  News,
  Photo,
  Pieces,
  RUBBLE,
  NewGame,
  Saves,
  type Send,
  Shots,
  Sides,
  THINGS,
  drawing,
  Wants,
  called,
  dark,
  faceOf,
  faceOfKind,
  hasNews,
  hurt,
  kopf,
  mid,
  nameIn,
  speak,
  spotOf,
  story,
  turnOf,
  usePhotos,
  useStory,
} from './quest-parts.tsx';
import { BackIcon, Crest, DiceIcon, Divider, Gilt, Setting, Sign, Torch, TrimDefs } from './quest-trim.tsx';
import { PingButton, PingMarks, PingText, pinged, usePointing } from './quest-ping.tsx';
import { BigPicture } from './quest-pics.tsx';
import './quest.css';
import './quest-play.css';

type Tool = 'wahl' | 'figur' | 'door' | 'block' | 'monster';
type Tab = 'wurf' | 'held' | 'monster' | 'zug' | 'mehr';
/** What lies in front of a player at the table: states, and for heroes gold, gear and spells. */
function Sheet({ q, f, act }: { q: QuestView; f: Fig; act: Act }) {
  const [adding, setAdding] = useState(false);
  const set = (to: Partial<Fig>) => act({ type: 'set', id: f.id, to });
  const states = f.states ?? [];
  const spells = f.spells ?? [];
  return (
    <div class="bogen">
      <div class="wahl" role="group" aria-label="Zustand">
        {[...new Set([...STATES, ...states])].map((s) => (
          <button
            key={s}
            aria-pressed={states.includes(s)}
            onClick={() => set({ states: states.includes(s) ? states.filter((x) => x !== s) : [...states, s] })}
          >
            {s}
          </button>
        ))}
      </div>
      {f.side === 'held' && (
        <>
          <Abilities f={f} act={act} />
          <div class="zeile">
            <span>Intelligenz</span>
            <button class="pm" aria-label="Ein Punkt Intelligenz weniger" onClick={() => act({ type: 'mind', id: f.id, by: -1 })}>
              −
            </button>
            <b>{f.mind}</b>
            <button class="pm" aria-label="Ein Punkt Intelligenz mehr" onClick={() => act({ type: 'mind', id: f.id, by: 1 })}>
              +
            </button>
          </div>
          <div class="zeile">
            <span>Gold</span>
            <button class="pm" aria-label="25 Gold weniger" onClick={() => act({ type: 'gold', id: f.id, by: -25 })}>
              −
            </button>
            <Field
              aria-label="Gold"
              type="number"
              inputMode="numeric"
              value={String(f.gold ?? 0)}
              send={(v) => Number.isInteger(Number(v)) && act({ type: 'gold', id: f.id, by: Number(v) - (f.gold ?? 0) })}
            />
            <button class="pm" aria-label="25 Gold mehr" onClick={() => act({ type: 'gold', id: f.id, by: 25 })}>
              +
            </button>
          </div>
          <Bag q={q} f={f} act={act} />
          <label>
            Ausrüstung, frei geschrieben
            <Field long maxLength={600} placeholder="Was dabei ist" value={f.gear ?? ''} send={(gear) => set({ gear })} />
          </label>
          {spells.map((s, i) => (
            <div class="zauber" key={s.name}>
              <button aria-pressed={s.used} onClick={() => set({ spells: spells.map((x, n) => (n === i ? { ...x, used: !x.used } : x)) })}>
                <span>{s.name}</span>
                <small>{s.used ? 'verbraucht' : 'bereit'}</small>
              </button>
              <button class="link" aria-label={`${s.name} streichen`} onClick={() => set({ spells: spells.filter((_, n) => n !== i) })}>
                Streichen
              </button>
            </div>
          ))}
          {adding ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const name = String(new FormData(e.currentTarget).get('zauber')).trim();
                if (name) set({ spells: [...spells, { name, used: false }] });
                setAdding(false);
              }}
            >
              <input name="zauber" maxLength={40} placeholder="Name auf der Zauberkarte" autofocus />
            </form>
          ) : (
            <button class="link" onClick={() => setAdding(true)}>
              Zauber dazu
            </button>
          )}
        </>
      )}
    </div>
  );
}

function Row({
  q,
  f,
  on,
  open,
  ask,
  turn,
  mine,
  own,
  pick,
  mark,
  act,
}: {
  q: QuestView;
  f: Fig;
  on: boolean;
  open: boolean;
  ask: boolean;
  turn: boolean;
  mine: boolean;
  own: () => void;
  pick: () => void;
  mark: () => void;
  act: Act;
}) {
  const line = useRef<HTMLDivElement>(null);
  // a figure tapped on the board shows its row, below the board that stays in place
  const scroll = (block: 'nearest' | 'start') => {
    if (!line.current) return;
    line.current.style.scrollMarginTop = `${(document.querySelector('.hq .oben')?.clientHeight ?? 0) + 8}px`;
    line.current.scrollIntoView({ block });
  };
  useEffect(() => void (on && scroll('nearest')), [on]);
  useEffect(() => void (open && scroll('start')), [open]);
  const skills = skillsOf(f.kind);
  const points = (by: number) => {
    mark();
    act({ type: 'hp', id: f.id, by });
  };
  const set = (to: Partial<Fig>) => act({ type: 'set', id: f.id, to });
  const field = (label: string, key: 'max' | 'mind' | 'move' | 'attack' | 'defend') => (
    <label>
      {label}
      <Field
        type="number"
        inputMode="numeric"
        min={key === 'max' ? 1 : 0}
        max={20}
        value={String(f[key])}
        send={(v) => set({ [key]: Number(v) })}
      />
    </label>
  );
  const about = [
    !f.hp ? (f.side === 'held' ? 'gefallen' : 'besiegt') : f.at ? nameOf(f.at) : 'nicht auf dem Brett',
    ...(f.max > 3 && f.hp > 0 && f.hp <= f.max / 3 ? ['schwer verletzt'] : []),
    ...(shownRank(q, f) ? [RANKS[shownRank(q, f)]] : []),
    ...(f.states ?? []),
  ].join(', ');
  return (
    <>
      <div class={'fig' + (f.hp ? '' : ' tot') + (hurt(f) ? ' weh' : '') + (on ? ' an' : '')} ref={line}>
        <button class="wer" aria-pressed={on} onClick={pick}>
          <span class="fass">
            <Face name={faceOf(f)} />
            <Setting hero={f.side === 'held'} rank={shownRank(q, f)} />
          </span>
          <span>
            <strong>{called(f)}</strong>
            <small>
              {(f.hp > 0 ? (f.states ?? []) : []).map((x) => (
                <Sign key={x} s={x} />
              ))}
              {about}
              {turn && <em> am Zug</em>}
              {ask && <em> prüfen</em>}
            </small>
            <Hearts f={f} />
          </span>
        </button>
        <button class="pm" aria-label={`${f.name}: ein Punkt weniger`} disabled={!f.hp} onClick={() => points(-1)}>
          −
        </button>
        <b aria-live="polite">
          {f.hp}
          <small>/{f.max}</small>
        </b>
        <button class="pm" aria-label={`${f.name}: ein Punkt mehr`} disabled={f.hp >= f.max} onClick={() => points(1)}>
          +
        </button>
      </div>
      {(open || mine) && <Sheet q={q} f={f} act={act} />}
      {open && (
        <div class="edit">
          <label>
            Name
            <Field class="lang" maxLength={24} value={f.name} send={(name) => set({ name })} />
          </label>
          <label>
            Feld
            <Field
              maxLength={3}
              autocapitalize="characters"
              placeholder="J10"
              value={f.at ? nameOf(f.at) : ''}
              send={(v) => {
                const at = squareOf(v);
                if (at) set({ at });
              }}
            />
          </label>
          {f.side === 'monster' && <Kinds f={f} act={act} />}
          {field('Körperkraft', 'max')}
          {f.side === 'monster' && field('Intelligenz', 'mind')}
          {f.side === 'monster' && field('Bewegung', 'move')}
          {field('Angriff', 'attack')}
          {field('Abwehr', 'defend')}
          {skills && <p class="koennen">{skills}</p>}
          <div class="wahl">
            {f.side === 'held' && (
              <button class="link" onClick={own}>
                {mine ? 'Nicht mehr mein Held' : 'Das ist mein Held'}
              </button>
            )}
            {f.at && (
              <button class="link" onClick={() => set({ at: null })}>
                Vom Brett nehmen
              </button>
            )}
            {f.side === 'held' && (
              <button class="link" onClick={() => act({ type: 'away', id: f.id, on: true })}>
                Aussetzen
              </button>
            )}
            <button class="link" onClick={() => confirm(`${f.name} ganz entfernen?`) && act({ type: 'drop', id: f.id })}>
              Entfernen
            </button>
          </div>
        </div>
      )}
    </>
  );
}

const PLANKS = (w: number, h: number) =>
  w >= h
    ? Array.from({ length: h * 3 - 1 }, (_, i) => `M0.14 ${(i + 1) / 3}H${w - 0.14}`).join('')
    : Array.from({ length: w * 3 - 1 }, (_, i) => `M${(i + 1) / 3} 0.14V${h - 0.14}`).join('');
const Ring = ({ at: [x, y], color }: { at: [number, number]; color: string }) => (
  <g fill="none">
    <circle cx={x + 0.5} cy={y + 0.5} r="0.74" stroke="#15110f" stroke-width="0.32" />
    <circle cx={x + 0.5} cy={y + 0.5} r="0.74" stroke={color} stroke-width="0.19" />
  </g>
);

function Board({
  q,
  picked,
  tool,
  kind,
  near,
  setNear,
  act,
  pick,
  placed,
  point,
}: {
  q: QuestView;
  picked: string;
  tool: Tool;
  kind: string; // of the monster that a tap puts down
  near: boolean;
  setNear: (near: boolean) => void;
  act: Act;
  pick: (id: string) => void;
  placed: () => void;
  point?: (at: [number, number]) => void; // the next tap only points at a square
}) {
  const box = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLCanvasElement>(null);
  const goal = useRef<[number, number] | null>(null);
  // painted once, large enough for the closer view as well
  useEffect(() => {
    const el = ground.current;
    if (el)
      paintBoard(el, q.board, Math.min(64, Math.max(34, Math.ceil((Math.max(el.clientWidth, 900) * Math.min(devicePixelRatio, 2)) / W))));
  }, [q.board]);
  const mark = q.figs.find((f) => f.id === picked)?.at;
  const here = spotOf(q, picked);
  const eye = mark ? [mark[0] + 0.5, mark[1] + 0.5] : here && [here.box[0] + here.box[2] / 2, here.box[1] + here.box[3] / 2];
  useEffect(() => {
    const el = box.current;
    if (!el || !near) return;
    // where the finger was, else the picked figure, else the middle of everybody
    const all = q.figs.filter((f) => f.at && f.hp > 0).map((f) => f.at!);
    const mid = (k: 0 | 1) => (all.length ? all.reduce((sum, a) => sum + a[k] + 0.5, 0) / all.length : k ? H / 2 : W / 2);
    const [x, y] = goal.current ?? (eye ? [eye[0]! / W, eye[1]! / H] : [mid(0) / W, mid(1) / H]);
    goal.current = null;
    el.scrollTo(x * el.scrollWidth - el.clientWidth / 2, y * el.scrollHeight - el.clientHeight / 2);
  }, [near]);
  useEffect(() => {
    const el = box.current;
    if (el && near && eye && tool === 'wahl')
      el.scrollTo((eye[0]! / W) * el.scrollWidth - el.clientWidth / 2, (eye[1]! / H) * el.scrollHeight - el.clientHeight / 2);
  }, [picked]);
  const tap = (e: MouseEvent & { currentTarget: SVGSVGElement }) => {
    const svg = e.currentTarget;
    const m = svg.getScreenCTM();
    if (!m) return;
    const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const [px, py] = [at.x / W, at.y / H];
    if (px < 0 || py < 0 || px >= 1 || py >= 1) return;
    const width = m.a * W;
    if (tool === 'wahl' && !point) {
      const reach = Math.max(0.75, 22 / m.a); // a finger is wider than a square
      const hit = q.figs
        .filter((f) => f.at && f.hp > 0)
        .map((f) => ({ id: f.id, far: Math.hypot(f.at![0] + 0.5 - px * W, f.at![1] + 0.5 - py * H) }))
        .filter((f) => f.far <= reach)
        .sort((a, b) => a.far - b.far)[0];
      if (hit) return pick(hit.id);
      const thing = q.items.find((i) => {
        const [x, y] = i.edge ? mid(i.edge) : [i.at[0] + i.w / 2, i.at[1] + i.h / 2];
        return Math.abs(x - px * W) <= Math.max(reach, i.w / 2) && Math.abs(y - py * H) <= Math.max(reach, i.h / 2);
      });
      if (thing?.foto) return pick(thing.id);
    }
    // on a phone the squares are too small to hit: the first tap only comes closer
    if (!near && width < 700) {
      goal.current = [px, py];
      return setNear(true);
    }
    const [fx, fy] = [px * W, py * H];
    const [x, y] = [Math.min(W - 1, Math.floor(fx)), Math.min(H - 1, Math.floor(fy))];
    if (point) return point([x, y]);
    if (tool === 'block') return act({ type: 'block', key: `${x},${y}` });
    if (tool === 'monster') return act({ type: 'add', side: 'monster', kind, at: [x, y] });
    if (tool === 'door') {
      const [dx, dy] = [fx - x, fy - y];
      const edges: [number, string, [number, number]][] = [
        [dx, `v:${x - 1},${y}`, [x - 1, y]],
        [1 - dx, `v:${x},${y}`, [x + 1, y]],
        [dy, `h:${x},${y - 1}`, [x, y - 1]],
        [1 - dy, `h:${x},${y}`, [x, y + 1]],
      ];
      const hit = edges
        .filter(([, , n]) => n[0] >= 0 && n[0] < W && n[1] >= 0 && n[1] < H && isWall(q.board, [x, y], n))
        .sort((a, b) => a[0] - b[0])[0];
      if (hit) act({ type: 'door', key: hit[1] });
      return;
    }
    if (tool !== 'figur' || !picked) return;
    if (q.items.some((i) => i.id === picked)) act({ type: 'itemset', id: picked, to: { at: [x, y] } });
    else act({ type: 'set', id: picked, to: { at: [x, y] } });
    placed();
  };
  const fresh = useNew([...q.items.map((i) => i.id + !!i.used), ...q.figs.filter((f) => f.at).map((f) => f.id)]);
  const moves = q.plan?.moves.filter((m) => !m.done) ?? [];
  // on a phone the whole board leaves a square 15 pixels, so the marks grow
  const grown = !near && !matchMedia('(min-width: 900px)').matches ? 'scale(1.45)' : '';
  const standing = q.figs.filter((f): f is Fig & { at: [number, number] } => !!f.at && f.hp > 0).sort((a, b) => a.at[1] - b.at[1]);
  const lights = standing.filter((f) => f.side === 'held').map((f) => f.at);
  const maybe = q.unsure.includes(picked) ? q.maybe?.[picked] : undefined;
  return (
    <div class={'brett' + (near ? ' nah' : '') + (point ? ' zeigt' : '')} ref={box}>
      <canvas ref={ground} />
      <svg viewBox={`0 0 ${W} ${H}`} onClick={tap} role="img" aria-label="Das Spielbrett mit allen Figuren">
        <defs>
          <marker id="spitze" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto">
            <path d="M0 0 10 5 0 10z" fill="#f6e9d2" />
          </marker>
        </defs>
        {q.blocks.map((k) => {
          const [x, y] = k.split(',').map(Number) as [number, number];
          return <path key={k} class="schutt" transform={`translate(${x} ${y})`} d={RUBBLE} />;
        })}
        {stacked(q.items).map((i) => {
          const label = ITEMS[i.kind]![1];
          const look = { opacity: i.hid ? 0.55 : 1 };
          const own = i.used || i.kind === 'ding' || (i.kind === 'moebel' && !!thingOf(i.name));
          if (i.edge) {
            if (q.doors.includes(i.edge)) return null;
            const [x, y] = mid(i.edge);
            return (
              <g
                key={i.id}
                class={i.kind + (/eisen/i.test(i.name) ? ' eisen' : '')}
                transform={`translate(${x} ${y})${i.edge[0] === 'v' ? ' rotate(90)' : ''}`}
                {...look}
              >
                <rect x="-0.5" y="-0.2" width="1" height="0.4" rx="0.05" />
                <path d="M-0.25 -0.2V0.2M0 -0.2V0.2M0.25 -0.2V0.2" />
              </g>
            );
          }
          return (
            <g key={i.id} {...look}>
              <g class={'ding' + (own ? '' : ' ' + i.kind)} transform={`translate(${i.at[0]} ${i.at[1]})`}>
                {own ? (
                  <g key={String(!!i.used)} class={fresh(i.id + !!i.used).trim()} dangerouslySetInnerHTML={{ __html: drawing(i) }} />
                ) : i.kind === 'moebel' && i.name === 'Kamin' ? (
                  <g transform={`scale(${i.w} ${i.h})`} dangerouslySetInnerHTML={{ __html: THINGS.kamin! }} />
                ) : i.kind === 'moebel' ? (
                  <>
                    <rect x="0.1" y="0.1" width={i.w - 0.2} height={i.h - 0.2} rx="0.08" />
                    <path d={PLANKS(i.w, i.h)} />
                  </>
                ) : (
                  <g transform={`scale(${i.w} ${i.h})`} dangerouslySetInnerHTML={{ __html: THINGS[i.kind] ?? '' }} />
                )}
              </g>
              {i.kind === 'moebel' && i.w * i.h > 1 && i.name && i.name !== 'Kamin' && !own && (
                <text
                  class="schild"
                  text-anchor="middle"
                  font-size={Math.min(0.5, (Math.max(i.w, i.h) * 1.75) / i.name.length)}
                  transform={`translate(${i.at[0] + i.w / 2} ${i.at[1] + i.h / 2})${i.h > i.w ? ' rotate(-90)' : ''}`}
                  y="0.16"
                >
                  {i.name}
                </text>
              )}
              <title>{i.name || label}</title>
            </g>
          );
        })}
        {lights.length > 0 && (
          <>
            <mask id="nacht">
              <rect width={W} height={H} fill="#fff" />
              {lights.map(([x, y], i) => (
                <circle key={i} cx={x + 0.5} cy={y + 0.5} r="5.6" fill="url(#schein)" />
              ))}
            </mask>
            <rect class="nacht" width={W} height={H} mask="url(#nacht)" />
            {lights.map(([x, y], i) => (
              <circle key={i} class="glut" cx={x + 0.5} cy={y + 0.5} r="4.2" fill="url(#glut)" />
            ))}
          </>
        )}
        {q.fog && <path class="nebel" d={dark(q.open)} opacity="0.8" />}
        {q.doors.map((k) => {
          const [x, y] = mid(k);
          return (
            <g key={k} class="offen" transform={`translate(${x} ${y})${k[0] === 'v' ? ' rotate(90)' : ''}`}>
              <rect x="-0.36" y="-0.2" width="0.72" height="0.4" />
              <path d="M-0.42 -0.26V0.26M0.42 -0.26V0.26" />
            </g>
          );
        })}
        {maybe && <rect class="vielleicht" x={maybe[0] + 0.1} y={maybe[1] + 0.1} width="0.8" height="0.8" rx="0.1" />}
        {moves.map((m) => {
          const target = q.figs.find((f) => f.id === m.target)?.at;
          const stand = m.first === 'ziehen' ? m.to : m.from;
          return (
            <g key={m.id} fill="none">
              {m.from.join() !== m.to.join() && (
                <path
                  d={`M${m.from[0] + 0.5} ${m.from[1] + 0.5}L${m.to[0] + 0.5} ${m.to[1] + 0.5}`}
                  stroke="#f6e9d2"
                  stroke-width="0.12"
                  marker-end="url(#spitze)"
                />
              )}
              {target && (
                <path
                  d={`M${stand[0] + 0.5} ${stand[1] + 0.5}L${target[0] + 0.5} ${target[1] + 0.5}`}
                  stroke="#ff7a5c"
                  stroke-width="0.16"
                  stroke-dasharray="0.18 0.12"
                />
              )}
            </g>
          );
        })}
        {standing.map((f) => (
          <g key={f.id} opacity={f.hid ? 0.75 : 1}>
            <ellipse cx={f.at[0] + 0.64} cy={f.at[1] + 0.78} rx="0.58" ry="0.5" fill="#000" opacity="0.55" />
            <use class={fresh(f.id).trim()} href={kopf(faceOf(f))} x={f.at[0] - 0.09} y={f.at[1] - 0.09} width="1.18" height="1.18" />
            {shownRank(q, f) && <Gilt at={f.at} boss={shownRank(q, f) === 'boss'} r={0.6} />}
            {f.kind && !FACES[f.kind] && (
              <g class="kuerzel">
                <circle cx={f.at[0] + 0.12} cy={f.at[1] + 0.86} r="0.27" />
                <text x={f.at[0] + 0.12} y={f.at[1] + 0.96}>
                  {f.short.replace(/\d+$/, '')}
                </text>
              </g>
            )}
          </g>
        ))}
        {/* above every figure, so that no neighbour hides them */}
        {moves.map((m) => {
          const at = q.figs.find((f) => f.id === m.target)?.at;
          return at && <Ring key={m.id} at={at} color="#ff7a5c" />;
        })}
        {mark && <Ring at={mark} color="#ffb74a" />}
        {here && (
          <rect
            class="hier"
            x={here.box[0] - 0.06}
            y={here.box[1] - 0.06}
            width={here.box[2] + 0.12}
            height={here.box[3] + 0.12}
            rx="0.18"
          />
        )}
        {q.unsure.map((id) => {
          const box = spotOf(q, id)?.box;
          return (
            box && (
              <g key={id} class="marken">
                <g class="siegel" transform={`translate(${box[0] + box[2]} ${box[1] + 0.02}) ${grown}`}>
                  <circle r="0.29" />
                  <text y="0.16" text-anchor="middle" font-size="0.48">
                    ?
                  </text>
                </g>
              </g>
            )
          );
        })}
        {standing.map((f) => {
          const n = standing.some((o) => o !== f && o.side === 'monster' && o.kind === f.kind) ? /\d+$/.exec(f.short)?.[0] : '';
          return (
            <g key={f.id} class="marken">
              {n && (
                <g transform={`translate(${f.at[0] + 0.04} ${f.at[1] + 0.92}) ${grown}`}>
                  <circle r="0.25" />
                  <text y="0.15" text-anchor="middle" font-size="0.42">
                    {n}
                  </text>
                </g>
              )}
              {hurt(f) && f.side === 'held' && (
                <g class="blut" transform={`translate(${f.at[0] + 0.98} ${f.at[1] + 0.92}) ${grown}`}>
                  <use href="#herz" x="-0.33" y="-0.3" width="0.66" height="0.6" />
                  <text y="0.13" text-anchor="middle" font-size="0.4">
                    {f.hp}
                  </text>
                </g>
              )}
              {q.unsure.includes(f.id) && (
                <g class="siegel" transform={`translate(${f.at[0] + 1} ${f.at[1] + 0.02}) ${grown}`}>
                  <circle r="0.29" />
                  <text y="0.16" text-anchor="middle" font-size="0.48">
                    ?
                  </text>
                </g>
              )}
            </g>
          );
        })}
        <PingMarks grown={grown ? 1.45 : 1} />
      </svg>
    </div>
  );
}

/** For a big screen in the room: only to look at, and never more than the players know. */
function Screen({ q, up }: { q: QuestView; up: boolean }) {
  const [loud, setLoud] = useStored('vorlesen', false);
  useStory(q, loud);
  const fresh = useFresh(q, 9000);
  const blow = openBlow(q);
  return (
    <div class="hq tv">
      <TrimDefs />
      <Board
        {...{ q, picked: q.turn, tool: 'wahl', kind: '', near: false }}
        setNear={() => {}}
        act={() => {}}
        pick={() => {}}
        placed={() => {}}
      />
      <PingText />
      <BigPicture q={q} />
      <SceneShow q={q} ms={7000} />
      <aside>
        <h1>Runde {q.round}</h1>
        <Gauges q={q} />
        {blow ? (
          <>
            <BlowDice b={blow} />
            <p class="dran">{blow.name} wehrt ab</p>
          </>
        ) : (
          fresh && <Result r={fresh} key={fresh.id} />
        )}
        {q.turn && <p class="dran">Am Zug: {turnOf(q)}</p>}
        {!up && <p class="warn">Keine Verbindung. Ich versuche es weiter.</p>}
        {q.ask && <p class="warn">{q.ask.only ? 'Das Foto wird gelesen …' : 'Die Monster überlegen …'}</p>}
        {q.figs
          .filter((f) => f.side === 'held')
          .map((f) => (
            <div key={f.id} class={'fig' + (f.hp ? '' : ' tot') + (hurt(f) ? ' weh' : '') + (q.turn === f.id ? ' an' : '')}>
              <span class="wer">
                <Face name={faceOf(f)} />
                <span>
                  <strong>{f.name}</strong>
                  {!!f.states?.length && <small>{f.states.join(', ')}</small>}
                  <Hearts f={f} />
                </span>
              </span>
              <b>
                {f.hp}
                <small>/{f.max}</small>
              </b>
            </div>
          ))}
        {q.plan && (
          <>
            {q.plan.tell && <p class="tell">{q.plan.tell}</p>}
            <ol class="zuege">
              {q.plan.moves
                .filter((m) => !m.done)
                .map((m) => (
                  <MoveRow key={m.id} q={q} m={m} />
                ))}
            </ol>
          </>
        )}
        <div class="wahl">
          <button
            class="link"
            onClick={() => {
              if (!loud) speak('Ich lese vor.');
              setLoud(!loud);
            }}
          >
            {loud ? 'Nicht mehr vorlesen' : 'Züge vorlesen'}
          </button>
          <button class="link" onClick={() => document.documentElement.requestFullscreen?.()}>
            Vollbild
          </button>
        </div>
      </aside>
    </div>
  );
}

/** What was done last, for a moment. Not for what lay there when the page came up. */
function useDone(undo: QuestView['undo']) {
  const known = useRef(undo?.id);
  const [text, setText] = useState('');
  useEffect(() => {
    const id = undo?.id;
    const more = id !== undefined && id > (known.current ?? 0);
    if (more) known.current = id;
    setText(more ? undo!.text : '');
    if (!more) return;
    const t = setTimeout(() => setText(''), 4000);
    return () => clearTimeout(t);
  }, [undo?.id]);
  return text;
}

function Game({ q, up, act, send, problem }: { q: QuestView; up: boolean; act: Act; send: Send; problem: string }) {
  const [light, setLight] = useStored('hell', false);
  const [mine, setMine] = useStored('mein-held', '');
  const [loud, setLoud] = useStored('vorlesen', false);
  const [fixed, setFixed] = useStored('kamera', true);
  const [picked, setPicked] = useState('');
  const [tool, setTool] = useState<Tool>('wahl');
  const [kind, setKind] = useState('');
  const [values, setValues] = useState('');
  const [search, setSearch] = useState('');
  const [near, setNear] = useState(false);
  const [asking, setAsking] = useState(false); // going through what the photo left open, only if somebody wants to
  const [chapter, setChapter] = useState(() => {
    // what only the DM has begins with signing in as the DM
    const known = topicsOf(q.dms ? 'm' : 'f').some((t) => t.id === askedTopic);
    return askedTopic && !known ? 'codes' : (askedTopic ?? '');
  }); // of the settings, where a link from the page of the host leads to
  const [tab, setTab] = useState<Tab>(askedTopic === null ? 'held' : 'mehr');
  const [duel, setDuel] = useState<Duel>({ who: mine, foe: '' });
  const fresh = useFresh(q, 9000);
  const blow = openBlow(q);
  const pointing = usePointing(act, mine || undefined);
  useStory(q, loud);
  const done = useDone(q.undo);
  const photos = usePhotos(q, send, fixed);
  const put = (to: Tool, what = '') => {
    setPicked('');
    setValues('');
    setKind(what);
    setTool(to);
    window.scrollTo(0, 0);
  };
  const select = (id: string) => {
    if (id !== picked) setValues('');
    const fig = q.figs.find((f) => f.id === id);
    if (tab === 'wurf' && fig) {
      const who = q.figs.find((f) => f.id === duel.who && f.hp > 0);
      return setDuel(who && who.side !== fig.side ? { who: who.id, foe: id } : { who: id, foe: '' });
    }
    setPicked(id);
    setTool(!fig || fig.at ? 'wahl' : 'figur');
    if (fig) setTab(fig.side);
  };
  const clear = () => {
    setPicked('');
    setValues('');
    setTool('wahl');
  };
  /** Another list starts at its top. */
  const show = (to: Tab) => {
    setValues('');
    setChapter('');
    setTab(to);
    document.querySelector('.hq main')?.scrollTo(0, 0); // beside the board the list scrolls by itself
    window.scrollTo(0, Math.min(window.scrollY, document.querySelector<HTMLElement>('.hq header')?.offsetHeight ?? 0));
  };
  const dice = (d: Duel) => {
    clear();
    setDuel(d);
    show('wurf');
  };
  useEffect(() => void (!q.unsure.length && setAsking(false)), [q.unsure.length]);
  const planned = q.plan?.id;
  useEffect(() => {
    if (planned !== undefined) show('zug');
    else setTab((t) => (t === 'zug' ? 'held' : t));
  }, [planned]);
  const now: Tab = tab === 'zug' && !q.plan ? 'held' : tab;
  const count = (side: Fig['side']) => q.figs.filter((f) => f.side === side && f.hp > 0).length;
  const rows = (side: Fig['side']) =>
    q.figs
      .filter((f) => f.side === side)
      .sort((a, b) => (q.turn ? 0 : Number(b.id === mine) - Number(a.id === mine))) // while turns are kept, the list shows their order
      .map((f) => (
        <Row
          key={f.id}
          q={q}
          f={f}
          on={picked === f.id}
          open={values === f.id}
          ask={q.unsure.includes(f.id)}
          turn={q.turn === f.id}
          mine={mine === f.id}
          own={() => setMine(mine === f.id ? '' : f.id)}
          pick={() => (picked === f.id ? clear() : select(f.id))}
          mark={() => {
            if (picked === f.id) return;
            setPicked(f.id);
            setValues('');
            setTool('wahl');
          }}
          act={act}
        />
      ));
  const moreKinds = Object.keys(MORE).filter((k) => k.toLowerCase().includes(search.trim().toLowerCase()));
  const kindButton = (k: string) => (
    <button key={k} onClick={() => put('monster', k)}>
      <span class="fass">
        <Face name={faceOfKind(k)} />
        <Setting hero={false} />
      </span>
      <span>
        {k}
        {skillsOf(k) && <small>{skillsOf(k)}</small>}
      </span>
    </button>
  );
  const chosen = nameIn(q, picked);
  const thing = q.items.find((i) => i.id === picked);
  const { busy, waiting, camera } = photos;
  const shot = (label: string, moment?: 'zwischendurch', main = false) =>
    camera ? (
      <button class={main ? 'los' : ''} disabled={moment ? busy : waiting} onClick={() => send({ cam: true, when: moment })}>
        {label}
      </button>
    ) : (
      <Photo label={label} main={main} busy={moment ? busy : waiting} take={(p) => photos.take(p, moment)} />
    );
  const lens = (
    <>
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
    </>
  );
  const help: Record<Tool, string> = {
    wahl: chosen || (thing ? thing.name || ITEMS[thing.kind]![1] : 'Tipp eine Figur an.'),
    figur: chosen
      ? `Tipp auf das Feld von ${chosen}.`
      : thing
        ? 'Tipp auf das Feld, das am weitesten links oben liegt.'
        : 'Tipp eine Figur an.',
    door: 'Tipp auf die Wand mit der offenen Tür, noch einmal schließt sie.',
    block: 'Tipp auf Felder, durch die niemand geht.',
    monster: `Jeder Tipp stellt einmal ${kind} auf.`,
  };
  const free = tool === 'wahl' || tool === 'figur';
  // after a photo: one figure after the other, the picked one first; nobody has to
  const doubt =
    tool === 'wahl' && (picked ? q.unsure.includes(picked) : asking) ? q.figs.find((f) => f.id === (picked || q.unsure[0])) : undefined;
  const other = doubt && q.maybe?.[doubt.id];
  const open = doubt
    ? ''
    : tool === 'wahl'
      ? picked && q.unsure.includes(picked)
        ? picked
        : picked || !asking
          ? ''
          : (q.unsure[0] ?? '')
      : '';
  const found = open ? spotOf(q, open) : null;
  const check = (ok: boolean, shut = false) => {
    act({ type: 'check', id: open, ok, shut });
    clear();
  };
  const stand = (at: [number, number]) => {
    act({ type: 'set', id: doubt!.id, to: { at } });
    clear();
  };
  const later = () => {
    clear();
    setAsking(false);
  };
  // the row over the board keeps away from the figure it asks about
  const deep = (doubt?.at ?? q.figs.find((f) => f.id === picked)?.at ?? found?.box ?? thing?.at ?? [0, 0])[1] > 9;
  const calm = tool === 'wahl' && !doubt && !found && !chosen && !thing;
  const settings: Record<string, preact.ComponentChildren> = {
    brett: (
      <>
        <h2>Brett einrichten</h2>
        <div class="wahl">
          <button class="link" onClick={() => put('door')}>
            Offene Türen
          </button>
          <button class="link" onClick={() => put('block')}>
            Gesperrte Felder
          </button>
        </div>
        {!q.dms && <Sides q={q} act={act} />}
      </>
    ),
    stand: (
      <>
        <Saves q={q} act={act} />
        <h2>Neu beginnen</h2>
        <NewGame q={q} act={act} />
        <Shots q={q} />
      </>
    ),
    regeln: <RuleSets q={q} act={act} />,
    ansicht: (
      <>
        <h2>Bildschirm</h2>
        <div class="wahl">
          <button class="link" onClick={() => setLight(!light)}>
            {light ? 'Dunkle Ansicht' : 'Helle Ansicht'}
          </button>
          <a class="link" href="/heroquest?tv" target="_blank" rel="noreferrer">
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
    codes: <Access q={q} />,
  };
  return (
    <div class={'hq sp' + (light ? ' light' : '')}>
      <TrimDefs />
      <SceneShow q={q} />
      <header>
        <a class="zurueck" href="/?spiel" aria-label="Zur Auswahl der Spiele">
          ‹
        </a>
        <h1>
          <Crest />
          HeroQuest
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
        {q.turn && (
          <div class="dran">
            <span>
              Am Zug: <strong>{turnOf(q)}</strong>
            </span>
            <button class="link" onClick={() => act({ type: 'turn', to: 'next' })}>
              Weiter
            </button>
          </div>
        )}
        <Gauges q={q} />
      </header>

      <div class={'oben' + (values ? ' werte' : '')}>
        <div class={'bild' + (tool === 'wahl' ? ' frei' : '') + (deep ? ' tief' : '')}>
          <Board
            {...{
              q,
              picked: now === 'wurf' ? duel.foe || duel.who : picked || doubt?.id || open,
              tool,
              kind,
              near,
              setNear,
              act,
            }}
            pick={select}
            point={pointing.on ? pointing.point : undefined}
            placed={() => (thing && q.unsure.includes(picked) ? clear() : setTool('wahl'))}
          />
          <PingText on={pointing.ask} />
          {calm ? (
            <div class="ruhig">
              <p>{help.wahl}</p>
              {q.unsure.length > 0 && (
                <button class="fragen" aria-label={`${q.unsure.length} Stellen vom Foto prüfen`} onClick={() => setAsking(true)}>
                  <i>?</i>
                  {q.unsure.length} prüfen
                </button>
              )}
              {lens}
            </div>
          ) : doubt ? (
            <div class="pruef">
              <p>
                {doubt.at ? (
                  <>
                    <strong>{called(doubt)}</strong> auf {nameOf(doubt.at)}
                    {other && ` oder ${nameOf(other)}`}?
                  </>
                ) : (
                  <>
                    Wo steht <strong>{called(doubt)}</strong>?
                  </>
                )}
                <small>
                  {q.unsure.length > 1 ? `Noch ${q.unsure.length} offen` : 'Dann ist alles geprüft'}
                  {chosen && (
                    <button class="link" aria-expanded={values === picked} onClick={() => setValues(values === picked ? '' : picked)}>
                      Werte
                    </button>
                  )}
                </small>
              </p>
              {lens}
              <div>
                {doubt.side === 'monster' && <Kinds f={doubt} act={act} />}
                {doubt.at && (
                  <button class="ja" onClick={() => stand(doubt.at!)}>
                    {other ? nameOf(doubt.at) : 'Stimmt'}
                  </button>
                )}
                {other && <button onClick={() => stand(other)}>{nameOf(other)}</button>}
                <button
                  onClick={() => {
                    select(doubt.id);
                    setTool('figur');
                  }}
                >
                  Woanders
                </button>
                {asking && (
                  <button class="spaeter" aria-label="Später prüfen" onClick={later}>
                    ×
                  </button>
                )}
              </div>
            </div>
          ) : found ? (
            <div class="pruef">
              <p>
                <strong>{found.label}</strong> auf {found.where}?
                <small>{q.unsure.length > 1 ? `Noch ${q.unsure.length} offen` : 'Dann ist alles geprüft'}</small>
              </p>
              {lens}
              <div>
                {found.item && !found.item.edge && <Pieces i={found.item} act={(op) => (setPicked(open), act(op))} />}
                <button class="ja" onClick={() => check(true)}>
                  Stimmt
                </button>
                {!found.item && q.doors.includes(open) && <button onClick={() => check(true, true)}>Zu</button>}
                {found.item && !found.item.edge && (
                  <button
                    onClick={() => {
                      setPicked(open);
                      setTool('figur');
                    }}
                  >
                    Woanders
                  </button>
                )}
                <button onClick={() => check(false)}>Weg</button>
                {asking && (
                  <button class="spaeter" aria-label="Später prüfen" onClick={later}>
                    ×
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div class={'hilfe' + (free && thing ? ' ding' : '')}>
              <p>{help[tool]}</p>
              {!free ? (
                <>
                  {tool === 'monster' && (
                    <button class="link" onClick={() => act({ type: 'add', side: 'monster', kind })}>
                      Ohne Feld
                    </button>
                  )}
                  <button class="link" onClick={() => setTool('wahl')}>
                    Fertig
                  </button>
                </>
              ) : (
                chosen && (
                  <>
                    <button class="link" aria-pressed={tool === 'figur'} onClick={() => setTool(tool === 'figur' ? 'wahl' : 'figur')}>
                      {tool === 'figur' ? 'Abbrechen' : 'Versetzen'}
                    </button>
                    <button class="link" aria-expanded={values === picked} onClick={() => setValues(values === picked ? '' : picked)}>
                      Werte
                    </button>
                  </>
                )
              )}
              {free && thing?.foto && (
                <>
                  {!thing.edge && (
                    <button class="link" onClick={() => setTool(tool === 'figur' ? 'wahl' : 'figur')}>
                      {tool === 'figur' ? 'Abbrechen' : 'Versetzen'}
                    </button>
                  )}
                  {!thing.edge && thing.w !== thing.h && tool === 'wahl' && (
                    <button class="link" onClick={() => act({ type: 'itemset', id: thing.id, to: { w: thing.h, h: thing.w } })}>
                      Drehen
                    </button>
                  )}
                  {tool === 'wahl' && (
                    <button
                      class="link"
                      onClick={() => {
                        act({ type: 'itemdrop', id: thing.id });
                        clear();
                      }}
                    >
                      Entfernen
                    </button>
                  )}
                </>
              )}
              {lens}
            </div>
          )}
          {!calm && <div class="ruhig eck">{lens}</div>}
        </div>
        <nav>
          {(
            [
              ['held', 'Helden', count('held')],
              ['monster', 'Monster', count('monster')],
              ...(q.plan ? [['zug', 'Züge', q.plan.moves.filter((m) => !m.done).length] as const] : []),
              ['mehr', 'Mehr', 0],
            ] as const
          ).map(([key, label, n]) => (
            <button key={key} aria-pressed={now === key} onClick={() => show(key)}>
              {label}
              {n > 0 && <small> {n}</small>}
            </button>
          ))}
        </nav>
      </div>

      <main>
        {now === 'wurf' && <Dicer {...{ q, mine, duel, setDuel, act }} top={() => show('wurf')} face={(f) => <Face name={faceOf(f)} />} />}
        {q.seen && now !== 'zug' && now !== 'wurf' && <p class="still gelesen">{q.seen}</p>}

        {now === 'held' && (
          <>
            {rows('held')}
            <Away away={q.away} act={act} />
            <div class="wahl">
              <button class="link" onClick={() => act({ type: 'turn', to: q.turn ? '' : firstTurn(q.figs) })}>
                {q.turn ? 'Zugfolge ausblenden' : 'Zeigen, wer dran ist'}
              </button>
              <button class="link" onClick={() => act({ type: 'add', side: 'held', kind: 'Held' })}>
                Anderer Held dazu
              </button>
            </div>
            <MoreHeroes figs={[...q.figs, ...q.away]} act={act} />
            <Divider />
            <h2>Söldner</h2>
            <p class="still">Kosten je 75 Gold und kämpfen auf eurer Seite.</p>
            <div class="wahl">
              {Object.keys(HIRED).map((k) => (
                <button key={k} class="link" onClick={() => act({ type: 'add', side: 'held', kind: k })}>
                  {k}
                </button>
              ))}
            </div>
          </>
        )}
        {now === 'monster' && (
          <>
            {rows('monster')}
            <Divider />
            <p class="still">
              Wähl eine Art und tipp auf die Felder. Neue Monster bekommen die Werte aus „{q.rules.name}“, du kannst sie jederzeit ändern:
            </p>
            <div class="arten-wahl">{Object.keys(FIRST_BOX).map(kindButton)}</div>
            <details class="mehr-arten">
              <summary>Weitere Monster ({Object.keys(MORE).length})</summary>
              <input
                type="search"
                aria-label="Monster suchen"
                placeholder="Suchen"
                value={search}
                onInput={(e) => setSearch(e.currentTarget.value)}
              />
              <div class="arten-wahl">{moreKinds.map(kindButton)}</div>
              {!moreKinds.length && <p class="still">Keins heißt so. Nimm „Anderes Monster“ und gib ihm einen Namen.</p>}
            </details>
          </>
        )}
        {now === 'zug' && q.plan && (
          <>
            {q.plan.tell && <p class="tell">{q.plan.tell}</p>}
            <ol class="zuege">
              {q.plan.moves.map((m) => (
                <MoveRow key={m.id} {...{ q, m, act }} roll={() => dice({ who: m.id, foe: m.target!, plan: q.plan!.id })} />
              ))}
            </ol>
            {q.trouble && <p class="warn">{q.trouble}</p>}
            <p class="still">
              {q.plan.by === 'einfache Regeln' ? 'Nach einfachen Regeln, ohne KI' : `Von ${q.plan.by}`}. Tipp jeden Zug an, der am Tisch
              gemacht ist.
              {q.plan.note && ' ' + q.plan.note}
            </p>
            <div class="wahl">
              <button class="link" onClick={() => speak(story(q))}>
                Vorlesen
              </button>
              <button aria-pressed={loud} onClick={() => setLoud(!loud)}>
                Immer vorlesen
              </button>
            </div>
          </>
        )}
        {now === 'mehr' && (
          <>
            <Settings
              start={chapter}
              nowFinds={NOW.filter((f) => f[2].includes(q.dms ? 'm' : 'f'))}
              now={
                <>
                  <Wants q={q} act={act} />
                  {!q.dms && <Levels q={q} act={act} />}
                </>
              }
              topics={topicsOf(q.dms ? 'm' : 'f').map((t) => ({
                ...t,
                about: t.id === 'regeln' ? q.rules.name : t.id === 'brett' ? 'Türen, gesperrte Felder' : t.about.replace(', Verlauf', ''),
                body: () => settings[t.id],
                finds: t.finds.filter(([l]) => !(l === 'Fotos' && !q.shots.length) && !(l === 'Feste Kamera nehmen' && !q.cam)),
              }))}
            />
            {q.dms && <p class="still">Es gelten die Regeln „{q.rules.name}“.</p>}
          </>
        )}
      </main>

      <div class="fackeln" aria-hidden="true">
        <Torch />
        <Torch />
      </div>
      <div class="leiste">
        <div role={up && (problem || photos.left) ? 'alert' : 'status'}>
          {hasNews(q, up, problem, photos) && <News {...{ q, up, problem, photos, act }} />}
        </div>
        {blow && now !== 'wurf' && (
          <div class="treffer" role="alert">
            <p>
              <strong>{blow.name}</strong> wehrt ab: {hits(blow)}
            </p>
            <button class="los" onClick={() => show('wurf')}>
              Abwehren
            </button>
          </div>
        )}
        {/* floats over the list for a moment and takes no room */}
        <div class="ruf" aria-live="polite">
          {fresh && !blow && now !== 'wurf' ? (
            <p>
              <span>
                {title(fresh)}: <strong>{outcome(fresh)}</strong>
              </span>
              <button class="link" onClick={() => show('wurf')}>
                Ansehen
              </button>
            </p>
          ) : (
            done && !(now === 'wurf' && (fresh || blow)) && <p key={done}>{done}</p>
          )}
        </div>
        <div class="knoepfe">
          <button
            class="wuerfel"
            aria-label="Würfel"
            aria-pressed={now === 'wurf'}
            onClick={() => {
              if (now === 'wurf') return show(q.plan ? 'zug' : 'held');
              const f = q.figs.find((o) => o.id === picked && o.hp > 0);
              const own = usual(q, mine);
              const heroic = !!q.turn && q.turn !== 'monster';
              // while the heroes are on, a monster somebody looked at is rather the target
              dice(!f ? { who: own, foe: '' } : f.side === 'monster' && heroic && own ? { who: own, foe: f.id } : { who: f.id, foe: '' });
            }}
          >
            <DiceIcon />
          </button>
          <button
            class="zurueckholen"
            aria-label={q.undo ? `Rückgängig: ${q.undo.text}` : 'Rückgängig'}
            title={q.undo?.text}
            disabled={!q.undo}
            onClick={() => act({ type: 'undo', id: q.undo!.id })}
          >
            <BackIcon />
          </button>
          {now === 'zug' && q.plan ? (
            <>
              <button onClick={() => act({ type: 'dismiss' })}>Verwerfen</button>
              <button class="los" onClick={() => act({ type: 'accept', plan: q.plan!.id })}>
                {q.plan.moves.some((m) => m.done) ? 'Rest ausgeführt' : 'Alle ausgeführt'}
              </button>
            </>
          ) : q.want === 'hand' ? (
            <>
              {shot('Foto vom Brett', 'zwischendurch', true)}
              <button onClick={() => act({ type: 'round', by: 1 })}>Nächste Runde</button>
            </>
          ) : (
            <>
              {shot('Foto + Monsterzug')}
              <button class="los" disabled={waiting} onClick={() => send({})}>
                Monster sind dran
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Join({ done }: { done: () => void }) {
  return (
    <div class="hq">
      <h1>HeroQuest</h1>
      <Door game="heroquest" done={done} warn="warn" open="link" />
      <p>
        <a class="link" href="/heroquest/leitung">
          Ich leite das Spiel
        </a>
      </p>
      <p>
        <a class="link" href="/?spiel">
          Anderes Spiel
        </a>
      </p>
    </div>
  );
}

const TV = new URLSearchParams(location.search).has('tv');

function App() {
  const [inside, setInside] = useState<boolean | null>(null);
  const [q, setQ] = useState<QuestView | null>(null);
  const [up, setUp] = useState(true);
  const [problem, setProblem] = useState('');
  const check = () => {
    api<{ in: boolean }>('/api/heroquest/status').then(
      (v) => setInside(v.in),
      () => setTimeout(check, 2500),
    );
  };
  useEffect(check, []);
  useEffect(() => {
    if (!inside) return;
    return live<QuestView>('/api/heroquest/live' + (TV ? '?tv' : ''), { data: setQ, up: setUp, ping: pinged, bye: () => setInside(false) });
  }, [inside]);
  /** False: it did not get there, so it is worth trying again. */
  const send = (path: string, body: object, ms: number) =>
    api(path, body, { signal: AbortSignal.timeout(ms) }).then(
      () => (setProblem(''), true),
      (e) => {
        if (e instanceof ApiError && e.status === 401) setInside(false);
        else setProblem(sayError(e));
        return e instanceof ApiError && e.own && e.status < 500 && e.status !== 401;
      },
    );
  if (inside === false) return <Join done={check} />;
  if (!inside || !q) return <p class="hq">Einen Moment …</p>;
  if (TV) return <Screen q={q} up={up} />;
  const page = {
    ...{ q, up, problem },
    act: (op: QuestOp) => void send('/api/heroquest/op', op, 15_000),
    send: (body: object) => send('/api/heroquest/ask', body, 60_000),
  };
  return q.dm ? <Desk {...page} /> : <Game {...page} />;
}

render(
  <>
    <Faces />
    <App />
  </>,
  document.getElementById('app')!,
);
