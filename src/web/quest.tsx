/** HeroQuest beside the real board: body points, photos of every round, and the moves of the monsters. */
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { type BoardName, SIDES_OF_BOARD } from '../shared/quest-boards.ts';
import { HIRED, LIKE, MORE, SKILLS, skillsOf } from '../shared/quest-monsters.ts';
import {
  FIRST_BOX,
  FURNITURE,
  diceOf,
  type Fig,
  H,
  ITEMS,
  type Item,
  type Level,
  MONSTERS,
  type Move,
  type Quest,
  type QuestOp,
  type QuestView,
  RANGER,
  STATES,
  W,
  isOpen,
  isWall,
  nameOf,
  sides,
  squareOf,
} from '../shared/quest.ts';
import { ApiError, api, live, sayError, uid, useStored } from './common.ts';
import { paintBoard } from './paint/board.js';
import { FACES } from './paint/faces.js';
import { Dicer, type Duel, Result, useFresh } from './quest-dice.tsx';
import { KindOptions, RuleSets } from './quest-rules.tsx';
import { outcome, title } from '../shared/quest-dice.ts';
import './quest.css';

type Tool = 'wahl' | 'figur' | 'door' | 'block' | 'monster' | 'item' | 'reveal';
type Tab = 'wurf' | 'held' | 'monster' | 'zug' | 'dm' | 'mehr';
type Act = (op: QuestOp) => void;
const faceOfKind = (kind = '') => (FACES[kind] ? kind : (LIKE[kind] ?? 'Anderes Monster'));
/** Whose picture a figure gets: a hero keeps it under a new name. */
const HEROES: Record<string, string> = { h1: 'Barbar', h2: 'Zwerg', h3: 'Elf', h4: 'Zauberer' };
const faceOf = (f: Fig) =>
  f.side === 'monster' ? faceOfKind(f.kind) : FACES[f.name] && !MONSTERS[f.name] ? f.name : (HEROES[f.id] ?? 'Held');
/** Every picture once on the page, everything else points here. */
const Faces = () => (
  <svg class="vorrat" aria-hidden="true">
    <defs>
      <clipPath id="rund">
        <circle cx="50" cy="50" r="43" />
      </clipPath>
      {(
        [
          ['held', '#4d6d9c', '#17233f', '#dfeaf6', '#6f8fb8', '#28405f'],
          ['monster', '#a5452f', '#3a100e', '#ffc2a0', '#c4452c', '#5a1610'],
        ] as const
      ).map(([side, near, far, a, b, c]) => (
        <g key={side}>
          <radialGradient id={'grund-' + side} cx=".3" cy=".2" r="1">
            <stop stop-color={near} />
            <stop offset="1" stop-color={far} />
          </radialGradient>
          <linearGradient id={'rand-' + side} x2=".7" y2="1">
            <stop stop-color={a} />
            <stop offset=".5" stop-color={b} />
            <stop offset="1" stop-color={c} />
          </linearGradient>
        </g>
      ))}
      {Object.entries(FACES).map(([name, inside]) => {
        const side = MONSTERS[name] ? 'monster' : 'held';
        return (
          <symbol key={name} id={'kopf-' + name.replace(/\W/g, '')} viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="49" fill="#0b0808" />
            <circle cx="50" cy="50" r="43" fill={`url(#grund-${side})`} />
            <g clip-path="url(#rund)">
              <g transform="translate(7 10) scale(.86)" dangerouslySetInnerHTML={{ __html: inside }} />
            </g>
            <circle cx="50" cy="50" r="44.5" fill="none" stroke={`url(#rand-${side})`} stroke-width="6" />
          </symbol>
        );
      })}
      <symbol id="herz" viewBox="0 0 24 22">
        <path d="M12 21C4 15 1 11 1 6.500C1 3 3.500 1 6.500 1C9 1 11 2.500 12 5C13 2.500 15 1 17.500 1C20.500 1 23 3 23 6.500C23 11 20 15 12 21Z" />
      </symbol>
      <radialGradient id="schein">
        <stop offset="0" stop-color="#000" />
        <stop offset=".45" stop-color="#000" stop-opacity=".85" />
        <stop offset="1" stop-color="#000" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="glut">
        <stop stop-color="#ffb347" stop-opacity=".2" />
        <stop offset="1" stop-color="#ff8a2a" stop-opacity="0" />
      </radialGradient>
    </defs>
  </svg>
);
const kopf = (name: string) => '#kopf-' + name.replace(/\W/g, '');
const Face = ({ name }: { name: string }) => (
  <svg class="kopf" viewBox="0 0 100 100" aria-hidden="true">
    <use href={kopf(name)} />
  </svg>
);
const Hearts = ({ f }: { f: Fig }) => (
  <span class={'herzen' + (f.max > 10 ? ' viele' : '')} aria-hidden="true">
    {Array.from({ length: f.max }, (_, i) => (
      <svg key={i} class={i < f.hp ? 'voll' : ''} viewBox="0 0 24 22">
        <use href="#herz" />
        {i < f.hp && <path d="M4 7C4 4.500 6 3.500 7.500 4" />}
      </svg>
    ))}
  </span>
);
/** Short enough for a row, and the number stays with its name. */
const called = (f: Fig) => f.name.replace(/^Anderes (?=Monster)/, '').replace(/ (?=\d+$)/, '\u00a0');
const hurt = (f: Fig) => f.max > 1 && f.hp > 0 && f.hp <= f.max / 2;
const EDGE = 1600; // pixels of the longer side of a photo
const SHARP = 3200; // the same for the four pieces of it, in which the figures are large enough to tell them apart

