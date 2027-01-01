import { useState } from 'preact/hooks';
import './fonts.css';

/** HeroQuest is played at a table or online; the pages are the same, the games are two. */
export const ONLINE = /^\/heroquest\/online\/?$/.test(location.pathname);
export const QUEST_PAGE = '/heroquest' + (ONLINE ? '/online' : '');
export const QUEST_API = '/api' + QUEST_PAGE;
export const uid = () =>
  crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
export class ApiError extends Error {
  status: number;
  /** The app itself said no, not a proxy in front of it. */
  own: boolean;
  constructor(status: number, message: string, own = false) {
    super(message);
    this.status = status;
    this.own = own;
  }
}
let game: string | undefined;
/** The page says which game it shows, so that a step from an old tab does not land in the one opened since. */
export const inGame = (id: string) => void (game = id);
/** Throws ApiError; status 0 means that the server could not be reached. */
export async function api<T = object>(path: string, body?: unknown, more: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(15_000),
      ...more,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(game === undefined ? {} : { 'x-rwi-game': game }),
        ...(more.headers as Record<string, string>),
      },
    });
  } catch {
    throw new ApiError(0, 'Keine Verbindung zum Server.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const { error } = data as { error?: string };
    throw new ApiError(res.status, error ?? 'Da ist etwas schiefgegangen.', !!error);
  }
  return data as T;
}
export const sayError = (e: unknown) => (e instanceof Error ? e.message : 'Da ist etwas schiefgegangen.');

/** A picture for the server: smaller, without the notes a camera leaves in a file, and still with a transparent background. */
export async function shrink(file: File, side: number): Promise<Blob> {
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Dieses Bild kann der Browser nicht öffnen. Nimm PNG, JPEG oder WebP.');
  }
  const scale = Math.min(1, side / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.93));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error('Das Bild ist zu groß für dieses Gerät.');
  return blob;
}

/** Keeps an event stream open, also after the server restarted or the phone slept. */
const SILENT_MS = 40_000; // the server sends something every 15 seconds

export function live<T>(path: string, on: { data: (v: T) => void; up: (up: boolean) => void; bye: () => void; ping?: (v: any) => void }) {
  let source: EventSource | null = null;
  let timer = 0;
  let heard = Date.now();
  let gone = false;
  const leave = () => {
    if (gone) return;
    stop();
    on.bye();
  };
  const open = () => {
    if (gone) return;
    heard = Date.now();
    source?.close();
    clearTimeout(timer);
    source = new EventSource(path);
    source.onmessage = (e) => {
      heard = Date.now();
      on.up(true);
      on.data(JSON.parse(e.data));
    };
    source.addEventListener('beat', () => (heard = Date.now()));
    source.addEventListener('ping', (e) => on.ping?.(JSON.parse(e.data)));
    source.addEventListener('bye', leave);
    source.onerror = () => {
      on.up(false);
      source?.close();
      clearTimeout(timer);
      timer = window.setTimeout(open, 2000);
      // an event stream does not say why it failed
      api<{ in: boolean }>(path.replace(/live(\?.*)?$/, 'status')).then(
        (s) => s.in || leave(),
        () => {},
      );
    };
  };
  const wake = () => {
    if (!document.hidden && (source?.readyState !== EventSource.OPEN || Date.now() - heard > SILENT_MS)) open();
  };
  // a connection can die without an error, for example when the laptop changes the network
  const watch = setInterval(() => {
    if (document.hidden || Date.now() - heard < SILENT_MS) return;
    on.up(false);
    open();
  }, 5000);
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', open);
  const stop = () => {
    gone = true;
    clearInterval(watch);
    source?.close();
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', wake);
    window.removeEventListener('online', open);
  };
  open();
  return stop;
}

export function useStored<T>(key: string, start: T): [T, (v: T) => void] {
  const [value, set] = useState<T>(() => {
    try {
      const v = localStorage.getItem('rwi-' + key);
      return v == null ? start : JSON.parse(v);
    } catch {
      return start;
    }
  });
  return [
    value,
    (v) => {
      set(v);
      try {
        localStorage.setItem('rwi-' + key, JSON.stringify(v));
      } catch {
        // private window: the choice lasts until the page is closed
      }
    },
  ];
}
