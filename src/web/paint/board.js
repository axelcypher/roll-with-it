import { H, W, roomAt } from '../../shared/quest.ts';
import { SIDES_OF_BOARD } from '../../shared/quest-boards.ts';

// how each room is laid and the colours of its stones, close to the printed board
const FRONT = [
  ['brick', ['#a8452c', '#93381f', '#b5553a']],
  ['check', ['#b03a3c', '#7f7674', '#a8524e']],
  ['slab', ['#2f5f7d', '#274f6b', '#3c6f8a']],
  ['crack', ['#b3202e', '#9c1a28', '#c23641']],
  ['slab', ['#6a6fa6', '#5b5f94', '#7b80b4']],
  ['mix', ['#a9713d', '#8d5730', '#bd8a4e']],
  ['slab', ['#6d63a0', '#5d548e', '#7d74ae']],
  ['crack', ['#b39a55', '#a0874a', '#c4ac68']],
  ['brick', ['#c0692a', '#a95722', '#cf7f3d']],
  ['crack', ['#a9a13c', '#938c33', '#bab350']],
  ['big', ['#5d5c66', '#514f5a', '#6b6a74']],
  ['plank', ['#b98d3c', '#8a5a2c', '#cda352']],
  ['slab', ['#6f8f9c', '#5f7f8d', '#83a1ab']],
  ['slab', ['#7fa395', '#6d9284', '#92b3a5']],
  ['check', ['#9a8580', '#7b6f74', '#a3584c']],
  ['mix', ['#c98f3a', '#b47a30', '#d9a552']],
  ['crack', ['#8e89a0', '#7d7890', '#a09bb0']],
  ['check', ['#c23436', '#c9aaa2', '#ad2a2e']],
  ['big', ['#c07a26', '#a9671f', '#d18d3a']],
  ['big', ['#b22a2e', '#9b2127', '#c23c3c']],
  ['mix', ['#c06a35', '#8f4f6d', '#cd7e47']],
  ['crack', ['#7d8049', '#6c6f3e', '#8f925a']],
];
// the cave: trodden earth, in the middle of a room the lighter colour, at its edge the darker one
const CAVE = [
  ['#c4726b', '#5b3a52'],
  ['#b9614d', '#5a2231'],
  ['#b9a55f', '#4c5a48'],
  ['#a99a68', '#50543c'],
  ['#b28d4e', '#4d5636'],
  ['#b9625f', '#523245'],
  ['#ad6f35', '#4f3320'],
  ['#bf7d41', '#5b3a22'],
  ['#bd6c40', '#54301f'],
  ['#c2ab70', '#4c5534'],
  ['#8fae9a', '#23485a'],
  ['#86a98d', '#22524c'],
  ['#a9ab84', '#40504c'],
  ['#a98f4c', '#474a2c'],
  ['#a77a6c', '#4b3a3b'],
  ['#ad7268', '#4b2f34'],
  ['#b5a354', '#50552d'],
  ['#c0a079', '#5d4634'],
  ['#c08066', '#583532'],
];
const LOOKS = {
  vorn: { hall: ['big', ['#9791a3', '#8a8497', '#a49eae']], room: (n) => FRONT[n], wall: ['#c9bda3', '#d8ccb0'] },
  hoehle: { hall: ['clod', ['#8a4a22', '#7a3f1c', '#99572a']], room: (n) => ['earth', CAVE[n]], wall: ['#a8873f', '#c9a75a'] },
};
/** Every wall as [x1,y1,x2,y2] in squares, straight pieces joined. */
const wallsOf = (board) => {
  const o = [];
  const run = (len, wide, at) => {
    for (let j = 0; j <= wide; j++) {
      let s = -1;
      for (let i = 0; i <= len; i++) {
        const on = i < len && at(i, j);
        if (on && s < 0) s = i;
        if (!on && s >= 0) {
          o.push([s, j, i]);
          s = -1;
        }
      }
    }
    return o.splice(0);
  };
  const h = run(W, H - 1, (x, y) => y > 0 && roomAt(board, x, y - 1) !== roomAt(board, x, y)).map(([a, y, b]) => [a, y, b, y]);
  const v = run(H, W - 1, (y, x) => x > 0 && roomAt(board, x - 1, y) !== roomAt(board, x, y)).map(([a, x, b]) => [x, a, x, b]);
  return [...h, ...v];
};
const rnd = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 1 | s) + 0x6d2b79f5) | 0), ((s ^ (s >>> 14)) >>> 0) / 4294967296);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const tone = (h, k, m = 0, to = [0, 0, 0]) =>
  `rgb(${hex(h)
    .map((v, i) => Math.max(0, Math.min(255, ((v * (1 - m) + to[i] * m) * k) | 0)))
    .join()})`;
