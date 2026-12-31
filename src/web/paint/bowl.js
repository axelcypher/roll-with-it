/** Blood Bowl, all of it drawn for this app: heads, ball, dice, markers and the pitch. */
export const nem = (a, b) =>
  `<path d="M22 88Q12 40 28 22Q50 4 72 22Q88 40 78 88L66 84L66 46L34 46L34 84Z" fill="${a}"/><path d="M20 62h14v8H20zM66 62h14v8H66zM19 76h15v8H19zM66 76h15v8H66zM27 30Q50 16 73 30L74 38Q50 26 26 38Z" fill="${b}"/>`;
export const skull = `<path d="M30 44Q30 24 50 24Q70 24 70 44Q72 60 63 66L62 80Q50 87 38 80L37 66Q28 60 30 44Z" fill="#f0e4c4"/><path d="M50 24Q70 24 70 44Q72 60 63 66L62 80Q56 84 52 84Q64 60 50 24Z" fill="#cdbb90"/><path d="M34 48q8-6 13 2q-1 11-9 10q-6-3-4-12zM66 48q-8-6-13 2q1 11 9 10q6-3 4-12zM50 58l5 9h-10zM40 74h3v8h-3zM48 75h3v9h-3zM56 74h3v8h-3z" fill="#23190f"/>`;
const human = (skin = '#e9b48c') =>
  `<path d="M30 40h40v24Q68 86 50 88Q32 86 30 64Z" fill="${skin}"/><path d="M52 40h18v24Q68 86 50 88Q62 70 52 40Z" fill="#c98d66"/><path d="M36 54h9v5h-9zM55 54h9v5h-9z" fill="#2a1a12"/><path d="M34 48l12 2v3l-12-1zM66 48l-12 2v3l12-1z" fill="#5a3320"/><path d="M48 58h5l3 10h-9z" fill="#c07f59"/><path d="M41 75q9 5 18 0l-2 5q-7 3-14 0z" fill="#7e2f28"/>`;
