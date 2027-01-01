/** What the page of the players, the one of the DM and the big screen share. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { type BoardName, SIDES_OF_BOARD } from '../shared/quest-boards.ts';
import { LIKE, SKILLS } from '../shared/quest-monsters.ts';
import {
  type Adventure,
  type Fig,
  FURNITURE,
  ITEMS,
  type Item,
  type Level,
  MONSTERS,
  type Move,
  type Quest,
  type QuestOp,
  type QuestView,
  W,
  diceOf,
  nameOf,
  sides,
} from '../shared/quest.ts';
import { api, sayError, uid } from './common.ts';
import { THINGS_DRAWN } from '../shared/quest-objects.ts';
import { FACES } from './paint/faces.js';
import { TRAPS, furniture } from './paint/furniture.ts';
import { objectPicture } from './paint/objects.ts';
import { KindOptions } from './quest-rules.tsx';
import { Mark } from './quest-words.tsx';

export type Act = (op: QuestOp) => void;
export const faceOfKind = (kind = '') => (FACES[kind] ? kind : (LIKE[kind] ?? 'Anderes Monster'));
/** Whose picture a figure gets: a hero keeps it under a new name. */
const HEROES: Record<string, string> = { h1: 'Barbar', h2: 'Zwerg', h3: 'Elf', h4: 'Zauberer' };
export const faceOf = (f: Fig) =>
  f.side === 'monster'
    ? faceOfKind(f.kind)
    : FACES[f.name] && !MONSTERS[f.name]
      ? f.name
      : f.hero !== undefined
        ? FACES[f.hero]
          ? f.hero
          : 'Held'
        : (HEROES[f.id] ?? 'Held');
