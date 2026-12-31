import { useEffect, useRef } from 'preact/hooks';
import { useStored } from './common.ts';
import { Logo, ThemeIcon } from './icons.tsx';

type Paint = (c: HTMLCanvasElement, light: boolean) => Promise<unknown>;
/** Night at the campfire, where a story starts. */
const campfire: Paint = async (c, light) => {
  const { paintScene } = await import('./paint/scenes.js');
  const q = Math.min(1.5, devicePixelRatio || 1);
  c.width = Math.round(c.clientWidth * q);
  c.height = Math.round(c.clientHeight * q);
  paintScene(c, c.width, c.height, 1, light);
};
/** A dungeon with the party in it. */
const dungeon: Paint = async (c) => {
  const [{ paintBoard }, { FACES }] = await Promise.all([import('./paint/board.js'), import('./paint/faces.js')]);
  const square = c.clientWidth > 700 ? 56 : 40;
  paintBoard(c, 'vorn', square);
  const party: [string, string, number, number][] = [
    ['Goblin', '#c4452c', 15.4, 6.4],
    ['Zwerg', '#6f8fb8', 11.2, 7.2],
    ['Elf', '#6f8fb8', 13.3, 7.8],
    ['Barbar', '#6f8fb8', 12, 9],
  ];
  for (const [name, ring, x, y] of party) {
    const img = new Image(100, 100);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 100 100"><clipPath id="r"><circle cx="50" cy="50" r="43"/></clipPath><circle cx="50" cy="50" r="49" fill="#0b0808"/><circle cx="50" cy="50" r="44" fill="${ring}" stroke="#dfeaf6" stroke-width="5"/><g clip-path="url(#r)"><g transform="translate(7 10) scale(.86)">${FACES[name]}</g></g></svg>`;
    img.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
    await img.decode();
    c.getContext('2d')!.drawImage(img, x * square, y * square, 1.9 * square, 1.9 * square);
  }
};
/** The tomb from above, with whoever wakes in it. Its canvas is drawn in inches. */
const tomb: Paint = async (c) => {
  const { paintBoard, DEFS, figure } = await import('./paint/tomb.js');
  const inch = c.clientWidth > 700 ? 44 : 32;
  paintBoard(c, inch);
  const there: [string, string, number, number][] = [
    ['crawler', '#8fdc2e', 12.6, 8.2],
    ['warrior', '#8fdc2e', 9.6, 6.6],
    ['blademaster', '#b9d8ea', 11.6, 14.6],
    ['bombard', '#b9d8ea', 15.4, 14.2],
  ];
  for (const [kind, ring, x, y] of there) {
    const img = new Image(64, 64);
    const ground = ring === '#8fdc2e' ? 'gnec' : 'gdw';
    img.src =
      'data:image/svg+xml,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 64 64"><defs>${DEFS}</defs><circle cx="32" cy="32" r="30" fill="url(#${ground})"/><g clip-path="url(#rund)">${figure(kind)}</g><circle cx="32" cy="32" r="30" fill="none" stroke="${ring}" stroke-width="2.5"/></svg>`,
      );
    await img.decode();
    c.getContext('2d')!.drawImage(img, x, y, 3, 3);
  }
};
/** Every game that can be played here. One more is one more line. */
const GAMES: { name: string; text: string; href: string; look: string; paint: Paint }[] = [
  { name: 'Dungeons & Dragons', text: 'Dein Held, dein Würfel, eure Geschichte', href: '/?spiel=dnd', look: 'dnd', paint: campfire },
  { name: 'HeroQuest', text: 'Brett, Lebenspunkte und die Monster', href: '/heroquest', look: 'hq', paint: dungeon },
  { name: 'Kill Team', text: 'Gruftwelt: dein Trupp gegen die Necrons', href: '/killteam', look: 'kt', paint: tomb },
];
function Picture({ paint, light }: { paint: Paint; light: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => void paint(ref.current!, light).catch(() => {}), [light]);
  return <canvas ref={ref} aria-hidden="true" />;
}

export function Games() {
  const [light, setLight] = useStored('hell', false);
  return (
    <main class={'sp spiele' + (light ? ' light' : '')}>
      <div class="top">
        <span class="marke">
          <Logo />
          <b>Roll with It</b>
        </span>
        <button class="ib" aria-label={light ? 'Dunkle Ansicht' : 'Helle Ansicht'} onClick={() => setLight(!light)}>
          <ThemeIcon />
        </button>
      </div>
      <h1>Was spielt ihr?</h1>
      <nav>
        {GAMES.map((g) => (
          <a key={g.name} class={g.look} href={g.href}>
            <Picture paint={g.paint} light={light} />
            <span>
              {g.name}
              <small>{g.text}</small>
            </span>
          </a>
        ))}
      </nav>
      <a class="link" href="/karten">
        Eigene Karten für HeroQuest
      </a>
      <a class="link" href="/leitung">
        Ich leite den Abend
      </a>
    </main>
  );
}
