/** HeroQuest beside the real board: body points, photos of every round, and the moves of the monsters. */
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { type Fig, H, MONSTERS, RANGER, type QuestOp, type QuestView, ROOMS, W, isWall, nameOf, squareOf } from '../shared/quest.ts';
import { ApiError, api, live, sayError, useStored } from './common.ts';
import './quest.css';

type Tool = 'wahl' | 'figur' | 'door' | 'block';
type Tab = 'held' | 'monster' | 'zug' | 'mehr';
/** Close to the floors of the printed rooms, in the order of ROOMS: so the picture is found on the table at a glance. */
const TINTS =
  '#b5452c #b0545a #35718f #d0303c #7a7fc0 #a8764a #6a5fb0 #b89b55 #c0692c #b3a83c #6c6c78 #9c7a3e #6f8790 #6fa08e #9a6f72 #d09a3c #8f86a8 #c97a74 #d08a3a #b83440 #b8604e #7d8048'.split(
    ' ',
  );
const EDGE = 1600; // pixels of the longer side of a photo

const when = (at: number) => new Date(at).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
/** A JPEG small enough to send, as base64. */
function jpeg(from: CanvasImageSource, width: number, height: number): string {
  const scale = Math.min(1, EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext('2d')!.drawImage(from, 0, 0, canvas.width, canvas.height);
  const text = canvas.toDataURL('image/jpeg', 0.85).split(',')[1]!;
  canvas.width = canvas.height = 0; // gives the memory back at once
  return text;
}
async function shrink(file: File): Promise<string> {
  // already small when it is decoded: a phone may not have the memory for the whole picture
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image', resizeWidth: EDGE, resizeQuality: 'medium' });
  try {
    return jpeg(picture, picture.width, picture.height);
  } finally {
    picture.close();
  }
}

/**
 * The camera inside the page. With the camera app of the phone in front, Android may end the browser for want of memory,
 * and then the photo is gone.
 */
function Camera({ take, close }: { take: (photo: string) => void; close: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'wait' | 'on' | 'none'>('wait');
  useEffect(() => {
    let stream: MediaStream | null = null;
    let gone = false;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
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
              if (file) take(await shrink(file).catch(() => ''));
            }}
          />
        </label>
        <button
          class="los"
          disabled={state !== 'on'}
          onClick={() => take(jpeg(video.current!, video.current!.videoWidth, video.current!.videoHeight))}
        >
          Auslösen
        </button>
      </div>
    </div>
  );
}

function Photo({ label, main, busy, take }: { label: string; main?: boolean; busy: boolean; take: (photo: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button class={main ? 'los' : ''} disabled={busy} onClick={() => setOpen(true)}>
        {busy ? 'Einen Moment …' : label}
      </button>
      {open && (
        <Camera
          close={() => setOpen(false)}
          take={(photo) => {
            setOpen(false);
            void take(photo);
          }}
        />
      )}
    </>
  );
}

function Row({
  f,
  on,
  open,
  ask,
  pick,
  mark,
  act,
}: {
  f: Fig;
  on: boolean;
  open: boolean;
  ask: boolean;
  pick: () => void;
  mark: () => void;
  act: (op: QuestOp) => void;
}) {
  const line = useRef<HTMLDivElement>(null);
  // a figure tapped on the board shows its row, below the board that stays in place
  useEffect(() => {
    const el = line.current;
    if (!on || !el) return;
    el.style.scrollMarginTop = `${(document.querySelector('.hq .oben')?.clientHeight ?? 0) + 8}px`;
    el.scrollIntoView({ block: 'nearest' });
  }, [on]);
  const form = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !form.current || !line.current) return;
    line.current.style.scrollMarginTop = `${(document.querySelector('.hq .oben')?.clientHeight ?? 0) + 8}px`;
    line.current.scrollIntoView({ block: 'start' });
  }, [open]);
  const points = (by: number) => {
    mark();
    act({ type: 'hp', id: f.id, by });
  };
  const set = (to: Partial<Fig>) => act({ type: 'set', id: f.id, to });
  const field = (label: string, key: 'max' | 'mind' | 'move' | 'attack' | 'defend') => (
    <label>
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={key === 'max' ? 1 : 0}
        max={20}
        value={f[key]}
        onChange={(e) => set({ [key]: Number(e.currentTarget.value) })}
      />
    </label>
  );
  return (
    <>
      <div class={'fig' + (f.hp ? '' : ' tot') + (on ? ' an' : '')} ref={line}>
        <button class="wer" aria-pressed={on} onClick={pick}>
          <i class={f.side}>{f.short}</i>
          <span>
            {f.name}
            <small>
              {!f.hp ? 'besiegt' : f.at ? nameOf(f.at) : 'nicht auf dem Brett'}
              {ask && <em> nachsehen</em>}
            </small>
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
      {open && (
        <div class="edit" ref={form}>
          <label>
            Name
            <input class="lang" maxLength={24} value={f.name} onChange={(e) => set({ name: e.currentTarget.value })} />
          </label>
          <label>
            Feld
            <input
              maxLength={3}
              autocapitalize="characters"
              placeholder="J10"
              value={f.at ? nameOf(f.at) : ''}
              onChange={(e) => {
                const at = squareOf(e.currentTarget.value);
                if (at) set({ at });
                else e.currentTarget.value = f.at ? nameOf(f.at) : '';
              }}
            />
          </label>
          {field('Körperkraft', 'max')}
          {field('Intelligenz', 'mind')}
          {f.side === 'monster' && field('Bewegung', 'move')}
          {field('Angriff', 'attack')}
          {field('Abwehr', 'defend')}
          {f.at && (
            <button class="link" onClick={() => set({ at: null })}>
              Vom Brett nehmen
            </button>
          )}
          <button class="link" onClick={() => confirm(`${f.name} ganz entfernen?`) && act({ type: 'drop', id: f.id })}>
            Entfernen
          </button>
        </div>
      )}
    </>
  );
}