/** Heads, 100 by 100. */
export const HEADS = {
  squire:
    human() +
    `<path d="M12 42Q50 26 88 42L84 49Q50 37 16 49Z" fill="#8f979d"/><path d="M27 39Q27 12 50 11Q73 12 73 39Q50 30 27 39Z" fill="#c9d0d3"/><path d="M52 11Q73 12 73 39Q64 35 56 34Q62 22 52 11Z" fill="#8f979d"/><path d="M28 48h5v20q-6-7-5-20zM72 48h-5v20q6-7 5-20z" fill="#6a3b1f"/>`,
  werfer:
    `<path d="M60 18Q78-4 92 12Q84 14 86 24Q76 22 70 32Z" fill="#fff2dc"/>` +
    human('#dfa67d') +
    `<path d="M24 62Q20 16 50 14Q80 16 76 62L70 74L70 45Q50 36 30 45L30 74Z" fill="#d4d9da"/><path d="M54 14Q80 16 76 62L70 74L70 45Q64 42 58 41Q66 26 54 14Z" fill="#8c959b"/><path d="M29 40Q50 30 71 40L71 46Q50 37 29 46Z" fill="#c32b2b"/>`,
  faenger:
    human('#eebf98') +
    `<path d="M22 40Q4 34 2 10Q14 24 28 22ZM78 40Q96 34 98 10Q86 24 72 22Z" fill="#f4ead2"/><path d="M8 22q8 8 18 8M92 22q-8 8-18 8" stroke="#b9ab86" stroke-width="3" fill="none"/><path d="M26 46Q22 14 50 12Q78 14 74 46Q50 34 26 46Z" fill="#b9322d"/><path d="M44 12h12v26H44z" fill="#f4ead2"/><path d="M56 13Q78 16 74 46Q66 41 56 39Z" fill="#7d1b1c"/>`,
  gral: `<path d="M26 34Q8 26 6 6Q18 20 32 22ZM74 34Q92 26 94 6Q82 20 68 22Z" fill="#e8c45a"/><path d="M24 30Q50 8 76 30L73 78Q50 96 27 78Z" fill="#dfe4e4"/><path d="M52 18Q68 20 76 30L73 78Q62 87 52 88Z" fill="#969fa5"/><path d="M46 20h8v68h-8zM26 46h48v7H26z" fill="#e8c45a"/><path d="M29 47h16v5H29zM55 47h16v5H55z" fill="#15100c"/><path d="M36 62h4v4h-4zM36 71h4v4h-4zM60 62h4v4h-4zM60 71h4v4h-4z" fill="#3b3f42"/>`,
  skelett: nem('#2a8f95', '#e6b63e') + skull,
  twerfer:
    `<path d="M30 34L36 2Q50-4 64 2L70 34Z" fill="#e6b63e"/><path d="M50-1Q58-1 64 2L70 34H54Z" fill="#b98420"/><path d="M34 16h32l1 7H33z" fill="#1f7f86"/>` +
    nem('#1f7f86', '#e6b63e') +
    skull,
  tblitzer:
    `<path d="M14 40Q12 10 50 6Q88 10 86 40L74 32Q50 14 26 32Z" fill="#d9432f"/><path d="M22 31l5-16 6 11zM40 21l4-17 7 15zM60 20l8-14 3 17zM77 31l5-14-10 6z" fill="#ffcf52"/>` +
    nem('#d3a02f', '#1f7f86') +
    skull,
  waechter: `<path d="M10 92Q6 34 26 16Q50-2 74 16Q94 34 90 92L70 90V42H30V90Z" fill="#e6b63e"/><path d="M9 62h21v9H9zM70 62h21v9H70zM9 78h21v9H9zM70 78h21v9H70zM16 34Q50 4 84 34L80 26Q50-4 20 26Z" fill="#1f7f86"/><path d="M28 38Q50 26 72 38L71 74Q50 96 29 74Z" fill="#d8c79c"/><path d="M28 44l44 8v6L28 50zM29 62l43 4v5L29 68zM32 78l36-2-6 7-24 2zM50 30l22 10v5L42 33z" fill="#a8946a"/><path d="M33 53h13v7H33zM54 55h13v7H54z" fill="#160f08"/><path d="M37 55h5v4h-5zM58 57h5v4h-5z" fill="#6ff2e2"/>`,
};
export const BALL = `<ellipse cx="50" cy="54" rx="34" ry="24" fill="#8c4a22" stroke="#2b1206" stroke-width="6"/><path d="M22 44Q50 26 78 44Q50 38 22 44Z" fill="#c47a42"/><path d="M34 54h32M42 47v14M50 47v14M58 47v14" stroke="#fff3da" stroke-width="5" stroke-linecap="round"/><path d="M16 54L2 54L18 46ZM84 54L98 54L82 46ZM46 31L50 16L55 31ZM46 77L50 92L55 77Z" fill="#e6e6dc" stroke="#2b1206" stroke-width="3"/>`;
const INK = 'fill="none" stroke="#14100c" stroke-width="5" stroke-linecap="round"';
/** What is on the band of a marker, around 0,0. */
export const MARK_SIGN = {
  prone: `<path d="M-24 4H20M26 0h.1" ${INK}/>`,
  stunned: `<path d="M-22-4l8 8m0-8l-8 8M14-4l8 8m0-8l-8 8" ${INK}/>`,
  distracted: `<path d="M-5-5q5-5 8 0q0 4-4 5M-1 7h.1" ${INK}/>`,
  rooted: `<path d="M0-8V2M0 0l-10 7M0 0l10 7" ${INK}/>`,
  chomped: `<path d="M-20-5l7 9 7-9 7 9 7-9 7 9 7-9" ${INK}/>`,
  gouge: `<circle r="7" fill="#14100c"/><path d="M-18 0h2M16 0h2" ${INK}/>`,
  snack: `<path d="M-10-4h20q0 10-10 10T-10-4M-4-9v1M5-9v1" ${INK}/>`,
};
// the faces of a block die
const ST = 'M50 6l9 20 19-11-6 21 23 1-17 15 17 15-23 1 6 21-19-11-9 20-9-20-19 11 6-21-23-1 17-15L5 37l23-1-6-21 19 11z';
const SK = (x, y, s, c) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-22-6Q-22-28 0-28T22-6Q22 6 14 9V20H-14V9Q-22 6-22-6Z" fill="${c}"/><path d="M-13-8h9v10h-9zM4-8h9v10H4zM-2 5h4v6h-4zM-6 13h3v7h-3zM3 13h3v7H3z" fill="#f2e8cd"/></g>`;
const PF = (c) => `<path d="M50 16L78 46H62V82H38V46H22Z" fill="${c}"/>`;
const SIGN = {
  down: [SK(50, 54, 1.35, '#a31818')],
  both: [SK(33, 42, 0.85, '#a31818') + SK(67, 68, 0.85, '#1b1b1b')],
  push: [PF('#1b1b1b')],
  stumble: [`<path d="${ST}" fill="#e8a21c"/><path d="M44 24h12l-3 32h-6zM45 62h10v10H45z" fill="#1b1b1b"/>`],
  pow: [
    `<path d="${ST}" fill="#c61f1f"/><text x="50" y="61" text-anchor="middle" font-family="Alfa Slab One" font-size="25" fill="#fff6dc">POW</text>`,
  ],
};
const CUBE =
  '<rect x="3" y="3" width="94" height="94" rx="17" fill="#f2e8cd"/><path d="M3 80Q50 92 97 80V80a17 17 0 0 1-17 17H20A17 17 0 0 1 3 80Z" fill="#c9b98f"/>';
