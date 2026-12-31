// The tomb and its figures, everything drawn for this app: floor and walls on a canvas, the figures as SVG symbols.
import { BH, BW, DOORS, FIXED, G, HALF, LIGHT, PADR, PADS, WALLS, gx } from '../../shared/kill/geo.ts';

export const rng = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 1 | s) + 0x6d2b79f5) | 0), ((s ^ (s >>> 14)) >>> 0) / 4294967296);

/** Lines that end in rings, cut into the stone. */
export function groove(c, pts, w, dark = '#010505', lit = '#6fb3a055') {
  for (const [o, col] of [
    [w * 0.7, lit],
    [0, dark],
  ]) {
    c.strokeStyle = col;
    c.lineWidth = w;
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x + o * 0.6, y + o) : c.moveTo(x + o * 0.6, y + o)));
    c.stroke();
    const [x, y] = pts[pts.length - 1];
    c.beginPath();
    c.arc(x + o * 0.6, y + o, w * 2, 0, 7);
    c.stroke();
  }
}
/** A cartouche with made-up signs. */
function cartouche(c, x, y, w, h, r, ink, ground, rim) {
  const up = h > w,
    R = Math.min(w, h) / 2;
  c.fillStyle = ground;
  c.strokeStyle = rim;
  c.lineWidth = Math.min(w, h) * 0.12;
  c.beginPath();
  c.roundRect(x - w / 2, y - h / 2, w, h, R * 0.8);
  c.fill();
  c.stroke();
  const n = Math.max(1, Math.round((up ? h : w) / (R * 1.9))),
    q = R * 0.95;
  c.strokeStyle = ink;
  c.lineWidth = R * 0.2;
  c.lineCap = 'round';
  for (let k = 0; k < n; k++) {
    const t = ((k + 0.5) / n - 0.5) * ((up ? h : w) - R * 0.6),
      X = x + (up ? 0 : t),
      Y = y + (up ? t : 0),
      s = Math.floor(r() * 5);
    c.beginPath();
    if (s === 0) {
      c.arc(X, Y, q * 0.32, 0, 7);
      c.moveTo(X, Y + q * 0.32);
      c.lineTo(X, Y + q * 0.6);
    }
    if (s === 1) {
      c.moveTo(X - q * 0.4, Y - q * 0.35);
      c.lineTo(X + q * 0.4, Y - q * 0.35);
      c.moveTo(X, Y - q * 0.35);
      c.lineTo(X, Y + q * 0.4);
      c.moveTo(X - q * 0.3, Y + q * 0.4);
      c.lineTo(X + q * 0.3, Y + q * 0.4);
    }
    if (s === 2) {
      c.arc(X, Y, q * 0.4, 3.3, 6.1);
      c.moveTo(X, Y);
      c.lineTo(X, Y + q * 0.45);
    }
    if (s === 3) {
      c.moveTo(X - q * 0.4, Y + q * 0.3);
      c.lineTo(X, Y - q * 0.45);
      c.lineTo(X + q * 0.4, Y + q * 0.3);
    }
    if (s === 4) {
      c.moveTo(X - q * 0.35, Y - q * 0.3);
      c.lineTo(X + q * 0.35, Y + q * 0.3);
      c.moveTo(X + q * 0.3, Y - q * 0.3);
      c.arc(X + q * 0.2, Y - q * 0.3, q * 0.1, 0, 7);
    }
    c.stroke();
  }
  c.lineCap = 'butt';
}
/** Grain over everything, so that nothing looks like a plain area. */
export function grain(c, w, h, amp, seed = 5) {
  const d = c.getImageData(0, 0, w, h),
    p = d.data;
  let s = seed;
  for (let i = 0; i < p.length; i += 4) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const n = ((s >> 12) & 255) / 255 - 0.5,
      k = 1 + n * amp;
    p[i] *= k;
    p[i + 1] *= k;
    p[i + 2] *= k;
  }
  c.putImageData(d, 0, 0);
}
function gem(c, x, y, R) {
  c.fillStyle = '#050a08';
  c.beginPath();
  c.arc(x, y, R * 1.45, 0, 7);
  c.fill();
  c.strokeStyle = '#4b5a4e';
  c.lineWidth = R * 0.18;
  c.stroke();
  const g = c.createRadialGradient(x - R * 0.3, y - R * 0.35, 0, x, y, R);
  g.addColorStop(0, '#f6ffc4');
  g.addColorStop(0.35, '#b4f52f');
  g.addColorStop(1, '#2d6a0c');
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, R, 0, 7);
  c.fill();
}
/** The board from above, S pixels for an inch. */
export function paintBoard(cv, S) {
  cv.width = Math.round(BW * S);
  cv.height = Math.round(BH * S);
  const c = cv.getContext('2d', { willReadFrequently: true }),
    r = rng(41);
  c.scale(S, S);
  c.fillStyle = '#030707';
  c.fillRect(0, 0, BW, BH);
  // large slabs with joints and worn edges
  const q = G / 3;
  for (let j = -3; j < 21; j++)
    for (let i = -3; i < 24; i++) {
      const x = gx(0) + i * q,
        y = gx(0) + j * q,
        l = 13 + r() * 5.5,
        h = 176 + r() * 12;
      const g = c.createLinearGradient(x, y, x + q, y + q);
      g.addColorStop(0, `hsl(${h} 38% ${l + 3}%)`);
      g.addColorStop(1, `hsl(${h} 44% ${l - 2.5}%)`);
      c.fillStyle = g;
      c.fillRect(x + 0.03, y + 0.03, q - 0.06, q - 0.06);
      c.strokeStyle = `rgb(120 190 178/${0.1 + r() * 0.16})`;
      c.lineWidth = 0.035;
      c.beginPath();
      c.moveTo(x + 0.05, y + q * (0.3 + r() * 0.65));
      c.lineTo(x + 0.05, y + 0.05);
      c.lineTo(x + q * (0.3 + r() * 0.65), y + 0.05);
      c.stroke();
      if (r() < 0.2) {
        c.strokeStyle = '#01040499';
        c.lineWidth = 0.03;
        let X = x + r() * q,
          Y = y;
        c.beginPath();
        c.moveTo(X, Y);
        for (let k = 0; k < 4; k++) c.lineTo((X += (r() - 0.5) * 0.5), (Y += q / 4));
        c.stroke();
      }
      for (let k = 0; k < 5; k++) {
        c.fillStyle = r() < 0.6 ? '#0006' : '#9fd6c414';
        c.beginPath();
        c.ellipse(x + r() * q, y + r() * q, 0.04 + r() * 0.22, 0.02 + r() * 0.1, r() * 3, 0, 7);
        c.fill();
      }
    }
  for (let j = 0; j < 7; j++)
    for (let i = 0; i < 8; i++) {
      c.fillStyle = '#010404';
      c.fillRect(gx(i) - 0.045, 0, 0.09, BH);
      c.fillRect(0, gx(j) - 0.045, BW, 0.09);
    }
  // engravings
  for (let j = 0; j < 6; j++)
    for (let i = 0; i < 7; i++)
      for (let k = 0; k < 3; k++) {
        let X = gx(i) + 0.5 + r() * (G - 1),
          Y = gx(j) + 0.5 + r() * (G - 1);
        const p = [[X, Y]],
          f = r() < 0.5 ? 1 : -1;
        X += (0.4 + r()) * f;
        p.push([X, Y]);
        const d = 0.2 + r() * 0.5;
        p.push([X + d * f, Y + d]);
        p.push([X + d * f, Y + d + 0.3 + r() * 0.7]);
        if (p.every(([a, b]) => a > gx(i) + 0.2 && a < gx(i + 1) - 0.2 && b < gx(j + 1) - 0.2)) groove(c, p, 0.045);
      }
  for (const [a, b] of [
    [0.5, 2.55],
    [6.5, 1.75],
    [5.6, 0.45],
    [2.35, 0.55],
    [4.6, 5.55],
    [0.55, 4.6],
    [2.4, 2.5],
    [5.45, 3.6],
  ])
    cartouche(c, gx(a), gx(b), 1.25, 0.46, r, '#a9b7a4', '#0a1413', '#5f7069');
  // the way through the middle
  for (const x of [gx(3) + 0.35, gx(4) - 0.35]) {
    c.fillStyle = '#020606';
    c.fillRect(x - 0.24, 0, 0.48, BH);
    c.strokeStyle = '#53655d';
    c.lineWidth = 0.03;
    c.strokeRect(x - 0.24, -1, 0.48, BH + 2);
    c.strokeStyle = '#8b7a58';
    c.lineWidth = 0.055;
    for (let y = 0.1; y < BH; y += 0.36) {
      c.beginPath();
      c.moveTo(x - 0.14, y);
      c.lineTo(x, y + 0.13);
      c.lineTo(x + 0.14, y);
      c.moveTo(x, y + 0.16);
      c.lineTo(x, y + 0.27);
      c.stroke();
    }
  }
  // seals in the floor
  for (const [a, b] of [
    [0.5, 5.5],
    [2.5, 5.5],
    [1.5, 0.5],
    [6.5, 0.5],
    [3.5, 4.5],
  ]) {
    c.save();
    c.translate(gx(a), gx(b));
    for (const [o, col] of [
      [0.05, '#7fae9f44'],
      [0, '#010505'],
    ]) {
      c.save();
      c.translate(o * 0.6, o);
      c.strokeStyle = col;
      c.lineWidth = 0.075;
      for (const R of [1.5, 1.3, 0.5]) {
        c.beginPath();
        c.arc(0, 0, R, 0, 7);
        c.stroke();
      }
      for (let k = 0; k < 8; k++) {
        c.rotate(Math.PI / 4);
        c.beginPath();
        c.moveTo(0.5, 0);
        c.lineTo(k % 2 ? 0.85 : 1.3, 0);
        c.stroke();
        if (k % 2) {
          c.beginPath();
          c.arc(0.98, 0, 0.12, 0, 7);
          c.stroke();
        }
      }
      c.restore();
    }
    c.fillStyle = '#9dff3c';
    c.globalAlpha = 0.5;
    c.beginPath();
    c.arc(0, 0, 0.13, 0, 7);
    c.fill();
    c.globalAlpha = 1;
    c.restore();
  }
  const pool = (x, y, R, a) => {
    const g = c.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, `rgb(150 255 60/${a})`);
    g.addColorStop(0.35, `rgb(80 220 60/${a * 0.4})`);
    g.addColorStop(1, 'rgb(20 160 80/0)');
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = g;
    c.fillRect(x - R, y - R, 2 * R, 2 * R);
    c.globalCompositeOperation = 'source-over';
  };
  // darkness, then light
  c.fillStyle = 'rgb(0 4 5/.14)';
  c.fillRect(0, 0, BW, BH);
  PADS.forEach(([x, y]) => pool(x, y, 5, 0.55));
  pool(LIGHT[0].x, LIGHT[0].y, 5, 0.3);
  pool(gx(1), gx(2), 4.5, 0.12);
  pool(gx(6), gx(4), 4, 0.1);
  pool(gx(1.5), gx(5), 4, 0.08);
  // teleport pads
  for (const [x, y] of PADS) {
    c.save();
    c.translate(x, y);
    c.shadowColor = '#000';
    c.shadowBlur = 0.5 * S;
    c.fillStyle = '#0a100f';
    c.beginPath();
    c.arc(0, 0, PADR + 0.08, 0, 7);
    c.fill();
    c.shadowBlur = 0;
    const m = c.createLinearGradient(-1, -1, 1, 1);
    m.addColorStop(0, '#87958b');
    m.addColorStop(0.5, '#38443f');
    m.addColorStop(1, '#141b19');
    c.strokeStyle = m;
    c.lineWidth = 0.2;
    c.beginPath();
    c.arc(0, 0, PADR - 0.08, 0, 7);
    c.stroke();
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 0.95);
    g.addColorStop(0, '#fbffd0');
    g.addColorStop(0.3, '#b9ff3a');
    g.addColorStop(0.75, '#3f9a14');
    g.addColorStop(1, '#0c2b0b');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, 0.92, 0, 7);
    c.fill();
    c.strokeStyle = '#0a120f';
    for (let k = 0; k < 8; k++) {
      c.rotate(Math.PI / 4);
      c.lineWidth = 0.13;
      c.beginPath();
      c.moveTo(0.36, 0);
      c.lineTo(0.95, 0);
      c.stroke();
      c.lineWidth = 0.05;
      c.beginPath();
      c.arc(0, 0, 0.62, 0.2, 0.6);
      c.stroke();
      c.fillStyle = '#1b2522';
      c.beginPath();
      c.moveTo(1.0, -0.2);
      c.lineTo(1.3, -0.12);
      c.lineTo(1.3, 0.12);
      c.lineTo(1.0, 0.2);
      c.fill();
      c.fillStyle = '#c6b88c';
      c.fillRect(1.1, -0.05, 0.1, 0.1);
    }
    c.lineWidth = 0.08;
    c.beginPath();
    c.arc(0, 0, 0.36, 0, 7);
    c.stroke();
    c.restore();
  }
  // walls: shadow, front with cartouches, stones on both sides, black top
  const box = ([a, b, d, e]) => {
      const x = Math.min(a, d),
        y = Math.min(b, e),
        w = Math.abs(d - a),
        h = Math.abs(e - b);
      return { x, y, w, h, flat: w > h };
    },
    T = HALF + 0.06,
    F = 0.62;
  c.save();
  c.shadowColor = '#000';
  c.shadowBlur = 0.9 * S;
  c.shadowOffsetX = 0.25 * S;
  c.shadowOffsetY = 0.55 * S;
  c.fillStyle = '#000';
  for (const s of FIXED) {
    const b = box(s);
    c.fillRect(b.x - T, b.y - T, b.w + 2 * T, b.h + 2 * T);
  }
  c.restore();
  for (const s of FIXED) {
    const b = box(s);
    if (!b.flat) continue;
    const y = b.y + T;
    const g = c.createLinearGradient(0, y, 0, y + F);
    g.addColorStop(0, '#17443f');
    g.addColorStop(1, '#061514');
    c.fillStyle = g;
    c.fillRect(b.x, y, b.w, F);
    for (let k = b.x + 0.62; k < b.x + b.w - 0.5; k += 0.62) {
      const t = r();
      if (t < 0.4) cartouche(c, k, y + F / 2, 0.24, 0.48, r, '#ffd9a0', '#7e3d1c', '#c57a40');
      else if (t < 0.7) {
        c.fillStyle = '#9dff3c';
        for (let m = 0; m < 4; m++) {
          c.globalAlpha = 0.9 - m * 0.18;
          c.beginPath();
          c.arc(k, y + 0.12 + m * 0.13, 0.045, 0, 7);
          c.fill();
        }
        c.globalAlpha = 1;
      } else {
        c.strokeStyle = '#020808';
        c.lineWidth = 0.05;
        c.strokeRect(k - 0.12, y + 0.08, 0.24, F - 0.16);
      }
    }
    c.fillStyle = '#0009';
    c.fillRect(b.x, y, b.w, 0.1);
  }
  const stone = (X, Y, W, H, v) => {
    const j = () => (r() - 0.5) * 0.1;
    c.beginPath();
    c.moveTo(X + 0.04, Y + 0.02);
    c.lineTo(X + W * 0.5 + j(), Y + j() * 0.4);
    c.lineTo(X + W - 0.04, Y + 0.03);
    c.lineTo(X + W, Y + H * 0.6);
    c.lineTo(X + W - 0.08, Y + H);
    c.lineTo(X + W * 0.4 + j(), Y + H - 0.02);
    c.lineTo(X, Y + H - 0.05);
    c.closePath();
    const g = c.createLinearGradient(X, Y, X + W * 0.4, Y + H);
    g.addColorStop(0, `hsl(44 24% ${v}%)`);
    g.addColorStop(1, `hsl(40 24% ${v - 22}%)`);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = '#17140c';
    c.lineWidth = 0.035;
    c.stroke();
    if (Math.max(W, H) > 0.45) {
      c.strokeStyle = '#2a2415aa';
      c.lineWidth = 0.025;
      c.beginPath();
      c.moveTo(X + W * r(), Y);
      c.lineTo(X + W * (0.3 + r() * 0.4), Y + H * 0.5);
      c.lineTo(X + W * r(), Y + H);
      c.stroke();
    }
  };
  for (const s of FIXED) {
    const b = box(s),
      x = b.x - T,
      y = b.y - T,
      w = b.w + 2 * T,
      h = b.h + 2 * T;
    c.fillStyle = '#1b4a44';
    c.fillRect(x, y, w, h);
    for (const side of [0, 1])
      for (let k = 0, L = b.flat ? w : h; k < L;) {
        const l = Math.min(0.3 + r() * 0.75, L - k);
        if (r() < 0.86 && l > 0.12) {
          const d = 0.19 + r() * 0.05,
            v = 54 + r() * 14 - side * 14;
          b.flat ? stone(x + k, side ? y + h - d : y, l, d, v) : stone(side ? x + w - d : x, y + k, d, l, v);
        }
        k += l + 0.04;
      }
    c.fillStyle = '#070a0a';
    b.flat ? c.fillRect(x, y + h / 2 - 0.115, w, 0.23) : c.fillRect(x + w / 2 - 0.115, y, 0.23, h);
    c.fillStyle = '#5d6d66';
    b.flat ? c.fillRect(x, y + h / 2 - 0.115, w, 0.025) : c.fillRect(x + w / 2 - 0.115, y, 0.025, h);
  }
  // pylons where walls meet
  const knots = new Set();
  for (const [d, p, k, s] of WALLS)
    (d === 'h'
      ? [
          [p, s],
          [k, s],
        ]
      : [
          [p, k],
          [p, s],
        ]
    ).forEach((n) => knots.add(n.join()));
  for (const o of DOORS)
    (o.d === 'h'
      ? [
          [o.a, o.at],
          [o.a + 1, o.at],
        ]
      : [
          [o.at, o.a],
          [o.at, o.a + 1],
        ]
    ).forEach((n) => knots.add(n.join()));
  for (const k of knots) {
    const [i, j] = k.split(',').map(Number),
      x = Math.max(0.6, Math.min(BW - 0.6, gx(i))),
      y = gx(j),
      R = 0.62;
    const cut = (s, o = 0) => {
      const t = s * 0.38;
      c.beginPath();
      [
        [-s + t, -s],
        [s - t, -s],
        [s, -s + t],
        [s, s - t],
        [s - t, s],
        [-s + t, s],
        [-s, s - t],
        [-s, -s + t],
      ].forEach(([a, b]) => c.lineTo(x + a, y + b + o));
      c.closePath();
    };
    c.save();
    c.shadowColor = '#000';
    c.shadowBlur = 0.5 * S;
    c.shadowOffsetX = 0.15 * S;
    c.shadowOffsetY = 0.3 * S;
    c.fillStyle = '#4a412a';
    cut(R, 0.3);
    c.fill();
    c.restore();
    c.fillStyle = '#0c1413';
    c.fillRect(x - 0.1, y + R, 0.2, 0.28);
    const g = c.createLinearGradient(x - R, y - R, x + R, y + R);
    g.addColorStop(0, '#d2c59c');
    g.addColorStop(0.55, '#988a62');
    g.addColorStop(1, '#5d5338');
    c.fillStyle = g;
    cut(R);
    c.fill();
    c.strokeStyle = '#17140c';
    c.lineWidth = 0.05;
    c.stroke();
    c.strokeStyle = '#2f2816';
    c.lineWidth = 0.035;
    for (const [a, b, d, e] of [
      [-0.55, -0.2, -0.3, -0.32],
      [-0.3, -0.32, -0.28, -0.6],
      [0.56, 0.18, 0.34, 0.3],
      [0.34, 0.3, 0.2, 0.6],
    ]) {
      c.beginPath();
      c.moveTo(x + a, y + b);
      c.lineTo(x + d, y + e);
      c.stroke();
    }
    c.fillStyle = '#070a0a';
    c.fillRect(x - 0.115, y - R, 0.23, 2 * R);
    c.fillRect(x - R, y - 0.115, 2 * R, 0.23);
    pool(x, y, 1.5, 0.34);
    gem(c, x, y, 0.2);
  }
  // rubble and the sarcophagus
  for (const t of LIGHT) {
    c.save();
    c.translate(t.x, t.y);
    if (t.k === 'schutt')
      for (let k = 0; k < 13; k++) {
        const a = r() * 6.3,
          d = k > 1 ? (0.4 + r() * 0.6) * t.r : k * 0.3,
          s = (k < 2 ? 0.5 - k * 0.1 : 0.09 + r() * 0.17) * (t.r / 0.85),
          v = 40 + r() * 18;
        c.save();
        c.translate(Math.cos(a) * d, Math.sin(a) * d);
        c.rotate(r() * 3);
        c.shadowColor = '#000';
        c.shadowBlur = 0.25 * S;
        c.shadowOffsetY = 0.14 * S;
        c.fillStyle = `hsl(42 22% ${v - 16}%)`;
        c.beginPath();
        c.moveTo(-s, -s * 0.5);
        c.lineTo(-s * 0.2, -s);
        c.lineTo(s, -s * 0.45);
        c.lineTo(s * 0.7, s * 0.7);
        c.lineTo(-s * 0.7, s * 0.8);
        c.closePath();
        c.fill();
        c.shadowColor = '#0000';
        c.fillStyle = `hsl(44 24% ${v + 10}%)`;
        c.beginPath();
        c.moveTo(-s, -s * 0.5);
        c.lineTo(-s * 0.2, -s);
        c.lineTo(s, -s * 0.45);
        c.lineTo(s * 0.1, s * 0.05);
        c.closePath();
        c.fill();
        c.strokeStyle = '#1a160c';
        c.lineWidth = 0.03;
        c.stroke();
        c.restore();
      }
    else {
      const oct = (k, o = 0) => {
        c.beginPath();
        for (let a = 0; a < 8; a++) c.lineTo(Math.cos(((a + 0.5) * Math.PI) / 4) * k * 0.84, Math.sin(((a + 0.5) * Math.PI) / 4) * k + o);
        c.closePath();
      };
      c.shadowColor = '#000';
      c.shadowBlur = 0.9 * S;
      c.shadowOffsetY = 0.35 * S;
      c.fillStyle = '#5a5036';
      oct(t.r * 1.08, 0.16);
      c.fill();
      c.shadowColor = '#0000';
      for (const [k, a, b] of [
        [1.08, '#cfc297', '#6f6443'],
        [0.9, '#e0d4aa', '#8a7d57'],
        [0.74, '#1a3c38', '#081a18'],
      ]) {
        const g = c.createLinearGradient(-1, -1.6, 1, 1.6);
        g.addColorStop(0, a);
        g.addColorStop(1, b);
        c.fillStyle = g;
        oct(t.r * k);
        c.fill();
        c.strokeStyle = '#120f08';
        c.lineWidth = 0.05;
        c.stroke();
      }
      c.strokeStyle = '#3a321f';
      c.lineWidth = 0.035;
      for (let a = 0; a < 8; a++) {
        const A = (a + 0.5 + (r() - 0.5) * 0.5) * (Math.PI / 4);
        c.beginPath();
        c.moveTo(Math.cos(A) * t.r * 0.68, Math.sin(A) * t.r * 0.8);
        c.lineTo(Math.cos(A + 0.05) * t.r * 0.88, Math.sin(A + 0.05) * t.r * 1.03);
        c.stroke();
      }
      const lid = (k) => {
        c.beginPath();
        [
          [-0.3, -1.12],
          [0.3, -1.12],
          [0.62, -0.5],
          [0.38, 1.12],
          [-0.38, 1.12],
          [-0.62, -0.5],
        ].forEach(([a, b]) => c.lineTo(a * k, b * k));
        c.closePath();
      };
      const g = c.createLinearGradient(-0.6, 0, 0.6, 0);
      g.addColorStop(0, '#3d6a62');
      g.addColorStop(0.5, '#143632');
      g.addColorStop(1, '#071412');
      c.fillStyle = g;
      lid(1);
      c.fill();
      c.strokeStyle = '#8fa69a';
      c.lineWidth = 0.045;
      c.stroke();
      c.strokeStyle = '#010505';
      lid(0.8);
      c.stroke();
      cartouche(c, 0, 0.32, 0.3, 0.95, r, '#ffd9a0', '#7e3d1c', '#c57a40');
      gem(c, 0, -0.52, 0.2);
      c.strokeStyle = '#9dff3c';
      c.lineWidth = 0.04;
      c.beginPath();
      c.moveTo(-0.38, -0.3);
      c.lineTo(-0.27, 0.8);
      c.moveTo(0.38, -0.3);
      c.lineTo(0.27, 0.8);
      c.stroke();
    }
    c.restore();
  }
  const v = c.createRadialGradient(BW * 0.52, BH * 0.5, 6, BW * 0.52, BH * 0.5, 19);
  v.addColorStop(0, 'rgb(0 3 4/0)');
  v.addColorStop(1, 'rgb(0 3 4/.6)');
  c.fillStyle = v;
  c.fillRect(0, 0, BW, BH);
  grain(c, cv.width, cv.height, 0.22);
}

