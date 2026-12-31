import type { Rank } from '../shared/quest.ts';

/** Drawn trimmings of the page of the DM: settings around the faces, signs of the states, torches, icons. */
const around = (n: number, f: (a: number) => string) => Array.from({ length: n }, (_, i) => f((i * 360) / n)).join('');
const SPIKES = around(
  12,
  (a) =>
    `<path d="M54.500 7L60 -3L65.500 7Z" fill="#17131a"/><path d="M56 7L60 -0.500L60 7Z" fill="#a59cab"/><path d="M60 7V-0.500L64 7Z" fill="#4b444f"/>`.replace(
      /^/,
      `<g transform="rotate(${a} 60 60)">`,
    ) + '</g>',
);
const GILT = SPIKES.replaceAll('#a59cab', '#ffd873').replaceAll('#4b444f', '#a4621f');
const NOTCHES = around(
  28,
  (a) => `<path d="M57 4.500L62.500 11.500" transform="rotate(${a} 60 60)" stroke="#6b3710" stroke-width="2.200"/>`,
);
const GEMS = [45, 135, 225, 315]
  .map(
    (a) =>
      `<g transform="rotate(${a} 60 60)"><path d="M60 -3L68 7L60 16L52 7Z" fill="#17100c"/><path d="M60 -0.500L66 7L60 13.500L54 7Z" fill="url(#gold)"/><path d="M60 2.500L63.500 7L60 11L56.500 7Z" fill="#c22d22"/><path d="M60 2.500L60 7H56.500Z" fill="#ff9c86"/></g>`,
  )
  .join('');