const when = (at: number) => new Date(at).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
interface Shot {
  photo: string;
  parts: string[];
}
/** A JPEG of a part of a picture, as base64; x, y and size go from 0 to 1. */
function jpeg(from: CanvasImageSource, width: number, height: number, edge: number, x = 0, y = 0, size = 1): string {
  const scale = Math.min(1, edge / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale * size);
  canvas.height = Math.round(height * scale * size);
  const [w, h] = [width * size, height * size];
  canvas.getContext('2d')!.drawImage(from, x * width, y * height, w, h, 0, 0, canvas.width, canvas.height);
  const text = canvas.toDataURL('image/jpeg', 0.85).split(',')[1]!;
  canvas.width = canvas.height = 0; // gives the memory back at once
  return text;
}
/** The whole picture small, and larger in four pieces that overlap, if there is more to see in them. */
function shoot(from: CanvasImageSource, width: number, height: number): Shot {
  const corners = Math.max(width, height) > EDGE ? [0, 0.45].flatMap((y) => [0, 0.45].map((x) => [x, y] as const)) : [];
  return {
    photo: jpeg(from, width, height, EDGE),
    parts: corners.map(([x, y]) => jpeg(from, width, height, SHARP, x, y, 0.55)),
  };
}
async function shrink(file: File): Promise<Shot> {
  // already small when it is decoded: a phone may not have the memory for the whole picture
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image', resizeWidth: 2400, resizeQuality: 'medium' });
  try {
    return shoot(picture, picture.width, picture.height);
  } finally {
    picture.close();
  }
}

/**
 * The camera inside the page. With the camera app of the phone in front, Android may end the browser for want of memory,
 * and then the photo is gone.
 */
function Camera({ take, close }: { take: (shot: Shot | null) => void; close: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'wait' | 'on' | 'none'>('wait');
  useEffect(() => {
    let stream: MediaStream | null = null;
    let gone = false;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
        });
        if (gone) return stop();
        video.current!.srcObject = stream;
        await video.current!.play();
        setState('on');
      } catch {
        stop();
        if (!gone) setState('none');
      }
    })();
    return () => {
      gone = true;
      stop();
    };
  }, []);
  return (
    <div class="kamera" role="dialog" aria-label="Foto vom Brett">
      <video ref={video} playsInline muted />
      {state !== 'on' && (
        <p>
          {state === 'wait' ? 'Kamera startet …' : 'Die Kamera geht hier nicht. Erlaub sie im Browser oder nimm ein Foto aus der Galerie.'}
        </p>
      )}
      <div class="knoepfe">
        <button onClick={close}>Abbrechen</button>
        <label>
          Aus der Galerie
          <input
            type="file"
            accept="image/*"
            onChange={async (e) => {
              const file = e.currentTarget.files?.[0];
              if (file) take(await shrink(file).catch(() => null));
            }}
          />
        </label>
        <button
          class="los"
          disabled={state !== 'on'}
          onClick={() => take(shoot(video.current!, video.current!.videoWidth, video.current!.videoHeight))}
        >
          Auslösen
        </button>
      </div>
    </div>
  );
}

function Photo({ label, main, busy, take }: { label: string; main?: boolean; busy: boolean; take: (shot: Shot | null) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button class={main ? 'los' : ''} disabled={busy} onClick={() => setOpen(true)}>
        {busy ? 'Einen Moment …' : label}
      </button>
      {open && (
        <Camera
          close={() => setOpen(false)}
          take={(shot) => {
            setOpen(false);
            void take(shot);
          }}
        />
      )}
    </>
  );
}

/** Keeps what somebody types while others change the game, and sends it when they are done. */
function Field({ value, send, long, ...more }: { value: string; send: (v: string) => void; long?: boolean; [key: string]: unknown }) {
  const [draft, setDraft] = useState<string | null>(null);
  const all = {
    ...more,
    value: draft ?? value,
    onInput: (e: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) => setDraft(e.currentTarget.value),
    onBlur: () => {
      if (draft !== null && draft !== value) send(draft);
      setDraft(null);
    },
  };
  if (long) return <textarea rows={2} {...all} />;
  return <input {...all} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />;
}