function Board({
  q,
  picked,
  tool,
  near,
  setNear,
  act,
  pick,
  placed,
}: {
  q: QuestView;
  picked: string;
  tool: Tool;
  near: boolean;
  setNear: (near: boolean) => void;
  act: (op: QuestOp) => void;
  pick: (id: string) => void;
  placed: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const goal = useRef<[number, number] | null>(null);
  const mark = q.figs.find((f) => f.id === picked)?.at;
  useEffect(() => {
    const el = box.current;
    if (!el || !near) return;
    // where the finger was, else the picked figure, else the middle of everybody
    const all = q.figs.filter((f) => f.at && f.hp > 0).map((f) => f.at!);
    const mid = (k: 0 | 1) => (all.length ? all.reduce((sum, a) => sum + a[k] + 0.5, 0) / all.length : k ? H / 2 : W / 2);
    const [x, y] = goal.current ?? (mark ? [(mark[0] + 0.5) / W, (mark[1] + 0.5) / H] : [mid(0) / W, mid(1) / H]);
    goal.current = null;
    el.scrollTo(x * el.scrollWidth - el.clientWidth / 2, y * el.scrollHeight - el.clientHeight / 2);
  }, [near]);
  useEffect(() => {
    const el = box.current;
    if (el && near && mark && tool === 'wahl')
      el.scrollTo(
        ((mark[0] + 0.5) / W) * el.scrollWidth - el.clientWidth / 2,
        ((mark[1] + 0.5) / H) * el.scrollHeight - el.clientHeight / 2,
      );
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
    }
    // on a phone the squares are too small to hit: the first tap only comes closer
    if (!near && width < 700) {
      goal.current = [px, py];
      return setNear(true);
    }
    const [fx, fy] = [px * W, py * H];
    const [x, y] = [Math.min(W - 1, Math.floor(fx)), Math.min(H - 1, Math.floor(fy))];
    if (tool === 'block') return act({ type: 'block', key: `${x},${y}` });
    if (tool === 'door') {
      const [dx, dy] = [fx - x, fy - y];
      const edges: [number, string, [number, number]][] = [
        [dx, `v:${x - 1},${y}`, [x - 1, y]],
        [1 - dx, `v:${x},${y}`, [x + 1, y]],
        [dy, `h:${x},${y - 1}`, [x, y - 1]],
        [1 - dy, `h:${x},${y}`, [x, y + 1]],
      ];
      const hit = edges
        .filter(([, , n]) => n[0] >= 0 && n[0] < W && n[1] >= 0 && n[1] < H && isWall([x, y], n))
        .sort((a, b) => a[0] - b[0])[0];
      if (hit) act({ type: 'door', key: hit[1] });
      return;
    }
    if (tool !== 'figur' || !picked) return;
    act({ type: 'set', id: picked, to: { at: [x, y] } });
    placed();
  };
  const moves = q.plan?.moves ?? [];
  return (
    <div class={'brett' + (near ? ' nah' : '')} ref={box}>
      <svg viewBox={`-0.1 -0.1 ${W + 0.2} ${H + 0.2}`} onClick={tap} role="img" aria-label="Das Spielbrett mit allen Figuren">
        <defs>
          <marker id="spitze" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto">
            <path d="M0 0 10 5 0 10z" fill="var(--ink)" />
          </marker>
        </defs>
        <rect width={W} height={H} fill="var(--hall)" />
        {ROOMS.map(([a, b, c, d], i) => (
          <g key={i}>
            <rect x={a} y={b} width={c - a + 1} height={d - b + 1} fill="var(--floor)" />
            <rect
              {...{ x: a, y: b, width: c - a + 1, height: d - b + 1, fill: TINTS[i], stroke: 'var(--wall)' }}
              fill-opacity="var(--tint)"
              stroke-width="0.14"
            />
          </g>
        ))}
        <path
          d={
            Array.from({ length: W - 1 }, (_, i) => `M${i + 1} 0V${H}`).join('') +
            Array.from({ length: H - 1 }, (_, i) => `M0 ${i + 1}H${W}`).join('')
          }
          stroke="var(--line)"
          stroke-width="0.03"
        />
        {q.blocks.map((k) => {
          const [x, y] = k.split(',').map(Number) as [number, number];
          return <rect key={k} x={x + 0.08} y={y + 0.08} width="0.84" height="0.84" fill="var(--wall)" opacity="0.6" />;
        })}
        {q.doors.map((k) => {
          const [x, y] = k.slice(2).split(',').map(Number) as [number, number];
          return k[0] === 'v' ? (
            <rect key={k} x={x + 0.85} y={y + 0.15} width="0.3" height="0.7" fill="var(--gold)" />
          ) : (
            <rect key={k} x={x + 0.15} y={y + 0.85} width="0.7" height="0.3" fill="var(--gold)" />
          );
        })}
        {mark && <circle cx={mark[0] + 0.5} cy={mark[1] + 0.5} r="0.86" fill="none" stroke="var(--gold)" stroke-width="0.32" />}
        {moves.map((m) => {
          const target = q.figs.find((f) => f.id === m.target)?.at;
          const stand = m.first === 'ziehen' ? m.to : m.from;
          return (
            <g key={m.id} fill="none">
              {m.from.join() !== m.to.join() && (
                <path
                  d={`M${m.from[0] + 0.5} ${m.from[1] + 0.5}L${m.to[0] + 0.5} ${m.to[1] + 0.5}`}
                  stroke="var(--ink)"
                  stroke-width="0.12"
                  marker-end="url(#spitze)"
                />
              )}
              {target && <circle cx={target[0] + 0.5} cy={target[1] + 0.5} r="0.76" stroke="var(--mon)" stroke-width="0.2" />}
              {target && (
                <path
                  d={`M${stand[0] + 0.5} ${stand[1] + 0.5}L${target[0] + 0.5} ${target[1] + 0.5}`}
                  stroke="var(--mon)"
                  stroke-width="0.16"
                  stroke-dasharray="0.18 0.12"
                />
              )}
            </g>
          );
        })}
        {q.figs.map(
          (f) =>
            f.at &&
            f.hp > 0 && (
              <g key={f.id}>
                <circle
                  cx={f.at[0] + 0.5}
                  cy={f.at[1] + 0.5}
                  r="0.52"
                  stroke="var(--bg)"
                  stroke-width="0.12"
                  fill={f.side === 'held' ? 'var(--held)' : 'var(--mon)'}
                />
                <text x={f.at[0] + 0.5} y={f.at[1] + 0.73} text-anchor="middle" font-size="0.66" font-weight="700" fill="var(--bg)">
                  {f.short}
                </text>
                {q.unsure.includes(f.id) && (
                  <text x={f.at[0] + 0.95} y={f.at[1] + 0.35} text-anchor="middle" font-size="0.9" font-weight="800" fill="var(--gold)">
                    ?
                  </text>
                )}
              </g>
            ),
        )}
      </svg>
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
  act: (op: QuestOp) => void;
  send: (body: object) => Promise<void>;
  problem: string;
}) {
  const [light, setLight] = useStored('hell', false);
  const [picked, setPicked] = useState('');
  const [tool, setTool] = useState<Tool>('wahl');
  const [values, setValues] = useState('');
  const [busy, setBusy] = useState(false);
  const [older, setOlder] = useState(false);
  const [near, setNear] = useState(false);
  const [tab, setTab] = useState<Tab>('held');
  const known = useRef(q.figs.length);
  useEffect(() => {
    // whatever was just added wants a square
    if (q.figs.length > known.current && adding.current) {
      setPicked(q.figs[q.figs.length - 1]!.id);
      setTool('figur');
    }
    adding.current = false;
    known.current = q.figs.length;
  }, [q.figs.length]);
  const adding = useRef(false);
  const add = (side: Fig['side'], kind: string) => {
    adding.current = true;
    act({ type: 'add', side, kind });
  };
  const photo = async (jpeg: string, moment?: 'vorher' | 'nachher') => {
    setBusy(true);
    await send(jpeg ? { photo: jpeg, when: moment } : { photo: 'kaputt' });
    setBusy(false);
  };
  const select = (id: string) => {
    if (id !== picked) setValues('');
    setPicked(id);
    const fig = q.figs.find((f) => f.id === id);
    setTool(fig?.at ? 'wahl' : 'figur');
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
    setTab(to);
    window.scrollTo(0, Math.min(window.scrollY, document.querySelector<HTMLElement>('.hq header')?.offsetHeight ?? 0));
  };
  const planned = q.plan?.moves.map((m) => m.id + m.to).join();
  useEffect(() => {
    if (planned !== undefined) show('zug');
    else setTab((t) => (t === 'zug' ? 'monster' : t));
  }, [planned]);
  const now: Tab = tab === 'zug' && !q.plan ? 'monster' : tab;
  const count = (side: Fig['side']) => q.figs.filter((f) => f.side === side && f.hp > 0).length;
  const rows = (side: Fig['side']) =>
    q.figs
      .filter((f) => f.side === side)
      .map((f) => (
        <Row
          key={f.id}
          f={f}
          on={picked === f.id}
          open={values === f.id}
          ask={q.unsure.includes(f.id)}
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
  const name = (id: string | null) => q.figs.find((f) => f.id === id)?.name ?? '';
  const chosen = name(picked);
  return (
    <div class={'hq' + (light ? ' light' : '')}>
      <header>
        <h1>HeroQuest</h1>
        <div class="runde">
          <button aria-label="Eine Runde zurück" disabled={q.round < 2} onClick={() => act({ type: 'round', by: -1 })}>
            −
          </button>
          <span>Runde {q.round}</span>
          <button aria-label="Nächste Runde" onClick={() => act({ type: 'round', by: 1 })}>
            +
          </button>
        </div>
      </header>

      <div class={'oben' + (values ? ' werte' : '')}>
        <div class="bild">
          <Board {...{ q, picked, tool, near, setNear, act }} pick={select} placed={() => setTool('wahl')} />
          <div class="hilfe">
            <p>
              {tool === 'door'
                ? 'Tipp auf die Wand mit der offenen Tür, noch einmal schließt sie.'
                : tool === 'block'
                  ? 'Tipp auf Felder, durch die niemand geht.'
                  : tool === 'figur' && chosen
                    ? `Tipp auf das Feld von ${chosen}.`
                    : chosen || 'Tipp eine Figur an.'}
            </p>
            {tool === 'door' || tool === 'block' ? (
              <button class="link" onClick={() => setTool('wahl')}>
                Fertig
              </button>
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
            <button class="link" onClick={() => setNear(!near)}>
              {near ? 'Ganzes Brett' : 'Näher'}
            </button>
          </div>
        </div>
        <nav>
          {(
            [
              ['held', 'Helden', count('held')],
              ['monster', 'Monster', count('monster')],
              ...(q.plan ? [['zug', 'Züge', q.plan.moves.length] as const] : []),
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
        {q.seen && <p class="warn">{q.seen}</p>}

        {now === 'held' && (
          <>
            {rows('held')}
            <div class="wahl">
              {!q.figs.some((f) => f.name === RANGER.name) && (
                <button class="link" onClick={() => add('held', RANGER.name)}>
                  {RANGER.name} dazu
                </button>
              )}
              <button class="link" onClick={() => add('held', 'Held')}>
                Anderer Held dazu
              </button>
            </div>
          </>
        )}
        {now === 'monster' && (
          <>
            {rows('monster')}
            <p class="still" style="margin-top:10px">
              Dazustellen. Die Werte sind ein Vorschlag, es gelten eure Monsterkarten:
            </p>
            <div class="wahl">
              {Object.keys(MONSTERS).map((kind) => (
                <button key={kind} class="link" onClick={() => add('monster', kind)}>
                  {kind}
                </button>
              ))}
            </div>
          </>
        )}
        {now === 'zug' && q.plan && (
          <>
            {q.trouble && <p class="warn">{q.trouble}</p>}
            <p class="still">
              {q.plan.by === 'einfache Regeln' ? 'Nach einfachen Regeln, ohne KI' : `Von ${q.plan.by}`}. Gewürfelt wird am Tisch.
              {q.plan.note && ' ' + q.plan.note}
            </p>
            <ol class="zuege">
              {q.plan.moves.map((m) => {
                const go = m.from.join() === m.to.join() ? 'bleibt auf ' + nameOf(m.to) : `${nameOf(m.from)} nach ${nameOf(m.to)}`;
                const hit = m.target && (
                  <span class="hit">
                    greift {name(m.target)} an ({q.figs.find((f) => f.id === m.id)?.attack} Würfel)
                  </span>
                );
                return (
                  <li key={m.id}>
                    <strong>{name(m.id)}</strong>:{' '}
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
                    {m.say && <p class="still">{m.say}</p>}
                  </li>
                );
              })}
            </ol>
          </>
        )}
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

            <h2>Brett einrichten</h2>
            <div class="wahl">
              <button class="link" onClick={() => setTool('door')}>
                Offene Türen
              </button>
              <button class="link" onClick={() => setTool('block')}>
                Gesperrte Felder
              </button>
              <button class="link" onClick={() => setLight(!light)}>
                {light ? 'Dunkle Ansicht' : 'Helle Ansicht'}
              </button>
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
                  'Neues Abenteuer? Monster, Türen und Felder werden geleert, alle Helden geheilt. Der jetzige Stand wird vorher gesichert.',
                ) && act({ type: 'reset' })
              }
            >
              Neues Abenteuer beginnen
            </button>
          </>
        )}
      </main>

      <div class="leiste">
        <div role={up && problem ? 'alert' : 'status'}>
          {!up ? (
            'Keine Verbindung. Ich versuche es weiter.'
          ) : problem ? (
            problem
          ) : q.ask ? (
            <>
              <span>
                {q.ask.by} {q.ask.only ? 'liest das Foto' : `überlegt${q.ask.photo ? ' und liest das Foto' : ''}`} …
              </span>
              <button class="link" onClick={() => act({ type: 'dismiss' })}>
                Abbrechen
              </button>
            </>
          ) : (
            !q.plan && q.trouble
          )}
        </div>
        <div class="knoepfe">
          {now === 'zug' ? (
            <>
              <button onClick={() => act({ type: 'dismiss' })}>Verwerfen</button>
              <button class="los" onClick={() => act({ type: 'accept' })}>
                Alle ausgeführt
              </button>
            </>
          ) : q.want === 'hand' ? (
            <>
              <Photo label="Foto vor der Runde" busy={busy} take={(p) => photo(p, 'vorher')} />
              <Photo label="Foto nach der Runde" busy={busy} take={(p) => photo(p, 'nachher')} />
            </>
          ) : (
            <>
              <Photo label="Foto + Monsterzug" busy={busy || (!!q.ask && !q.ask.only)} take={(p) => photo(p)} />
              <button class="los" disabled={busy || (!!q.ask && !q.ask.only)} onClick={() => send({})}>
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
      </form>
    </div>
  );
}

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
  useEffect(
    () => (inside ? live<QuestView>('/api/heroquest/live', { data: setQ, up: setUp, bye: () => setInside(false) }) : undefined),
    [inside],
  );
  const send = (path: string, body: object, ms: number) =>
    api(path, body, { signal: AbortSignal.timeout(ms) }).then(
      () => setProblem(''),
      (e) => (e instanceof ApiError && e.status === 401 ? setInside(false) : setProblem(sayError(e))),
    );
  if (inside === false) return <Join done={check} />;
  if (!inside || !q) return <p class="hq">Einen Moment …</p>;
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

render(<App />, document.getElementById('app')!);