// --- figures, 64 x 64, light from the upper left, a green glow from the lower right ---
const rivets = (l) => l.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1" fill="#aeb8bb"/>`).join('');
/** Heavy armour: backpack, collar, chest, shoulders. */
const marine = (head, back = '', front = '', o = {}) =>
  `${back}<path d="M12 27l5-13h30l5 13v12H12z" fill="url(#pz)" stroke="#000"/><path d="M4 18l8-7 9 5 1 13-9 5-9-6z" fill="url(#pz)" stroke="#000"/><path d="M60 18l-8-7-9 5-1 13 9 5 9-6z" fill="url(#pz)" stroke="#000"/><circle cx="12.500" cy="21.500" r="4.600" fill="#020303" stroke="#5c676b"/><circle cx="51.500" cy="21.500" r="4.600" fill="#020303" stroke="#5c676b"/><path d="M8 66l5-20 12-6h14l12 6 5 20z" fill="url(#pz)" stroke="#000"/><path d="M18 45h28l-4 13-10 4-10-4z" fill="#0c1012" stroke="#48545a" stroke-width=".8"/><path d="M20 47l10 3v3l-7-1zM44 47l-10 3v3l7-1z" fill="url(#gold)"/><path d="M32 48l3 4-3 7-3-7z" fill="url(#gold)" stroke="#2b1c08" stroke-width=".6"/><path d="M20 42q12 8 24 0l-3-7H23z" fill="#050708" stroke="#566168" stroke-width=".8"/>${head}<path d="M-1 62Q-2 42 11 40q10 1 11 12l-4 14H0z" fill="url(#pz)" stroke="${o.trim || '#8c7a4c'}" stroke-width="2"/><path d="M65 62q1-20-12-22-10 1-11 12l4 14h18z" fill="url(#silber)" stroke="#e6eced" stroke-width="1.600"/><path d="M50 48l9 2M48 55l13 2" stroke="#5a666b" stroke-width="1"/>${rivets(
    [
      [5, 58],
      [8, 47],
      [16, 47],
      [59, 60],
      [48, 60],
    ],
  )}${front}<path d="M46 66q12-4 17-14" stroke="#9dff3c" stroke-opacity=".45" stroke-width="1.500" fill="none"/>`;
