/** Pointing at a square: everybody sees the mark for a few seconds, and nothing of the game changes. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { type Ping, nameOf } from '../shared/quest.ts';
import type { Act } from './quest-parts.tsx';
import './quest-ping.css';

const SHOWN_MS = 6000;
const QUIET_MS = 700; // a second tap in a hurry does nothing, instead of moving or hitting somebody

let shown: Ping[] = [];
const watching = new Set<() => void>();
const change = (to: Ping[]) => {
  shown = to;
  for (const go of watching) go();
};
/** Somebody pointed. */
export function pinged(p: Ping) {
  change([...shown, p].slice(-3));
  setTimeout(() => change(shown.filter((o) => o !== p)), SHOWN_MS);
}
function usePings() {
  const [, again] = useState(0);
  useEffect(() => {
    const go = () => again((n) => n + 1);
    watching.add(go);
    return () => void watching.delete(go);
  }, []);
  return shown;
}

/** The marks on the board, in squares. `grown`: larger where a square is small. */
export const PingMarks = ({ grown = 1 }: { grown?: number }) => (
  <g class="pings">
    {usePings().map(({ id, at: [x, y] }) => (
      <g key={id} transform={`translate(${x + 0.5} ${y + 0.5})`}>
        <rect class="grund" x="-0.5" y="-0.5" width="1" height="1" rx="0.1" />
        <rect x="-0.5" y="-0.5" width="1" height="1" rx="0.1" />
        <g transform={`scale(${grown})`}>
          <circle class="welle" r="1.7" />
          <circle class="welle zwei" r="1.7" />
          {/* in the top rows the pin hangs below, or nobody would see it */}
          <g transform={y < 2 ? 'scale(1 -1)' : undefined}>
            <path class="nadel" d="M0 -0.1L-0.42 -0.85A0.5 0.5 0 1 1 0.42 -0.85Z" />
          </g>
        </g>
      </g>
    ))}
  </g>
);

/** Who points where, in words, and what to do while this page is about to point. */
export function PingText({ on = false }: { on?: boolean }) {
  const pings = usePings();
  return (
    <div class="pingtext" role="status">
      {on && <p class="tipp">Welches Feld zeigen?</p>}
      {pings.map((p) => (
        <p key={p.id}>
          <strong>{p.by}</strong> zeigt auf {nameOf(p.at)}
          {p.covered && <small>Noch verdeckt: Das sieht nur der DM.</small>}
        </p>
      ))}
    </div>
  );
}

export const PingButton = ({ on, flip, kind = '' }: { on: boolean; flip: () => void; kind?: string }) => (
  <button class={'zeigen ' + kind} aria-label="Feld zeigen" title="Feld zeigen" aria-pressed={on} onClick={flip}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21L6.500 12.500A6.500 6.500 0 1 1 17.500 12.500ZM12 6.500V11.500M9.500 9H14.500" />
    </svg>
  </button>
);

/** For one tap the board points instead of doing what it does otherwise. */
export function usePointing(act: Act, as?: string) {
  const [on, setOn] = useState(false);
  const [ask, setAsk] = useState(true); // no square yet
  const sent = useRef(0);
  useEffect(() => () => clearTimeout(sent.current), []);
  const stop = () => {
    clearTimeout(sent.current);
    sent.current = 0;
    setOn(false);
    setAsk(true);
  };
  return {
    on,
    ask: on && ask,
    flip: () => (on ? stop() : setOn(true)),
    point: (at: [number, number]) => {
      if (sent.current) return;
      act({ type: 'ping', at, as });
      setAsk(false);
      sent.current = window.setTimeout(stop, QUIET_MS);
    },
  };
}
