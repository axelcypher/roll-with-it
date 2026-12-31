/** Wood, leather, parchment and fittings for the page of Blood Bowl, as pictures in CSS variables. */
import { nem, skull } from './bowl.js';
const rivet = (x, y, r = 2.6, h = '#fff3c4', d = '#5c3606') =>
  `<circle cx="${x}" cy="${y + 0.8}" r="${r + 0.7}" fill="#0007"/><circle cx="${x}" cy="${y}" r="${r}" fill="${d}"/><circle cx="${x - 0.5}" cy="${y - 0.7}" r="${r * 0.55}" fill="${h}"/>`;
export function ornament() {
  const set = (n, u) => document.documentElement.style.setProperty('--' + n, `url("${u}")`);
  const svg = (w, h, s) =>
    'data:image/svg+xml,' +
    encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${s}</svg>`);
  const draw = (w, h, f, typ = 'image/jpeg') => {
    const c = document.createElement('canvas');
    c.width = w * 2;
    c.height = h * 2;
    const g = c.getContext('2d');
    g.scale(2, 2);
    let s = 11;
    f(g, () => (s = (s * 16807) % 2147483647) / 2147483647);
    return c.toDataURL(typ, 0.82);
  };
  const fade = (id, a, b, c) =>
    `<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset=".45" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
  // a plate with cut corners, stretched in nine parts
  const plate = (a, b, c, rand, licht, nh, nd) =>
    svg(
      72,
      56,
      `<defs>${fade('v', a, b, c)}</defs><path d="M12 3H60L69 12V46L60 55H12L3 46V12Z" fill="#0008"/><path d="M12 1H60L70 11V43L60 53H12L2 43V11Z" fill="url(#v)" stroke="${rand}" stroke-width="2"/><path d="M13 4.5H59L66.500 12V42L59 49.500H13L5.500 42V12Z" fill="none" stroke="${licht}" stroke-width="1.300"/><path d="M14 8.500H58L62.500 13V41L58 45.500H14L9.500 41V13Z" fill="none" stroke="${rand}" stroke-opacity=".38" stroke-width="1"/>${[
        [12, 11],
        [60, 11],
        [12, 43],
        [60, 43],
      ]
        .map((n) => rivet(n[0], n[1], 2.7, nh, nd))
        .join('')}`,
    );
  set('messing', plate('#ffe99c', '#f2b93d', '#b26c12', '#2b1503', '#fff6cf', '#fffbe2', '#7a470a'));
  set('eisen', plate('#6d6f68', '#3f423c', '#1f211c', '#080906', '#a3a69a88', '#e4e6da', '#191a16'));
  // fittings for the four corners of a panel
  const corner = `<path d="M0 0H46L40 9H20Q9 9 9 20V40L0 46Z" fill="#0009" transform="translate(1.500 2)"/><path d="M0 0H46L40 9H20Q9 9 9 20V40L0 46Z" fill="#6b5a38"/><path d="M0 0H46L44.500 2.500H2.500V44.500L0 46Z" fill="#c9a659"/><path d="M12 12L25 14 18 18 14 25Z" fill="#c9a659"/>${rivet(6, 6, 3, '#ffeab0', '#3a2a10')}${rivet(33, 5, 2, '#ffeab0', '#3a2a10')}${rivet(5, 33, 2, '#ffeab0', '#3a2a10')}`;
  [
    ['ol', 0],
    ['or', 90],
    ['ur', 180],
    ['ul', 270],
  ].forEach(([n, w]) => set('w-' + n, svg(48, 48, `<g transform="rotate(${w} 24 24)">${corner}</g>`)));
  // iron fence, chain, band of studs
  set(
    'zaun',
    svg(
      30,
      26,
      `<path d="M15 0L20 10 17.500 13V20H12.500V13L10 10Z" fill="#0a0b08"/><path d="M15 1.500L18.500 10 15 13Z" fill="#85887c"/><path d="M15 1.500L11.500 10 15 13Z" fill="#4c4f47"/><path d="M13.200 13h3.600v8h-3.600z" fill="#4c4f47"/><path d="M0 9L2.500 13 0 15ZM30 9L27.500 13 30 15Z" fill="#6b6e63"/><path d="M0 15H30V26H0Z" fill="#0a0b08"/><path d="M0 16H30V24H0Z" fill="#4a4d45"/><path d="M0 16H30V17.500H0Z" fill="#94978a"/><path d="M0 22.500H30V24H0Z" fill="#22241f"/>${rivet(15, 20, 2.3, '#dfe1d4', '#1b1c18')}`,
    ),
  );
  const link = (q) =>
    q
      ? `<ellipse cx="9" cy="6" rx="7.500" ry="4" fill="none" stroke="#0a0b08" stroke-width="4"/><ellipse cx="9" cy="6" rx="7.500" ry="4" fill="none" stroke="#8b8e81" stroke-width="2.200"/><path d="M15.500 6H26.500" stroke="#0a0b08" stroke-width="5" stroke-linecap="round"/><path d="M16 5.500H26" stroke="#b9bcae" stroke-width="2.400" stroke-linecap="round"/>`
      : '';
  set('kette', svg(24, 12, link(1) + `<g transform="translate(24)">${link(1)}</g>`));
  set('ketteh', svg(12, 24, `<g transform="matrix(0 1 1 0 0 0)">${link(1)}<g transform="translate(24)">${link(1)}</g></g>`));
  set('zier', svg(200, 16, `<path d="M0 6.500H200V9.500H0Z" fill="#8a6d35"/><path d="M0 6.500H200V7.500H0Z" fill="#e3bd66"/>`));
  set(
    'knauf',
    svg(
      46,
      20,
      `<path d="M0 8.500L12 6V14L0 11.500ZM46 8.500L34 6V14L46 11.500Z" fill="#c9a659"/><path d="M23 0L26 5 32 3 31 9 37 10 31 11 32 17 26 15 23 20 20 15 14 17 15 11 9 10 15 9 14 3 20 5Z" fill="#c9a659"/><circle cx="23" cy="10" r="5" fill="#3a2a10"/><ellipse cx="23" cy="10" rx="4" ry="2.600" fill="#e3bd66"/>`,
    ),
  );
  // cloth for names and headings
  const cloth = (a, b, c) =>
    `<defs>${fade('t', a, b, c)}</defs><path d="M0 4H94L82 19 94 34H0Z" fill="#0008" transform="translate(0 2)"/><path d="M0 2H94L82 17.500 94 33H0Z" fill="url(#t)"/><path d="M0 5.500H86M0 29.500H86" stroke="#f0c766" stroke-width="1.800"/><path d="M0 8.200H84M0 26.800H84" stroke="#0004" stroke-width="1" stroke-dasharray="4 3"/><path d="M12 2Q16 18 11 33L17 33Q21 18 18 2ZM58 2Q53 16 58 33L62 33Q59 18 63 2Z" fill="#0002"/>`;
  for (const [n, f] of [
    ['tb', ['#d8443c', '#a82622', '#701314']],
    ['tn', ['#25a39f', '#127573', '#084a4c']],
    ['tg', ['#6d4a24', '#4b3016', '#2e1b0a']],
  ]) {
    set(n + 'r', svg(96, 38, cloth(...f)));
    set(n + 'l', svg(96, 38, `<g transform="matrix(-1 0 0 1 96 0)">${cloth(...f)}</g>`));
  }
  // awning over the dugout
  for (const [n, a, b] of [
    ['mb', '#b32a27', '#7a1718'],
    ['mn', '#168a87', '#0a5153'],
  ])
    set(
      n,
      svg(
        44,
        24,
        `<path d="M0 0H22V13Q22 22 11 22T0 13Z" fill="${a}"/><path d="M22 0H44V13Q44 22 33 22T22 13Z" fill="#eadfbf"/><path d="M0 0H44V5H0Z" fill="#0005"/><path d="M0 13Q0 22 11 22T22 13Q22 19 11 19T0 13Z" fill="${b}"/><path d="M22 13Q22 22 33 22T44 13Q44 19 33 19T22 13Z" fill="#b3a57f"/>`,
      ),
    );
  set(
    'schild',
    svg(
      56,
      44,
      `<defs>${fade('s', '#fbf2d8', '#e2d3ac', '#ad9868')}</defs><path d="M4 4Q28 9 52 4V24Q50 37 28 43 6 37 4 24Z" fill="#0008" transform="translate(0 1)"/><path d="M4 2Q28 7 52 2V23Q50 35 28 41 6 35 4 23Z" fill="url(#s)" stroke="#231506" stroke-width="2"/><path d="M7 5.500Q28 9.500 49 5.500V23Q47 32.500 28 37.800 9 32.500 7 23Z" fill="none" stroke="#8d7338" stroke-width="1.200"/>`,
    ).replace('%3Csvg', '%3Csvg%20preserveAspectRatio%3D%22none%22'),
  );
  set(
    'holz',
    draw(360, 120, (g, r) => {
      for (let i = 0; i < 4; i++) {
        const y = i * 30,
          k = 66 + r() * 14;
        g.fillStyle = `rgb(${k + 12},${k * 0.62},${k * 0.32})`;
        g.fillRect(0, y, 360, 30);
        for (let j = 0; j < 34; j++) {
          const a = y + 1 + r() * 27,
            p = 1 + ((r() * 3) | 0),
            h = 1 + r() * 2.4;
          g.strokeStyle = r() < 0.6 ? `rgba(24,10,2,${0.12 + r() * 0.3})` : `rgba(214,150,84,${0.05 + r() * 0.14})`;
          g.lineWidth = 0.5 + r() * 1.1;
          g.beginPath();
          for (let x = 0; x <= 360; x += 12) g.lineTo(x, a + Math.sin((x / 360) * 6.2832 * p + j) * h);
          g.stroke();
        }
        const kx = 40 + r() * 280,
          ky = y + 15;
        for (let e = 5; e > 0; e--) {
          g.strokeStyle = 'rgba(26,11,3,.55)';
          g.lineWidth = 1;
          g.beginPath();
          g.ellipse(kx, ky, e * 2.6, e * 1.5, 0, 0, 7);
          g.stroke();
        }
        g.fillStyle = '#120702';
        g.fillRect(0, y + 28, 360, 2);
        g.fillStyle = '#d6995533';
        g.fillRect(0, y, 360, 1);
        const fx = 60 + r() * 240;
        g.fillStyle = '#120702cc';
        g.fillRect(fx, y, 1.6, 28);
        for (const n of [-7, 8]) {
          g.fillStyle = '#0b0603';
          g.beginPath();
          g.arc(fx + n, y + 8, 1.7, 0, 7);
          g.arc(fx + n, y + 21, 1.7, 0, 7);
          g.fill();
        }
      }
    }),
  );
  const leather = (grund, hell, dunkel) =>
    draw(240, 240, (g, r) => {
      g.fillStyle = grund;
      g.fillRect(0, 0, 240, 240);
      for (let i = 0; i < 2600; i++) {
        const x = r() * 240,
          y = r() * 240,
          R = 1 + r() * 2.6;
        g.strokeStyle = r() < 0.5 ? hell : dunkel;
        g.lineWidth = 0.7;
        g.beginPath();
        g.arc(x, y, R, r() * 6, r() * 6 + 2.4);
        g.stroke();
      }
      for (let i = 0; i < 9; i++) {
        let x = 20 + r() * 170,
          y = 20 + r() * 190;
        const l = 12 + r() * 26,
          w = r() * 6;
        g.strokeStyle = dunkel;
        g.lineWidth = 1.3;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(w) * l, y + Math.sin(w) * l * 0.6);
        g.stroke();
        g.strokeStyle = hell;
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(x, y + 1.4);
        g.lineTo(x + Math.cos(w) * l, y + Math.sin(w) * l * 0.6 + 1.4);
        g.stroke();
      }
    });
  set('leder-d', leather('#1b2018', '#5d664a30', '#05070566'));
  set('leder-h', leather('#dccda2', '#fff8dd66', '#7d653226'));
  // parchment with a frayed edge
  set(
    'pergament',
    draw(
      320,
      120,
      (g, r) => {
        const P = [],
          K = (x1, y1, x2, y2, n) => {
            for (let i = 0; i < n; i++)
              P.push([x1 + ((x2 - x1) * i) / n + (r() - 0.5) * 3.4, y1 + ((y2 - y1) * i) / n + (r() - 0.5) * 4.2]);
          };
        K(5, 5, 315, 5, 46);
        K(315, 5, 315, 113, 18);
        K(315, 113, 5, 113, 46);
        K(5, 113, 5, 5, 18);
        const line = (d) => {
          g.beginPath();
          P.forEach((p) => g.lineTo(p[0], p[1] + d));
          g.closePath();
        };
        line(3);
        g.fillStyle = '#0009';
        g.fill();
        line(0);
        g.fillStyle = '#e9d9ae';
        g.fill();
        g.save();
        g.clip();
        for (let i = 0; i < 14; i++) {
          const x = r() * 320,
            y = r() * 120,
            R = 14 + r() * 40,
            e = g.createRadialGradient(x, y, 0, x, y, R);
          e.addColorStop(0, `rgba(${r() < 0.5 ? '150,104,44' : '255,246,214'},.2)`);
          e.addColorStop(1, 'rgba(150,104,44,0)');
          g.fillStyle = e;
          g.fillRect(x - R, y - R, 2 * R, 2 * R);
        }
        for (let i = 0; i < 420; i++) {
          g.strokeStyle = `rgba(110,72,26,${0.05 + r() * 0.12})`;
          g.lineWidth = 0.6;
          const x = r() * 320,
            y = r() * 120;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + 4 + r() * 9, y + (r() - 0.5) * 2);
          g.stroke();
        }
        line(0);
        g.lineWidth = 9;
        g.strokeStyle = 'rgba(122,76,24,.3)';
        g.stroke();
        g.lineWidth = 3;
        g.strokeStyle = 'rgba(74,40,10,.75)';
        g.stroke();
        g.restore();
      },
      'image/png',
    ),
  );
}
const WP = 'M10 12Q30 18 50 8 70 18 90 12V56Q88 90 50 108 12 90 10 56Z';
/** The coat of arms of a side. */
export const crest = (
  t,
) => `<svg class="crest" viewBox="-14 -6 128 120" aria-hidden="true"><defs><clipPath id="wc-${t}"><path d="${WP}"/></clipPath></defs>${
  t === 'b'
    ? `<path d="M14 26Q-12 18-10-6 2 14 26 14ZM86 26Q112 18 110-6 98 14 74 14Z" fill="#efe2bf" stroke="#1c1006" stroke-width="3.500"/>`
    : `<path d="M12 30L-12 14-6 34-13 40-4 50-10 58 12 66ZM88 30L112 14 106 34 113 40 104 50 110 58 88 66Z" fill="#e9b53c" stroke="#1c1006" stroke-width="3.500"/><path d="M12 42L-4 34M12 54L-3 50M88 42L104 34M88 54L103 50" stroke="#8a5a10" stroke-width="3"/>`
}
 <path d="${WP}" fill="#1c1006" stroke="#1c1006" stroke-width="13" stroke-linejoin="round"/><path d="${WP}" fill="#c9a24c" stroke="#d8b25a" stroke-width="7" stroke-linejoin="round"/><g clip-path="url(#wc-${t})">${
   t === 'b'
     ? `<path d="M0 0H50V56H0ZM50 56H100V112H50Z" fill="#c22f2a"/><path d="M50 0H100V56H50ZM0 56H50V112H0Z" fill="#f0e4c6"/><path d="M50 0H100V112H50Z" fill="#0002"/><path d="M27 32H73Q72 58 56 63V76L68 86V91H32V86L44 76V63Q28 58 27 32Z" fill="#f4bf3f" stroke="#1c1006" stroke-width="4" stroke-linejoin="round"/><path d="M56 34H70Q69 54 57 59Z" fill="#a9690f"/><path d="M33 38H44" stroke="#fff3c0" stroke-width="4" stroke-linecap="round"/>`
     : `<path d="M0 0H100V112H0Z" fill="#137f7c"/>${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => `<path d="M50 54L44-20H56Z" fill="#e9b53c" opacity=".55" transform="rotate(${i * 30} 50 54)"/>`).join('')}<path d="M50 0H100V112H50Z" fill="#0002"/><g transform="translate(5 10) scale(.9)">${nem('#0c4d50', '#f0bd45') + skull}</g>`
 }</g>
 ${[
   [14, 20],
   [86, 20],
   [50, 105],
 ]
   .map((n) => rivet(n[0], n[1], 3.6, '#fff3c4', '#4a2d08'))
   .join('')}</svg>`;
