import { mix } from './scenes.js';
const W20 = (() => {
  const p = (1 + Math.sqrt(5)) / 2,
    V = [
      [-1, p, 0],
      [1, p, 0],
      [-1, -p, 0],
      [1, -p, 0],
      [0, -1, p],
      [0, 1, p],
      [0, -1, -p],
      [0, 1, -p],
      [p, 0, -1],
      [p, 0, 1],
      [-p, 0, -1],
      [-p, 0, 1],
    ].map((v) => {
      const l = Math.hypot(...v);
      return v.map((c) => c / l);
    });
  const F = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ].map((f) => {
    const c = [0, 1, 2].map((k) => (V[f[0]][k] + V[f[1]][k] + V[f[2]][k]) / 3),
      l = Math.hypot(...c),
      n = c.map((v) => v / l),
      u0 = V[f[0]].map((v, k) => v - c[k]),
      ul = Math.hypot(...u0),
      u = u0.map((v) => v / ul),
      r = [u[1] * n[2] - u[2] * n[1], u[2] * n[0] - u[0] * n[2], u[0] * n[1] - u[1] * n[0]];
    return { f, c, n, u, r, z: 0 };
  });
  const O = [20, 2, 14, 5, 17, 8, 11, 6, 18, 9];
  let k = 0;
  F.forEach((a) => {
    if (a.z) return;
    const b = F.find((q) => q.n.every((v, i) => Math.abs(v + a.n[i]) < 1e-6));
    a.z = O[k++];
    b.z = 21 - a.z;
  });
  return { V, F };
})();
function MALW20(x, S, zahl, t, col, light) {
  const f = W20.F.find((q) => q.z === zahl) || W20.F[0],
    M = (v) => [
      v[0] * f.r[0] + v[1] * f.r[1] + v[2] * f.r[2],
      v[0] * f.u[0] + v[1] * f.u[1] + v[2] * f.u[2],
      v[0] * f.n[0] + v[1] * f.n[1] + v[2] * f.n[2],
    ];
  const rot = (v, ax, an) => {
    const c = Math.cos(an),
      s = Math.sin(an),
      d = v[0] * ax[0] + v[1] * ax[1] + v[2] * ax[2];
    return [
      v[0] * c + (ax[1] * v[2] - ax[2] * v[1]) * s + ax[0] * d * (1 - c),
      v[1] * c + (ax[2] * v[0] - ax[0] * v[2]) * s + ax[1] * d * (1 - c),
      v[2] * c + (ax[0] * v[1] - ax[1] * v[0]) * s + ax[2] * d * (1 - c),
    ];
  };
  const T = (v) => rot(rot(rot(M(v), [0.64, 0.6, 0.48], t.spin), [0, 1, 0], t.wy), [1, 0, 0], t.wx),
    R = S * 0.47 * t.s,
    P = (v) => [S / 2 + v[0] * R, S / 2 - v[1] * R + t.y * S],
    L = [-0.42, 0.66, 0.62];
  x.clearRect(0, 0, S, S);
  const E = W20.F.map((q) => ({ q, n: T(q.n) }))
    .filter((e) => e.n[2] > 0.02)
    .sort((a, b) => a.n[2] - b.n[2]);
  E.forEach(({ q, n }) => {
    const p = q.f.map((i) => P(T(W20.V[i]))),
      d = Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]),
      k = 0.12 + d * 0.88;
    const top = p.reduce((a, b) => (a[1] < b[1] ? a : b)),
      bot = p.reduce((a, b) => (a[1] > b[1] ? a : b)),
      g = x.createLinearGradient(top[0], top[1], bot[0], bot[1]);
    g.addColorStop(0, mix(col[0], col[1], Math.min(1, k * 1.08)));
    g.addColorStop(1, mix(col[0], col[1], k * 0.72));
    x.beginPath();
    p.forEach((a, i) => (i ? x.lineTo(...a) : x.moveTo(...a)));
    x.closePath();
    x.fillStyle = g;
    x.fill();
    x.lineJoin = 'round';
    x.lineWidth = S * 0.008;
    x.strokeStyle = mix(col[1], '#ffffff', 0.3) + Math.round(70 + d * 120).toString(16);
    x.stroke();
    const u = T(q.u),
      r = T(q.r),
      c = P(T(q.c)),
      z = q.z === zahl && t.spin < 0.05 && !t.ruht;
    x.save();
    x.transform(r[0], -r[1], -u[0], u[1], c[0], c[1]);
    x.fillStyle = z ? '#fff8e6' : col[2];
    x.globalAlpha = z ? 1 : Math.max(0, n[2]) * 0.75;
    const fs = R * (z ? 0.46 : 0.34);
    x.font = '600 ' + fs + 'px Fraunces, Georgia, serif';
    x.textAlign = 'center';
    x.textBaseline = 'alphabetic';
    if (z) {
      x.shadowColor = '#0008';
      x.shadowBlur = S * 0.02;
    }
    x.fillText(q.z, 0, fs * 0.34);
    if (q.z === 6 || q.z === 9) x.fillRect(-fs * 0.2, fs * 0.44, fs * 0.4, fs * 0.06);
    x.restore();
  });
}
export { MALW20 as paintDie };
