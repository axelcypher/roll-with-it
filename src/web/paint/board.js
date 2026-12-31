import { H, ROOMS, W, roomAt } from '../../shared/quest.ts';

// how each room is laid and the colours of its stones, close to the printed board, in the order of ROOMS
const LOOK = [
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
const HALL = ['big', ['#9791a3', '#8a8497', '#a49eae']];
/** Every wall as [x1,y1,x2,y2] in squares, straight pieces joined. */
const WALLS = (() => {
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
  const h = run(W, H - 1, (x, y) => y > 0 && roomAt(x, y - 1) !== roomAt(x, y)).map(([a, y, b]) => [a, y, b, y]);
  const v = run(H, W - 1, (y, x) => x > 0 && roomAt(x - 1, y) !== roomAt(x, y)).map(([a, x, b]) => [x, a, x, b]);
  return [...h, ...v];
})();
const rnd = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 1 | s) + 0x6d2b79f5) | 0), ((s ^ (s >>> 14)) >>> 0) / 4294967296);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const tone = (h, k, m = 0, to = [0, 0, 0]) =>
  `rgb(${hex(h)
    .map((v, i) => Math.max(0, Math.min(255, ((v * (1 - m) + to[i] * m) * k) | 0)))
    .join()})`;
/** the stones of one square, in parts of a square */
function stones(kind, x, y, r) {
  if (kind === 'big') return [[0, 0, 1, 1]];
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

/** The board from above, S pixels a square: stone floors, walls that throw a shadow, light from the top left. */
function paintBoard(cv, S) {
  cv.width = W * S;
  cv.height = H * S;
  const c = cv.getContext('2d'),
    r = rnd(77);
  c.fillStyle = '#17141b';
  c.fillRect(0, 0, cv.width, cv.height);
  const g = S * 0.035;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const n = roomAt(x, y),
        [kind, cols] = n < 0 ? HALL : LOOK[n];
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
      c.fillStyle = tone('#c9bda3', k * 0.62);
      c.fillRect(x1 + 1, y1 + 1, w1 - 1.5, h1 - 1.5);
      c.fillStyle = tone('#d8ccb0', k);
      c.fillRect(x1 + 1, y1 + 1, w1 - 1.5 - S * 0.04, h1 - 1.5 - S * 0.07);
    }
  }
}
export { paintBoard };
