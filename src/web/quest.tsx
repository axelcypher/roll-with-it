/** HeroQuest beside the real board: body points, photos of every round, and the moves of the monsters. */
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { type Fig, H, MONSTERS, RANGER, type QuestOp, type QuestView, ROOMS, W, isWall, nameOf } from '../shared/quest.ts';
import { ApiError, api, live, sayError, useStored } from './common.ts';
import './quest.css';

type Tool = 'wahl' | 'figur' | 'door' | 'block';
const EDGE = 1600; // pixels of the longer side of a photo

const when = (at: number) => new Date(at).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
/** A JPEG small enough to send, as base64. */
async function shrink(file: File): Promise<string> {
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, EDGE / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1]!;
}

function Photo({ label, main, busy, take }: { label: string; main?: boolean; busy: boolean; take: (photo: string) => Promise<void> }) {
  return (
    <label class={main ? 'los' : ''} aria-disabled={busy}>
      {busy ? 'Einen Moment …' : label}
      <input
        type="file"
        accept="image/*"
        capture="environment"
        disabled={busy}
        onChange={async (e) => {
          const input = e.currentTarget;
          const file = input.files?.[0];
          if (file) await take(await shrink(file).catch(() => ''));
          input.value = '';
        }}
      />
    </label>
  );
}