/** the stones of one square, in parts of a square */
function stones(kind, x, y, r) {
  if (kind === 'big' || kind === 'earth') return [[0, 0, 1, 1]];
  if (kind === 'brick') {
    const o = [];
    for (let j = 0; j < 3; j++) {
      const s = (j + y * 3) % 2 ? 0.5 : 0;
      if (s) o.push([0, j / 3, 0.5, 1 / 3], [0.5, j / 3, 0.5, 1 / 3]);
      else o.push([0, j / 3, r() < 0.4 ? 0.62 : 1, 1 / 3]);
      const l = o.at(-1);
      if (!s && l[2] < 1) o.push([0.62, j / 3, 0.38, 1 / 3]);
    }
    return o;
  }
  if (kind === 'check')
    return r() < 0.55
      ? [
          [0, 0, 0.5, 0.5],
          [0.5, 0, 0.5, 0.5],
          [0, 0.5, 0.5, 0.5],
          [0.5, 0.5, 0.5, 0.5],
        ]
      : [
          [0, 0, 1, 0.5],
          [0, 0.5, 0.5, 0.5],
          [0.5, 0.5, 0.5, 0.5],
        ];
  if (kind === 'plank')
    return y % 2
      ? [[0, 0, 1, 1]]
      : [
          [0, 0, 1, 0.5],
          [0, 0.5, 0.55, 0.5],
          [0.55, 0.5, 0.45, 0.5],
        ];
  const p = r();
  if (p < 0.3) return [[0, 0, 1, 1]];
  if (p < 0.5)
    return [
      [0, 0, 0.55, 1],
      [0.55, 0, 0.45, 0.5],
      [0.55, 0.5, 0.45, 0.5],
    ];
  if (p < 0.75)
    return [
      [0, 0, 1, 0.52],
      [0, 0.52, 0.45, 0.48],
      [0.45, 0.52, 0.55, 0.48],
    ];
  return [
    [0, 0, 0.6, 0.55],
    [0.6, 0, 0.4, 0.55],
    [0, 0.55, 0.4, 0.45],
    [0.4, 0.55, 0.6, 0.45],
  ];
}
function blob(c, x, y, w, h, j, r) {
  // a rectangle with worn corners
  const k = () => j * (0.4 + r() * 0.9),
    q = Math.min(w, h) * 0.16;
  c.beginPath();
  c.moveTo(x + q + k(), y + k() * 0.5);
  c.lineTo(x + w - q - k(), y + k() * 0.5);
  c.quadraticCurveTo(x + w, y, x + w - k() * 0.5, y + q + k());
  c.lineTo(x + w - k() * 0.5, y + h - q - k());
  c.quadraticCurveTo(x + w, y + h, x + w - q - k(), y + h - k() * 0.5);
  c.lineTo(x + q + k(), y + h - k() * 0.5);
  c.quadraticCurveTo(x, y + h, x + k() * 0.5, y + h - q - k());
  c.lineTo(x + k() * 0.5, y + q + k());
  c.quadraticCurveTo(x, y, x + q + k(), y + k() * 0.5);
  c.closePath();
}
function crack(c, x, y, S, r, n = 4) {
  let a = r() * 6.3;
  c.beginPath();
  c.moveTo(x, y);
  for (let i = 0; i < n; i++) {
    a += (r() - 0.5) * 1.5;
    x += Math.cos(a) * S * 0.24;
    y += Math.sin(a) * S * 0.24;
    c.lineTo(x, y);
  }
  c.stroke();
}