export const blockDie = (f, label) =>
  `<svg viewBox="0 0 100 100" role="img" aria-label="${label}">${CUBE}<g transform="translate(9 8) scale(.82)">${SIGN[f][0]}</g></svg>`;
const PIPS = {
  1: [[50, 48]],
  2: [
    [28, 26],
    [72, 70],
  ],
  3: [
    [26, 24],
    [50, 48],
    [74, 72],
  ],
  4: [
    [28, 26],
    [72, 26],
    [28, 70],
    [72, 70],
  ],
  5: [
    [28, 26],
    [72, 26],
    [28, 70],
    [72, 70],
    [50, 48],
  ],
  6: [
    [28, 22],
    [72, 22],
    [28, 48],
    [72, 48],
    [28, 74],
    [72, 74],
  ],
};
export const die = (n) =>
  `<svg viewBox="0 0 100 100" role="img" aria-label="${n}">${CUBE}${PIPS[n].map((a) => `<circle cx="${a[0]}" cy="${a[1]}" r="9.5" fill="#1b1b1b"/>`).join('')}</svg>`;
/**
 * The pitch on a canvas of W by H, `q` pixels for a square, its upper left corner at `edge`.
 * `tall` turns it so that the left end zone is at the bottom; `crowd` fills what is around it.
 */