/** A helmet with a grille. */
const helm = (eye, o = '') =>
  `<path d="M20.500 30Q19 11 32 10t11.500 20l-1.500 7-4 6H26l-4-6z" fill="url(#helm)" stroke="#000" stroke-width="1.200"/><path d="M30 10h4l1 13-3 3-3-3z" fill="url(#silber)" stroke="#0a0d0e" stroke-width=".6"/><path d="M21 26l9 3 2 2 2-2 9-3-.5 5-8 1.500h-5l-8-1.500z" fill="#030405"/><path d="M22.500 27.500l7 2.500-.8 1.800-5.700-1zM41.500 27.500l-7 2.500.8 1.800 5.700-1z" fill="${eye}"/><path d="M22.500 27.500l7 2.500M41.500 27.500l-7 2.500" stroke="#fff" stroke-opacity=".5" stroke-width=".6"/><path d="M27.500 34h9l1.500 5-2.500 4h-7L26 39z" fill="#3b464b" stroke="#000" stroke-width=".8"/><path d="M29 36.500v5M31 36v6M33 36v6M35 36.500v5" stroke="#040606" stroke-width="1"/><path d="M22 34l3 6M42 34l-3 6" stroke="#6d797e" stroke-width="1.300"/>${o}`;
/** An armoured skull. */
const skull = (eyes, back = '', o = '') =>
  `${back}<path d="M6 66l5-14 13-6h16l13 6 5 14z" fill="#0b1413" stroke="#000"/><path d="M17 66q2-13 15-15 13 2 15 15" fill="none" stroke="url(#stahl)" stroke-width="2.600"/><path d="M23 66q1-8 9-9 8 1 9 9" fill="none" stroke="url(#stahl)" stroke-width="2.200"/><path d="M32 48v18" stroke="#6c7a74" stroke-width="3" stroke-dasharray="2.600 1"/><path d="M1 54l15-9 5 8-10 12H1zM63 54l-15-9-5 8 10 12h10z" fill="url(#stahl)" stroke="#050908"/><path d="M5 56l9-6M59 56l-9-6" stroke="#0a1210" stroke-width="1.200"/><path d="M16 27Q14 7 32 5q18 2 16 22l-3 9-4 3-2 12-7 3-7-3-2-12-4-3z" fill="url(#stahl)" stroke="#030605" stroke-width="1.300"/><path d="M32 5l3 9-3 11-3-11z" fill="#39453f" stroke="#0a100e" stroke-width=".7"/><path d="M19 15l7 6M45 15l-7 6M18 21l5 2M46 21l-5 2" stroke="#2c3833" stroke-width="1.200"/>${eyes}<path d="M32 31l-2.600 6h5.200z" fill="#050908"/><path d="M19 34l6 5M45 34l-6 5" stroke="#1c2723" stroke-width="1.500"/><path d="M25 41.500h14l-1.500 8-5.500 2.500-5.500-2.500z" fill="#0a110f"/><path d="M26.500 42v6M29.300 42v8M32 42v9M34.700 42v8M37.500 42v6" stroke="url(#stahl)" stroke-width="1.700"/><path d="M48 28q0 6-4 10" stroke="#9dff3c" stroke-opacity=".6" stroke-width="1.200" fill="none"/>${o}`;
