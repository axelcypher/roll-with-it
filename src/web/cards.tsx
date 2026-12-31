/** Makes cards of one's own for HeroQuest, and prints them. */
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { type Card, type CardData, type CardKind, KINDS, SIZE, type Size, newCard, sheetOf } from '../shared/cards.ts';
import { type Side, paint } from './card-art.ts';
import { printCards } from './card-print.ts';
import { ApiError, api, sayError, useStored } from './common.ts';
import { ThemeIcon } from './icons.tsx';
import './cards.css';

const titleOf = (c: CardData) => c.fields.name?.trim() || 'Ohne Namen';

function Face({ card, side, size, width }: { card: CardData; side: Side; size: Size; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [missing, setMissing] = useState(false);
  const turn = useRef(Promise.resolve());
  const newest = useRef(0);
  useEffect(() => {
    const mine = ++newest.current;
    // one after the other, and only the newest: painting waits for pictures, and an old one must not come in last
    turn.current = turn.current.then(async () => {
      if (mine !== newest.current || !ref.current) return;
      await paint(ref.current, card, side, size, width / size.w).then(
        (v) => setMissing(v.missing),
        () => setMissing(true),
      );
    });
  }, [card, side, size.w, size.h, width]);
  return (
    <>
      <canvas
        ref={ref}
        role="img"
        aria-label={`${titleOf(card)}, ${side === 'front' ? 'Vorderseite' : 'Rückseite'}`}
        style={{ aspectRatio: `${size.w} / ${size.h}` }}
      />
      {missing && <small class="warn">Das Bild konnte nicht geladen werden.</small>}
    </>
  );
}

/** Smaller, without the notes a camera leaves in a file, and still with a transparent background. */
async function upload(file: File): Promise<string> {
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Dieses Bild kann der Browser nicht öffnen. Nimm PNG, JPEG oder WebP.');
  }
  const scale = Math.min(1, 2048 / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.93));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error('Das Bild ist zu groß für dieses Gerät.');
  let res: Response;
  try {
    res = await fetch('/api/karten/picture', { method: 'POST', body: blob, signal: AbortSignal.timeout(60_000) });
  } catch {
    throw new ApiError(0, 'Keine Verbindung zum Server.');
  }
  const v = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
  if (!res.ok || !v.id) throw new ApiError(res.status, v.error ?? 'Das Bild kam nicht an.');
  return v.id;
}

function Prompt({ card }: { card: CardData }) {
  const [motif, setMotif] = useState('');
  const [copied, setCopied] = useState(false);
  const text = KINDS[card.kind].prompt(motif.trim() || titleOf(card));
  const copy = async (area: HTMLTextAreaElement) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      area.select(); // without https there is no clipboard, but a marked text
    }
  };
  const area = useRef<HTMLTextAreaElement>(null);
  return (
    <details>
      <summary>Bildauftrag für ChatGPT</summary>
      <label>
        Was soll zu sehen sein?
        <input
          value={motif}
          placeholder={titleOf(card)}
          maxLength={200}
          onInput={(e) => (setMotif(e.currentTarget.value), setCopied(false))}
        />
      </label>
      <textarea ref={area} readOnly rows={7} value={text} aria-label="Bildauftrag" />
      <button class="link" onClick={() => void copy(area.current!)}>
        {copied ? 'Kopiert' : 'Kopieren'}
      </button>
    </details>
  );
}

