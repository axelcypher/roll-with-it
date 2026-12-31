// Ornaments of the Kill Team page: stone as a tile, frames and buttons in nine parts. They become custom properties for the CSS.
import { grain, groove, rng } from './tomb.js';

export function ornament() {
  const set = (k, v) => document.documentElement.style.setProperty(k, v);
  const svg = (w, h, body) =>
    `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}")`;
  // the ground: dark stone with lines cut into it
  {
    const n = 360,
      k = Math.min(2, devicePixelRatio || 1),
      cv = document.createElement('canvas');
    cv.width = cv.height = n * k;
    const c = cv.getContext('2d', { willReadFrequently: true }),
      r = rng(9);
    c.scale(k, k);
    c.fillStyle = '#0a1413';
    c.fillRect(0, 0, n, n);
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        const x = i * 120,
          y = j * 120,
          l = 5 + r() * 2.2;
        const g = c.createLinearGradient(x, y, x + 120, y + 120);
        g.addColorStop(0, `hsl(174 30% ${l + 1.6}%)`);
        g.addColorStop(1, `hsl(176 34% ${l - 1}%)`);
        c.fillStyle = g;
        c.fillRect(x + 1, y + 1, 118, 118);
        c.strokeStyle = '#8fc0b21c';
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(x + 2.5, y + 118);
        c.lineTo(x + 2.5, y + 2.5);
        c.lineTo(x + 118, y + 2.5);
        c.stroke();
      }
    for (const p of [
      [
        [20, 30],
        [70, 30],
        [92, 52],
        [92, 100],
      ],
      [
        [150, 96],
        [186, 96],
        [206, 76],
        [206, 40],
      ],
      [
        [340, 20],
        [290, 20],
        [262, 48],
        [262, 104],
      ],
      [
        [30, 220],
        [30, 170],
        [54, 146],
        [96, 146],
      ],
      [
        [230, 140],
        [230, 190],
        [206, 214],
        [160, 214],
      ],
      [
        [270, 226],
        [320, 226],
        [344, 202],
        [344, 150],
      ],
      [
        [100, 340],
        [60, 340],
        [36, 316],
        [36, 262],
      ],
      [
        [150, 262],
        [150, 300],
        [176, 326],
        [224, 326],
      ],
      [
        [340, 336],
        [300, 336],
        [276, 312],
        [276, 262],
      ],
    ])
      groove(c, p, 1.6, '#010404', '#6fb3a030');
    grain(c, cv.width, cv.height, 0.3, 11);
    set('--stein', `url(${cv.toDataURL()})`);
  }
  const G = `<defs><linearGradient id="b" x2="1" y2="1"><stop stop-color="#d8cb9f"/><stop offset=".5" stop-color="#94865e"/><stop offset="1" stop-color="#4d4429"/></linearGradient><linearGradient id="m" x2="0" y2="1"><stop stop-color="#5d706a"/><stop offset=".3" stop-color="#22302d"/><stop offset="1" stop-color="#0a100f"/></linearGradient><linearGradient id="k" x2="0" y2="1"><stop stop-color="#e09a5e"/><stop offset="1" stop-color="#64300f"/></linearGradient><radialGradient id="a"><stop stop-color="#fbffd2"/><stop offset=".4" stop-color="#b4f52f"/><stop offset="1" stop-color="#2d6a0c"/></radialGradient><linearGradient id="g" x2="0" y2="1"><stop stop-color="#5f9418"/><stop offset=".5" stop-color="#3d680e"/><stop offset="1" stop-color="#1a3605"/></linearGradient><linearGradient id="p" x2="0" y2="1"><stop stop-color="#24403b"/><stop offset=".5" stop-color="#12211f"/><stop offset="1" stop-color="#091211"/></linearGradient></defs>`;
  const flip = (n, one) =>
    [
      [0, 0, 1, 1],
      [n, 0, -1, 1],
      [0, n, 1, -1],
      [n, n, -1, -1],
    ]
      .map(([x, y, a, b]) => `<g transform="translate(${x} ${y}) scale(${a} ${b})">${one}</g>`)
      .join('');
  // frame of the board: black metal, a vein of copper, pylons with an eye in the corners
  set(
    '--rahmen',
    svg(
      160,
      160,
      G +
        `<path d="M0 0H160V160H0zM22 22V138H138V22z" fill="#060a0a" fill-rule="evenodd"/><path d="M3 3H157V157H3z" fill="none" stroke="#55665f" stroke-width="1.500"/><path d="M11 11H149V149H11z" fill="none" stroke="#1d3a36" stroke-width="9"/><path d="M11 11H149V149H11z" fill="none" stroke="url(#k)" stroke-width="2.200"/><path d="M20 20H140V140H20z" fill="none" stroke="#000" stroke-width="3"/><path d="M22 22H138V138H22z" fill="none" stroke="#7c8f86" stroke-width="1"/>` +
        flip(
          160,
          `<path d="M0 0H50l-5 17-9 5-10 1-3 3-1 10-5 9-17 5z" fill="url(#b)" stroke="#120f07" stroke-width="1.500"/><path d="M34 0l-3 9 5 7M0 34l9-3 7 5M24 3l5 6M4 24l5 5" fill="none" stroke="#2f2816" stroke-width="1.200"/><path d="M42 5v9M46 4l-2 11" stroke="#2f2816"/><circle cx="14" cy="14" r="10" fill="#060a0a" stroke="#5a5036"/><circle cx="14" cy="14" r="6.500" fill="url(#a)"/>`,
        ),
    ),
  );
  // the main button: an open portal between two posts of stone
  const post = `<path d="M0 6L6 0H22L18 40 22 80H6L0 74z" fill="url(#b)" stroke="#120f07" stroke-width="1.500"/><path d="M6 22l7 5-2 9M4 56l8-4 5 6M12 0v9" fill="none" stroke="#2f2816" stroke-width="1.300"/><path d="M8 33h7v14H8z" fill="#060a0a"/><path d="M10 36h3v8h-3z" fill="#c8ff5e"/>`;
  const btn = (fill, rim, line) =>
    svg(
      160,
      80,
      G +
        `<path d="M4 1H156V79H4z" fill="#030505"/><path d="M18 5H142V75H18z" fill="${fill}" stroke="${rim}" stroke-width="2"/><path d="M24 10H136V70H24z" fill="none" stroke="${line}" stroke-width="1.200"/>${post}<g transform="translate(160 0) scale(-1 1)">${post}</g>`,
    );
  set('--haupt', btn('url(#g)', '#b4f52f', '#0b1a0299'));
  set('--neben', btn('url(#p)', '#6d8078', '#00000099'));
  // plates for the actions
  const plate = (fill, rim, dot) =>
    svg(
      120,
      80,
      G +
        `<path d="M12 1H108L119 12V68L108 79H12L1 68V12z" fill="${fill}" stroke="#000" stroke-width="2"/><path d="M13 3H107L117 13V67L107 77H13L3 67V13z" fill="none" stroke="${rim}" stroke-width="1.500"/><path d="M15 7.500H105M15 72.500H105" stroke="#000" stroke-opacity=".55" stroke-width="1.500"/><path d="M4 20L14 9M116 20L106 9M4 60l10 11M116 60l-10 11" stroke="${rim}" stroke-opacity=".6"/><g fill="${dot}"><circle cx="11" cy="17" r="1.800"/><circle cx="109" cy="17" r="1.800"/><circle cx="11" cy="63" r="1.800"/><circle cx="109" cy="63" r="1.800"/></g>`,
    );
  set('--platte', plate('url(#p)', '#7b8f86', '#c57a40'));
  set('--platteaus', plate('#0a1110', '#2a3834', '#2a3834'));
  set('--plattean', plate('#1c3a10', '#b4f52f', '#dcff7a'));
  // joint between rows, frieze, the eye
  set(
    '--fuge',
    svg(
      120,
      12,
      G +
        `<path d="M0 5.500H44l5-4M120 5.500H76l-5-4" fill="none" stroke="#010303" stroke-width="2"/><path d="M0 7H44l4 3h24l4-3h44" fill="none" stroke="#4d625a"/><path d="M52 6l4-4h8l4 4-4 4h-8z" fill="url(#k)" stroke="#1c0c03"/><path d="M57 6h6" stroke="#2c1206" stroke-width="1.500"/>`,
    ),
  );
  set(
    '--fries',
    svg(
      48,
      12,
      `<path d="M0 0H48V12H0z" fill="#050909"/><path d="M0 .5H48M0 11.500H48" stroke="#55665f"/><path d="M6 3v6M4 3h4M18 9V6a2.500 2.500 0 015 0v3M32 3l3 5 3-5M43 3v3" fill="none" stroke="#a9753f" stroke-width="1.300"/><circle cx="43" cy="8" r="1.200" fill="#9dff3c"/>`,
    ),
  );
  set(
    '--auge',
    svg(
      28,
      28,
      G +
        `<circle cx="14" cy="14" r="12.500" fill="#060a0a" stroke="#94865e" stroke-width="2"/><circle cx="14" cy="14" r="7" fill="url(#a)"/><path d="M14 1v5M14 22v5M1 14h5M22 14h5" stroke="#94865e" stroke-width="2"/>`,
    ),
  );
}