const socket =
  '<path d="M18.500 24l11.500 4 .5 6-8 .5-3-4zM45.500 24L34 28l-.5 6 8 .5 3-4z" fill="#030706"/><circle cx="25.500" cy="30" r="5" fill="url(#hof)"/><circle cx="38.500" cy="30" r="5" fill="url(#hof)"/><path d="M22 28.500l6.500 2.300-.6 1.700-4.900-.8zM42 28.500l-6.500 2.300.6 1.700 4.900-.8z" fill="#dcff7a"/>';
const wasp = () =>
  `<path d="M32 44q9 3 8 11t-9 11" stroke="#0a100e" stroke-width="7.500" fill="none"/><path d="M32 44q9 3 8 11t-9 11" stroke="url(#stahl)" stroke-width="5" fill="none" stroke-dasharray="3 1.200"/><path d="M12 32Q-1 38 2 62l5-3q0-11 12-16zM52 32q13 6 10 30l-5-3q0-11-12-16z" fill="url(#stahl)" stroke="#040807"/><path d="M7 44l-3 14M57 44l3 14" stroke="#9dff3c" stroke-opacity=".7"/><path d="M8 33L13 12 26 3h12l13 9 5 21-10 9H18z" fill="url(#petrol)" stroke="#010404" stroke-width="1.200"/><path d="M26 3l2 11-9 12-6-14M38 3l-2 11 9 12 6-14M28 14h8" fill="none" stroke="#7fa79a" stroke-width="1"/><path d="M15 17l6 4M14 23l5 3M49 17l-6 4M50 23l-5 3" stroke="#b4f52f" stroke-width="1.600"/><path d="M20 31l5-10h14l5 10-5 11H25z" fill="url(#stahl)" stroke="#040807" stroke-width="1.200"/><circle cx="32" cy="31.500" r="8" fill="#030605"/><circle cx="32" cy="31.500" r="6.200" fill="url(#auge)"/><path d="M24 42l-3 9M29 43l-1 10M40 42l3 9" stroke="#8b9a92" stroke-width="1.800"/>`;
