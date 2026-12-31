/** On the page of the DM: whom a text is for. Every text there says it by a colour, a sign and a word of its own. */
import './quest-words.css';

export type For = 'laut' | 'gm' | 'alle';
const SAYS: Record<For, string> = {
  laut: 'Vorlesen. Die Spieler sehen den Text nicht',
  gm: 'Nur für dich, nicht vorlesen',
  alle: 'Das sehen alle',
};
const SIGNS: Record<For, string> = {
  laut: 'M3 9H7L13 4V20L7 15H3ZM16 8.500A5 5 0 0 1 16 15.500M18.500 5.500A9 9 0 0 1 18.500 18.500',
  gm: 'M6 11V8A6 6 0 0 1 18 8V11M4 11H20V21H4ZM12 14.500V17.500',
  alle: 'M2 12C6 5.500 18 5.500 22 12C18 18.500 6 18.500 2 12ZM12 9A3 3 0 1 1 12 15 3 3 0 1 1 12 9Z',
};
const Sign = ({ to }: { to: For }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={SIGNS[to]} fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" />
  </svg>
);
/** A text of its own, with the word above it. */
export const Words = ({ to, says, children }: { to: For; says?: string; children: preact.ComponentChildren }) => (
  <div class={`wort ${to}`}>
    <small>
      <Sign to={to} />
      {says ?? SAYS[to]}
    </small>
    <p>{children}</p>
  </div>
);
/** A few words within a line. */
export const Mark = ({ to, children }: { to: For; children: preact.ComponentChildren }) => (
  <span class={`marke ${to}`}>
    <Sign to={to} />
    <span class="nur">{to === 'gm' ? 'Nur für dich: ' : to === 'alle' ? 'Sehen alle: ' : 'Vorlesen: '}</span>
    {children}
  </span>
);