const mix = (a, b, m) => {
  const [p, q] = [hex(a), hex(b)];
  return (
    '#' +
    p
      .map((v, i) =>
        Math.round(v * (1 - m) + q[i] * m)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
};
/** A room of the cave: earth that is lit in the middle, and boulders along its walls that leave the squares readable. */
function cave(c, [a, b, x2, y2], [light, dark], S, r) {
  const [w, h] = [x2 - a + 1, y2 - b + 1];
  const [X, Y] = [a * S, b * S];
  c.save();
  c.beginPath();
  c.rect(X, Y, w * S, h * S);
  c.clip();
  c.fillStyle = dark;
  c.fillRect(X, Y, w * S, h * S);
  c.save();
  c.translate(X + (w * S) / 2, Y + (h * S) / 2);
  c.scale(w / 2, h / 2);
  const glow = c.createRadialGradient(-S * 0.1, -S * 0.12, 0, 0, 0, S * 1.12);
  glow.addColorStop(0, light);
  glow.addColorStop(0.5, mix(light, dark, 0.22));
  glow.addColorStop(1, dark);
  c.fillStyle = glow;
  c.fillRect(-S, -S, 2 * S, 2 * S);
  c.restore();
  // patches and cracks of trodden earth
  for (let i = 0; i < w * h * 5; i++) {
    c.globalAlpha = 0.1 + r() * 0.1;
    c.fillStyle = r() < 0.55 ? dark : light;
    c.beginPath();
    c.ellipse(X + r() * w * S, Y + r() * h * S, S * (0.12 + r() * 0.42), S * (0.06 + r() * 0.2), r() * 3, 0, 7);
    c.fill();
  }
  c.globalAlpha = 0.5;
  c.strokeStyle = mix(dark, '#000000', 0.5);
  c.lineWidth = S * 0.025;
  for (let i = 0; i < (w * h) / 4; i++) crack(c, X + r() * w * S, Y + r() * h * S, S, r, 5);
  c.globalAlpha = 1;
  // the walls darken the floor beside them
  c.shadowColor = '#000';
  c.shadowBlur = S * 0.6;
  c.strokeStyle = '#000';
  c.lineWidth = S * 0.2;
  c.strokeRect(X, Y, w * S, h * S);
  c.shadowBlur = 0;
  for (const [len, put] of [
    [w, (t, d) => [X + t, Y + d]],
    [w, (t, d) => [X + t, Y + h * S - d]],
    [h, (t, d) => [X + d, Y + t]],
    [h, (t, d) => [X + w * S - d, Y + t]],
  ])
    for (let t = S * 0.1; t < len * S; t += S * (0.2 + r() * 0.2)) {
      const z = S * (0.13 + r() * 0.13);
      boulder(c, ...put(t, S * (0.1 + r() * 0.12)), z, r);
    }
  c.restore();
}
function boulder(c, x, y, z, r) {
  const n = 6 + Math.floor(r() * 3),
    turn = r() * 6;
  const edge = Array.from({ length: n }, (_, i) => {
    const a = turn + (i / n) * Math.PI * 2,
      d = z * (0.78 + r() * 0.35);
    return [Math.cos(a) * d, Math.sin(a) * d * 0.88];
  });
  const shape = (dx, dy, k) => {
    c.beginPath();
    edge.forEach(([p, q], i) => c[i ? 'lineTo' : 'moveTo'](x + dx + p * k, y + dy + q * k));
    c.closePath();
    c.fill();
  };
  const base = ['#77817c', '#6b7578', '#86857a'][Math.floor(r() * 3)];
  c.fillStyle = '#0008';
  shape(z * 0.22, z * 0.3, 1.08);
  c.fillStyle = '#14161a';
  shape(0, 0, 1.1);
  c.fillStyle = tone(base, 0.62);
  shape(0, 0, 0.96);
  c.fillStyle = tone(base, 1.02);
  shape(-z * 0.1, -z * 0.13, 0.7);
  c.fillStyle = tone(base, 1.36);
  shape(-z * 0.2, -z * 0.26, 0.34);
}

/** The board from above, S pixels a square: stone floors, walls that throw a shadow, light from the top left. */
function paintBoard(cv, board, S) {
  const { hall, room, wall } = LOOKS[board];
  const { rooms } = SIDES_OF_BOARD[board];
  const WALLS = wallsOf(board);
  cv.width = W * S;
  cv.height = H * S;
  const c = cv.getContext('2d'),
    r = rnd(77);
  c.fillStyle = '#17141b';
  c.fillRect(0, 0, cv.width, cv.height);
  const g = S * 0.035;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const n = roomAt(board, x, y),
        [kind, cols] = n < 0 ? hall : room(n);
      if (kind === 'earth') continue;
      const drift = 0.93 + 0.12 * Math.sin(x * 0.9 + n) * Math.cos(y * 0.8 + n * 2);
      for (const [a, b, w, h] of stones(kind, x, y, r)) {
        let col =
          kind === 'check'
            ? cols[(Math.round((x + a) * 2) + Math.round((y + b) * 2)) % 2]
            : kind === 'plank'
              ? cols[(y + (b >= 0.5)) % 2]
              : cols[r() < 0.55 ? 0 : r() < 0.5 ? 1 : 2];
        const k = drift * (0.86 + r() * 0.26),
          X = (x + a) * S,
          Y = (y + b) * S,
          ww = w * S,
          hh = h * S;
        blob(c, X + g, Y + g, ww - 2 * g, hh - 2 * g, S * 0.03, r);
        c.fillStyle = tone(col, k * 0.62);
        c.fill();
        c.save();
        c.clip();
        const gr = c.createLinearGradient(X, Y, X + ww * 0.7, Y + hh);
        gr.addColorStop(0, tone(col, k * 1.22));
        gr.addColorStop(0.5, tone(col, k));
        gr.addColorStop(1, tone(col, k * 0.8));
        c.fillStyle = gr;
        blob(c, X + g * 1.2, Y + g * 1.2, ww - g * 4, hh - g * 4, S * 0.04, r);
        c.fill();
        c.globalAlpha = 0.16;
        for (let i = 0; i < 3; i++) {
          c.fillStyle = r() < 0.5 ? '#000' : '#fff';
          c.beginPath();
          c.ellipse(X + r() * ww, Y + r() * hh, S * (0.06 + r() * 0.2), S * (0.04 + r() * 0.1), r() * 3, 0, 7);
          c.fill();
        }
        c.restore();
        if (kind === 'crack' || kind === 'big' ? r() < 0.62 : r() < 0.14) {
          c.lineWidth = S * 0.03;
          c.strokeStyle = '#0009';
          c.lineJoin = 'round';
          const px = X + ww * r(),
            py = Y + hh * r();
          crack(c, px, py, S, r);
        }
      }
    }
  if (board === 'hoehle') rooms.forEach((at, n) => cave(c, at, CAVE[n], S, r));
  // pebbles
  for (let i = 0; i < 70; i++) {
    const x = r() * W,
      y = r() * H,
      z = S * (0.05 + r() * 0.07);
    c.fillStyle = '#0007';
    c.beginPath();
    c.ellipse(x * S + z * 0.5, y * S + z * 0.6, z * 1.2, z * 0.9, 0, 0, 7);
    c.fill();
    c.fillStyle = '#b9b2ae';
    c.beginPath();
    c.ellipse(x * S, y * S, z, z * 0.8, r(), 0, 7);
    c.fill();
  }
  // the squares themselves
  c.strokeStyle = '#0c0a10b0';
  c.lineWidth = Math.max(1, S * 0.045);
  c.beginPath();
  for (let x = 1; x < W; x++) {
    c.moveTo(x * S, 0);
    c.lineTo(x * S, H * S);
  }
  for (let y = 1; y < H; y++) {
    c.moveTo(0, y * S);
    c.lineTo(W * S, y * S);
  }
  c.stroke();
  // walls: shadow towards the lower right, then a lit top
  c.save();
  c.shadowColor = '#000';
  c.shadowBlur = S * 0.4;
  c.shadowOffsetX = S * 0.2;
  c.shadowOffsetY = S * 0.26;
  c.strokeStyle = '#000';
  c.lineWidth = S * 0.26;
  c.lineCap = 'square';
  c.beginPath();
  for (const [a, b, x, y] of WALLS) {
    c.moveTo(a * S, b * S);
    c.lineTo(x * S, y * S);
  }
  c.stroke();
  c.restore();
  const t = S * 0.27;
  for (const [a, b, x, y] of WALLS) {
    const L = b === y,
      X = a * S - t / 2,
      Y = b * S - t / 2,
      ww = (x - a) * S + t,
      hh = (y - b) * S + t;
    c.fillStyle = '#1a1512';
    c.fillRect(X - S * 0.03, Y - S * 0.03, ww + S * 0.06, hh + S * 0.06);
    const n = Math.max(1, Math.round((L ? ww : hh) / (S * 0.8)));
    for (let i = 0; i < n; i++) {
      const k = 0.86 + r() * 0.24;
      const [x1, y1, w1, h1] = L ? [X + (i * ww) / n, Y, ww / n, hh] : [X, Y + (i * hh) / n, ww, hh / n];
      c.fillStyle = tone(wall[0], k * 0.62);
      c.fillRect(x1 + 1, y1 + 1, w1 - 1.5, h1 - 1.5);
      c.fillStyle = tone(wall[1], k);
      c.fillRect(x1 + 1, y1 + 1, w1 - 1.5 - S * 0.04, h1 - 1.5 - S * 0.07);
    }
  }
}
export { paintBoard };