const beetle = (x, y, s, a = 0) =>
  `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><path d="M-9-4l-6-2-3-6M-10 1l-8 1-3 4M-8 7l-6 4-1 6M9-4l6-2 3-6M10 1l8 1 3 4M8 7l6 4 1 6" stroke="url(#stahl)" stroke-width="2.200" fill="none"/><path d="M-6-9l-2-7 5 4M6-9l2-7-5 4" fill="#a9b7b0"/><path d="M0-12Q10-11 11 1 9 13 0 16-9 13-11 1-10-11 0-12z" fill="url(#petrol)" stroke="#020505" stroke-width="1.400"/><path d="M-9-5Q0-10 9-5l-2 4H-7z" fill="url(#stahl)" stroke="#030605" stroke-width=".7"/><path d="M0 0v15M-8 5l5 3M8 5L3 8" stroke="#020505" stroke-width="1.500"/><path d="M-5 1v7M5 1v7" stroke="#b4f52f" stroke-width="1.900"/><circle cx="0" cy="-3.500" r="2" fill="#dcff7a"/></g>`;
const ART = {
  bombard: marine(
    helm('#ff5030', '<path d="M18 30l-1-12 4-6M46 30l1-12-4-6" stroke="url(#silber)" stroke-width="2.500" fill="none"/>'),
    '',
    '<path d="M-2 58l34-18 7 10L4 68z" fill="url(#waffe)" stroke="#000"/><path d="M-4 57l11-6 6 11-11 6z" fill="#14191b" stroke="#79868b"/><path d="M12 50l5 10M19 46l5 10" stroke="url(#gold)" stroke-width="2.500"/><circle cx="1" cy="60" r="3.500" fill="#000" stroke="#a1662e" stroke-width="1.300"/>',
    { trim: '#8c7a4c' },
  ),
  demolisher: marine(
    helm('#ff5030'),
    '<path d="M40 60L52 4" stroke="#0a0a0a" stroke-width="5"/><path d="M40 60L52 4" stroke="#7a6640" stroke-width="2.600"/>',
    '<path d="M36-1l25 6-4 16-25-6z" fill="url(#silber)" stroke="#000" stroke-width="1.200"/><path d="M42 1l-3.500 15M55 4l-3.500 15" stroke="url(#gold)" stroke-width="2.600"/><path d="M36 9l3 1M57 14l5 2-6 1 5 4M34 5l-5-2 4-2" stroke="#bfe9ff" stroke-width="1.200" fill="none"/>',
    { trim: '#7c8a90' },
  ),
  blademaster: marine(
    helm('#ff4030', '<path d="M22 12Q32 3 42 12l-3 5q-7-5-14 0z" fill="url(#gold)" stroke="#000" stroke-width=".8"/>'),
    '',
    '<path d="M39 58L59-2l5 5-16 58z" fill="#7fe01c" fill-opacity=".35"/><path d="M41 58L59 0l3 5-14 55z" fill="url(#klinge)" stroke="#071a02" stroke-width=".8"/><path d="M36 54l15 5" stroke="url(#gold)" stroke-width="3"/>',
    { trim: '#c29a4a' },
  ),
  headtaker: marine(
    '<path d="M17 36Q14 9 32 6t15 30l-4 9H21z" fill="#0d1112" stroke="#38434a"/><path d="M22 34q-2-19 10-20t10 20l-3 9-7 3-7-3z" fill="#020303"/><path d="M25 27l6 2.500-1 2-4.500-1zM39 27l-6 2.500 1 2 4.500-1z" fill="#ff5030"/><path d="M27 35h10l-1.500 6-3.500 2-3.500-2z" fill="#aab3b0"/><path d="M29 35v6M31 35v7M33 35v7M35 35v6" stroke="#030405" stroke-width=".9"/>',
    '',
    '<path d="M22 66L6 22l-2 13 10 31zM42 66l16-44 2 13-10 31z" fill="url(#silber)" stroke="#000"/><path d="M13 62l10-3M51 62l-10-3" stroke="url(#gold)" stroke-width="3"/>',
    { trim: '#6b757a' },
  ),
  gunner: marine(
    helm(
      '#ff5030',
      '<path d="M41 22l7-3 3 4-1 5-7 1z" fill="#1c2326" stroke="#7b888d" stroke-width=".8"/><circle cx="48.500" cy="23.500" r="2" fill="#ff5030"/>',
    ),
    '',
    '<path d="M-3 56l30-15 9 10L6 67z" fill="url(#waffe)" stroke="#000"/><path d="M4 54l19-9.500 5 6L10 60z" fill="#04222e"/><path d="M7 54.500l3 5M11.500 52l3 5M16 50l3 5M20.500 47.500l3 5" stroke="#8df1ff" stroke-width="2.600"/><circle cx="1" cy="60" r="4" fill="#c9fbff" stroke="#1f6f86" stroke-width="1.600"/>',
    { trim: '#a03a2a' },
  ),
  sergeant: marine(
    helm(
      '#ff4030',
      '<path d="M19 20Q19 7 32 6t13 14l-4-4q-9-5-18 0z" fill="url(#gold)" stroke="#000" stroke-width=".8"/><path d="M29 1h6l2 9-5 4-5-4z" fill="#a03a2a" stroke="#000" stroke-width=".8"/><path d="M21 13l3 4M43 13l-3 4M25 9l2 4M39 9l-2 4" stroke="#54380f"/>',
    ),
    '',
    '<path d="M6 66L1 12l5-8 5 8-1 54z" fill="url(#silber)" stroke="#000"/><path d="M6 8v52" stroke="#7fd4ff" stroke-width="1.500"/><path d="M-2 55h16" stroke="url(#gold)" stroke-width="4"/><path d="M38 66l2-14 15-6 7 4-2 7-10 3-2 6z" fill="url(#waffe)" stroke="#000"/><path d="M43 53l13-5 3 3-14 5z" fill="#04222e"/><path d="M46 52l2 4M50 50l2 4M54 49l2 3" stroke="#8df1ff" stroke-width="2"/>',
    { trim: '#c29a4a' },
  ),
  aegis: marine(
    helm('#ff5030'),
    '<path d="M50 60L58 6" stroke="#0a0a0a" stroke-width="5"/><path d="M50 60L58 6" stroke="#7a6640" stroke-width="2.600"/><path d="M51 0l13 2-2 13-13-2z" fill="url(#silber)" stroke="#000"/><path d="M54 3l-1.500 9M60 4l-1.500 9" stroke="#7fd4ff" stroke-width="1.500"/>',
    '<path d="M-3 24Q14 14 33 24v20q-2 16-18 24Q-1 60-3 44z" fill="url(#pz)" stroke="#000" stroke-width="1.500"/><path d="M0 26q14-8 30 0v18q-2 14-15 20Q2 58 0 44z" fill="none" stroke="url(#gold)" stroke-width="2.400"/><path d="M15 25v36M4 39h22" stroke="url(#silber)" stroke-width="3"/><path d="M15 32l6 7-6 9-6-9z" fill="url(#gold)" stroke="#2b1c08"/><path d="M4 30l5 3M26 30l-5 3M6 52l5-3M24 52l-5-3" stroke="#7d8a8f" stroke-width="1.200"/>',
    { trim: '#c29a4a' },
  ),
  breacher: marine(
    helm('#ff5030', '<path d="M17 32l1-15 5-5M47 32l-1-15-5-5" stroke="url(#silber)" stroke-width="3" fill="none"/>'),
    '<path d="M44 14h14v-13H44z" fill="url(#waffe)" stroke="#000"/><path d="M47 1v11M51 1v11M55 1v11" stroke="url(#kupfer)" stroke-width="2"/>',
    '<path d="M-3 60l32-13 6 9L4 69z" fill="url(#waffe)" stroke="#000"/><path d="M-3 53l22-9 3 5-22 9z" fill="#1a2225" stroke="#79868b"/><circle cx="0" cy="56" r="3" fill="#000" stroke="#a1662e" stroke-width="1.400"/><path d="M10 57l4 7M16 54l4 7" stroke="url(#gold)" stroke-width="2"/><path d="M44 50h13v13H44z" fill="#14191b" stroke="#c57a40" stroke-width="1.500"/><circle cx="50.500" cy="56.500" r="3.800" fill="#ff7a2a" stroke="#ffd29a"/>',
    { trim: '#8c7a4c' },
  ),
  disruptor: marine(
    '<path d="M17 37Q13 9 32 5t15 32l-4 8H21z" fill="#141a1c" stroke="#4b585e"/><path d="M22 35q-2-20 10-21t10 21l-3 8-7 3-7-3z" fill="#020303"/><path d="M24 24h16v7H24z" fill="#0c2f3b" stroke="#7b888d" stroke-width=".8"/><path d="M26 27.500h4M34 27.500h4" stroke="#8df1ff" stroke-width="2.200"/><path d="M27 35h10l-1.500 6-3.500 2-3.500-2z" fill="#3b464b" stroke="#000" stroke-width=".7"/>',
    '<path d="M50 24V-1M55 24V5M46 24V8" stroke="#8c9a93" stroke-width="1.600"/><circle cx="50" cy="1" r="2.200" fill="#8df1ff"/><path d="M42 12h18v9H42z" fill="url(#waffe)" stroke="#000"/>',
    '<path d="M-2 58l33-14 4 6L3 65z" fill="url(#waffe)" stroke="#000"/><path d="M12 47l10-4 2 3-10 5z" fill="#0b1012" stroke="#7b888d" stroke-width=".8"/><path d="M14 56l3 9 5-2-2-10z" fill="#1c2326" stroke="#000"/>',
    { trim: '#6b757a' },
  ),
  slayer: marine(
    helm('#ff5030', '<path d="M18 31l-1-13 5-6M46 31l1-13-5-6" stroke="url(#silber)" stroke-width="2.500" fill="none"/>'),
    '<path d="M40 1h20v18H40z" fill="url(#waffe)" stroke="#000"/><path d="M43 6h14M43 11h14" stroke="#79868b"/>',
    '<path d="M-3 52l38-11 5 14L1 69z" fill="url(#waffe)" stroke="#000" stroke-width="1.200"/><path d="M-4 54l10-3 4 12-10 3z" fill="#0b0f10" stroke="#8c9a9f"/><circle cx="-1" cy="60" r="2.800" fill="#000" stroke="#ff9b4a"/><path d="M27 52Q44 72 56 52t4-34" fill="none" stroke="#2b1c08" stroke-width="7"/><path d="M27 52Q44 72 56 52t4-34" fill="none" stroke="url(#gold)" stroke-width="5" stroke-dasharray="2.400 1.200"/><path d="M14 48l4 13M21 46l4 13" stroke="#5c676b" stroke-width="1.500"/>',
    { trim: '#a03a2a' },
  ),
  marksman: marine(
    helm(
      '#ff5030',
      '<path d="M34 25h9l3 2v4l-3 2h-9z" fill="#14191b" stroke="#8c9a9f"/><circle cx="43" cy="29" r="2.300" fill="#ff5030"/>',
    ),
    '<path d="M10 14Q32 1 54 14l8 52H2z" fill="#1d2620" stroke="#000"/>',
    '<path d="M-1 66L56 5l4 3-52 60z" fill="url(#waffe)" stroke="#000"/><path d="M55 6l6-7 3 3-6 7z" fill="#0b0f10" stroke="#79868b"/><path d="M27 32l12-13 4 4-12 13z" fill="#0b1012" stroke="#8c9a9f"/><circle cx="41" cy="21" r="2.300" fill="#8df1ff"/><path d="M20 45l8 8-5 6-8-8z" fill="#1c2326" stroke="#000"/>',
    { trim: '#7c8a90' },
  ),
  warrior: skull(socket),
  scarab: beetle(20, 18, 0.86, -16) + beetle(45, 24, 0.86, 18) + beetle(29, 45, 0.98, 4),
  macro: wasp(),
  crawler:
    '<path d="M15 36L-1 24l1 38 7-4-1-18 11 8zM49 36l16-12-1 38-7-4 1-18-11 8z" fill="url(#stahl)" stroke="#040807"/><path d="M5 35L3 54M59 35l2 19" stroke="#0a1210" stroke-width="1.400"/><path d="M20 46l-6 20M27 48l-3 18M44 46l6 20M37 48l3 18" stroke="url(#stahl)" stroke-width="3.400"/><path d="M17-1h9v24h-9zM38-1h9v24h-9z" fill="url(#waffe)" stroke="#000"/><path d="M19.500 0h4v14h-4zM40.500 0h4v14h-4z" fill="#b4f52f"/><path d="M19 4h5M19 8h5M40 4h5M40 8h5" stroke="#10240a" stroke-width="1.300"/><path d="M6 37l6-16 11-6h18l11 6 6 16-9 12-17 5-17-5z" fill="url(#petrol)" stroke="#010404" stroke-width="1.300"/><path d="M12 21l10 9M23 15l3 12M52 21l-10 9M41 15l-3 12M6 37l14 0M58 37H44" stroke="#7fa79a" stroke-width="1" fill="none"/><path d="M19 36l6-9h14l6 9-6 11H25z" fill="url(#stahl)" stroke="#030605" stroke-width="1.200"/><circle cx="32" cy="36" r="6.800" fill="#030605"/><circle cx="32" cy="36" r="5" fill="url(#auge)"/><circle cx="14" cy="36" r="2.600" fill="#dcff7a"/><circle cx="50" cy="36" r="2.600" fill="#dcff7a"/>',
};
export const lin = (id, s, more = 'x2=".6" y2="1"') =>
  `<linearGradient id="${id}" ${more}>${s.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const rad = (id, s, more = '') =>
  `<radialGradient id="${id}" ${more}>${s.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</radialGradient>`;
export const DEFS =
  rad('auge', [
    [0, '#fbffd2'],
    [0.35, '#c4ff3e'],
    [1, '#2f7a0a'],
  ]) +
  rad('hof', [
    [0, '#b4f52f', 0.7],
    [1, '#b4f52f', 0],
  ]) +
  lin('stahl', [
    [0, '#d5ded8'],
    [0.35, '#8c9a93'],
    [0.75, '#46534d'],
    [1, '#1d2623'],
  ]) +
  lin('petrol', [
    [0, '#3c736a'],
    [0.4, '#163c38'],
    [1, '#04110f'],
  ]) +
  lin('pz', [
    [0, '#56636a'],
    [0.25, '#232b2f'],
    [0.7, '#0f1416'],
    [1, '#050708'],
  ]) +
  lin('helm', [
    [0, '#6b7980'],
    [0.35, '#283136'],
    [1, '#06090a'],
  ]) +
  lin('silber', [
    [0, '#eff3f3'],
    [0.4, '#9ba6aa'],
    [1, '#444f54'],
  ]) +
  lin('waffe', [
    [0, '#76838a'],
    [0.35, '#2b3438'],
    [1, '#070a0b'],
  ]) +
  lin('gold', [
    [0, '#efd18a'],
    [0.5, '#a87c34'],
    [1, '#54380f'],
  ]) +
  lin('kupfer', [
    [0, '#e79a5c'],
    [1, '#6b3115'],
  ]) +
  lin(
    'klinge',
    [
      [0, '#f4ffd0'],
      [0.5, '#a4f02a'],
      [1, '#3f8a0a'],
    ],
    'x2="1" y2=".3"',
  ) +
  rad(
    'gdw',
    [
      [0, '#5c707d'],
      [0.6, '#22303a'],
      [1, '#080d11'],
    ],
    'cy=".28" r=".8"',
  ) +
  rad(
    'gnec',
    [
      [0, '#4a7a1a'],
      [0.55, '#14331a'],
      [1, '#030b08'],
    ],
    'cy=".28" r=".8"',
  ) +
  rad('schein', [
    [0, '#9dff3c', 0.55],
    [1, '#9dff3c', 0],
  ]) +
  rad('scheindw', [
    [0, '#cfe8f7', 0.6],
    [1, '#9fd8ff', 0],
  ]) +
  '<clipPath id="rund"><circle cx="32" cy="32" r="30"/></clipPath>' +
  Object.entries(ART)
    .map(([k, v]) => `<symbol id="f-${k}" viewBox="0 0 64 64">${v}</symbol>`)
    .join('');
/** One figure as a picture of its own. */
export const figure = (kind) => ART[kind];
