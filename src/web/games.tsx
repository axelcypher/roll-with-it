import { D20Icon, Logo, ThemeIcon } from './icons.tsx';
import { useStored } from './common.ts';

const BoardIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 5H21V19H3ZM3 10H9V5M9 10V14M9 19V16M13 10H21M13 10V19" />
    <path d="M17 13.500V16.500" stroke-linecap="round" stroke-width="2.600" />
  </svg>
);
/** Every game that can be played here. One more is one more line. */
const GAMES = [
  { name: 'Dungeons & Dragons', text: 'Dein Held, dein Würfel, eure Geschichte', href: '/?spiel=dnd', icon: D20Icon },
  { name: 'HeroQuest', text: 'Brett, Lebenspunkte und die Monster', href: '/heroquest', icon: BoardIcon },
];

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
          <a key={g.name} href={g.href}>
            <g.icon />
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