function Editor({ start, size, close, out }: { start: Card; size: Size; close: (c: Card, gone?: boolean) => void; out: () => void }) {
  const [card, setCard] = useState<CardData>(start);
  const [side, setSide] = useState<Side>('front');
  const [state, setState] = useState<'saved' | 'busy' | 'open'>('saved');
  const [problem, setProblem] = useState('');
  const [loading, setLoading] = useState(false);
  const now = useRef({ card: start as CardData, rev: start.rev, dirty: false, job: null as Promise<void> | null });
  const timer = useRef(0);
  const file = useRef<HTMLInputElement>(null);

  const save = (): Promise<void> => {
    clearTimeout(timer.current);
    const n = now.current;
    n.job ??= (async () => {
      while (n.dirty) {
        n.dirty = false;
        setState('busy');
        try {
          n.rev = (await api<{ rev: number }>('/api/karten/save', { id: start.id, rev: n.rev, card: n.card })).rev;
          setProblem('');
        } catch (e) {
          n.dirty = true;
          setState('open');
          if (e instanceof ApiError && e.status === 401) out();
          setProblem(sayError(e));
          break;
        }
      }
      n.job = null;
      if (!n.dirty) setState('saved');
    })();
    return n.job;
  };
  const change = (to: Partial<CardData>) => {
    const n = now.current;
    n.card = { ...n.card, ...to };
    n.dirty = true;
    setCard(n.card);
    setState('open');
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), 700);
  };
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => {
      if (now.current.dirty || now.current.job) e.preventDefault();
    };
    window.addEventListener('beforeunload', ask);
    return () => {
      window.removeEventListener('beforeunload', ask);
      clearTimeout(timer.current);
    };
  }, []);
  const mine = (): Card => ({ ...now.current.card, id: start.id, rev: now.current.rev });
  const leave = async () => {
    await save();
    if (now.current.dirty && !confirm('Die letzten Änderungen sind nicht gespeichert. Trotzdem zurück?')) return;
    close(now.current.dirty ? start : mine());
  };
  const remove = async () => {
    await save();
    try {
      await api('/api/karten/gone', { id: start.id, gone: true });
      close(mine(), true);
    } catch (e) {
      setProblem(sayError(e));
    }
  };
  const choose = async (list: FileList | null) => {
    if (!list?.[0]) return;
    setLoading(true);
    try {
      change({ picture: await upload(list[0]), view: { zoom: 1, x: 0, y: 0 } });
      setProblem('');
    } catch (e) {
      setProblem(sayError(e));
    }
    setLoading(false);
    if (file.current) file.current.value = '';
  };
  const slider = (label: string, key: 'zoom' | 'x' | 'y', min: number, max: number) => (
    <label>
      {label}
      <input
        type="range"
        min={min}
        max={max}
        step={0.01}
        value={card.view[key]}
        onInput={(e) => change({ view: { ...now.current.card.view, [key]: Number(e.currentTarget.value) } })}
      />
    </label>
  );
  return (
    <>
      <header>
        <button class="zurueck" aria-label="Zurück zu allen Karten" onClick={() => void leave()}>
          ‹
        </button>
        <h1>{titleOf(card)}</h1>
        <span class="still" role="status">
          {state === 'saved' ? 'Gespeichert' : state === 'busy' ? 'Speichert …' : problem ? 'Nicht gespeichert' : ''}
        </span>
      </header>
      {problem && (
        <p class="warn" role="alert">
          {problem}{' '}
          {state === 'open' && (
            <button class="link" onClick={() => void save()}>
              Noch einmal
            </button>
          )}
        </p>
      )}
      <div class="werkbank">
        <div class="ansicht">
          <Face card={card} side={side} size={size} width={744} />
          <div class="wahl">
            <button aria-pressed={side === 'front'} onClick={() => setSide('front')}>
              Vorderseite
            </button>
            <button aria-pressed={side === 'back'} onClick={() => setSide('back')}>
              Rückseite
            </button>
          </div>
        </div>
        <div class="felder">
          <h2>Bild</h2>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => void choose(e.currentTarget.files)} />
          <div class="wahl">
            <button class="link" disabled={loading} onClick={() => file.current?.click()}>
              {loading ? 'Lädt …' : card.picture ? 'Anderes Bild' : 'Bild auswählen'}
            </button>
            {card.picture && (
              <button class="link" onClick={() => change({ picture: null })}>
                Ohne Bild
              </button>
            )}
          </div>
          {card.picture && (
            <div class="regler">
              {slider('Größe', 'zoom', 1, 3)}
              {slider('Links und rechts', 'x', -1, 1)}
              {slider('Oben und unten', 'y', -1, 1)}
            </div>
          )}
          <Prompt card={card} />
          <h2>Text</h2>
          <div class="texte">
            {KINDS[card.kind].fields.map((f) => {
              const own = {
                value: card.fields[f.key] ?? '',
                maxLength: f.max,
                onFocus: () => setSide(f.key === 'lead' || (card.kind === 'held' && f.key === 'text') ? 'back' : 'front'),
                onInput: (e: { currentTarget: { value: string } }) =>
                  change({ fields: { ...now.current.card.fields, [f.key]: e.currentTarget.value } }),
              };
              return (
                <label key={f.key} class={f.max < 4 ? 'zahl' : ''}>
                  {f.label}
                  {f.long ? <textarea rows={5} {...own} /> : <input autocomplete="off" {...own} />}
                </label>
              );
            })}
          </div>
          <button class="link" onClick={() => void remove()}>
            Karte entfernen
          </button>
        </div>
      </div>
    </>
  );
}