/** A re-roll as a coin, or the hole where one was. */
export const coin = (on) =>
  `<svg viewBox="0 0 40 40">${on ? `<circle cx="20" cy="21.500" r="18" fill="#0008"/><circle cx="20" cy="20" r="18" fill="#7a470a"/><circle cx="20" cy="20" r="16" fill="#f2b93d"/><path d="M20 4A16 16 0 0 1 36 20H33A13 13 0 0 0 20 7Z" fill="#fff0b0"/><path d="M28 14A10 10 0 1 0 30 22" fill="none" stroke="#3d2205" stroke-width="4.200"/><path d="M31 6V17H20Z" fill="#3d2205"/>` : `<circle cx="20" cy="20" r="17" fill="#0c0603"/><circle cx="20" cy="20" r="16" fill="none" stroke="#a4713f" stroke-width="2" stroke-dasharray="5 4"/>`}</svg>`;

const TABS = {
  field: '<path d="M3 5H21V19H3ZM12 5V19M3 9.500H6V14.500H3M21 9.500H18V14.500H21"/>',
  bank: '<path d="M4 20V11Q4 3 12 3T20 11V20H15V13H9V20ZM12 3V9M9 13H15"/>',
  log: '<path d="M7 4H20Q18 6 18 8V18Q18 21 15 21H5Q8 20 8 17V7Q8 4 5 4 3 4 3 7H8M11 9H15M11 13H15"/>',
  more: '<path d="M12 1L14 6 19 4 18 9 23 12 18 14.500 19 20 14 18 12 23 10 18 5 20 6 14.500 1 12 6 9 5 4 10 6Z"/><circle cx="12" cy="12" r="2.500"/>',
};
export const tabSign = (k) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">${TABS[k]}</svg>`;