export function paintPitch(c, W, H, q, edge, G, stone = false, tall = false, crowd = true) {
  const L = G.w,
    B = G.h,
    d = Math.min(2, devicePixelRatio || 1);
  c.width = W * d;
  c.height = H * d;
  const g = c.getContext('2d');
  g.scale(d, d);
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  if (crowd) {
    g.fillStyle = '#10160f';
    g.fillRect(0, 0, W, H);
    const st = Math.max(9, q * 0.36),
      FA = ['#7d2623', '#1b6c6b', '#6f5a3a', '#4d4a44', '#8a6b2c', '#3b4a34'];
    for (let y = st * 0.4, z = 0; y < H + st; y += st * 0.92, z++)
      for (let x = (z % 2) * st * 0.5; x < W + st; x += st) {
        const jx = x + (r() - 0.5) * 2,
          jy = y + (r() - 0.5) * 3;
        g.fillStyle = FA[(r() * 6) | 0];
        g.beginPath();
        g.ellipse(jx, jy + st * 0.5, st * 0.46, st * 0.36, 0, 0, 7);
        g.fill();
        g.fillStyle = ['#c99b72', '#6c9450', '#d9cfae', '#a8744f'][(r() * 4) | 0];
        g.beginPath();
        g.arc(jx, jy, st * 0.27, 0, 7);
        g.fill();
        if (r() < 0.12) {
          g.fillStyle = r() < 0.5 ? '#d23a35' : '#26a7a4';
          g.fillRect(jx + st * 0.2, jy - st * 0.8, st * 0.62, st * 0.42);
          g.fillRect(jx + st * 0.16, jy - st * 0.8, 1.4, st);
        }
      }
    g.fillStyle = '#070c0896';
    g.fillRect(0, 0, W, H);
  }
  g.save();
  g.translate(edge[0], edge[1]);
  if (tall) {
    g.translate(0, L * q);
    g.rotate(-Math.PI / 2);
  }
  const w = L * q,
    h = B * q,
    b = q * 0.42;
  g.fillStyle = '#1c0f07';
  g.fillRect(-b - 2, -b - 2, w + 2 * b + 4, h + 2 * b + 4);
  g.fillStyle = stone ? '#6d4a2c' : '#7b522d';
  g.fillRect(-b, -b, w + 2 * b, h + 2 * b);
  g.fillStyle = '#00000040';
  for (let i = 0; i < w; i += q * 1.6) {
    g.fillRect(i, -b, 1.5, b);
    g.fillRect(i + q * 0.7, h, 1.5, b);
  }
  g.save();
  g.beginPath();
  g.rect(0, 0, w, h);
  g.clip();
  for (let x = 0; x < L; x++)
    for (let y = 0; y < B; y++) {
      const k = (x + y) % 2;
      if (stone) {
        const v = (112 + r() * 26) | 0;
        g.fillStyle = `rgb(${v + 10},${v + 4},${v - 10})`;
        g.fillRect(x * q, y * q, q, q);
        g.fillStyle = '#ffffff14';
        g.fillRect(x * q + 1, y * q + 1, q - 2, 2);
        g.fillStyle = '#0003';
        g.fillRect(x * q, y * q + q - 2, q, 2);
        g.fillRect(x * q + q - 2, y * q, 2, q);
      } else {
        g.fillStyle = k ? '#54792c' : '#486c27';
        g.fillRect(x * q, y * q, q, q);
      }
    }
  if (!stone) {
    const m = (x, y, R, a) => {
      const e = g.createRadialGradient(x, y, 0, x, y, R);
      e.addColorStop(0, `rgba(128,92,48,${a})`);
      e.addColorStop(1, 'rgba(128,92,48,0)');
      g.fillStyle = e;
      g.fillRect(x - R, y - R, 2 * R, 2 * R);
    };
    m(w / 2, h / 2, h * 0.62, 0.72);
    for (let i = 0; i < 13; i++) m(r() * w, r() * h, q * (1 + r() * 1.7), 0.3 + r() * 0.25);
    for (let i = 0; i < L * B * 26; i++) {
      const x = r() * w,
        y = r() * h;
      g.strokeStyle = r() < 0.5 ? '#86ab4240' : '#22400f4d';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.5) * 3, y - q * 0.1 - r() * q * 0.1);
      g.stroke();
    }
  } else
    for (let i = 0; i < 26; i++) {
      let x = r() * w,
        y = r() * h;
      g.strokeStyle = '#0005';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(x, y);
      for (let j = 0; j < 5; j++) g.lineTo((x += (r() - 0.5) * q), (y += (r() - 0.5) * q));
      g.stroke();
    }
  const blood = (x, y, R) => {
    g.fillStyle = '#6d14129c';
    for (let i = 0; i < 9; i++) {
      const a = r() * 7,
        e = r() * R;
      g.beginPath();
      g.arc(x + Math.cos(a) * e, y + Math.sin(a) * e, R * (0.1 + r() * 0.32), 0, 7);
      g.fill();
    }
  };
  blood(w * 0.21, h * 0.27, q * 0.5);
  blood(w * 0.63, h * 0.8, q * 0.44);
  blood(w * 0.8, h * 0.36, q * 0.32);
  // end zones in the chequers of the teams
  for (const [x, a, t, z] of [
    [0, '#c23a35', 'BARONS', 1],
    [L - 1, '#1b9a97', 'NIGHTMARES', 1],
  ]) {
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < B * 3; j++) {
        g.fillStyle = (i + j) % 2 ? a + 'd9' : '#14110dcc';
        g.fillRect(x * q + (i * q) / 3, (j * q) / 3, q / 3 + 0.5, q / 3 + 0.5);
      }
    g.save();
    g.translate((x + 0.5) * q, h / 2);
    g.rotate(Math.PI / 2);
    g.font = `${q * 0.72}px "Alfa Slab One"`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const m = g.measureText(t).width + q * 0.6;
    g.fillStyle = a;
    g.fillRect(-m / 2, -q / 2, m, q);
    g.lineJoin = 'round';
    g.lineWidth = q * 0.16;
    g.strokeStyle = '#17110c';
    g.strokeText(t, 0, q * 0.04);
    g.fillStyle = '#fff3d8';
    g.fillText(t, 0, q * 0.04);
    g.restore();
  }
  // a spiked ball in the middle
  g.save();
  g.translate(w / 2, h / 2);
  g.scale(q / 29, q / 29);
  g.globalAlpha = 0.8;
  g.fillStyle = '#e9e2cd';
  for (let i = 0; i < 12; i++) {
    g.rotate(Math.PI / 6);
    g.beginPath();
    g.moveTo(-7, -47);
    g.lineTo(0, -64);
    g.lineTo(7, -47);
    g.fill();
  }
  g.lineWidth = 9;
  g.strokeStyle = '#e9e2cd';
  g.beginPath();
  g.arc(0, 0, 45, 0, 7);
  g.stroke();
  g.rotate(tall ? Math.PI / 2 - 0.5 : -0.5);
  g.fillStyle = '#7c3b1a';
  g.beginPath();
  g.ellipse(0, 0, 37, 22, 0, 0, 7);
  g.fill();
  g.lineWidth = 4;
  g.stroke();
  g.beginPath();
  g.moveTo(-16, 0);
  g.lineTo(16, 0);
  for (const x of [-10, 0, 10]) {
    g.moveTo(x, -7);
    g.lineTo(x, 7);
  }
  g.stroke();
  g.restore();
  // trapdoors
  for (const [x, y] of G.doors) {
    g.fillStyle = '#2b190b';
    g.fillRect(x * q + 2, y * q + 2, q - 4, q - 4);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = i % 2 ? '#6d4521' : '#7d5229';
      g.fillRect(x * q + 4 + (i * (q - 8)) / 4, y * q + 4, (q - 8) / 4 - 1, q - 8);
    }
    g.fillStyle = '#b9b6aa';
    g.fillRect(x * q + 4, y * q + q * 0.27, q - 8, q * 0.09);
    g.fillRect(x * q + 4, y * q + q * 0.64, q - 8, q * 0.09);
  }
  // the grid as small crosses, the lines of chalk
  g.fillStyle = stone ? '#15110b80' : '#f4efdc8c';
  for (let x = 1; x < L; x++)
    for (let y = 1; y < B; y++) {
      const a = q * 0.1;
      g.fillRect(x * q - a, y * q - 0.6, 2 * a, 1.2);
      g.fillRect(x * q - 0.6, y * q - a, 1.2, 2 * a);
    }
  const chalk = (x1, y1, x2, y2) => {
    const n = Math.hypot(x2 - x1, y2 - y1) / 3;
    for (let i = 0; i < n; i++) {
      g.fillStyle = `rgba(250,246,230,${0.5 + r() * 0.45})`;
      const x = x1 + ((x2 - x1) * i) / n,
        y = y1 + ((y2 - y1) * i) / n;
      g.fillRect(x - 1.3 + (r() - 0.5), y - 1.3 + (r() - 0.5), 3.1, 2.9);
    }
  };
  chalk(q, 0, q, h);
  chalk(w - q, 0, w - q, h);
  for (const x of G.lines) chalk(x * q, 0, x * q, h);
  for (const y of [G.wide, B - G.wide]) chalk(q, y * q, w - q, y * q);
  chalk(1, 1, w, 1);
  chalk(1, h - 2, w, h - 2);
  const e = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.62);
  e.addColorStop(0, '#fff6c81c');
  e.addColorStop(1, '#04120a66');
  g.fillStyle = e;
  g.fillRect(0, 0, w, h);
  g.restore();
  // names of the squares in the wooden frame
  g.fillStyle = '#ffeccb';
  g.font = `700 ${q * 0.36}px "Barlow Semi Condensed"`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const label = (t, x, y) => {
    g.save();
    g.translate(x, y);
    if (tall) g.rotate(Math.PI / 2);
    g.fillText(t, 0, 0);
    g.restore();
  };
  for (let x = 0; x < L; x++) for (const y of [-b / 2, h + b / 2]) label(String.fromCharCode(65 + x), (x + 0.5) * q, y);
  for (let y = 0; y < B; y++) for (const x of [-b / 2, w + b / 2]) label(y + 1, x, (y + 0.5) * q);
  g.restore();
}