function Row({
  f,
  on,
  open,
  pick,
  mark,
  act,
}: {
  f: Fig;
  on: boolean;
  open: boolean;
  pick: () => void;
  mark: () => void;
  act: (op: QuestOp) => void;
}) {
  const line = useRef<HTMLDivElement>(null);
  // a figure tapped on the board shows its row, below the board that stays in place
  useEffect(() => {
    const el = line.current;
    if (!on || !el) return;
    const board = f.side === 'monster' ? (document.querySelector('.hq .brett')?.clientHeight ?? 0) : 0;
    el.style.scrollMarginTop = `${board + 8}px`;
    el.scrollIntoView({ block: 'nearest' });
  }, [on]);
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
        <button class="wer" aria-pressed={on} aria-expanded={open} onClick={pick}>
          <i class={f.side}>{f.short}</i> {f.name}
          <small>
            {f.at ? nameOf(f.at) : 'nicht auf dem Brett'}
            {f.side === 'held' && ` · Intelligenz ${f.mind}`}
          </small>
        </button>
        <button class="pm" aria-label={`${f.name}: ein Punkt weniger`} disabled={!f.hp} onClick={() => points(-1)}>
          −
        </button>
        <b>
          {f.hp}
          <small>/{f.max}</small>
        </b>
        <button class="pm" aria-label={`${f.name}: ein Punkt mehr`} disabled={f.hp >= f.max} onClick={() => points(1)}>
          +
        </button>
      </div>
      {open && (
        <div class="edit">
          <label>
            Name
            <input class="lang" maxLength={24} value={f.name} onChange={(e) => set({ name: e.currentTarget.value })} />
          </label>
          {field('Körperkraft', 'max')}
          {field('Intelligenz', 'mind')}
          {f.side === 'monster' && field('Bewegung', 'move')}
          {field('Angriff', 'attack')}
          {field('Verteid.', 'defend')}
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
  act,
  pick,
  placed,
}: {
  q: QuestView;
  picked: string;
  tool: Tool;
  act: (op: QuestOp) => void;
  pick: (id: string) => void;
  placed: () => void;
}) {
  const [near, setNear] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const goal = useRef<[number, number] | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || !near || !goal.current) return;
    el.scrollTo(goal.current[0] * el.scrollWidth - el.clientWidth / 2, goal.current[1] * el.scrollHeight - el.clientHeight / 2);
  }, [near]);
  const mark = q.figs.find((f) => f.id === picked)?.at;
  useEffect(() => {
    const el = box.current;
    if (el && near && mark && tool === 'wahl')
      el.scrollTo(
        ((mark[0] + 0.5) / W) * el.scrollWidth - el.clientWidth / 2,
        ((mark[1] + 0.5) / H) * el.scrollHeight - el.clientHeight / 2,
      );
  }, [picked]);
  const tap = (e: MouseEvent & { currentTarget: SVGSVGElement }) => {
    const r = e.currentTarget.getBoundingClientRect();
    const [px, py] = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    if (tool === 'wahl') {
      const reach = Math.max(0.75, (22 * W) / r.width); // a finger is wider than a square
      const hit = q.figs
        .filter((f) => f.at && f.hp > 0)
        .map((f) => ({ id: f.id, far: Math.hypot(f.at![0] + 0.5 - px * W, f.at![1] + 0.5 - py * H) }))
        .filter((f) => f.far <= reach)
        .sort((a, b) => a.far - b.far)[0];
      if (hit) return pick(hit.id);
    }
    // on a phone the squares are too small to hit: the first tap only comes closer
    if (!near && r.width < 700) {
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
    <>
      <div class={'brett' + (near ? ' nah' : '')} ref={box}>
        <svg viewBox={`-0.1 -0.1 ${W + 0.2} ${H + 0.2}`} onClick={tap} role="img" aria-label="Das Spielbrett mit allen Figuren">
          <defs>
            <marker id="spitze" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto">
              <path d="M0 0 10 5 0 10z" fill="var(--gold)" />
            </marker>
          </defs>
          <rect width={W} height={H} fill="var(--hall)" />
          {ROOMS.map(([a, b, c, d]) => (
            <rect
              key={`${a},${b}`}
              x={a}
              y={b}
              width={c - a + 1}
              height={d - b + 1}
              fill="var(--floor)"
              stroke="var(--wall)"
              stroke-width="0.12"
            />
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
          {q.figs.map(
            (f) =>
              f.at &&
              f.hp > 0 && (
                <g key={f.id}>
                  <circle cx={f.at[0] + 0.5} cy={f.at[1] + 0.5} r="0.44" fill={f.side === 'held' ? 'var(--held)' : 'var(--mon)'} />
                  {f.id === picked && (
                    <circle cx={f.at[0] + 0.5} cy={f.at[1] + 0.5} r="0.8" fill="none" stroke="var(--gold)" stroke-width="0.3" />
                  )}
                  <text x={f.at[0] + 0.5} y={f.at[1] + 0.67} text-anchor="middle" font-size="0.46" font-weight="700" fill="var(--bg)">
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
          {moves.map((m) => {
            const target = q.figs.find((f) => f.id === m.target)?.at;
            const stand = m.first === 'ziehen' ? m.to : m.from;
            return (
              <g key={m.id} fill="none">
                {m.from.join() !== m.to.join() && (
                  <path
                    d={`M${m.from[0] + 0.5} ${m.from[1] + 0.5}L${m.to[0] + 0.5} ${m.to[1] + 0.5}`}
                    stroke="var(--gold)"
                    stroke-width="0.12"
                    marker-end="url(#spitze)"
                  />
                )}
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
        </svg>
      </div>
      <button class="link" onClick={() => setNear(!near)}>
        {near ? 'Ganzes Brett zeigen' : 'Näher heran'}
      </button>
    </>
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
    setTool(q.figs.find((f) => f.id === id)?.at ? 'wahl' : 'figur');
  };
  const rows = (side: Fig['side']) =>
    q.figs
      .filter((f) => f.side === side)
      .map((f) => (
        <Row
          key={f.id}
          f={f}
          on={picked === f.id}
          open={values === f.id}
          pick={() => {
            if (picked === f.id) return setValues(values === f.id ? '' : f.id);
            select(f.id);
          }}
          mark={() => select(f.id)}
          act={act}
        />
      ));
  const name = (id: string | null) => q.figs.find((f) => f.id === id)?.name ?? '';
  const chosen = name(picked);
  return (
    <div class={'hq' + (light ? ' light' : '')}>
      <header>
        <h1>HeroQuest</h1>
        <button class="link" onClick={() => setLight(!light)}>
          {light ? 'Dunkel' : 'Hell'}
        </button>
      </header>
      {!up && <p class="warn">Keine Verbindung. Ich versuche es weiter.</p>}
      {(problem || q.trouble) && (
        <p class="warn" role="alert">
          {problem || q.trouble}
        </p>
      )}

      <h2>Helden</h2>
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

      <h2>Wer führt die Monster?</h2>
      <div class="wahl">
        {(['hand', 'claude', 'astra'] as const).map((w) => (
          <button key={w} aria-pressed={q.want === w} onClick={() => act({ type: 'want', want: w })}>
            {{ hand: 'Wir selbst', claude: 'Claude', astra: 'Astra' }[w]}
          </button>
        ))}
      </div>

      {q.ask && (
        <p class="warn">
          {q.ask.by} {q.ask.only ? 'liest das Foto' : `überlegt${q.ask.photo ? ' und liest das Foto' : ''}`} …{' '}
          <button class="link" onClick={() => act({ type: 'dismiss' })}>
            Abbrechen
          </button>
        </p>
      )}
      {q.plan && (
        <>
          <h2>Züge der Monster</h2>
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
          <div class="wahl">
            <button class="link" onClick={() => act({ type: 'accept' })}>
              Ausgeführt, Brett nachziehen
            </button>
            <button class="link" onClick={() => act({ type: 'dismiss' })}>
              Verwerfen
            </button>
          </div>
        </>
      )}

      <h2>Brett</h2>
      <div class="wahl">
        {(['wahl', 'figur', 'door', 'block'] as const).map((t) => (
          <button key={t} aria-pressed={tool === t} onClick={() => setTool(t)}>
            {{ wahl: 'Auswählen', figur: 'Versetzen', door: 'Tür', block: 'Sperren' }[t]}
          </button>
        ))}
      </div>
      <p class="still">
        {tool === 'door'
          ? 'Tipp auf die Wand, in der eine offene Tür steht. Noch einmal tippen schließt sie.'
          : tool === 'block'
            ? 'Tipp auf Felder mit Möbeln oder Steinen, durch die niemand geht.'
            : tool === 'wahl'
              ? chosen
                ? `${chosen} ist markiert. Noch einmal in der Liste antippen öffnet die Werte.`
                : 'Tipp eine Figur auf dem Brett oder in der Liste an.'
              : chosen
                ? `Tipp auf das Feld von ${chosen}.`
                : 'Wähl eine Figur in der Liste, dann tipp auf ihr Feld.'}
      </p>
      <section>
        {q.seen && <p class="warn">{q.seen}</p>}
        <Board q={q} picked={picked} tool={tool} act={act} pick={select} placed={() => setTool('wahl')} />
        <h2>Monster</h2>
        {rows('monster')}
      </section>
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

      <h2>Runde {q.round}</h2>
      <div class="wahl">
        <button class="link" disabled={q.round < 2} onClick={() => act({ type: 'round', by: -1 })}>
          Eine zurück
        </button>
        <button class="link" onClick={() => act({ type: 'round', by: 1 })}>
          Nächste Runde
        </button>
      </div>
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
                  { hand: '', laden: 'Von selbst gesichert, vor dem Laden. ', neu: 'Von selbst gesichert, vor einem neuen Abenteuer. ' }[
                    s.why
                  ]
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

      <div class="leiste">
        {q.want === 'hand' ? (
          <>
            <Photo label="Foto vor der Runde" busy={busy} take={(p) => photo(p, 'vorher')} />
            <Photo label="Foto nach der Runde" busy={busy} take={(p) => photo(p, 'nachher')} />
          </>
        ) : (
          <>
            <Photo label="Mit Foto" busy={busy || (!!q.ask && !q.ask.only)} take={(p) => photo(p)} />
            <button class="los" disabled={busy || (!!q.ask && !q.ask.only)} onClick={() => send({})}>
              Monster sind dran
            </button>
          </>
        )}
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
