/** What a hero can do, for the players and the DM: always there to read, and what is used up can be ticked. */
import { type Ability, EXPANSION, HEROES, type Hero, heroOf } from '../shared/quest-heroes.ts';
import { type Fig, RANGER } from '../shared/quest.ts';
import type { Act } from './quest-parts.tsx';
import './quest-heroes.css';

const Text = ({ a }: { a: Ability }) => (
  <span>
    <strong>{a.name}</strong>
    {a.card && a.card !== a.name && <i lang="en"> {a.card}</i>}
    <small>{a.text}</small>
  </span>
);
const About = ({ h }: { h: Hero }) => (
  <>
    {h.start && <p class="still">Zu Beginn: {h.start}.</p>}
    {h.limits && <p class="still">{h.limits}</p>}
    {h.unsure && <p class="still">{h.unsure}</p>}
  </>
);

/** `once`: what is ticked stays ticked, because only the DM gives it back. */
export function Abilities({ f, act, once }: { f: Fig; act: Act; once?: boolean }) {
  const h = HEROES[heroOf(f)];
  if (!h) return null;
  const used = f.used ?? [];
  const again = h.can.filter((a) => used.includes(a.name));
  return (
    <section class="gaben" aria-label="Fähigkeiten">
      {h.can.map((a) =>
        a.back ? (
          <button
            key={a.name}
            aria-pressed={used.includes(a.name)}
            disabled={once && used.includes(a.name)}
            onClick={() => act({ type: 'ability', id: f.id, name: a.name, used: !used.includes(a.name) })}
          >
            <Text a={a} />
            <em>
              {used.includes(a.name) ? 'verbraucht' : 'bereit'}, {a.back}
            </em>
          </button>
        ) : (
          <div key={a.name}>
            <Text a={a} />
            <em>gilt immer</em>
          </div>
        ),
      )}
      {!once && again.length > 1 && (
        <button class="link" onClick={() => act({ type: 'ability', id: f.id, name: '', used: false })}>
          Alle wieder bereit
        </button>
      )}
      <About h={h} />
    </section>
  );
}

/** Who sits out, each with the way back. */
export const Away = ({ away, act }: { away: Fig[]; act: Act }) =>
  away.length ? (
    <section class="pause" aria-label="Setzen aus">
      <p class="still">Setzen aus, antippen holt sie zurück:</p>
      <div class="wahl">
        {away.map((f) => (
          <button key={f.id} class="link" onClick={() => act({ type: 'away', id: f.id, on: false })}>
            {f.name}
          </button>
        ))}
      </div>
    </section>
  ) : null;

/** Read first, then choose. */
export function MoreHeroes({ figs, act }: { figs: Fig[]; act: Act }) {
  const here = figs.map(heroOf);
  const list = [RANGER.name, ...EXPANSION].filter((k) => !here.includes(k));
  return (
    <details class="mehr-arten klassen">
      <summary>
        {list[0] === RANGER.name ? 'Waldläufer und weitere Helden' : 'Weitere Helden'} ({list.length})
      </summary>
      {list.map((k) => {
        const h = HEROES[k]!;
        const [, hp, mind, attack, defend] = h.values;
        return (
          <details key={k}>
            <summary>
              <strong>{k}</strong>
              <small>
                Angriff {attack}, Abwehr {defend}, Körperkraft {hp}, Intelligenz {mind}
              </small>
            </summary>
            {h.can.length > 0 && (
              <ul>
                {h.can.map((a) => (
                  <li key={a.name}>
                    <Text a={a} />
                    <em>{a.back ?? 'gilt immer'}</em>
                  </li>
                ))}
              </ul>
            )}
            <About h={h} />
            {h.box && (
              <p class="still">
                Aus <i lang="en">{h.box}</i>.
              </p>
            )}
            <button class="link" onClick={() => act({ type: 'add', side: 'held', kind: k })}>
              {k} dazu
            </button>
          </details>
        );
      })}
    </details>
  );
}