/** Without a picture of its own a monster carries its letters. */
export const ownFace = (f: Fig) => f.side === 'held' || !f.kind || !!FACES[f.kind];
/** Every picture once on the page, everything else points here. */
export const Faces = () => (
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
export const kopf = (name: string) => '#kopf-' + name.replace(/\W/g, '');
export const Face = ({ name }: { name: string }) => (
  <svg class="kopf" viewBox="0 0 100 100" aria-hidden="true">
    <use href={kopf(name)} />
  </svg>
);
export const Hearts = ({ f }: { f: Fig }) => (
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
export const called = (f: Fig) => f.name.replace(/^Anderes (?=Monster)/, '').replace(/ (?=\d+$)/, '\u00a0');
export const hurt = (f: Fig) => f.max > 1 && f.hp > 0 && f.hp <= f.max / 2;
const EDGE = 1600; // pixels of the longer side of a photo
const SHARP = 3200; // the same for the four pieces of it, in which the figures are large enough to tell them apart

export const when = (at: number) => new Date(at).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
export interface Shot {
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
export function Camera({ take, close }: { take: (shot: Shot | null) => void; close: () => void }) {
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

export function Photo({
  label,
  main,
  busy,
  take,
}: {
  label: string;
  main?: boolean;
  busy: boolean;
  take: (shot: Shot | null) => Promise<void>;
}) {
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
export function Field({
  value,
  send,
  long,
  ...more
}: {
  value: string;
  send: (v: string) => void;
  long?: boolean;
  [key: string]: unknown;
}) {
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

export const Kinds = ({ f, act }: { f: Fig; act: Act }) => (
  <label class="arten">
    Art
    <select value={f.kind ?? 'Anderes Monster'} onChange={(e) => act({ type: 'set', id: f.id, to: { kind: e.currentTarget.value } })}>
      <KindOptions />
    </select>
  </label>
);
/** The middle of an edge. */
export const mid = (key: string): [number, number] => {
  const [x, y] = key.slice(2).split(',').map(Number) as [number, number];
  return key[0] === 'v' ? [x + 1, y + 0.5] : [x + 0.5, y + 1];
};
/** A thing, an open door or rubble by its name in `unsure`: what it is called, where, and the part of the board it takes. */
export function spotOf(q: Quest, id: string): { label: string; where: string; box: [number, number, number, number]; item?: Item } | null {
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
  ...Object.fromEntries(THINGS_DRAWN.map(({ name, kind }) => [name, { kind, name }])),
  ...Object.fromEntries(['truhe', 'treppe', 'moebel', 'falle', 'ding', 'unbekannt'].map((kind) => [ITEMS[kind]![1], { kind, name: '' }])),
};
export const Pieces = ({ i, act }: { i: Item; act: Act }) => {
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
export const dark = (open: string) => [...open].map((c, i) => (c === '1' ? '' : `M${i % W} ${Math.floor(i / W)}h1v1h-1z`)).join('');

export const RUBBLE =
  'M.1 .62L.2 .4L.42 .34L.55 .52L.5 .8L.24 .88ZM.5 .3L.62 .12L.86 .16L.92 .38L.74 .5L.56 .44ZM.62 .62L.8 .56L.93 .72L.86 .9L.66 .9ZM.12 .2L.3 .1L.38 .24L.22 .32Z';
/** What lies on a square, drawn in a square of 1. */
export const THINGS: Record<string, string> = {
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
  ding: '<circle cx=".5" cy=".5" r=".3" fill="#c98a4b" stroke="#1d1116" stroke-width=".06"/><path d="M.38 .42C.42 .34 .5 .32 .56 .33" fill="none" stroke="#f6e9d2" stroke-width=".06"/>',
  unbekannt:
    '<rect x=".1" y=".1" width=".8" height=".8" rx=".08" fill="#2a2338" stroke="#c2ad91" stroke-width=".05" stroke-dasharray=".12 .08"/>',
  notiz:
    '<path d="M.2 .12H.8V.8C.7 .92 .3 .72 .2 .86Z" fill="#f0deb4" stroke="#1d1116" stroke-width=".05"/><path d="M.32 .32H.68M.32 .46H.68M.32 .6H.56" stroke="#7a4128" stroke-width=".06"/>',
};

const OPEN =
  '<path d="M.14 .1H.86L.9 .36H.1Z" fill="#5c222d" stroke="#1d1116" stroke-width=".06"/><path d="M.28 .1L.26 .36M.72 .1L.74 .36" stroke="#f0b745" stroke-width=".06"/><rect x=".1" y=".36" width=".8" height=".5" rx=".05" fill="#7a2f3d" stroke="#1d1116" stroke-width=".06"/><rect x=".17" y=".41" width=".66" height=".2" rx=".03" fill="#0d0709"/><path d="M.26 .64V.86M.74 .64V.86" stroke="#f0b745" stroke-width=".07"/>';
const SPRUNG =
  '<path d="M.18 .18L.82 .82M.82 .18L.18 .82" fill="none" stroke="#1a0f08" stroke-width=".2" stroke-linecap="round"/><path d="M.18 .18L.82 .82M.82 .18L.18 .82" fill="none" stroke="#ff7a5c" stroke-width=".1" stroke-linecap="round"/>';
/** What lies on the board, in squares. An open chest and a trap that went off look like it. */
export const drawing = (i: Pick<Item, 'kind' | 'name' | 'w' | 'h' | 'used'>, trap = TRAPS[i.name]): string => {
  const own = i.kind === 'moebel' || i.kind === 'ding' ? objectPicture(i.name, i.w, i.h, i.used) : undefined;
  if (own) return own;
  if (i.kind === 'moebel') return furniture(i.name, i.w, i.h);
  const inside = i.kind === 'truhe' && i.used ? OPEN : (trap ?? THINGS[i.kind] ?? '') + (i.kind === 'falle' && i.used ? SPRUNG : '');
  return `<g transform="scale(${i.w} ${i.h})">${inside}</g>`;
};

/** Reads aloud with the voice of the device; nothing leaves it. */
export const speak = (what: string) => {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(what);
  u.lang = 'de-DE';
  speechSynthesis.speak(u);
};
export const nameIn = (q: QuestView, id: string | null) => q.figs.find((f) => f.id === id)?.name ?? '';
/** What is read aloud: the story of the helper, or the moves one after the other. */
export const story = (q: QuestView) =>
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
export const turnOf = (q: QuestView) => (q.turn === 'monster' ? 'Monster' : nameIn(q, q.turn));

/** A new plan is read aloud once, on the devices that want it. */
export function useStory(q: QuestView | null, loud: boolean) {
  const told = useRef<string | undefined>(undefined);
  const id = q?.plan?.id ?? '';
  useEffect(() => {
    if (told.current !== undefined && id && id !== told.current && loud && q) speak(story(q));
    told.current = id;
  }, [id]);
}

export function MoveRow({ q, m, act, roll }: { q: QuestView; m: Move; act?: Act; roll?: () => void }) {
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

/** Whom the dice of the app favour, for the DM only. */
export function Lucks({ q, act }: { q: QuestView; act: Act }) {
  return (
    <>
      <h2>Würfel der App</h2>
      <div class="wahl">
        {(
          [
            ['normal', 'Normal'],
            ['monster', 'Vorteil Monster'],
            ['held', 'Vorteil Spieler'],
          ] as const
        ).map(([to, label]) => (
          <button key={to} aria-pressed={q.luck === to} onClick={() => act({ type: 'luck', to })}>
            {label}
          </button>
        ))}
      </div>
      <p class="still">Gilt für Angriff und Abwehr, nicht für echte Würfel. Das siehst nur du.</p>
    </>
  );
}

export function Levels({ q, act }: { q: QuestView; act: Act }) {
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

export function Sides({ q, act }: { q: QuestView; act: Act }) {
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

export function Access({ q }: { q: QuestView }) {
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
      <h2>Spielleitung</h2>
      <a class="link" href="/heroquest/leitung">
        {q.lead || q.dm ? 'Beitrittscode, Rechner und Leitung' : 'Als Spielleitung anmelden'}
      </a>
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
      {(q.lead || q.dm) && !q.online && (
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

/** False: the photo did not arrive and may be sent again. */
export type Send = (body: object) => Promise<boolean>;
/** Photos on their way: one that did not arrive waits here to be sent again. */
export function usePhotos(q: QuestView, send: Send, fixed: boolean) {
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<(Shot & { when?: string; key: string }) | null>(null);
  const transmit = async (body: Shot & { when?: string; key: string }) => {
    setBusy(true);
    setLeft((await send(body)) ? null : body);
    setBusy(false);
  };
  return {
    busy,
    left,
    again: () => left && transmit(left),
    forget: () => setLeft(null),
    take: async (shot: Shot | null, when?: 'zwischendurch') => {
      if (shot) return transmit({ ...shot, when, key: uid() });
      await send({ photo: 'kaputt' });
    },
    /** The camera above the board has a picture that is fresh enough. */
    camera: fixed && Date.now() - q.cam < 3 * 60_000,
    /** Nobody may ask for moves now. */
    waiting: busy || (!!q.ask && !q.ask.only),
  };
}

/** The one line that says what is going on; null if there is nothing to say. */
export function News({
  q,
  up,
  problem,
  photos,
  act,
}: {
  q: QuestView;
  up: boolean;
  problem: string;
  photos: ReturnType<typeof usePhotos>;
  act: Act;
}) {
  if (!up) return <>Keine Verbindung. Ich versuche es weiter.</>;
  if (photos.left)
    return (
      <>
        <span>Das Foto ist nicht angekommen.</span>
        <button class="link" disabled={photos.busy} onClick={photos.again}>
          Nochmal senden
        </button>
        <button class="link" disabled={photos.busy} onClick={photos.forget}>
          Verwerfen
        </button>
      </>
    );
  if (problem) return <>{problem}</>;
  if (q.ask)
    return (
      <>
        <span>
          {q.ask.by}{' '}
          {q.ask.things ? 'sucht Türen und Möbel' : q.ask.only ? 'liest das Foto' : `überlegt${q.ask.photo ? ' und liest das Foto' : ''}`} …
        </span>
        <button class="link" onClick={() => act({ type: 'dismiss' })}>
          Abbrechen
        </button>
      </>
    );
  if (q.plan || !q.trouble) return null;
  return (
    <>
      <span>{q.trouble}</span>
      {q.flip && (q.dm || !q.dms) && (
        <button class="link" onClick={() => act({ type: 'board', to: q.flip! })}>
          Umstellen
        </button>
      )}
    </>
  );
}
export const hasNews = (q: QuestView, up: boolean, problem: string, photos: ReturnType<typeof usePhotos>) =>
  !up || !!photos.left || !!problem || !!q.ask || (!q.plan && !!q.trouble);

export const Wants = ({ q, act }: { q: QuestView; act: Act }) => (
  <>
    <h2>Wer führt die Monster?</h2>
    <div class="wahl">
      {(['hand', 'claude', 'astra'] as const).map((w) => (
        <button key={w} aria-pressed={q.want === w} onClick={() => act({ type: 'want', want: w })}>
          {{ hand: 'Wir selbst', claude: 'Claude', astra: 'Astra' }[w]}
        </button>
      ))}
    </div>
  </>
);

export const Shots = ({ q }: { q: QuestView }) =>
  q.shots.length ? (
    <>
      <h2>Fotos</h2>
      <div class="fotos">
        {[...q.shots].reverse().map((s) => (
          <a key={s.id} href={`/api/heroquest/photo?id=${s.id}`} target="_blank" rel="noreferrer">
            <img src={`/api/heroquest/photo?id=${s.id}`} loading="lazy" alt="" />
            Runde {s.round}, {s.when}
          </a>
        ))}
      </div>
    </>
  ) : null;

/** Games that were kept. */
export function Saves({ q, act }: { q: QuestView; act: Act }) {
  const [older, setOlder] = useState(false);
  return (
    <>
      <h2>Spielstand</h2>
      <p class="still">
        {q.saves[0] ? `Zuletzt gesichert ${when(q.saves[0].at)}, Runde ${q.saves[0].round}.` : 'Noch nichts gesichert.'} Das Brett bleibt
        auch ohne Sichern so stehen.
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
    </>
  );
}

/** Starts anew; the heroes keep what they have. */
export const NewGame = ({ q, act }: { q: QuestView; act: Act }) => (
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
);

const hours = (min: number) => [min >= 60 && `${Math.floor(min / 60)} Std.`, min % 60 > 0 && `${min % 60} Min.`].filter(Boolean).join(' ');
/** One of them: how long it may take, to set it up, and behind "Verwalten" its name, its time and the way out of the list. */
function AdventureRow({ m, rules, act }: { m: Adventure; rules: string; act: Act }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(m.name);
  const [time, setTime] = useState(String(m.minutes));
  useEffect(() => (setName(m.name), setTime(String(m.minutes))), [m.name, m.minutes]);
  const minutes = Number(time);
  const fine = name.trim() && Number.isInteger(minutes) && minutes >= 5 && minutes <= 1440;
  const from = { dm: 'von dir geschätzt', text: 'laut Abenteuer geschätzt', app: 'grob geschätzt' }[m.by];
  return (
    <div class="abenteuer">
      <strong>{m.name}</strong>
      <small>
        Etwa {hours(m.minutes)}, {from}. {m.monsters} Monster, {m.rooms} {m.rooms === 1 ? 'Raum' : 'Räume'}. Abgelegt {when(m.at)}
      </small>
      <div class="wahl">
        <button
          class="link"
          onClick={() =>
            confirm(
              `„${m.name}“ aufbauen? Alles ist dann verdeckt, die Helden werden geheilt. Der jetzige Stand wird vorher gesichert. Es gelten die Regeln „${rules}“.`,
            ) && act({ type: 'map', id: m.id })
          }
        >
          Aufbauen
        </button>
        <button
          class="link"
          onClick={() =>
            confirm(
              `Nur Texte, Ereignisse, Anzeigen und Bilder aus „${m.name}“ in das laufende Spiel holen? Brett, Figuren und Besitz bleiben.`,
            ) && act({ type: 'script', id: m.id })
          }
        >
          Nur Texte holen
        </button>
        <button class="link" aria-expanded={open} onClick={() => setOpen(!open)}>
          Verwalten
        </button>
      </div>
      {open && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!fine) return;
            act({ type: 'mapset', id: m.id, name: name.trim(), ...(minutes === m.minutes ? {} : { minutes }) });
            setOpen(false);
          }}
        >
          <label class="text">
            <span>Name</span>
            <input maxLength={60} value={name} onInput={(e) => setName(e.currentTarget.value)} />
          </label>
          <label class="text">
            <span>Spielzeit in Minuten</span>
            <input inputMode="numeric" maxLength={4} value={time} onInput={(e) => setTime(e.currentTarget.value)} />
          </label>
          <p class="still">
            Legst du später eins mit dem neuen Namen ab, ersetzt es dieses. Unter dem alten Namen kommt es als eigenes dazu.
          </p>
          <div class="wahl">
            <button class="link" type="submit" disabled={!fine}>
              Sichern
            </button>
            {m.by === 'dm' && (
              <button class="link" type="button" onClick={() => act({ type: 'mapset', id: m.id, minutes: null })}>
                Eigene Zeit verwerfen
              </button>
            )}
            <button
              class="link"
              type="button"
              onClick={() =>
                confirm(`„${m.name}“ löschen? Das laufende Spiel bleibt, wie es ist. Unter „Gelöschte Abenteuer“ holst du es zurück.`) &&
                act({ type: 'mapset', id: m.id, gone: true })
              }
            >
              Löschen
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

/** Quests somebody wrote down, for the DM. */
export function Adventures({ q, act }: { q: QuestView; act: Act }) {
  const [text, setText] = useState('');
  const [list, gone] = [q.maps.filter((m) => !m.gone), q.maps.filter((m) => m.gone)];
  return (
    <>
      <h2>Abenteuer</h2>
      {list.map((m) => (
        <AdventureRow key={m.id} m={m} rules={q.rules.name} act={act} />
      ))}
      {!list.length && <p class="still">Noch keins abgelegt. Du kannst das Brett auch von Hand einrichten.</p>}
      {gone.length > 0 && (
        <details>
          <summary>Gelöschte Abenteuer ({gone.length})</summary>
          {gone.map((m) => (
            <div class="stand" key={m.id}>
              <div>{m.name}</div>
              <button class="link" onClick={() => act({ type: 'mapset', id: m.id, gone: false })}>
                Zurückholen
              </button>
            </div>
          ))}
        </details>
      )}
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
    </>
  );
}

/** What happened, for the DM. */
export function History({ q }: { q: QuestView }) {
  const [all, setAll] = useState(false);
  const steps = all ? q.steps : q.steps.slice(0, 12);
  return (
    <>
      <h2>Verlauf</h2>
      <p class="still">
        <Mark to="gm">Den Verlauf siehst nur du.</Mark>
      </p>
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

export const Count = ({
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