function SizeForm({ size, set }: { size: Size; set: (s: Size) => void }) {
  const [w, setW] = useState(String(size.w));
  const [h, setH] = useState(String(size.h));
  const [said, setSaid] = useState('');
  const read = (v: string) => Number(v.replace(',', '.'));
  return (
    <details>
      <summary>
        Kartengröße: {size.w.toLocaleString('de-DE')} × {size.h.toLocaleString('de-DE')} mm
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          api<Size>('/api/karten/size', { w: read(w), h: read(h) }).then(
            (s) => (set(s), setSaid('Gespeichert, gilt für alle Karten.')),
            (x) => setSaid(sayError(x)),
          );
        }}
      >
        <label class="zahl">
          Breite in mm
          <input inputMode="decimal" value={w} onInput={(e) => setW(e.currentTarget.value)} required />
        </label>
        <label class="zahl">
          Höhe in mm
          <input inputMode="decimal" value={h} onInput={(e) => setH(e.currentTarget.value)} required />
        </label>
        <button class="link">Übernehmen</button>
        <p class="still" role="status">
          {said || 'Miss eine echte Karte nach, bevor du druckst.'}
        </p>
      </form>
    </details>
  );
}

function List({
  cards,
  size,
  setSize,
  add,
  open,
  undo,
}: {
  cards: Card[];
  size: Size;
  setSize: (s: Size) => void;
  add: (k: CardKind) => void;
  open: (c: Card) => void;
  undo: (() => void) | null;
}) {
  const [count, setCount] = useState<Record<string, number>>({});
  const [backs, setBacks] = useStored('karten-rueckseiten', true);
  const [part, setPart] = useState<number | null>(null);
  const [problem, setProblem] = useState('');
  const chosen = cards.flatMap((c) => Array<Card>(count[c.id] ?? 0).fill(c));
  const sheets = Math.ceil(chosen.length / sheetOf(size).spots.length);
  const by = (id: string, n: number) => setCount((v) => ({ ...v, [id]: Math.min(99, Math.max(0, (v[id] ?? 0) + n)) }));
  const print = async () => {
    setPart(0);
    setProblem('');
    try {
      const url = URL.createObjectURL(await printCards(chosen, size, backs, setPart));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'karten.pdf';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setProblem(sayError(e));
    }
    setPart(null);
  };
  return (
    <>
      <div class="wahl neu">
        {(Object.keys(KINDS) as CardKind[]).map((k) => (
          <button key={k} class="link" onClick={() => add(k)}>
            + {KINDS[k].label}
          </button>
        ))}
      </div>
      {undo && (
        <p class="warn" role="status">
          Karte entfernt.{' '}
          <button class="link" onClick={undo}>
            Rückgängig
          </button>
        </p>
      )}
      {!cards.length && <p class="still">Noch keine Karten. Fang mit einem Helden oder einem Stück Ausrüstung an.</p>}
      <ul>
        {cards.map((c) => (
          <li key={c.id}>
            <button class="karte" aria-label={`${titleOf(c)} bearbeiten`} onClick={() => open(c)}>
              <Face card={c} side="front" size={size} width={372} />
            </button>
            <span>{titleOf(c)}</span>
            <div class="zahler">
              <button aria-label={`${titleOf(c)} einmal weniger drucken`} disabled={!count[c.id]} onClick={() => by(c.id, -1)}>
                −
              </button>
              <b>{count[c.id] ?? 0}</b>
              <button aria-label={`${titleOf(c)} einmal mehr drucken`} onClick={() => by(c.id, 1)}>
                +
              </button>
            </div>
          </li>
        ))}
      </ul>
      {!!cards.length && (
        <section>
          <h2>Drucken</h2>
          <p class="still">
            Wähle bei jeder Karte mit + und −, wie oft sie gedruckt wird.{' '}
            <button class="link" onClick={() => setCount(Object.fromEntries(cards.map((c) => [c.id, 1])))}>
              Alle einmal
            </button>
          </p>
          <label class="haken">
            <input type="checkbox" checked={backs} onChange={(e) => setBacks(e.currentTarget.checked)} />
            Mit Rückseiten
          </label>
          <p class="still">
            Drucke in Originalgröße (100 %){backs ? ', beidseitig und an der langen Kante gespiegelt' : ''}. An den Strichen schneiden.
          </p>
          <SizeForm key={`${size.w} ${size.h}`} size={size} set={setSize} />
          {problem && (
            <p class="warn" role="alert">
              {problem}
            </p>
          )}
          <button class="los" disabled={!chosen.length || part !== null} onClick={() => void print()}>
            {part !== null
              ? `Erstellt … ${Math.round(part * 100)} %`
              : chosen.length
                ? `PDF erstellen: ${chosen.length} ${chosen.length === 1 ? 'Karte' : 'Karten'}, ${sheets} ${sheets === 1 ? 'Blatt' : 'Blätter'}`
                : 'PDF erstellen'}
          </button>
        </section>
      )}
    </>
  );
}

