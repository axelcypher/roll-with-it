const line = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': 2,
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
  'aria-hidden': true,
} as const;
const path = (d: string, size = 20, width = 2) => (
  <svg {...line} width={size} height={size} stroke-width={width}>
    <path d={d} />
  </svg>
);

export const Logo = () => (
  <svg width="30" height="32" viewBox="0 0 30 32" aria-hidden="true">
    <path d="M15 1L28 8.500V23.500L15 31L2 23.500V8.500Z" fill="url(#lg)" />
    <path
      d="M15 1L22.500 20H7.500ZM2 8.500L7.500 20L2 23.500M28 8.500L22.500 20L28 23.500M7.500 20L15 31L22.500 20"
      fill="none"
      stroke="#fff"
      stroke-opacity=".55"
      stroke-linejoin="round"
    />
    <defs>
      <linearGradient id="lg" x2=".6" y2="1">
        <stop stop-color="#ff9d6b" />
        <stop offset="1" stop-color="#9c2f63" />
      </linearGradient>
    </defs>
  </svg>
);
export const NoteIcon = () => path('M5 3H19V15L13 21H5ZM19 15H13V21M9 8H15M9 12H13');
export const TableIcon = () =>
  path(
    'M9 11A3.500 3.500 0 1 0 9 4A3.500 3.500 0 0 0 9 11ZM2.500 20C2.500 16 5.500 14 9 14S15.500 16 15.500 20M16 4.500A3.300 3.300 0 0 1 16 11M18.500 14.600C20.500 15.500 21.500 17.500 21.500 20',
  );
export const ThemeIcon = () => (
  <svg {...line}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 3A9 9 0 0 1 12 21Z" fill="currentColor" />
  </svg>
);
export const UndoIcon = () => path('M9 14L4 9L9 4M4 9H14A6 6 0 0 1 14 21H10', 16, 2.2);
export const AgainIcon = () => path('M20 11A8 8 0 0 0 5.500 7.500L4 9M4 4V9H9M4 13A8 8 0 0 0 18.500 16.500L20 15M20 20V15H15', 16, 2.2);
export const SendIcon = () => path('M5 12H19M13 6L19 12L13 18', 22, 2.6);
export const MicIcon = () =>
  path('M12 3A3 3 0 0 0 9 6V11A3 3 0 0 0 15 11V6A3 3 0 0 0 12 3ZM5.500 11A6.500 6.500 0 0 0 18.500 11M12 17.500V21', 22);
export const StopIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
    <rect x="6" y="6" width="12" height="12" rx="2.500" fill="currentColor" />
  </svg>
);
export const PhoneIcon = () => (
  <svg {...line} width="16" height="16" stroke-width="2.200">
    <rect x="7" y="2" width="10" height="20" rx="2.500" />
    <path d="M11 18H13" />
  </svg>
);
export const DownIcon = () => (
  <svg
    width="13"
    height="9"
    viewBox="0 0 12 8"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    aria-hidden="true"
  >
    <path d="M2 2L6 6L10 2" />
  </svg>
);
export const SparkIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2L14.200 9.800L22 12L14.200 14.200L12 22L9.800 14.200L2 12L9.800 9.800Z" />
  </svg>
);
export const BellIcon = () => (
  <svg width="24" height="27" viewBox="0 0 36 40" aria-hidden="true">
    <path d="M18 3Q28 5 28 18Q28 26 33 30H3Q8 26 8 18Q8 5 18 3Z" fill="currentColor" />
    <circle cx="18" cy="34" r="4" fill="currentColor" />
  </svg>
);
export const D20Icon = () => (
  <svg
    width="22"
    height="24"
    viewBox="0 0 30 32"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M15 1L28 8.500V23.500L15 31L2 23.500V8.500ZM15 1L22.500 20H7.500ZM7.500 20L15 31L22.500 20" />
  </svg>
);