/** What lies in front of a player at the table: states, and for heroes gold, gear and spells. */
function Sheet({ f, act }: { f: Fig; act: Act }) {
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
          <label>
            Ausrüstung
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

const Kinds = ({ f, act }: { f: Fig; act: Act }) => (
  <label class="arten">
    Art
    <select value={f.kind ?? 'Anderes Monster'} onChange={(e) => act({ type: 'set', id: f.id, to: { kind: e.currentTarget.value } })}>
      <KindOptions />
    </select>
  </label>
);
function Row({
  f,
  on,
  open,
  ask,
  turn,
  mine,
  dm,
  own,
  pick,
  mark,
  act,
}: {
  f: Fig;
  on: boolean;
  open: boolean;
  ask: boolean;
  turn: boolean;
  mine: boolean;
  dm: boolean;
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
    ...(f.states ?? []),
  ].join(', ');
  return (
    <>
      <div class={'fig' + (f.hp ? '' : ' tot') + (hurt(f) ? ' weh' : '') + (on ? ' an' : '') + (f.hid ? ' hid' : '')} ref={line}>
        <button class="wer" aria-pressed={on} onClick={pick}>
          <Face name={faceOf(f)} />
          <span>
            <strong>{called(f)}</strong>
            <small>
              {about}
              {f.hid && <em> verdeckt</em>}
              {turn && <em> am Zug</em>}
              {ask && <em> prüfen</em>}
              {f.note && <em> {f.note}</em>}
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
      {(open || mine) && <Sheet f={f} act={act} />}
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
          {dm && f.side === 'monster' && (
            <label>
              Notiz, nur für dich
              <Field class="lang" maxLength={300} value={f.note ?? ''} send={(note) => set({ note })} />
            </label>
          )}
          {skills && <p class="koennen">{skills}</p>}
          <div class="wahl">
            {f.side === 'held' && (
              <button class="link" onClick={own}>
                {mine ? 'Nicht mehr mein Held' : 'Das ist mein Held'}
              </button>
            )}
            {dm && f.side === 'monster' && (
              <button class="link" onClick={() => act({ type: 'show', id: f.id, on: !!f.hid })}>
                {f.hid ? 'Allen zeigen' : 'Vor den Spielern verstecken'}
              </button>
            )}
            {f.at && (
              <button class="link" onClick={() => set({ at: null })}>
                Vom Brett nehmen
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

/** The middle of an edge. */
const mid = (key: string): [number, number] => {
  const [x, y] = key.slice(2).split(',').map(Number) as [number, number];
  return key[0] === 'v' ? [x + 1, y + 0.5] : [x + 0.5, y + 1];
};
/** A thing, an open door or rubble by its name in `unsure`: what it is called, where, and the part of the board it takes. */
function spotOf(q: Quest, id: string): { label: string; where: string; box: [number, number, number, number]; item?: Item } | null {
  const item = q.items.find((i) => i.id === id);
  const beside = (key: string) => sides(key).map(nameOf).join('/');
  const door = (key: string): [number, number, number, number] => [mid(key)[0] - 0.5, mid(key)[1] - 0.5, 1, 1];
  if (item?.edge) return { label: ITEMS[item.kind]![1], where: beside(item.edge), box: door(item.edge), item };
  if (item) return { label: item.name || ITEMS[item.kind]![1], where: nameOf(item.at), box: [...item.at, item.w, item.h], item };
  if (q.doors.includes(id)) return { label: 'Offene Tür', where: beside(id), box: door(id) };
  if (!q.blocks.includes(id)) return null;
  const at = id.split(',').map(Number) as [number, number];
  return { label: 'Geröll', where: nameOf(at), box: [...at, 1, 1] };
}
/** What a flat piece can be: furniture and traps by their name. */
const PIECES: Record<string, Partial<Item>> = {
  ...Object.fromEntries(FURNITURE.map((name) => [name, { kind: /falle|grube|schlag/.test(name) ? 'falle' : 'moebel', name }])),
  ...Object.fromEntries(['truhe', 'treppe', 'moebel', 'falle', 'unbekannt'].map((kind) => [ITEMS[kind]![1], { kind, name: '' }])),
};
const Pieces = ({ i, act }: { i: Item; act: Act }) => {
  const now = i.name || ITEMS[i.kind]![1];
  return (
    <label class="arten">
      Art
      <select value={now} onChange={(e) => act({ type: 'itemset', id: i.id, to: PIECES[e.currentTarget.value] ?? {} })}>
        {!PIECES[now] && <option>{now}</option>}
        {Object.keys(PIECES).map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
    </label>
  );
};
/** All covered squares as one shape. */
const dark = (open: string) => [...open].map((c, i) => (c === '1' ? '' : `M${i % W} ${Math.floor(i / W)}h1v1h-1z`)).join('');

const RUBBLE =
  'M.1 .62L.2 .4L.42 .34L.55 .52L.5 .8L.24 .88ZM.5 .3L.62 .12L.86 .16L.92 .38L.74 .5L.56 .44ZM.62 .62L.8 .56L.93 .72L.86 .9L.66 .9ZM.12 .2L.3 .1L.38 .24L.22 .32Z';
const PLANKS = (w: number, h: number) =>
  w >= h
    ? Array.from({ length: h * 3 - 1 }, (_, i) => `M0.14 ${(i + 1) / 3}H${w - 0.14}`).join('')
    : Array.from({ length: w * 3 - 1 }, (_, i) => `M${(i + 1) / 3} 0.14V${h - 0.14}`).join('');
/** What lies on a square, drawn in a square of 1. */
const THINGS: Record<string, string> = {
  falle:
    '<rect x=".1" y=".1" width=".8" height=".8" rx=".06" fill="#0a0708" stroke="#d8432e" stroke-width=".07"/><path d="M.22 .8L.32 .36L.42 .8ZM.42 .8L.52 .26L.62 .8ZM.6 .8L.7 .4L.8 .8Z" fill="#cfd3da"/>',
  schatz:
    '<path d="M.12 .48C.12 .16 .88 .16 .88 .48Z" fill="#8a5527" stroke="#1d1116" stroke-width=".05"/><rect x=".12" y=".46" width=".76" height=".38" fill="#6b3d1a" stroke="#1d1116" stroke-width=".05"/><path d="M.26 .27V.84M.74 .27V.84M.12 .47H.88" stroke="#f0b745" stroke-width=".07"/><rect x=".42" y=".4" width=".16" height=".2" fill="#f0b745" stroke="#1d1116" stroke-width=".04"/>',
  treppe:
    '<rect x=".05" y=".05" width=".9" height=".9" fill="#1b1720"/><path d="M.08 .08H.92V.26H.08Z" fill="#d8ccb0"/><path d="M.08 .3H.92V.48H.08Z" fill="#ab9f86"/><path d="M.08 .52H.92V.7H.08Z" fill="#776d5c"/><path d="M.08 .74H.92V.92H.08Z" fill="#474036"/>',
  truhe:
    '<rect x=".1" y=".2" width=".8" height=".62" rx=".05" fill="#7a2f3d" stroke="#1d1116" stroke-width=".06"/><path d="M.1 .44H.9M.26 .2V.82M.74 .2V.82" stroke="#f0b745" stroke-width=".07"/><rect x=".41" y=".36" width=".18" height=".22" fill="#f0b745" stroke="#1d1116" stroke-width=".04"/>',
  kamin:
    '<rect x=".04" y=".06" width=".92" height=".88" fill="#8b8172" stroke="#1d1116" stroke-width=".05"/><rect x=".16" y=".2" width=".68" height=".64" fill="#140b08"/><path d="M.24 .8C.2 .6 .34 .56 .36 .36C.46 .46 .46 .54 .5 .56C.52 .46 .58 .4 .62 .3C.7 .5 .8 .6 .76 .8Z" fill="#ee7a26"/><path d="M.36 .8C.36 .68 .46 .66 .48 .56C.58 .64 .64 .7 .64 .8Z" fill="#ffd25a"/>',
  unbekannt:
    '<rect x=".1" y=".1" width=".8" height=".8" rx=".08" fill="#2a2338" stroke="#c2ad91" stroke-width=".05" stroke-dasharray=".12 .08"/>',
  notiz:
    '<path d="M.2 .12H.8V.8C.7 .92 .3 .72 .2 .86Z" fill="#f0deb4" stroke="#1d1116" stroke-width=".05"/><path d="M.32 .32H.68M.32 .46H.68M.32 .6H.56" stroke="#7a4128" stroke-width=".06"/>',
};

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
  one,
  near,
  setNear,
  act,
  pick,
  placed,
}: {
  q: QuestView;
  picked: string;
  tool: Tool;
  kind: string; // of the monster or the thing that a tap puts down
  one: boolean; // uncovers a single square
  near: boolean;
  setNear: (near: boolean) => void;
  act: Act;
  pick: (id: string) => void;
  placed: () => void;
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
    if (tool === 'wahl') {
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
      if (thing && (q.dm || thing.foto)) return pick(thing.id);
    }
    // on a phone the squares are too small to hit: the first tap only comes closer
    if (!near && width < 700) {
      goal.current = [px, py];
      return setNear(true);
    }
    const [fx, fy] = [px * W, py * H];
    const [x, y] = [Math.min(W - 1, Math.floor(fx)), Math.min(H - 1, Math.floor(fy))];
    if (tool === 'block') return act({ type: 'block', key: `${x},${y}` });
    if (tool === 'reveal') return act({ type: 'reveal', at: [x, y], on: q.open[y * W + x] !== '1', one });
    if (tool === 'monster') return act({ type: 'add', side: 'monster', kind, at: [x, y] });
    const door = tool === 'door' || (tool === 'item' && kind.endsWith('tuer'));
    if (tool === 'item' && !door) return act({ type: 'item', kind, at: [x, y] });
    if (door) {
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
      if (hit) act(tool === 'item' ? { type: 'item', kind, edge: hit[1] } : { type: 'door', key: hit[1] });
      return;
    }
    if (tool !== 'figur' || !picked) return;
    if (q.items.some((i) => i.id === picked)) act({ type: 'itemset', id: picked, to: { at: [x, y] } });
    else act({ type: 'set', id: picked, to: { at: [x, y] } });
    placed();
  };
  const moves = q.plan?.moves.filter((m) => !m.done) ?? [];
  // on a phone the whole board leaves a square 15 pixels, so the marks grow
  const grown = !near && !matchMedia('(min-width: 900px)').matches ? 'scale(1.45)' : '';
  const standing = q.figs.filter((f): f is Fig & { at: [number, number] } => !!f.at && f.hp > 0).sort((a, b) => a.at[1] - b.at[1]);
  const lights = standing.filter((f) => f.side === 'held').map((f) => f.at);
  const maybe = q.unsure.includes(picked) ? q.maybe?.[picked] : undefined;
  return (
    <div class={'brett' + (near ? ' nah' : '')} ref={box}>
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
        {q.items.map((i) => {
          const label = ITEMS[i.kind]![1];
          const look = { opacity: i.hid ? 0.55 : 1 };
          if (i.edge) {
            if (q.doors.includes(i.edge)) return null;
            const [x, y] = mid(i.edge);
            return (
              <g key={i.id} class={i.kind} transform={`translate(${x} ${y})${i.edge[0] === 'v' ? ' rotate(90)' : ''}`} {...look}>
                <rect x="-0.5" y="-0.2" width="1" height="0.4" rx="0.05" />
                <path d="M-0.25 -0.2V0.2M0 -0.2V0.2M0.25 -0.2V0.2" />
              </g>
            );
          }
          return (
            <g key={i.id} {...look}>
              <g class={'ding ' + i.kind} transform={`translate(${i.at[0]} ${i.at[1]})`}>
                {i.kind === 'moebel' && i.name === 'Kamin' ? (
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
              {i.kind === 'moebel' && i.w * i.h > 1 && i.name && i.name !== 'Kamin' && (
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
        {lights.length > 0 && !(q.dm && q.fog) && (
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
        {q.fog && <path class="nebel" d={dark(q.open)} opacity={q.dm ? 0.5 : 0.8} />}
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
            <use href={kopf(faceOf(f))} x={f.at[0] - 0.09} y={f.at[1] - 0.09} width="1.18" height="1.18" />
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
      </svg>
    </div>
  );
}

/** Reads aloud with the voice of the device; nothing leaves it. */
const speak = (what: string) => {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(what);
  u.lang = 'de-DE';
  speechSynthesis.speak(u);
};
const nameIn = (q: QuestView, id: string | null) => q.figs.find((f) => f.id === id)?.name ?? '';
/** What is read aloud: the story of the helper, or the moves one after the other. */
const story = (q: QuestView) =>
  q.plan
    ? q.plan.tell ||
      q.plan.moves
        .map(
          (m) =>
            m.say ||
            `${nameIn(q, m.id)} ${m.target ? `greift ${nameIn(q, m.target)} an` : m.from.join() === m.to.join() ? 'wartet' : 'rückt vor'}`,
        )
        .join('. ')
    : '';
const turnOf = (q: QuestView) => (q.turn === 'monster' ? 'Monster' : nameIn(q, q.turn));

/** A new plan is read aloud once, on the devices that want it. */
function useStory(q: QuestView | null, loud: boolean) {
  const told = useRef<string | undefined>(undefined);
  const id = q?.plan?.id ?? '';
  useEffect(() => {
    if (told.current !== undefined && id && id !== told.current && loud && q) speak(story(q));
    told.current = id;
  }, [id]);
}

function MoveRow({ q, m, act, roll }: { q: QuestView; m: Move; act?: Act; roll?: () => void }) {
  const go = m.from.join() === m.to.join() ? 'bleibt auf ' + nameOf(m.to) : `${nameOf(m.from)} nach ${nameOf(m.to)}`;
  const f = q.figs.find((x) => x.id === m.id);
  const foe = q.figs.find((x) => x.id === m.target);
  const dice = f && diceOf(q, f, m.first === 'ziehen' ? m.to : m.from, foe?.at ?? null);
  const twice = SKILLS[f?.kind ?? '']?.twice;
  const hit = m.target && (
    <span class="hit">
      greift {nameIn(q, m.target)} {twice && (m.hit ? 'noch einmal ' : 'zweimal ')}an ({dice} Würfel)
    </span>
  );
  const what = (
    <span>
      <strong>{nameIn(q, m.id)}</strong>:{' '}
      {m.first === 'angreifen' && hit ? (
        <>
          {hit}, dann {go}
        </>
      ) : (
        <>
          {go}
          {hit && <>, {hit}</>}
        </>
      )}
      {m.say && <small>{m.say}</small>}
    </span>
  );
  return (
    <li class={m.done ? 'done' : ''}>
      {act && q.plan ? (
        <button aria-pressed={!!m.done} onClick={() => act({ type: 'done', id: m.id, plan: q.plan!.id })}>
          <i aria-hidden="true">{m.done ? '✓' : ''}</i>
          {what}
        </button>
      ) : (
        what
      )}
      {roll && m.target && !m.done && (
        <button class="link wuerfeln" onClick={roll}>
          Würfeln
        </button>
      )}
    </li>
  );
}

function ThingRow({ i, on, act, pick }: { i: Item; on: boolean; act: Act; pick: () => void }) {
  const line = useRef<HTMLDivElement>(null);
  useEffect(() => void (on && line.current?.scrollIntoView({ block: 'center' })), [on]);
  const label = ITEMS[i.kind]![1];
  const set = (to: Partial<Item>) => act({ type: 'itemset', id: i.id, to });
  return (
    <div ref={line}>
      <div class={'ding' + (on ? ' an' : '')}>
        <button aria-expanded={on} onClick={pick}>
          {i.name || label}
          <small>
            {i.name && `${label}, `}
            {nameOf(i.at)}
            {i.hid ? ', verdeckt' : ', sichtbar'}
            {i.note && `: ${i.note}`}
          </small>
        </button>
        {i.kind !== 'notiz' && (
          <button class="link" onClick={() => act({ type: 'show', id: i.id, on: !!i.hid })}>
            {i.hid ? 'Zeigen' : 'Verstecken'}
          </button>
        )}
      </div>
      {on && (
        <div class="edit">
          {i.kind !== 'notiz' && (
            <label>
              Name, lesen alle
              <Field class="lang" maxLength={40} value={i.name} send={(name) => set({ name })} />
            </label>
          )}
          <label>
            Notiz, nur für dich
            <Field class="lang" maxLength={300} value={i.note ?? ''} send={(note) => set({ note })} />
          </label>
          {!i.edge && (
            <>
              <label>
                Feld
                <Field
                  maxLength={3}
                  value={nameOf(i.at)}
                  send={(v) => {
                    const at = squareOf(v);
                    if (at) set({ at });
                  }}
                />
              </label>
              <label>
                Breit
                <Field type="number" min={1} max={6} value={String(i.w)} send={(v) => set({ w: Number(v) })} />
              </label>
              <label>
                Hoch
                <Field type="number" min={1} max={6} value={String(i.h)} send={(v) => set({ h: Number(v) })} />
              </label>
            </>
          )}
          <button class="link" onClick={() => act({ type: 'itemdrop', id: i.id })}>
            Entfernen
          </button>
        </div>
      )}
    </div>
  );
}

function Levels({ q, act }: { q: QuestView; act: Act }) {
  return (
    <>
      <h2>Wie hart spielen die Monster?</h2>
      <div class="wahl">
        {(['gnädig', 'normal', 'gemein'] as Level[]).map((l) => (
          <button key={l} aria-pressed={q.level === l} onClick={() => act({ type: 'level', to: l })}>
            {l[0]!.toUpperCase() + l.slice(1)}
          </button>
        ))}
      </div>
    </>
  );
}

function Sides({ q, act }: { q: QuestView; act: Act }) {
  const full = q.figs.some((f) => f.at) || q.items.length + q.doors.length + q.blocks.length > 0;
  return (
    <>
      <h2>Welche Seite des Bretts?</h2>
      <div class="wahl">
        {Object.entries(SIDES_OF_BOARD).map(([key, { name }]) => (
          <button
            key={key}
            aria-pressed={q.board === key}
            onClick={() =>
              q.board !== key &&
              (!full || confirm(`${name}? Figuren, Türen und Dinge gehen vom Brett. „Rückgängig“ bringt sie zurück.`)) &&
              act({ type: 'board', to: key as BoardName })
            }
          >
            {name}
          </button>
        ))}
      </div>
    </>
  );
}

/** Everything only the DM has: covering, things on the board, adventures, and what happened. */
function Desk({
  q,
  act,
  picked,
  pick,
  put,
}: {
  q: QuestView;
  act: Act;
  picked: string;
  pick: (id: string) => void;
  put: (tool: Tool, kind?: string) => void;
}) {
  const [text, setText] = useState('');
  const [all, setAll] = useState(false);
  const lost = q.figs.filter((f) => f.side === 'held' && f.hp > 0 && f.at && !isOpen(q, f.at));
  const steps = all ? q.steps : q.steps.slice(0, 12);
  return (
    <>
      {lost.length > 0 && (
        <p class="warn">
          Im Verdeckten: {lost.map((f) => f.name).join(', ')}.
          <button class="tun" onClick={() => lost.forEach((f) => act({ type: 'reveal', at: f.at!, on: true }))}>
            Dort aufdecken
          </button>
        </p>
      )}
      <h2>Aufdecken</h2>
      <p class="still">
        {q.fog
          ? 'Tipp auf einen Raum oder Gang, noch einmal verdeckt ihn wieder. Fallen, Schätze und Geheimtüren zeigst du einzeln.'
          : 'Zurzeit sehen alle das ganze Brett.'}
      </p>
      <div class="wahl">
        {q.fog ? (
          <>
            <button class="link" onClick={() => put('reveal')}>
              Räume und Gänge
            </button>
            <button class="link" onClick={() => put('reveal', 'one')}>
              Einzelne Felder
            </button>
            <button
              class="link"
              onClick={() => confirm('Das ganze Brett und alle Monster für alle zeigen?') && act({ type: 'fog', on: false })}
            >
              Alles zeigen
            </button>
          </>
        ) : (
          <button class="link" onClick={() => act({ type: 'fog', on: true })}>
            Brett verdecken
          </button>
        )}
      </div>
      <h2>Dinge auf dem Brett</h2>
      <div class="wahl">
        {Object.entries(ITEMS)
          .filter(([kind]) => kind !== 'unbekannt')
          .map(([kind, [, label]]) => (
            <button key={kind} class="link" onClick={() => put('item', kind)}>
              {label}
            </button>
          ))}
      </div>
      {q.items.map((i) => (
        <ThingRow key={i.id} i={i} on={picked === i.id} act={act} pick={() => pick(picked === i.id ? '' : i.id)} />
      ))}
      <Levels q={q} act={act} />
      <Sides q={q} act={act} />
      <RuleSets q={q} act={act} />
      <h2>Abenteuer</h2>
      {q.maps.map((m) => (
        <div class="stand" key={m.id}>
          <div>{m.name}</div>
          <button
            class="link"
            onClick={() =>
              confirm(
                `„${m.name}“ aufbauen? Alles ist dann verdeckt, die Helden werden geheilt. Der jetzige Stand wird vorher gesichert. Es gelten die Regeln „${q.rules.name}“.`,
              ) && act({ type: 'map', id: m.id })
            }
          >
            Aufbauen
          </button>
        </div>
      ))}
      {!q.maps.length && <p class="still">Noch keins abgelegt. Du kannst das Brett auch von Hand einrichten.</p>}
      <details>
        <summary>Abenteuer als Text einfügen</summary>
        <textarea
          rows={5}
          value={text}
          placeholder='{"name":"…","monster":[{"art":"Ork","feld":"C4"}]}'
          onInput={(e) => setText(e.currentTarget.value)}
        />
        <button
          class="link"
          disabled={!text.trim()}
          onClick={() => {
            try {
              act({ type: 'mapadd', map: JSON.parse(text) });
              setText('');
            } catch {
              alert('Das ist kein gültiges JSON.');
            }
          }}
        >
          Ablegen
        </button>
      </details>
      <h2>Verlauf</h2>
      <ol class="verlauf">
        {steps.map((s) => (
          <li key={s.id} class={s.undone ? 'weg' : ''}>
            <time>{new Date(s.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</time>
            <span>
              {s.text}
              <small>
                {s.by}
                {s.undone && ', zurückgenommen'}
              </small>
            </span>
          </li>
        ))}
      </ol>
      {q.steps.length > 12 && (
        <button class="link" onClick={() => setAll(!all)}>
          {all ? 'Weniger zeigen' : 'Mehr zeigen'}
        </button>
      )}
    </>
  );
}

function Access({ q }: { q: QuestView }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [key, setKey] = useState('');
  // the server knows this browser under another role from now on, so the page starts anew
  const go = (path: string, body: object) =>
    api(path, body).then(
      () => location.reload(),
      (e) => setError(sayError(e)),
    );
  return (
    <>
      <h2>DM</h2>
      {q.dm ? (
        <button class="link" onClick={() => go('/api/heroquest/dm/out', {})}>
          Auf diesem Gerät wieder mitspielen
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void go('/api/heroquest/dm', { pin });
          }}
        >
          <label>
            {q.dms ? 'Code des DM' : 'Noch niemand ist DM. Wer es macht, denkt sich hier einen Code aus'}
            <input
              type="password"
              value={pin}
              minLength={4}
              maxLength={60}
              required
              autocomplete="off"
              onInput={(e) => setPin(e.currentTarget.value)}
            />
          </label>
          <button class="link">{q.dms ? 'Als DM öffnen' : 'DM werden'}</button>
        </form>
      )}
      {q.dms && (q.lead || q.dm) && (
        <button
          class="link"
          onClick={() =>
            confirm('DM-Zugang zurücksetzen? Alle sehen, dass du das getan hast. Verdecktes bleibt verdeckt.') &&
            go('/api/heroquest/dm/out', { reset: true })
          }
        >
          DM-Zugang zurücksetzen
        </button>
      )}
      {(q.lead || q.dm) && (
        <>
          <h2>Feste Kamera</h2>
          <p class="still">
            {q.cam ? `Letztes Bild ${when(q.cam)}.` : 'Eine Kamera über dem Brett kann ihre Bilder selbst schicken.'} Ein neuer Schlüssel
            macht den alten ungültig.
          </p>
          <button
            class="link"
            onClick={() =>
              api<{ key: string }>('/api/heroquest/cam/key', {}).then(
                (r) => setKey(r.key),
                (e) => setError(sayError(e)),
              )
            }
          >
            Schlüssel für die Kamera
          </button>
          {key && (
            <p class="still code">
              POST {location.origin}/api/heroquest/cam
              <br />
              Authorization: Bearer {key}
              <br />
              Inhalt: das JPEG. Mit ?wann=zwischendurch oder zug wird es gleich ausgewertet, sonst wartet es auf den Knopf am Handy.
            </p>
          )}
        </>
      )}
      {error && <p class="warn">{error}</p>}
    </>
  );
}

/** For a big screen in the room: only to look at, and never more than the players know. */
function Screen({ q, up }: { q: QuestView; up: boolean }) {
  const [loud, setLoud] = useStored('vorlesen', false);
  useStory(q, loud);
  const fresh = useFresh(q, 9000);
  return (
    <div class="hq tv">
      <Board
        {...{ q, picked: q.turn, tool: 'wahl', kind: '', one: false, near: false }}
        setNear={() => {}}
        act={() => {}}
        pick={() => {}}
        placed={() => {}}
      />
      <aside>
        <h1>Runde {q.round}</h1>
        {fresh && <Result r={fresh} key={fresh.id} />}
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

function Game({
  q,
  up,
  act,
  send,
  problem,
}: {
  q: QuestView;
  up: boolean;
  act: Act;
  /** False: the photo did not arrive and may be sent again. */
  send: (body: object) => Promise<boolean>;
  problem: string;
}) {
  const [light, setLight] = useStored('hell', false);
  const [mine, setMine] = useStored('mein-held', '');
  const [loud, setLoud] = useStored('vorlesen', false);
  const [fixed, setFixed] = useStored('kamera', true);
  const [picked, setPicked] = useState('');
  const [tool, setTool] = useState<Tool>('wahl');
  const [kind, setKind] = useState('');
  const [values, setValues] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [older, setOlder] = useState(false);
  const [near, setNear] = useState(false);
  const [tab, setTab] = useState<Tab>('held');
  const [left, setLeft] = useState<(Shot & { when?: string; key: string }) | null>(null); // a photo that did not arrive
  const [duel, setDuel] = useState<Duel>({ who: mine, foe: '' });
  const fresh = useFresh(q, 9000);
  useStory(q, loud);
  const transmit = async (body: Shot & { when?: string; key: string }) => {
    setBusy(true);
    setLeft((await send(body)) ? null : body);
    setBusy(false);
  };
  const photo = async (shot: Shot | null, moment?: 'zwischendurch') => {
    if (shot) return transmit({ ...shot, when: moment, key: uid() });
    await send({ photo: 'kaputt' });
  };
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
    else if (id && q.dm) setTab('dm');
  };
  const clear = () => {
    setPicked('');
    setValues('');
    setTool('wahl');
  };
  /** Another list starts at its top. */
  const show = (to: Tab) => {
    setValues('');
    setTab(to);
    document.querySelector('.hq main')?.scrollTo(0, 0); // beside the board the list scrolls by itself
    window.scrollTo(0, Math.min(window.scrollY, document.querySelector<HTMLElement>('.hq header')?.offsetHeight ?? 0));
  };
  const dice = (d: Duel) => {
    clear();
    setDuel(d);
    show('wurf');
  };
  const planned = q.plan?.id;
  useEffect(() => {
    if (planned !== undefined) show('zug');
    else setTab((t) => (t === 'zug' ? 'held' : t));
  }, [planned]);
  const now: Tab = (tab === 'zug' && !q.plan) || (tab === 'dm' && !q.dm) ? 'held' : tab;
  const count = (side: Fig['side']) => q.figs.filter((f) => f.side === side && f.hp > 0).length;
  const rows = (side: Fig['side']) =>
    q.figs
      .filter((f) => f.side === side)
      .sort((a, b) => Number(b.id === mine) - Number(a.id === mine))
      .map((f) => (
        <Row
          key={f.id}
          f={f}
          on={picked === f.id}
          open={values === f.id}
          ask={q.unsure.includes(f.id)}
          turn={q.turn === f.id}
          mine={mine === f.id}
          dm={q.dm}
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
      <Face name={faceOfKind(k)} />
      <span>
        {k}
        {skillsOf(k) && <small>{skillsOf(k)}</small>}
      </span>
    </button>
  );
  const chosen = nameIn(q, picked);
  const thing = q.items.find((i) => i.id === picked);
  const waiting = busy || (!!q.ask && !q.ask.only);
  const camera = fixed && Date.now() - q.cam < 3 * 60_000;
  const shot = (label: string, moment?: 'zwischendurch', main = false) =>
    camera ? (
      <button class={main ? 'los' : ''} disabled={moment ? busy : waiting} onClick={() => send({ cam: true, when: moment })}>
        {label}
      </button>
    ) : (
      <Photo label={label} main={main} busy={moment ? busy : waiting} take={(p) => photo(p, moment)} />
    );
  const lens = (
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
    item: `Tipp auf ${kind.endsWith('tuer') ? 'die Wand' : 'das Feld'} für: ${ITEMS[kind]?.[1]}.`,
    reveal: kind ? 'Tipp einzelne Felder auf oder zu.' : 'Tipp Räume und Gänge auf oder zu.',
  };
  const free = tool === 'wahl' || tool === 'figur';
  // after a photo: one figure after the other, the picked one first
  const doubt =
    tool === 'wahl' && (!picked || q.unsure.includes(picked)) ? q.figs.find((f) => f.id === (picked || q.unsure[0])) : undefined;
  const other = doubt && q.maybe?.[doubt.id];
  const open = doubt ? '' : tool === 'wahl' ? (picked && q.unsure.includes(picked) ? picked : picked ? '' : (q.unsure[0] ?? '')) : '';
  const found = open ? spotOf(q, open) : null;
  const check = (ok: boolean, shut = false) => {
    act({ type: 'check', id: open, ok, shut });
    clear();
  };
  const stand = (at: [number, number]) => {
    act({ type: 'set', id: doubt!.id, to: { at } });
    clear();
  };
  return (
    <div class={'hq' + (light ? ' light' : '')}>
      <header>
        <a class="zurueck" href="/?spiel" aria-label="Zur Auswahl der Spiele">
          ‹
        </a>
        <h1>{q.dm ? 'DM-Seite' : 'HeroQuest'}</h1>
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
      </header>

      <div class={'oben' + (values ? ' werte' : '')}>
        <div class="bild">
          <Board
            {...{
              q,
              picked: now === 'wurf' ? duel.foe || duel.who : picked || doubt?.id || open,
              tool,
              kind,
              one: kind === 'one',
              near,
              setNear,
              act,
            }}
            pick={select}
            placed={() => (thing && q.unsure.includes(picked) ? clear() : setTool('wahl'))}
          />
          {doubt ? (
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
                  {q.unsure.length > 1 ? `Noch ${q.unsure.length} zu prüfen` : 'Dann ist alles geprüft'}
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
              </div>
            </div>
          ) : found ? (
            <div class="pruef">
              <p>
                <strong>{found.label}</strong> auf {found.where}?
                <small>{q.unsure.length > 1 ? `Noch ${q.unsure.length} zu prüfen` : 'Dann ist alles geprüft'}</small>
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
              {free && thing && (q.dm || thing.foto) && (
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
        </div>
        <nav>
          {(
            [
              ['held', 'Helden', count('held')],
              ['monster', 'Monster', count('monster')],
              ...(q.plan ? [['zug', 'Züge', q.plan.moves.filter((m) => !m.done).length] as const] : []),
              ...(q.dm ? [['dm', 'DM', 0] as const] : []),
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
        {now === 'wurf' && <Dicer {...{ q, duel, setDuel, act }} top={() => show('wurf')} face={(f) => <Face name={faceOf(f)} />} />}
        {q.seen && now !== 'zug' && now !== 'wurf' && <p class="still gelesen">{q.seen}</p>}

        {now === 'held' && (
          <>
            {rows('held')}
            <div class="wahl">
              <button
                class="link"
                onClick={() => act({ type: 'turn', to: q.turn ? '' : (q.figs.find((f) => f.side === 'held' && f.hp > 0)?.id ?? '') })}
              >
                {q.turn ? 'Zugfolge ausblenden' : 'Zeigen, wer dran ist'}
              </button>
              {!q.figs.some((f) => f.name === RANGER.name) && (
                <button class="link" onClick={() => act({ type: 'add', side: 'held', kind: RANGER.name })}>
                  {RANGER.name} dazu
                </button>
              )}
              <button class="link" onClick={() => act({ type: 'add', side: 'held', kind: 'Held' })}>
                Anderer Held dazu
              </button>
            </div>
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
            <p class="still" style="margin-top:10px">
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
        {now === 'dm' && <Desk q={q} act={act} picked={picked} pick={setPicked} put={put} />}
        {now === 'mehr' && (
          <>
            <h2>Wer führt die Monster?</h2>
            <div class="wahl">
              {(['hand', 'claude', 'astra'] as const).map((w) => (
                <button key={w} aria-pressed={q.want === w} onClick={() => act({ type: 'want', want: w })}>
                  {{ hand: 'Wir selbst', claude: 'Claude', astra: 'Astra' }[w]}
                </button>
              ))}
            </div>
            {!q.dms && <Levels q={q} act={act} />}
            {!q.dms ? <RuleSets q={q} act={act} /> : <p class="still">Es gelten die Regeln „{q.rules.name}“.</p>}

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
            <h2>Ansicht</h2>
            <div class="wahl">
              <button class="link" onClick={() => setLight(!light)}>
                {light ? 'Dunkle Ansicht' : 'Helle Ansicht'}
              </button>
              <a class="link" href="/heroquest?tv" target="_blank" rel="noreferrer">
                Für den Fernseher
              </a>
              {q.cam > 0 && (
                <button aria-pressed={fixed} onClick={() => setFixed(!fixed)}>
                  Feste Kamera nehmen
                </button>
              )}
            </div>
            {q.shots.length > 0 && <h2>Fotos</h2>}
            {q.shots.length > 0 && (
              <div class="fotos">
                {[...q.shots].reverse().map((s) => (
                  <a key={s.id} href={`/api/heroquest/photo?id=${s.id}`} target="_blank" rel="noreferrer">
                    <img src={`/api/heroquest/photo?id=${s.id}`} loading="lazy" alt="" />
                    Runde {s.round}, {s.when}
                  </a>
                ))}
              </div>
            )}
            <h2>Spielstand</h2>
            <p class="still">
              {q.saves[0] ? `Zuletzt gesichert ${when(q.saves[0].at)}, Runde ${q.saves[0].round}.` : 'Noch nichts gesichert.'} Das Brett
              bleibt auch ohne Sichern so stehen.
            </p>
            <div class="wahl">
              <button class="link" onClick={() => act({ type: 'save' })}>
                Stand sichern
              </button>
              {q.saves.length > 0 && (
                <button class="link" aria-expanded={older} onClick={() => setOlder(!older)}>
                  {older ? 'Stände schließen' : 'Gesicherte Stände'}
                </button>
              )}
            </div>
            {older &&
              q.saves.map((s) => (
                <div class="stand" key={s.id}>
                  <div>
                    {when(s.at)}, Runde {s.round}
                    <small>
                      {
                        {
                          hand: '',
                          laden: 'Von selbst gesichert, vor dem Laden. ',
                          neu: 'Von selbst gesichert, vor einem neuen Abenteuer. ',
                        }[s.why]
                      }
                      {s.heroes}. Monster: {s.monsters}
                    </small>
                  </div>
                  <button
                    class="link"
                    onClick={() =>
                      confirm(`Stand vom ${when(s.at)} laden? Der jetzige wird vorher gesichert.`) && act({ type: 'load', id: s.id })
                    }
                  >
                    Laden
                  </button>
                </div>
              ))}
            <button
              class="link"
              onClick={() =>
                confirm(
                  'Neues Abenteuer? Monster, Türen und Felder werden geleert. Die Helden bleiben mit Werten, Gold und Ausrüstung und werden geheilt. Der jetzige Stand wird vorher gesichert. Es gelten die Regeln „' +
                    q.rules.name +
                    '“.',
                ) && act({ type: 'reset' })
              }
            >
              Neues Abenteuer mit diesen Helden
            </button>
            <Access q={q} />
          </>
        )}
      </main>

      <div class="leiste">
        <div role={up && (problem || left) ? 'alert' : 'status'}>
          {!up ? (
            'Keine Verbindung. Ich versuche es weiter.'
          ) : left ? (
            <>
              <span>Das Foto ist nicht angekommen.</span>
              <button class="link" disabled={busy} onClick={() => transmit(left)}>
                Nochmal senden
              </button>
              <button class="link" disabled={busy} onClick={() => setLeft(null)}>
                Verwerfen
              </button>
            </>
          ) : problem ? (
            problem
          ) : q.ask ? (
            <>
              <span>
                {q.ask.by}{' '}
                {q.ask.things
                  ? 'sucht Türen und Möbel'
                  : q.ask.only
                    ? 'liest das Foto'
                    : `überlegt${q.ask.photo ? ' und liest das Foto' : ''}`}{' '}
                …
              </span>
              <button class="link" onClick={() => act({ type: 'dismiss' })}>
                Abbrechen
              </button>
            </>
          ) : fresh && now !== 'wurf' ? (
            <>
              <span class="kurz">
                {title(fresh)}: <strong>{outcome(fresh)}</strong>
              </span>
              <button class="link" onClick={() => show('wurf')}>
                Ansehen
              </button>
            </>
          ) : !q.plan && q.trouble ? (
            <>
              <span>{q.trouble}</span>
              {q.flip && (q.dm || !q.dms) && (
                <button class="link" onClick={() => act({ type: 'board', to: q.flip! })}>
                  Umstellen
                </button>
              )}
            </>
          ) : (
            q.undo && (
              <>
                <span class="kurz">{q.undo.text}</span>
                <button class="link" onClick={() => act({ type: 'undo', id: q.undo!.id })}>
                  Rückgängig
                </button>
              </>
            )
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
              dice(f ? { who: f.id, foe: '' } : { who: duel.who || mine, foe: '' });
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2.500L20.500 7V17L12 21.500L3.500 17V7ZM3.500 7L12 11.500L20.500 7M12 11.500V21.500" />
              <path class="augen" d="M12 7H12.010M7 12.500H7.010M8.500 16.500H8.510M16.500 14.500H16.510" />
            </svg>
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
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  return (
    <div class="hq">
      <h1>HeroQuest</h1>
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
        <button class="link">Öffnen</button>
        <a class="link" href="/leitung">
          Als Spielleitung anmelden, danach diese Seite neu öffnen
        </a>
        <a class="link" href="/?spiel">
          Anderes Spiel
        </a>
      </form>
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
    return live<QuestView>('/api/heroquest/live' + (TV ? '?tv' : ''), { data: setQ, up: setUp, bye: () => setInside(false) });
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
  return (
    <Game
      q={q}
      up={up}
      problem={problem}
      act={(op) => void send('/api/heroquest/op', op, 15_000)}
      send={(body) => send('/api/heroquest/ask', body, 60_000)}
    />
  );
}

render(
  <>
    <Faces />
    <App />
  </>,
  document.getElementById('app')!,
);