function Join({ done }: { done: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  return (
    <>
      <h1>Eigene Karten</h1>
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
      </form>
      <a class="link" href="/leitung">
        Als Spielleitung anmelden, danach diese Seite neu öffnen
      </a>
    </>
  );
}

function App() {
  const [light, setLight] = useStored('hell', false);
  const [data, setData] = useState<{ size: Size; cards: Card[] } | null>(null);
  const [inside, setInside] = useState(true);
  const [open, setOpen] = useState<Card | null>(null);
  const [gone, setGone] = useState<Card | null>(null);
  const [problem, setProblem] = useState('');
  const fail = (e: unknown) => {
    if (e instanceof ApiError && e.status === 401) setInside(false);
    else setProblem(sayError(e));
  };
  const load = () =>
    api<{ size: Size; cards: Card[] }>('/api/karten').then((v) => {
      setData(v);
      setInside(true);
      setProblem('');
    }, fail);
  useEffect(() => void load(), []);
  const add = async (kind: CardKind) => {
    const card = newCard(kind);
    try {
      const made = { ...card, ...(await api<{ id: string; rev: number }>('/api/karten/save', { card })) };
      setData((d) => d && { ...d, cards: [...d.cards, made] });
      setGone(null);
      setOpen(made);
      setProblem('');
    } catch (e) {
      fail(e);
    }
  };
  const close = (c: Card, away = false) => {
    setData((d) => d && { ...d, cards: away ? d.cards.filter((v) => v.id !== c.id) : d.cards.map((v) => (v.id === c.id ? c : v)) });
    setGone(away ? c : null);
    setOpen(null);
    void load(); // somebody else may have made cards in the meantime
  };
  return (
    <div class={'kt' + (light ? ' light' : '')}>
      {!inside ? (
        <Join done={() => void load()} />
      ) : open ? (
        <Editor key={open.id} start={open} size={data?.size ?? SIZE} close={close} out={() => setInside(false)} />
      ) : (
        <>
          <header>
            <a class="zurueck" href="/" aria-label="Zur Startseite">
              ‹
            </a>
            <h1>Eigene Karten</h1>
            <button class="hell" aria-label={light ? 'Dunkle Ansicht' : 'Helle Ansicht'} onClick={() => setLight(!light)}>
              <ThemeIcon />
            </button>
          </header>
          {problem && (
            <p class="warn" role="alert">
              {problem}{' '}
              <button class="link" onClick={() => void load()}>
                Noch einmal
              </button>
            </p>
          )}
          {data ? (
            <List
              cards={data.cards}
              size={data.size}
              setSize={(size) => setData({ ...data, size })}
              add={(k) => void add(k)}
              open={(c) => (setGone(null), setOpen(c), scrollTo(0, 0))}
              undo={gone && (() => void api('/api/karten/gone', { id: gone.id, gone: false }).then(() => (setGone(null), load()), fail))}
            />
          ) : (
            !problem && <p>Einen Moment …</p>
          )}
        </>
      )}
    </div>
  );
}

render(<App />, document.getElementById('app')!);
