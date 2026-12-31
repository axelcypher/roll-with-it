import { useEffect, useRef } from 'preact/hooks';
import type { KindId, Side } from '../../shared/kill/data.ts';
import { type Fig, type Game, MAX_THREAT, grade, kindOf, lame } from '../../shared/kill/game.ts';
import { Board, type Look, handle } from './board.ts';
import type { Point } from '../../shared/kill/geo.ts';

const OCTAGON = 'M20 1H44L63 20V44L44 63H20L1 44V20z';
export const Face = ({ kind, side }: { kind: KindId; side: Side }) => (
  <svg class="bildchen" viewBox="0 0 64 64" aria-hidden="true">
    <path d={OCTAGON} fill={`url(#g${side})`} />
    <g clip-path="url(#okt)">
      <use href={`#f-${kind}`} x="2" y="2" width="60" height="60" />
    </g>
    <path d={OCTAGON} fill="none" stroke="#030505" stroke-width="7" />
    <path d={OCTAGON} fill="none" stroke="url(#rand)" stroke-width="4" />
    <path
      d="M21.5 5h21L59 21.5v21L42.5 59h-21L5 42.5v-21z"
      fill="none"
      stroke={side === 'dw' ? '#b9d8ea' : '#9dff3c'}
      stroke-opacity=".7"
    />
    <path d="M12 8l4 4M52 8l-4 4M12 56l4-4M52 56l-4-4" stroke="#030505" stroke-width="2" />
  </svg>
);
export const Life = ({ f }: { f: Fig }) => {
  const w = kindOf(f).w;
  return (
    <span class="leben" style={{ '--c': lame(f) ? 'var(--rot)' : `var(--${f.side})` }}>
      {Array.from({ length: w }, (_, i) => (
        <i key={i} class={(i < f.w ? 'an' : '') + (i === Math.ceil(w / 2) ? ' halb' : '')} />
      ))}
    </span>
  );
};
export const Threat = ({ s }: { s: Game }) => (
  <span class="skala" role="img" aria-label={`Bedrohung ${s.threat} von ${MAX_THREAT}, Stufe ${grade(s)}`}>
    {Array.from({ length: MAX_THREAT }, (_, i) => (
      <i key={i} class={(i < s.threat ? 'an' : '') + (i === 5 || i === 10 ? ' g' : '')} />
    ))}
  </span>
);
export const whose = (s: Game) =>
  ({
    aufbau: 'Aufbau',
    strategie: 'Strategiephase',
    ende: 'Wendepunkt vorbei',
    sieg: 'Auftrag erfüllt',
    verloren: 'Der Trupp ist gefallen',
    kampf: s.turn === 'dw' ? 'Du bist dran' : 'Die Gruft ist dran',
  })[s.phase];
export const waiting = (s: Game, side: Side) => s.figs.filter((f) => !f.out && f.side === side && f.ready).length;

export function BoardView(p: {
  s: Game;
  look: Look;
  tv?: boolean;
  zoom?: (z: Look['zoom']) => void;
  tap?: (at: Point, b: Board) => void;
  made?: (b: Board) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const board = useRef<Board | null>(null);
  const last = useRef(p);
  last.current = p;
  useEffect(() => {
    const b = (board.current = new Board(ref.current!, !!p.tv));
    p.made?.(b);
    if (!p.tv)
      handle(b, () => last.current.look.zoom, {
        zoom: (z) => last.current.zoom?.(z),
        tap: (at) => last.current.tap?.(at, b),
      });
    const size = new ResizeObserver(() => b.draw(last.current.s, last.current.look));
    size.observe(ref.current!);
    return () => size.disconnect();
  }, []);
  useEffect(() => board.current!.draw(p.s, p.look), [p.s, p.look]);
  return <div class="brett" ref={ref} />;
}
