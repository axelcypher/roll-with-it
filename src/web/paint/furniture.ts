/** Furniture and traps from above, drawn for this app and lying down; what stands upright is turned. */
export const R = (x: number, y: number, w: number, h: number, f: string, r = 0.06) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" stroke="#1a0f08" stroke-width=".06"/>`;
export const P = (d: string, s = '#452712', w = 0.06, f = 'none') =>
  `<path d="${d}" stroke="${s}" stroke-width="${w}" fill="${f}" stroke-linecap="round" stroke-linejoin="round"/>`;
export const C = (x: number, y: number, r: number, f: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" stroke="#1a0f08" stroke-width=".05"/>`;
const WOOD = '#8a5527';
const DRAWN: Record<string, [w: number, h: number, picture: string]> = {
  Tisch: [
    3,
    2,
    R(0.15, 0.2, 2.7, 1.6, '#96602f', 0.12) +
      P('M.3 .73H2.7M.3 1.270H2.7') +
      C(0.8, 1, 0.26, '#e3d6bb') +
      C(2.15, 0.65, 0.17, '#d9a441') +
      R(1.55, 1.15, 0.7, 0.32, '#c98a4b', 0.15),
  ],
  Schrank: [
    3,
    1,
    R(0.08, 0.1, 2.84, 0.8, '#74431e') +
      R(0.22, 0.22, 1.2, 0.56, WOOD) +
      R(1.58, 0.22, 1.2, 0.56, WOOD) +
      C(1.28, 0.5, 0.07, '#f0b745') +
      C(1.72, 0.5, 0.07, '#f0b745'),
  ],
  Bücherregal: [
    3,
    1,
    R(0.08, 0.1, 2.84, 0.8, '#4d2c14') +
      ['#a63a2a', '#3f6e8f', '#d9a441', '#5d7a3a', '#8a4a7a', '#c9b08a', '#a63a2a', '#3f6e8f', '#5d7a3a', '#d9a441']
        .map((f, i) => R(0.2 + i * 0.262, 0.2 + (i % 3) * 0.06, 0.22, 0.6 - (i % 3) * 0.06, f, 0.02))
        .join(''),
  ],
  Kamin: [
    3,
    1,
    R(0.06, 0.06, 2.88, 0.88, '#8b8172') +
      R(0.6, 0.18, 1.8, 0.68, '#140b08') +
      P(
        'M.95 .82C.9 .5 1.2 .55 1.2 .3C1.45 .45 1.4 .6 1.5 .62C1.55 .45 1.7 .4 1.75 .25C2 .5 2.100 .6 2.050 .82Z',
        '#b3400f',
        0.03,
        '#ee7a26',
      ) +
      P('M1.3 .82C1.3 .65 1.45 .65 1.5 .5C1.65 .62 1.7 .7 1.7 .82Z', '#ffd25a', 0.02, '#ffd25a'),
  ],
  Thron: [
    1,
    1,
    R(0.14, 0.06, 0.72, 0.88, '#6b3d1a', 0.1) +
      R(0.26, 0.36, 0.48, 0.48, '#a3262a', 0.05) +
      C(0.24, 0.16, 0.09, '#f0b745') +
      C(0.76, 0.16, 0.09, '#f0b745') +
      C(0.5, 0.18, 0.08, '#d8322b'),
  ],
  Grab: [
    3,
    2,
    R(0.1, 0.15, 2.8, 1.7, '#8f8a86', 0.08) + R(0.35, 0.4, 2.3, 1.2, '#b9b3ab', 0.06) + P('M.9 1H2.2M1.25 .68V1.320', '#5b5650', 0.14),
  ],
  Waffenregal: [
    3,
    1,
    R(0.08, 0.1, 2.84, 0.8, '#5d3417') +
      P('M.35 .32H1.900M1.550 .18V.46', '#d5dae2', 0.12) +
      P('M.5 .7H2.300', '#b98a4e', 0.09) +
      P('M2.150 .5C2.5 .48 2.6 .7 2.5 .86C2.350 .78 2.200 .8 2.150 .86Z', '#1a0f08', 0.04, '#d5dae2'),
  ],
  Folterbank: [
    3,
    2,
    R(0.12, 0.4, 2.76, 1.2, '#74431e', 0.06) +
      P('M.5 1H2.5M.5 .7H2.5M.5 1.300H2.5') +
      R(0.2, 0.2, 0.34, 1.6, '#a5703a', 0.1) +
      R(2.46, 0.2, 0.34, 1.6, '#a5703a', 0.1) +
      C(0.95, 0.72, 0.12, '#9aa1ab') +
      C(0.95, 1.28, 0.12, '#9aa1ab') +
      C(2.05, 0.72, 0.12, '#9aa1ab') +
      C(2.05, 1.28, 0.12, '#9aa1ab'),
  ],
  Alchemistentisch: [
    3,
    2,
    R(0.12, 0.2, 2.76, 1.6, '#6b4423', 0.08) +
      C(0.75, 0.75, 0.32, '#58b06a') +
      C(1.6, 0.62, 0.2, '#c84fb0') +
      C(1.45, 1.35, 0.26, '#4b8fd0') +
      P('M2.150 .55H2.550V1.400H2.150Z', '#1a0f08', 0.05, '#efe1c0') +
      P('M2.240 .8H2.450M2.240 1H2.450', '#7a4128', 0.05),
  ],
  Zaubertisch: [
    3,
    2,
    R(0.12, 0.2, 2.76, 1.6, '#3d2a5c', 0.08) +
      P('M1.5 .4L1.850 1.500L.95 .82H2.050L1.150 1.500Z', '#f0b745', 0.07) +
      C(0.5, 0.55, 0.14, '#f6e9d2') +
      C(2.5, 0.55, 0.14, '#f6e9d2') +
      C(2.45, 1.4, 0.16, '#d8322b'),
  ],
};
export const furniture = (name: string, w: number, h: number): string => {
  const m = Object.hasOwn(DRAWN, name) ? DRAWN[name] : undefined;
  if (!m) return R(0.1, 0.1, w - 0.2, h - 0.2, WOOD) + P(`M.2 ${h / 2}H${w - 0.2}`);
  const flat = m[0] === m[1] || w >= h;
  return flat
    ? `<g transform="scale(${w / m[0]} ${h / m[1]})">${m[2]}</g>`
    : `<g transform="translate(${w} 0) rotate(90) scale(${h / m[0]} ${w / m[1]})">${m[2]}</g>`;
};
/** Traps by their name. */
export const TRAPS: Record<string, string> = {
  Fallgrube:
    R(0.08, 0.08, 0.84, 0.84, '#5a4a3a') +
    R(0.2, 0.2, 0.6, 0.6, '#050304', 0.04) +
    P('M.2 .2L.32 .32M.8 .2L.68 .32M.2 .8L.32 .68M.8 .8L.68 .68', '#8a7760', 0.04),
  Steinschlag:
    R(0.08, 0.08, 0.84, 0.84, '#2a2220') +
    C(0.36, 0.36, 0.2, '#a79f93') +
    C(0.66, 0.5, 0.17, '#8b8172') +
    C(0.42, 0.7, 0.15, '#c0b8aa') +
    C(0.74, 0.76, 0.1, '#a79f93'),
  Speerfalle:
    R(0.08, 0.08, 0.84, 0.84, '#2a2220') +
    P('M.2 .86L.62 .3M.4 .88L.82 .32', '#b98a4e', 0.07) +
    P('M.54 .3L.7 .16L.7 .38ZM.74 .32L.9 .18L.9 .4Z', '#1a0f08', 0.03, '#d5dae2'),
};