const SIGNS: Record<string, string> = {
  schläft:
    '<path d="M15.500 3A9.500 9.500 0 1 0 21 15.500A8 8 0 0 1 15.500 3Z" fill="#f3cf72" stroke="#3a1f0c" stroke-width="1.400"/><path d="M8 8.500C6 11 6 15 8.500 17.500" stroke="#fff3c9" stroke-width="1.600" fill="none"/><path d="M16 4H21L16.500 9H21.500" fill="none" stroke="#3a1f0c" stroke-width="3.400"/><path d="M16 4H21L16.500 9H21.500" fill="none" stroke="#f6e9d2" stroke-width="1.700"/>',
  'setzt aus':
    '<path d="M5 2.500H19V5.500H5ZM5 18.500H19V21.500H5Z" fill="#c98a35" stroke="#3a1f0c" stroke-width="1.200"/><path d="M7 5.500H17C17 9 14 10.500 13 12C14 13.500 17 15 17 18.500H7C7 15 10 13.500 11 12C10 10.500 7 9 7 5.500Z" fill="#cfe3ea" stroke="#3a1f0c" stroke-width="1.200"/><path d="M9 8H15L12 11.500ZM8.500 18C9 15.500 11 15 12 13.500C13 15 15 15.500 15.500 18Z" fill="#d9973c"/>',
  gestärkt:
    '<path d="M12 1.500L15 5V14H9V5Z" fill="#dfe7ee" stroke="#2a1a10" stroke-width="1.300"/><path d="M12 2.500V14" stroke="#8494a3" stroke-width="1.300"/><path d="M5.500 14H18.500V16.500H5.500Z" fill="#e2a548" stroke="#2a1a10" stroke-width="1.200"/><path d="M10.500 16.500H13.500V21H10.500Z" fill="#8c2519" stroke="#2a1a10" stroke-width="1.200"/><path d="M3 9L5 6L7 9M17 9L19 6L21 9" fill="none" stroke="#7fd36a" stroke-width="2"/>',
  geschützt:
    '<path d="M12 1.800L20.500 4.500V11C20.500 16.500 17 20 12 22.500C7 20 3.500 16.500 3.500 11V4.500Z" fill="#e2a548" stroke="#2a1a10" stroke-width="1.300"/><path d="M12 4.300L18.300 6.300V11C18.300 15.300 15.800 18 12 20Z" fill="#2f5688"/><path d="M12 4.300L5.700 6.300V11C5.700 15.300 8.200 18 12 20Z" fill="#4f7fb8"/><path d="M12 6.500V17.500M7.500 10.500H16.500" stroke="#f6e9d2" stroke-width="1.800"/>',
  geschwächt:
    '<path d="M13 2H20V12H23.500L16.500 21L9.500 12H13Z" fill="#c4452c" stroke="#2a1a10" stroke-width="1.300"/><path d="M4 2.500L9 1.500L9.500 8.500L7 7.500L6 10L4 8Z" fill="#dfe7ee" stroke="#2a1a10" stroke-width="1.200"/><path d="M4 13L6 11.500L7.500 13L9 12V16H4Z" fill="#dfe7ee" stroke="#2a1a10" stroke-width="1.200"/><path d="M1.500 16H11.500V18.500H1.500ZM5 18.500H8V22.500H5Z" fill="#e2a548" stroke="#2a1a10" stroke-width="1.200"/>',
};
export const Sign = ({ s }: { s: string }) => (
  <svg
    class="zeichen"
    viewBox="0 0 24 24"
    aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: SIGNS[s] ?? '<circle cx="12" cy="12" r="5" fill="#e2a548"/>' }}
  />
);
/** Has to stand on the page once: the others draw from here. */
export const TrimDefs = () => (
  <svg
    class="vorrat"
    aria-hidden="true"
    dangerouslySetInnerHTML={{
      __html: `<defs>
  <linearGradient id="gold" x2=".6" y2="1"><stop stop-color="#ffe7ae"/><stop offset=".45" stop-color="#d9973c"/><stop offset="1" stop-color="#7a4213"/></linearGradient>
  <linearGradient id="eisen" x2=".6" y2="1"><stop stop-color="#a59cab"/><stop offset=".5" stop-color="#575059"/><stop offset="1" stop-color="#231e26"/></linearGradient>
  <symbol id="ring-held" viewBox="-6 -6 132 132"><circle cx="60" cy="60" r="52" fill="none" stroke="#17100c" stroke-width="12"/><circle cx="60" cy="60" r="52" fill="none" stroke="url(#gold)" stroke-width="8.500"/>${NOTCHES}<circle cx="60" cy="60" r="47.600" fill="none" stroke="#3d1f0a" stroke-width="1.500"/>${GEMS}</symbol>
  <symbol id="ring-monster" viewBox="-6 -6 132 132">${SPIKES}<circle cx="60" cy="60" r="51.500" fill="none" stroke="#120e14" stroke-width="11"/><circle cx="60" cy="60" r="51.500" fill="none" stroke="url(#eisen)" stroke-width="7.500"/><circle cx="60" cy="60" r="51.500" fill="none" stroke="#120e14" stroke-width="3" stroke-dasharray="1 25.960" stroke-linecap="round"/></symbol>
  <symbol id="krone" viewBox="0 0 48 34"><path d="M5 31L1.500 8L13 17L24 2L35 17L46.500 8L43 31Z" fill="url(#gold)" stroke="#17100c" stroke-width="3" stroke-linejoin="round"/><path d="M6.500 26H41.500" stroke="#6b3710" stroke-width="2.500"/><circle cx="24" cy="19" r="4" fill="#c22d22" stroke="#17100c" stroke-width="1.500"/></symbol>
  <symbol id="ring-mini" viewBox="-6 -6 132 132">${GILT}<circle cx="60" cy="60" r="51.500" fill="none" stroke="#17100c" stroke-width="14"/><circle cx="60" cy="60" r="51.500" fill="none" stroke="#ffc63d" stroke-width="10"/><circle cx="60" cy="60" r="54" fill="none" stroke="#fff0b8" stroke-width="2"/></symbol>
  <symbol id="ring-boss" viewBox="-6 -6 132 132">${GILT}<circle cx="60" cy="60" r="50.500" fill="none" stroke="#17100c" stroke-width="18"/><circle cx="60" cy="60" r="50.500" fill="none" stroke="#ffc63d" stroke-width="14"/><circle cx="60" cy="60" r="50" fill="none" stroke="#b3201a" stroke-width="4.500"/><circle cx="60" cy="60" r="56" fill="none" stroke="#fff0b8" stroke-width="1.500"/></symbol>
  <symbol id="flamme" viewBox="0 0 24 34"><path d="M12 0C14 7 22 11 21 21C20 29 16 33 12 33S3 29 3 21C3 15 7 14 7 8C10 10 11 5 12 0Z" fill="#e2521b"/><path d="M12.500 9C14 14 18 16 17.500 23C17 29 14.500 32 12 32S6.500 29 6.500 23C6.500 19 9 18 9.500 14C11.500 15 12 12 12.500 9Z" fill="#ffab2e"/><path d="M12 18C13 21 15 22 14.700 26C14.500 29.500 13.500 31 12 31S9.300 29.500 9.300 26C9.300 23.500 11.500 22 12 18Z" fill="#fff2b3"/></symbol>
  </defs>`,
    }}
  />
);
const Ring = ({ hero, rank }: { hero: boolean; rank?: Rank }) => (
  <svg class={rank ? `ring ${rank}` : 'ring'} viewBox="0 0 132 132" aria-hidden="true">
    <use href={hero ? '#ring-held' : rank ? `#ring-${rank}` : '#ring-monster'} />
  </svg>
);
/** Gold around a monster that is more than its kind, a boss wears a crown. */
export const Gilt = ({ at: [x, y], boss, r = 0.55 }: { at: [number, number]; boss: boolean; r?: number }) => (
  <g class={boss ? 'elite boss' : 'elite'} fill="none">
    <circle cx={x + 0.5} cy={y + 0.5} r={r} stroke="#15110f" stroke-width={boss ? 0.3 : 0.22} />
    <circle cx={x + 0.5} cy={y + 0.5} r={r} stroke="#ffc63d" stroke-width={boss ? 0.21 : 0.14} />
    {boss && <circle cx={x + 0.5} cy={y + 0.5} r={r} stroke="#b3201a" stroke-width="0.06" />}
    {boss && <use href="#krone" x={x + 0.1} y={y - 0.42} width="0.8" height="0.57" />}
  </g>
);

