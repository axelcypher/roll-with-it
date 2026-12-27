const RND = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const mix = (a, b, t) => {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)),
    x = p(a),
    y = p(b);
  return (
    '#' +
    x
      .map((v, i) =>
        Math.round(v + (y[i] - v) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
};
const PAL = [
  {
    d: {
      sky: ['#0b1030', '#27265c', '#6a4167'],
      far: '#2c2b5a',
      near: '#0c0d24',
      snow: '#7f86b8',
      glow: '#ffb45e',
      star: 1,
    },
    l: {
      sky: ['#a9c4ea', '#dbe2f3', '#ffe6d2'],
      far: '#b4c2de',
      near: '#5f6f98',
      snow: '#ffffff',
      glow: '#ffa84a',
      star: 0,
    },
  },
  {
    d: {
      sky: ['#0a1230', '#232a5c', '#5b3a62'],
      far: '#28315f',
      near: '#080b1c',
      snow: '#6d78ad',
      glow: '#ff8a3c',
      star: 1,
    },
    l: {
      sky: ['#a7c6e8', '#d9e4f2', '#ffe2cc'],
      far: '#b2c4dc',
      near: '#4e6388',
      snow: '#ffffff',
      glow: '#ff9440',
      star: 0,
    },
  },
  {
    d: {
      sky: ['#0d1430', '#1d2a55', '#31406e'],
      far: '#27335f',
      near: '#090d20',
      snow: '#8b96c8',
      glow: '#8f9dff',
      star: 0,
    },
    l: {
      sky: ['#b7c8e6', '#dce4f3', '#f4eefc'],
      far: '#b9c4e0',
      near: '#6a779f',
      snow: '#ffffff',
      glow: '#8a7cf0',
      star: 0,
    },
  },
  {
    d: {
      sky: ['#071a22', '#123440', '#2b4d50'],
      far: '#1d4048',
      near: '#050f14',
      snow: '#86aeb2',
      glow: '#f3c06a',
      star: 0,
    },
    l: {
      sky: ['#b5d2d4', '#dbe8e6', '#fbf0da'],
      far: '#b0c9ca',
      near: '#58787c',
      snow: '#ffffff',
      glow: '#eab04e',
      star: 0,
    },
  },
  {
    d: {
      sky: ['#060f26', '#143057', '#3a6d92'],
      far: '#1c4268',
      near: '#050a18',
      snow: '#a5cfe6',
      glow: '#9fe6ff',
      star: 1,
    },
    l: {
      sky: ['#93bfe4', '#cfe3f3', '#f3fafd'],
      far: '#a9c8e0',
      near: '#54779a',
      snow: '#ffffff',
      glow: '#58b9e8',
      star: 0,
    },
  },
];
function BILD(c, W, H, sc, light) {
  const x = c.getContext('2d'),
    P = PAL[sc][light ? 'l' : 'd'],
    R = RND(77 + sc * 31),
    wide = W > H * 0.95,
    fx = W * (wide ? 0.72 : 0.5),
    U = Math.min(H, W * (wide ? 0.8 : 1.7)),
    gy = H * (wide ? 0.8 : 0.56),
    K = light ? 0.55 : 1;
  const G = (y0, y1, st) => {
    const g = x.createLinearGradient(0, y0, 0, y1);
    st.forEach(([o, c]) => g.addColorStop(o, c));
    return g;
  };
  const glow = (a, b, r, col, al) => {
    const g = x.createRadialGradient(a, b, 0, a, b, r);
    g.addColorStop(
      0,
      col +
        Math.round(al * 255)
          .toString(16)
          .padStart(2, '0'),
    );
    g.addColorStop(
      0.35,
      col +
        Math.round(al * 90)
          .toString(16)
          .padStart(2, '0'),
    );
    g.addColorStop(1, col + '00');
    x.save();
    x.globalCompositeOperation = light ? 'source-over' : 'screen';
    x.fillStyle = g;
    x.fillRect(a - r, b - r, 2 * r, 2 * r);
    x.restore();
  };
  const poly = (pts, f) => {
    x.beginPath();
    pts.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])));
    x.closePath();
    x.fillStyle = f;
    x.fill();
  };
  const fog = (y, h, col, a) => {
    const hx = (v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0');
    x.fillStyle = G(y - h, y + h, [
      [0, col + '00'],
      [0.5, col + hx(a)],
      [1, col + '00'],
    ]);
    x.fillRect(0, y - h, W, 2 * h);
  };
  const ridge = (y, amp, col, col2, seed, rough = 1) => {
    const r = RND(seed),
      N = 7,
      ph = Array.from({ length: N }, () => r() * 7);
    const f = (X) => {
      let s = 0;
      for (let k = 0; k < N; k++) s += (Math.sin((X / U) * (1.6 * 1.9 ** k) + ph[k]) / 1.75 ** k) * (k > 2 ? rough : 1);
      return y - amp * s * 0.5;
    };
    const p = [[0, H]];
    for (let X = 0; X <= W + 4; X += 4) p.push([X, f(X)]);
    p.push([W + 4, H]);
    poly(
      p,
      G(y - amp, H, [
        [0, col],
        [1, col2],
      ]),
    );
    return f;
  };
  const pine = (X, Y, h, col, snow) => {
    const n = 9,
      w = h * 0.2;
    x.beginPath();
    x.moveTo(X, Y - h);
    const L = [],
      Q = [];
    for (let i = 1; i <= n; i++) {
      const t = i / n,
        y = Y - h + h * 0.94 * t,
        ww = w * t * (0.86 + R() * 0.28);
      L.push([X - ww, y], [X - ww * 0.52, y - h * 0.012]);
      Q.push([X + w * t * (0.86 + R() * 0.28), y], [X + w * t * 0.5, y - h * 0.012]);
    }
    L.forEach((p) => x.lineTo(...p));
    x.lineTo(X - w * 0.1, Y);
    x.lineTo(X + w * 0.1, Y);
    Q.reverse().forEach((p) => x.lineTo(...p));
    x.closePath();
    x.fillStyle = col;
    x.fill();
    if (snow) {
      x.save();
      x.clip();
      x.globalAlpha = snow;
      x.fillStyle = P.snow;
      for (let i = 0; i < n; i++) {
        const t = i / n,
          y = Y - h + h * 0.94 * t,
          ww = w * t;
        x.beginPath();
        x.ellipse(X - ww * 0.45, y + h * 0.02, ww * 0.6, h * 0.018, -0.35, 0, 7);
        x.fill();
      }
      x.restore();
    }
  };
  const woods = (f, n, h0, h1, col, snow, gap) => {
    for (let i = 0; i < n; i++) {
      const X = ((i + R()) / n) * W;
      if (gap && Math.abs(X - fx) < gap * U) continue;
      pine(X, f(X) + 8, (h0 + R() * (h1 - h0)) * U, col, snow);
    }
  };
  const tower = (X, Y, s, col, lit) => {
    x.fillStyle = col;
    x.fillRect(X - s * 0.1, Y - s * 0.7, s * 0.2, s * 0.8);
    poly(
      [
        [X - s * 0.14, Y - s * 0.7],
        [X, Y - s * 1.12],
        [X + s * 0.14, Y - s * 0.7],
      ],
      col,
    );
    x.fillStyle = col;
    x.fillRect(X - s * 0.125, Y - s * 0.72, s * 0.25, s * 0.03);
    x.beginPath();
    x.arc(X, Y - s * 0.52, s * 0.055, 0, 7);
    x.fillStyle = lit;
    x.fill();
    x.strokeStyle = col;
    x.lineWidth = s * 0.012;
    x.beginPath();
    x.moveTo(X, Y - s * 0.52);
    x.lineTo(X, Y - s * 0.565);
    x.moveTo(X, Y - s * 0.52);
    x.lineTo(X - s * 0.02, Y - s * 0.55);
    x.stroke();
    glow(X, Y - s * 0.52, s * 0.4, P.glow, 0.5 * K);
  };
  x.fillStyle = G(0, H * 0.85, [
    [0, P.sky[0]],
    [0.6, P.sky[1]],
    [1, P.sky[2]],
  ]);
  x.fillRect(0, 0, W, H);
  if (P.star)
    for (let i = 0; i < 170; i++) {
      x.globalAlpha = 0.15 + R() ** 3 * 0.85;
      x.fillStyle = '#fff';
      const r = 0.4 + R() * 1.1;
      x.beginPath();
      x.arc(R() * W, R() * H * 0.55, r, 0, 7);
      x.fill();
    }
  x.globalAlpha = 1;
  const A = { fire: null, eyes: null, gears: [], ice: null };
  if (sc < 2) {
    glow(W * (wide ? 0.42 : 0.2), H * 0.16, U * 0.5, light ? '#ffffff' : '#7f8dff', 0.28);
    const f1 = ridge(H * (wide ? 0.5 : 0.32), U * 0.16, mix(P.far, P.sky[2], 0.35), mix(P.far, P.sky[2], 0.7), 5, 1.5);
    const tx = fx + U * (wide ? 0.3 : 0.22);
    tower(tx, f1(tx) + U * 0.03, U * 0.26, mix(P.far, P.near, 0.35), P.glow);
    fog(H * (wide ? 0.56 : 0.38), U * 0.14, P.sky[2], 0.5);
    const f2 = ridge(H * (wide ? 0.62 : 0.42), U * 0.07, mix(P.far, P.near, 0.25), mix(P.far, P.sky[2], 0.5), 11);
    woods(f2, wide ? 60 : 26, 0.07, 0.13, mix(P.far, P.near, 0.3), 0);
    fog(H * (wide ? 0.66 : 0.45), U * 0.12, mix(P.sky[1], P.sky[2], 0.6), 0.55);
    const f3 = ridge(gy - U * 0.06, U * 0.04, mix(P.far, P.near, 0.55), mix(P.far, P.near, 0.3), 23);
    woods(f3, wide ? 34 : 15, 0.16, 0.3, mix(P.far, P.near, 0.62), light ? 0.5 : 0.07, 0.2);
    fog(gy - U * 0.05, U * 0.1, mix(P.sky[1], P.glow, 0.25), 0.35);
  }
  if (sc === 0) {
    const house = (X, Y, w, h, z) => {
      const wall = mix(P.near, P.far, z),
        roof = mix(P.snow, P.far, light ? 0.05 : 0.45 + z * 0.3);
      x.fillStyle = G(Y - h, Y, [
        [0, mix(wall, P.glow, 0.06)],
        [1, mix(wall, P.glow, 0.2)],
      ]);
      x.fillRect(X - w / 2, Y - h, w, h);
      poly(
        [
          [X - w * 0.6, Y - h * 0.94],
          [X - w * 0.3, Y - h * 1.75],
          [X + w * 0.3, Y - h * 1.75],
          [X + w * 0.6, Y - h * 0.94],
        ],
        G(Y - h * 1.75, Y - h * 0.9, [
          [0, mix(roof, '#ffffff', 0.2)],
          [1, roof],
        ]),
      );
      x.fillStyle = mix(wall, P.near, 0.4);
      x.fillRect(X + w * 0.14, Y - h * 2.05, w * 0.09, h * 0.5);
      const n = Math.max(2, Math.round(w / (h * 0.5)));
      for (let i = 0; i < n; i++) {
        const wx = X - w / 2 + (w * (i + 0.5)) / n,
          on = R() < 0.86;
        const ww = h * 0.2,
          wh = h * 0.3;
        x.fillStyle = on
          ? G(Y - h * 0.72, Y - h * 0.4, [
              [0, mix(P.glow, '#ffffff', 0.45)],
              [1, P.glow],
            ])
          : mix(wall, P.near, 0.3);
        x.fillRect(wx - ww / 2, Y - h * 0.72, ww, wh);
        x.fillStyle = wall;
        x.fillRect(wx - ww * 0.04, Y - h * 0.72, ww * 0.08, wh);
        x.fillRect(wx - ww / 2, Y - h * 0.58, ww, wh * 0.06);
        if (on) {
          glow(wx, Y - h * 0.57, h * 0.75, P.glow, 0.42 * K);
        }
      }
    };
    house(fx - U * 0.4, gy - U * 0.05, U * 0.2, U * 0.1, 0.5);
    house(fx + U * 0.38, gy - U * 0.04, U * 0.2, U * 0.11, 0.45);
    const g = ridge(gy, U * 0.025, mix(P.snow, P.far, light ? 0.1 : 0.5), mix(P.near, P.far, light ? 0.9 : 0.3), 41, 0.3);
    house(fx, gy + U * 0.03, U * 0.44, U * 0.19, 0.25);
    x.fillStyle = mix(P.near, '#5a2f1c', 0.55);
    x.fillRect(fx - U * 0.035, gy - U * 0.075, U * 0.07, U * 0.105);
    glow(fx, gy + U * 0.06, U * 0.4, P.glow, 0.5 * K);
    x.strokeStyle = mix(P.near, P.far, 0.2);
    x.lineWidth = 3;
    x.beginPath();
    x.moveTo(fx + U * 0.24, gy - U * 0.13);
    x.lineTo(fx + U * 0.3, gy - U * 0.13);
    x.stroke();
    x.beginPath();
    x.arc(fx + U * 0.285, gy - U * 0.095, U * 0.024, 0, 7);
    x.fillStyle = mix(P.near, '#8a5a2a', 0.6);
    x.fill();
  }
  if (sc === 1) {
    ridge(gy, U * 0.03, mix(P.snow, P.far, light ? 0.1 : 0.55), mix(P.near, P.far, light ? 0.9 : 0.25), 41, 0.3);
    const F = [fx, gy + U * 0.07];
    x.save();
    x.translate(F[0], F[1]);
    x.scale(1, 0.3);
    glow(0, 0, U * 0.75, P.glow, 0.75 * K);
    x.restore();
    glow(F[0], F[1] - U * 0.06, U * 0.5, P.glow, 0.5 * K);
    const gob = (X, Y, s, dir, arm) => {
      const dk = mix(P.near, '#17250f', 0.5),
        rim = mix(P.glow, '#fff0c0', 0.25);
      const draw = (col, ox, oy) => {
        x.save();
        x.translate(X + ox, Y + oy);
        x.scale(dir * s, s);
        x.fillStyle = col;
        x.beginPath();
        x.moveTo(-0.42, 0);
        x.bezierCurveTo(-0.5, -0.5, -0.3, -0.78, 0, -0.76);
        x.bezierCurveTo(0.3, -0.74, 0.44, -0.4, 0.4, 0);
        x.fill();
        x.beginPath();
        x.ellipse(0.08, -0.98, 0.27, 0.24, 0.1, 0, 7);
        x.fill();
        x.beginPath();
        x.moveTo(-0.1, -1.06);
        x.quadraticCurveTo(-0.45, -1.3, -0.72, -1.22);
        x.quadraticCurveTo(-0.45, -1.02, -0.12, -0.88);
        x.fill();
        x.beginPath();
        x.moveTo(0.26, -1.08);
        x.quadraticCurveTo(0.5, -1.32, 0.8, -1.26);
        x.quadraticCurveTo(0.58, -1.02, 0.28, -0.9);
        x.fill();
        x.beginPath();
        x.moveTo(0.3, -1);
        x.lineTo(0.5, -0.9);
        x.lineTo(0.28, -0.86);
        x.fill();
        x.lineWidth = 0.13;
        x.lineCap = 'round';
        x.strokeStyle = col;
        x.beginPath();
        x.moveTo(0.2, -0.58);
        x.quadraticCurveTo(0.5, -0.5, arm ? 0.62 : 0.55, arm ? -0.95 : -0.34);
        x.stroke();
        x.beginPath();
        x.moveTo(-0.2, -0.03);
        x.lineTo(0.5, -0.03);
        x.stroke();
        x.restore();
      };
      draw(rim, dir * s * 0.035, -s * 0.012);
      draw(dk, 0, 0);
      x.fillStyle = '#ffd98a';
      x.beginPath();
      x.arc(X + dir * s * 0.19, Y - s * 1.02, s * 0.035, 0, 7);
      x.fill();
    };
    const rocket = (X, Y, a, s) => {
      x.save();
      x.translate(X, Y);
      x.rotate(a);
      x.strokeStyle = mix(P.near, '#7a5a3a', 0.6);
      x.lineWidth = s * 0.07;
      x.beginPath();
      x.moveTo(0, 0);
      x.lineTo(0, s);
      x.stroke();
      x.fillStyle = mix(P.near, '#d6423c', 0.7);
      x.fillRect(-s * 0.13, -s * 0.45, s * 0.26, s * 0.55);
      poly(
        [
          [-s * 0.18, -s * 0.45],
          [0, -s * 0.78],
          [s * 0.18, -s * 0.45],
        ],
        mix(P.near, '#ffd27a', 0.75),
      );
      x.restore();
    };
    const s = U * 0.1;
    gob(F[0] - U * 0.2, F[1] + U * 0.005, s, 1, 0);
    gob(F[0] + U * 0.2, F[1] - U * 0.005, s * 1.02, -1, 1);
    rocket(F[0] + U * 0.137, F[1] - U * 0.115, -0.35, U * 0.06);
    gob(F[0] - U * 0.105, F[1] - U * 0.045, s * 0.86, 1, 0);
    gob(F[0] + U * 0.1, F[1] - U * 0.05, s * 0.84, -1, 0);
    const cx = F[0] - U * 0.33,
      cy = F[1] + U * 0.045;
    rocket(cx - U * 0.03, cy - U * 0.12, -0.22, U * 0.07);
    rocket(cx + U * 0.012, cy - U * 0.13, 0.06, U * 0.075);
    rocket(cx + U * 0.045, cy - U * 0.115, 0.3, U * 0.065);
    x.fillStyle = G(cy - U * 0.1, cy, [
      [0, mix(P.near, '#8a5a34', 0.75)],
      [1, mix(P.near, '#5a3820', 0.55)],
    ]);
    x.fillRect(cx - U * 0.075, cy - U * 0.09, U * 0.15, U * 0.1);
    x.strokeStyle = mix(P.near, '#3a2414', 0.5);
    x.lineWidth = U * 0.004;
    for (let i = 1; i < 3; i++) {
      x.beginPath();
      x.moveTo(cx - U * 0.075, cy - U * 0.09 + i * U * 0.033);
      x.lineTo(cx + U * 0.075, cy - U * 0.09 + i * U * 0.033);
      x.stroke();
    }
    x.fillStyle = P.glow;
    x.globalAlpha = 0.7;
    x.fillRect(cx + U * 0.071, cy - U * 0.09, U * 0.005, U * 0.1);
    x.globalAlpha = 1;
    gob(F[0] + U * 0.315, F[1] + U * 0.06, s * 1.16, -1, 0);
    A.fire = [F[0], F[1], U * 0.11];
    x.strokeStyle = mix(P.near, '#5a3018', 0.5);
    x.lineWidth = U * 0.017;
    x.lineCap = 'round';
    [
      [-1, 1],
      [1, 1],
      [-1, 0.3],
    ].forEach(([d, q]) => {
      x.beginPath();
      x.moveTo(F[0] - d * U * 0.05, F[1] + U * 0.014 * q);
      x.lineTo(F[0] + d * U * 0.045, F[1] - U * 0.012);
      x.stroke();
    });
  }
  if (sc === 2) {
    const bw = U * 0.085,
      bh = U * 0.052;
    for (let j = 0; j * bh < H; j++)
      for (let i = -1; i * bw < W + bw; i++) {
        const X = i * bw + ((j % 2) * bw) / 2,
          Y = j * bh,
          d = Math.hypot(X - fx, Y - H * 0.45) / U;
        x.fillStyle = mix(mix(P.far, P.sky[2], Math.max(0, 0.5 - d * 0.6)), P.near, Math.min(0.82, Math.max(0, d * 0.72 + R() * 0.14)));
        if (light) x.fillStyle = mix(P.sky[1], P.far, Math.min(1, R() * 0.5 + d * 0.5));
        x.beginPath();
        x.roundRect(X + 1.5, Y + 1.5, bw - 3, bh - 3, 5);
        x.fill();
      }
    const dw = U * 0.27,
      top = H * (wide ? 0.2 : 0.1),
      bot = gy + U * 0.08;
    const arch = (w, t) => {
      x.beginPath();
      x.moveTo(fx - w, bot);
      x.lineTo(fx - w, t + w);
      x.arc(fx, t + w, w, Math.PI, 0);
      x.lineTo(fx + w, bot);
      x.closePath();
    };
    arch(dw * 1.2, top - dw * 0.2);
    x.fillStyle = G(top - dw * 0.2, bot, [
      [0, mix(P.far, P.snow, 0.3)],
      [1, mix(P.far, P.near, 0.45)],
    ]);
    x.fill();
    arch(dw * 1.05, top - dw * 0.05);
    x.fillStyle = mix(P.near, '#000000', light ? 0 : 0.3);
    x.fill();
    arch(dw, top);
    x.save();
    x.clip();
    x.fillStyle = G(top, bot, [
      [0, light ? '#a8796a' : '#5c3b4c'],
      [1, light ? '#7d5550' : '#2a1b30'],
    ]);
    x.fillRect(fx - dw, top, dw * 2, bot - top);
    for (let i = -3; i <= 3; i++) {
      x.fillStyle = i % 2 ? '#0000001c' : '#ffffff0c';
      x.fillRect(fx + i * dw * 0.29, top, dw * 0.28, bot);
    }
    glow(fx, top + dw * 0.95, dw * 1.5, P.glow, 0.4 * K);
    x.fillStyle = mix(P.near, '#30263c', 0.5);
    [0.5, 1.75].forEach((q) => x.fillRect(fx - dw, top + dw * q + dw * 0.2, dw * 2, dw * 0.09));
    x.restore();
    const ey = top + dw * 0.98;
    A.eyes = [fx, ey, dw];
    const cut = (f, d) => {
      x.save();
      x.translate(0, d);
      x.strokeStyle = d ? '#ffffff30' : light ? '#4a2f38' : '#160c1c';
      x.lineCap = 'round';
      x.lineJoin = 'round';
      f();
      x.restore();
    };
    const carve = () => {
      x.lineWidth = dw * 0.05;
      x.beginPath();
      x.moveTo(fx - dw * 0.66, ey - dw * 0.2);
      x.quadraticCurveTo(fx - dw * 0.42, ey - dw * 0.42, fx - dw * 0.13, ey - dw * 0.14);
      x.quadraticCurveTo(fx - dw * 0.09, ey + dw * 0.12, fx - dw * 0.17, ey + dw * 0.33);
      x.moveTo(fx + dw * 0.66, ey - dw * 0.28);
      x.quadraticCurveTo(fx + dw * 0.42, ey - dw * 0.46, fx + dw * 0.13, ey - dw * 0.16);
      x.quadraticCurveTo(fx + dw * 0.09, ey + dw * 0.12, fx + dw * 0.17, ey + dw * 0.33);
      x.stroke();
      x.lineWidth = dw * 0.03;
      x.beginPath();
      x.moveTo(fx - dw * 0.58, ey + dw * 0.2);
      x.quadraticCurveTo(fx - dw * 0.4, ey + dw * 0.3, fx - dw * 0.26, ey + dw * 0.2);
      x.moveTo(fx + dw * 0.58, ey + dw * 0.2);
      x.quadraticCurveTo(fx + dw * 0.4, ey + dw * 0.3, fx + dw * 0.26, ey + dw * 0.2);
      x.moveTo(fx - dw * 0.52, ey + dw * 0.5);
      x.quadraticCurveTo(fx - dw * 0.42, ey + dw * 0.8, fx - dw * 0.5, ey + dw * 0.98);
      x.moveTo(fx + dw * 0.52, ey + dw * 0.5);
      x.quadraticCurveTo(fx + dw * 0.42, ey + dw * 0.8, fx + dw * 0.5, ey + dw * 0.98);
      x.stroke();
      x.lineWidth = dw * 0.055;
      x.beginPath();
      x.moveTo(fx - dw * 0.32, ey + dw * 1.0);
      x.quadraticCurveTo(fx, ey + dw * 0.87, fx + dw * 0.34, ey + dw * 0.95);
      x.stroke();
    };
    cut(carve, dw * 0.02);
    cut(carve, 0);
    x.fillStyle = light ? '#33202a' : '#0d0713';
    [-1, 1].forEach((d) => {
      x.beginPath();
      x.ellipse(fx + d * dw * 0.39, ey, dw * 0.23, dw * 0.13, 0, 0, 7);
      x.fill();
    });
    x.fillStyle = mix(P.near, '#c89a50', 0.75);
    x.beginPath();
    x.arc(fx, ey + dw * 0.4, dw * 0.09, 0, 7);
    x.fill();
    x.strokeStyle = G(ey + dw * 0.4, ey + dw * 0.8, [
      [0, '#7a5a2a'],
      [1, '#e8c680'],
    ]);
    x.lineWidth = dw * 0.055;
    x.beginPath();
    x.arc(fx, ey + dw * 0.58, dw * 0.19, 0, 7);
    x.stroke();
    [-1, 1].forEach((d) => {
      const X = fx + d * dw * 1.6,
        Y = top + dw * 0.9;
      x.fillStyle = P.near;
      x.fillRect(X - 2, Y - U * 0.07, 4, U * 0.05);
      x.beginPath();
      x.roundRect(X - U * 0.02, Y - U * 0.025, U * 0.04, U * 0.06, 4);
      x.fill();
      x.fillStyle = '#ffd79a';
      x.beginPath();
      x.roundRect(X - U * 0.012, Y - U * 0.016, U * 0.024, U * 0.04, 3);
      x.fill();
      glow(X, Y, U * 0.3, '#ffb45e', 0.5 * K);
    });
    ridge(bot, U * 0.025, mix(P.snow, P.far, light ? 0.05 : 0.35), mix(P.near, P.far, light ? 0.9 : 0.3), 9, 0.3);
  }
  if (sc === 3) {
    glow(fx - U * 0.05, H * 0.3, U * 0.8, P.glow, 0.5 * K);
    x.save();
    x.globalCompositeOperation = light ? 'source-over' : 'screen';
    [
      [-0.42, 0.1],
      [-0.12, 0.16],
      [0.22, 0.09],
    ].forEach(([o, w]) => {
      const g = G(0, H, [
        [0, P.glow + '4d'],
        [1, P.glow + '00'],
      ]);
      poly(
        [
          [fx + U * (o + 0.3), 0],
          [fx + U * (o + 0.3 + w), 0],
          [fx + U * (o - 0.2 + w * 2), H],
          [fx + U * (o - 0.2), H],
        ],
        g,
      );
    });
    x.restore();
    A.gears = [
      [0.34, -0.2, 0.3, 18, 0.55, 1],
      [-0.1, 0.02, 0.36, 22, 0.35, -1],
      [0.27, 0.32, 0.22, 14, 0.2, 1],
      [-0.36, 0.36, 0.26, 16, 0.1, 1],
      [0.02, -0.37, 0.15, 10, 0.42, 1],
      [-0.5, -0.24, 0.2, 12, 0.5, 1],
    ].map(([a, b, r, n, z, d]) => ({
      x: fx + a * U,
      y: H * (wide ? 0.48 : 0.32) + b * U,
      r: r * U * 0.75,
      n,
      d,
      z,
      c: [mix(P.near, light ? '#c9a45c' : '#b98a48', 0.35 + z * 0.5), mix(P.near, P.far, z)],
    }));
  }
  if (sc === 4) {
    const mx = fx + U * 0.1,
      my = H * (wide ? 0.3 : 0.2);
    glow(mx, my, U * 0.75, '#cfeaff', 0.45);
    x.beginPath();
    x.arc(mx, my, U * 0.19, 0, 7);
    x.fillStyle = G(my - U * 0.19, my + U * 0.19, [
      [0, '#f4fbff'],
      [1, light ? '#ffffff' : '#a9d3ee'],
    ]);
    x.fill();
    x.globalAlpha = 0.12;
    x.fillStyle = '#5b8fb6';
    [
      [-0.06, -0.05, 0.035],
      [0.05, 0.03, 0.05],
      [-0.03, 0.09, 0.025],
      [0.09, -0.07, 0.02],
    ].forEach(([a, b, r]) => {
      x.beginPath();
      x.arc(mx + a * U, my + b * U, r * U, 0, 7);
      x.fill();
    });
    x.globalAlpha = 1;
    ridge(H * (wide ? 0.62 : 0.4), U * 0.15, mix(P.far, P.sky[2], 0.3), mix(P.far, P.sky[2], 0.75), 8, 1.6);
    fog(H * (wide ? 0.68 : 0.46), U * 0.14, P.sky[2], 0.5);
    ridge(gy - U * 0.04, U * 0.06, mix(P.far, P.near, 0.3), mix(P.far, P.near, 0.1), 19, 1.2);
    fog(gy - U * 0.02, U * 0.1, P.sky[2], 0.3);
    const cl = mix(P.near, P.far, light ? 0.25 : 0.12);
    x.fillStyle = cl;
    x.fillRect(0, gy + U * 0.07, W, H);
    x.fillStyle = G(gy + U * 0.04, gy + U * 0.12, [
      [0, mix(P.snow, P.far, light ? 0 : 0.25)],
      [1, mix(P.snow, P.far, light ? 0.3 : 0.7)],
    ]);
    x.fillRect(0, gy + U * 0.055, W, U * 0.045);
    [-0.52, 0.5].forEach((o) => {
      x.fillStyle = cl;
      x.fillRect(fx + o * U - U * 0.035, 0, U * 0.07, H);
      x.fillStyle = P.glow;
      x.globalAlpha = 0.16;
      x.fillRect(fx + o * U + (o < 0 ? U * 0.03 : -U * 0.035), 0, U * 0.006, gy + U * 0.055);
      x.globalAlpha = 1;
    });
    x.fillStyle = cl;
    x.beginPath();
    x.rect(0, 0, W, H);
    [-1.57, -0.52, 0.5].forEach((o) => {
      const L = fx + o * U + U * 0.035,
        Q = L + U * (o === -0.52 ? 0.95 : 0.98),
        c = (L + Q) / 2,
        r = (Q - L) / 2;
      x.moveTo(L, gy + U * 0.055);
      x.lineTo(L, H * 0.05 + r * 0.62);
      x.bezierCurveTo(L, H * 0.05 + r * 0.2, c - r * 0.5, H * 0.05, c, H * 0.05);
      x.bezierCurveTo(c + r * 0.5, H * 0.05, Q, H * 0.05 + r * 0.2, Q, H * 0.05 + r * 0.62);
      x.lineTo(Q, gy + U * 0.055);
      x.closePath();
    });
    x.save();
    x.beginPath();
    x.rect(0, 0, W, gy + U * 0.056);
    x.clip();
    x.beginPath();
    x.rect(0, 0, W, H);
    [-1.57, -0.52, 0.5].forEach((o) => {
      const L = fx + o * U + U * 0.035,
        Q = L + U * (o === -0.52 ? 0.95 : 0.98),
        c = (L + Q) / 2,
        r = (Q - L) / 2;
      x.moveTo(L, H);
      x.lineTo(L, H * 0.05 + r * 0.62);
      x.bezierCurveTo(L, H * 0.05 + r * 0.2, c - r * 0.5, H * 0.05, c, H * 0.05);
      x.bezierCurveTo(c + r * 0.5, H * 0.05, Q, H * 0.05 + r * 0.2, Q, H * 0.05 + r * 0.62);
      x.lineTo(Q, H);
      x.closePath();
    });
    x.fill('evenodd');
    x.restore();
    const bx = fx - U * 0.24,
      by = H * 0.03,
      b = U * 0.15;
    x.fillStyle = cl;
    x.fillRect(bx - b * 0.06, by, b * 0.12, b * 0.4);
    const bell = new Path2D();
    bell.moveTo(bx, by + b * 0.3);
    bell.bezierCurveTo(bx + b * 0.62, by + b * 0.34, bx + b * 0.42, by + b * 1.2, bx + b * 0.86, by + b * 1.62);
    bell.lineTo(bx - b * 0.86, by + b * 1.62);
    bell.bezierCurveTo(bx - b * 0.42, by + b * 1.2, bx - b * 0.62, by + b * 0.34, bx, by + b * 0.3);
    const bg = x.createLinearGradient(bx - b * 0.8, 0, bx + b * 0.8, 0);
    [
      [0, mix(P.near, '#8a6a38', 0.35)],
      [0.55, mix(P.near, '#c89a50', 0.6)],
      [0.78, '#f0d59a'],
      [1, mix(P.near, '#8a6a38', 0.6)],
    ].forEach((q) => bg.addColorStop(...q));
    x.beginPath();
    x.arc(bx, by + b * 1.7, b * 0.17, 0, 7);
    x.fillStyle = mix(P.near, '#8a6a38', 0.5);
    x.fill();
    x.fillStyle = bg;
    x.fill(bell);
    x.strokeStyle = '#ffffff44';
    x.lineWidth = b * 0.02;
    x.beginPath();
    x.moveTo(bx - b * 0.66, by + b * 1.42);
    x.quadraticCurveTo(bx, by + b * 1.54, bx + b * 0.66, by + b * 1.42);
    x.stroke();
    const ix = fx + U * 0.1,
      iy = gy + U * 0.08,
      s = U * 0.62;
    const pt = (f, l) => {
      const p = new Path2D();
      l.forEach((q, i) => {
        const m = q.map((v, k) => (k % 2 ? iy + v * s : ix + v * s));
        i ? (m.length > 2 ? p.quadraticCurveTo(...m) : p.lineTo(...m)) : p.moveTo(...m);
      });
      p.closePath();
      x.fillStyle = f;
      x.fill(p);
      return p;
    };
    glow(ix, iy - s * 0.45, U * 0.5, P.glow, 0.4 * K);
    const cloak = [
      [-0.4, 0.02],
      [-0.38, -0.3, -0.25, -0.55],
      [-0.2, -0.72, -0.09, -0.76],
      [-0.13, -0.86, -0.09, -0.93],
      [-0.11, -1.04],
      [-0.05, -0.965],
      [-0.025, -1.1],
      [0.015, -0.97],
      [0.06, -1.07],
      [0.07, -0.94],
      [0.12, -0.99],
      [0.105, -0.88],
      [0.12, -0.8, 0.08, -0.75],
      [0.24, -0.7, 0.29, -0.5],
      [0.4, -0.25, 0.42, 0.02],
    ];
    const body = pt(
      G(
        iy - s,
        iy,
        light
          ? [
              [0, '#d9f3fd'],
              [0.45, '#6fb0d2'],
              [1, '#2f688e'],
            ]
          : [
              [0, '#9fdcf5'],
              [0.4, '#2f7aa6'],
              [1, '#0b2747'],
            ],
      ),
      cloak,
    );
    x.save();
    x.clip(body);
    const lg = x.createLinearGradient(ix - s * 0.3, 0, ix + s * 0.4, 0);
    lg.addColorStop(0, '#04132a99');
    lg.addColorStop(0.55, '#04132a00');
    lg.addColorStop(1, '#dff8ff88');
    x.fillStyle = lg;
    x.fillRect(ix - s, iy - s * 1.2, s * 2, s * 1.4);
    x.lineWidth = s * 0.006;
    x.strokeStyle = '#d8f6ff55';
    [-0.28, -0.17, -0.05, 0.1, 0.2, 0.3].forEach((o, i) => {
      x.beginPath();
      x.moveTo(ix + o * s * 0.35, iy - s * 0.7);
      x.quadraticCurveTo(ix + o * s * (1.1 + (i % 2) * 0.2), iy - s * 0.4, ix + o * s * 1.25, iy);
      x.stroke();
    });
    x.restore();
    pt(light ? '#2b5f84' : '#061a33', [
      [-0.075, -0.76],
      [-0.1, -0.9, 0, -0.93],
      [0.1, -0.9, 0.075, -0.76],
      [0.04, -0.7, 0, -0.69],
      [-0.04, -0.7, -0.075, -0.76],
    ]);
    pt(
      G(iy - s * 0.8, iy - s * 0.42, [
        [0, '#f4fdff'],
        [1, '#8fd3f0'],
      ]),
      [
        [-0.06, -0.775],
        [0, -0.75, 0.06, -0.775],
        [0.085, -0.66, 0.05, -0.56],
        [0.03, -0.6],
        [0.012, -0.44],
        [-0.012, -0.55],
        [-0.035, -0.5],
        [-0.05, -0.6],
        [-0.08, -0.66, -0.06, -0.775],
      ],
    );
    x.save();
    x.shadowColor = '#8fe6ff';
    x.shadowBlur = s * 0.05;
    x.strokeStyle = '#e9fbff';
    x.lineCap = 'round';
    x.lineWidth = s * 0.011;
    [-1, 1].forEach((d) => {
      x.beginPath();
      x.moveTo(ix + d * s * 0.021, iy - s * 0.832);
      x.lineTo(ix + d * s * 0.05, iy - s * 0.845);
      x.stroke();
    });
    x.lineWidth = s * 0.008;
    x.beginPath();
    [
      [0.02, -0.42],
      [0.05, -0.33],
      [0, -0.27],
      [0.06, -0.17],
      [0.02, -0.08],
    ].forEach((p, i) => (i ? x.lineTo(ix + p[0] * s, iy + p[1] * s) : x.moveTo(ix + p[0] * s, iy + p[1] * s)));
    x.moveTo(ix, iy - s * 0.27);
    x.lineTo(ix - s * 0.07, iy - s * 0.22);
    x.moveTo(ix + s * 0.05, iy - s * 0.33);
    x.lineTo(ix + s * 0.11, iy - s * 0.3);
    x.stroke();
    x.restore();
    [
      [-0.52, 0.11, -0.12],
      [-0.44, 0.17, 0.06],
      [0.47, 0.14, 0.1],
      [0.56, 0.09, -0.1],
    ].forEach(([o, h, t]) => {
      pt(
        G(iy - h * s, iy, [
          [0, '#e6faff'],
          [1, light ? '#6fb0d2' : '#1d5a84'],
        ]),
        [
          [o - 0.035, 0.03],
          [o + t * 0.3, -h],
          [o + 0.035, 0.03],
        ],
      );
    });
  }
  if (sc < 2 || sc === 2) {
    x.save();
    x.filter = 'blur(' + U * 0.006 + 'px)';
    const e = mix(P.near, P.far, light ? 0.35 : 0);
    [
      [-0.02, 0.85],
      [0.05, 0.62],
      [0.97, 0.95],
      [1.04, 0.75],
      [0.905, 0.5],
    ].forEach(([p, h]) => pine(W * p, H * 1.06, h * U, e, light ? 0.35 : 0.05));
    x.restore();
  }
  const n = document.createElement('canvas');
  n.width = n.height = 128;
  const nx = n.getContext('2d'),
    id = nx.createImageData(128, 128);
  for (let i = 0; i < id.data.length; i += 4) {
    id.data[i] = id.data[i + 1] = id.data[i + 2] = R() * 255;
    id.data[i + 3] = 11;
  }
  nx.putImageData(id, 0, 0);
  x.fillStyle = x.createPattern(n, 'repeat');
  x.fillRect(0, 0, W, H);
  return A;
}
function LEBEN(x, W, H, sc, light, A, t, fl) {
  A.gears.forEach((g, i) => {
    const a = (g.d * t) / 9000 / (g.r / 100) + i,
      r = g.r;
    x.save();
    x.translate(g.x, g.y);
    x.rotate(a);
    const p = new Path2D();
    for (let k = 0; k < g.n; k++) {
      const q = (k / g.n) * Math.PI * 2,
        w = Math.PI / g.n;
      p.arc(0, 0, r * 0.88, q, q + w * 0.9);
      p.arc(0, 0, r, q + w * 1.05, q + w * 1.85);
    }
    p.closePath();
    const gr = x.createLinearGradient(-r * Math.cos(a), r * Math.sin(a), r * Math.cos(a), -r * Math.sin(a));
    gr.addColorStop(0, g.c[1]);
    gr.addColorStop(1, g.c[0]);
    x.fillStyle = gr;
    p.moveTo(r * 0.7, 0);
    p.arc(0, 0, r * 0.7, 0, 7, true);
    x.fill(p, 'evenodd');
    x.strokeStyle = gr;
    x.lineWidth = r * 0.1;
    for (let k = 0; k < 5; k++) {
      const q = (k / 5) * Math.PI * 2;
      x.beginPath();
      x.moveTo(Math.cos(q) * r * 0.2, Math.sin(q) * r * 0.2);
      x.lineTo(Math.cos(q) * r * 0.73, Math.sin(q) * r * 0.73);
      x.stroke();
    }
    x.lineWidth = r * 0.12;
    x.beginPath();
    x.arc(0, 0, r * 0.18, 0, 7);
    x.stroke();
    x.lineWidth = Math.max(1, r * 0.012);
    x.strokeStyle = '#ffe2a840';
    x.beginPath();
    x.arc(0, 0, r * 0.84, 0, 7);
    x.stroke();
    x.beginPath();
    x.arc(0, 0, r * 0.72, 0, 7);
    x.stroke();
    x.restore();
  });
  if (A.fire) {
    const [a, b, s] = A.fire;
    x.save();
    x.globalCompositeOperation = light ? 'source-over' : 'lighter';
    for (let i = 0; i < 9; i++) {
      const k = i / 9,
        q = Math.sin(t / 190 + i * 2.1) * 0.5 + Math.sin(t / 83 + i) * 0.3,
        h = s * (1.15 - k * 0.75) * (1 + q * 0.13),
        w = s * (0.36 - k * 0.24),
        ox = Math.sin(t / 260 + i * 1.7) * s * 0.05 + ((i % 3) - 1) * s * 0.13 * (1 - k);
      x.beginPath();
      x.moveTo(a + ox - w, b);
      x.bezierCurveTo(a + ox - w * 1.3, b - h * 0.45, a + ox - w * 0.1, b - h * 0.55, a + ox + q * s * 0.1, b - h);
      x.bezierCurveTo(a + ox + w * 0.2, b - h * 0.6, a + ox + w * 1.3, b - h * 0.4, a + ox + w, b);
      x.fillStyle = ['#ff5a1f55', '#ff8a2e66', '#ffc85a88'][Math.min(2, (i / 3) | 0)];
      x.fill();
    }
    x.restore();
  }
  if (A.eyes) {
    const [a, b, w] = A.eyes,
      bl = t % 5200 < 170 ? 0.1 : 0.42 + Math.sin(t / 1700) * 0.06;
    [-1, 1].forEach((d) => {
      x.save();
      x.shadowColor = '#c9c4ff';
      x.shadowBlur = w * 0.2;
      x.fillStyle = '#f1edff';
      x.beginPath();
      x.ellipse(a + d * w * 0.39, b, w * 0.17, w * 0.17 * bl, d * 0.08, 0, 7);
      x.fill();
      x.shadowBlur = 0;
      x.fillStyle = '#3a2a5c';
      x.beginPath();
      x.ellipse(a + d * w * 0.39 - w * 0.04 + Math.sin(t / 2300) * w * 0.05, b, w * 0.055, w * Math.min(0.06, 0.17 * bl), 0, 0, 7);
      x.fill();
      x.restore();
    });
  }
  fl.forEach((f) => {
    const y = (f.y + (t / 1000) * f.v) % 1.05,
      X = (((f.x + Math.sin((t / 2600) * f.s + f.p) * 0.012 + (t / 1000) * f.v * 0.12) % 1) + 1) % 1;
    x.globalAlpha = f.a;
    x.fillStyle = '#fff';
    x.beginPath();
    x.arc(X * W, y * H, f.r, 0, 7);
    x.fill();
  });
  if (A.fire)
    for (let i = 0; i < 26; i++) {
      const p = (t / 2600 + i * 0.137) % 1,
        [a, b, s] = A.fire;
      x.globalAlpha = (1 - p) * 0.9;
      x.fillStyle = '#ffc070';
      x.beginPath();
      x.arc(a + Math.sin(i * 7 + p * 5) * s * (0.3 + p * 1.4), b - s * 0.6 - p * s * 3.6, 1.6 * (1 - p) + 0.5, 0, 7);
      x.fill();
    }
  x.globalAlpha = 1;
}
const FLOCKEN = (() => {
  const r = RND(9);
  return Array.from({ length: 90 }, () => {
    const z = r();
    return {
      x: r(),
      y: r(),
      r: 0.7 + z * z * 3.2,
      v: 0.02 + z * 0.05,
      a: 0.25 + (1 - z) * 0.45,
      p: r() * 7,
      s: 0.5 + r(),
    };
  });
})();

export { BILD as paintScene, LEBEN as paintLife, FLOCKEN as FLAKES, mix };