/** The setting around a face, with a crown for a boss. */
export const Setting = ({ hero, rank }: { hero: boolean; rank?: Rank }) => (
  <>
    <Ring hero={hero} rank={rank} />
    {rank === 'boss' && (
      <svg class="krone" viewBox="0 0 48 34" aria-hidden="true">
        <use href="#krone" />
      </svg>
    )}
  </>
);
export const Torch = () => (
  <span class="fackel" aria-hidden="true">
    <svg viewBox="0 0 24 34">
      <use href="#flamme" />
    </svg>
    <svg viewBox="0 0 24 26">
      <path d="M9.500 6H14.500L13.500 25H10.500Z" fill="#6d3a17" stroke="#150c07" stroke-width="1.300" />
      <path d="M5 1H19L16.500 8H7.500Z" fill="url(#eisen)" stroke="#150c07" stroke-width="1.300" />
      <path d="M6.500 4H17.500" stroke="#e2a548" stroke-width="1.500" />
      <path d="M9.500 13H14.500M9.800 17H14.200" stroke="#e2a548" stroke-width="1.400" />
    </svg>
  </span>
);
/** Between heroes and monsters: crossed swords in tendrils. */
export const Divider = () => (
  <div class="trenner" aria-hidden="true">
    <svg viewBox="0 0 320 22">
      {[1, -1].map((m) => (
        <g key={m} transform={`translate(160 11) scale(${m} 1)`} fill="none" stroke="url(#gold)" stroke-linecap="round">
          <path
            d="M24 0C40 0 42 -7 51 -7C58 -7 60 0 54 1.500C49 2.500 47 -2 51 -3M46 0C58 0 64 7 74 6C81 5 81 -2 75 -2.500C71 -2.700 70 2 73 2.500M66 0.800H142"
            stroke-width="1.700"
          />
          <path d="M96 0.800L101 -3.500L106 0.800L101 5Z" fill="#b3271e" stroke-width="1.300" />
          <path d="M142 0.800L148 -2.200L157 0.800L148 3.800Z" fill="url(#gold)" stroke="none" />
        </g>
      ))}
      {[1, -1].map((m) => (
        <g key={m} transform={`translate(160 11) scale(${m} 1) rotate(48)`}>
          <path d="M-1.700 -9.500L0 -14L1.700 -9.500V5H-1.700Z" fill="#dfe7ee" stroke="#1a100a" stroke-width="1" />
          <path d="M-5 5H5V7.200H-5Z" fill="url(#gold)" stroke="#1a100a" stroke-width=".7" />
          <path d="M-1.200 7.200H1.200V12H-1.200Z" fill="#8c2519" stroke="#1a100a" stroke-width=".7" />
        </g>
      ))}
    </svg>
  </div>
);
export const Crest = () => (
  <svg class="wappen" viewBox="0 0 40 46" aria-hidden="true">
    <path d="M20 1L38 5V22C38 34 30 41 20 45C10 41 2 34 2 22V5Z" fill="#17100c" />
    <path d="M20 2.500L36.500 6.200V22C36.500 33 29 39.500 20 43.400C11 39.500 3.500 33 3.500 22V6.200Z" fill="url(#gold)" />
    <path d="M20 6.500L33 9.400V22C33 31 27.500 36 20 39.500Z" fill="#6d1a11" />
    <path d="M20 6.500L7 9.400V22C7 31 12.500 36 20 39.500Z" fill="#a53122" />
    <path
      d="M20 11C13.500 11 10.500 15 10.500 19.500C10.500 22.500 12 24.500 14 25.700V30H26V25.700C28 24.500 29.500 22.500 29.500 19.500C29.500 15 26.500 11 20 11Z"
      fill="#f6e9d2"
      stroke="#2a0f08"
      stroke-width="1.200"
    />
    <path
      d="M13.200 19.500C15 17.500 18 18.500 18 21C18 23.500 14 24 13.200 19.500ZM26.800 19.500C25 17.500 22 18.500 22 21C22 23.500 26 24 26.800 19.500ZM20 22.500L21.500 25.500H18.500ZM17 27V30M20 27V30M23 27V30"
      fill="#2a0f08"
      stroke="#2a0f08"
      stroke-width="1"
    />
  </svg>
);
export const BackIcon = () => (
  <svg viewBox="0 0 32 32" aria-hidden="true">
    <path
      d="M12 5L3 13L12 21V16H19C23 16 24.500 18.500 24.500 20.500C24.500 23.500 22 25 19 25H10V29H19C25 29 29 25.500 29 20.500C29 15 25 11 19 11H12Z"
      fill="url(#gold)"
      stroke="#160d08"
      stroke-width="1.500"
      stroke-linejoin="round"
    />
    <path d="M11 8L5.500 13M13 12.500H19" stroke="#fff3cf" stroke-width="1.300" fill="none" />
  </svg>
);
export const DiceIcon = () => (
  <svg viewBox="0 0 32 32" aria-hidden="true">
    <g stroke="#1a100a" stroke-width="1.400" stroke-linejoin="round">
      <path d="M16 2L29 8.500L16 15.500L3 8.500Z" fill="#fff8e8" />
      <path d="M3 8.500L16 15.500V30.500L3 23Z" fill="#ead9b6" />
      <path d="M29 8.500L16 15.500V30.500L29 23Z" fill="#bfa473" />
    </g>
    <path
      d="M9.500 15.200C6.800 14 5.300 15.500 5.300 17.700C5.300 19.300 6.200 20.500 7.200 21.300V23.500L11.800 26V23.800C12.800 23.700 13.700 22.800 13.700 21C13.700 18.700 12 16.300 9.500 15.200Z"
      fill="#2a1a10"
    />
    <circle cx="7.600" cy="18.300" r="1.100" fill="#ead9b6" />
    <circle cx="11.400" cy="20.400" r="1.100" fill="#ead9b6" />
    <path d="M22.500 17L26.500 15V20C26.500 22.500 25 24.500 22.500 26C20 27.200 18.500 26.200 18.500 24V19Z" fill="#2a1a10" />
    <path d="M12 8.500L16 6.500L20 8.500L16 10.700Z" fill="#a53122" />
  </svg>
);
export const CameraIcon = () => (
  <svg viewBox="0 0 32 32" aria-hidden="true">
    <g stroke="#1a100a" stroke-width="1.400" stroke-linejoin="round">
      <path d="M10 9L12 5H20L22 9Z" fill="url(#gold)" />
      <path d="M2.500 9H29.500V27H2.500Z" fill="#7a4522" />
      <path d="M2.500 9H29.500V12.500H2.500ZM2.500 24H29.500V27H2.500Z" fill="url(#gold)" />
      <circle cx="16" cy="18" r="7.500" fill="url(#gold)" />
      <circle cx="16" cy="18" r="5" fill="#1d3350" />
    </g>
    <path d="M13 17A3.300 3.300 0 0 1 16 14.800" stroke="#cfe3f3" stroke-width="1.600" fill="none" stroke-linecap="round" />
    <circle cx="25.500" cy="15" r="1.300" fill="#ffdc94" />
  </svg>
);
export const SwordIcon = () => (
  <svg class="schwert" viewBox="0 0 32 32" aria-hidden="true">
    <g stroke="#1a100a" stroke-width="1.300" stroke-linejoin="round">
      <path d="M29 3L27.500 9L14.500 21.500L10.500 17.500L23 4.500Z" fill="#dfe7ee" />
      <path d="M29 3L12.500 19.500L14.500 21.500L27.500 9Z" fill="#8d9cab" />
      <path d="M7.500 15.500L16.500 24.500L14.500 26.500L5.500 17.500Z" fill="url(#gold)" />
      <path d="M9.500 20.500L11.500 22.500L6.500 27.500L4.500 25.500Z" fill="#8c2519" />
      <circle cx="4.700" cy="27.300" r="2.500" fill="url(#gold)" />
    </g>
  </svg>
);
export const MapIcon = () => (
  <svg class="kartchen" viewBox="0 0 32 28" aria-hidden="true">
    <path d="M2 5L11 2L21 5L30 2V23L21 26L11 23L2 26Z" fill="#ecd6a6" stroke="#1a100a" stroke-width="1.500" stroke-linejoin="round" />
    <path d="M11 2V23M21 5V26" stroke="#a37b41" stroke-width="1.300" />
    <path d="M5 19C8 14 11 18 14 13S20 14 23 9" fill="none" stroke="#8c2519" stroke-width="2" stroke-dasharray="3 2" />
    <path d="M22 6L27 11M27 6L22 11" stroke="#8c2519" stroke-width="2" />
  </svg>
);
export const BookIcon = () => (
  <svg class="buch" viewBox="0 0 30 30" aria-hidden="true">
    <g stroke="#1a100a" stroke-width="1.400" stroke-linejoin="round">
      <path d="M5 4C5 2.500 6 2 7.500 2H25V24H7.500C6 24 5 25 5 26Z" fill="#8c2519" />
      <path d="M5 26C5 24.500 6 24 7.500 24H25V28H7.500C6 28 5 27.500 5 26Z" fill="#ecd6a6" />
    </g>
    <path d="M8.500 4.500H22.500V21.500H8.500Z" fill="none" stroke="#e2a548" stroke-width="1.200" />
    <path d="M15.500 7.500L19.500 13L15.500 18.500L11.500 13Z" fill="url(#gold)" />
  </svg>
);
