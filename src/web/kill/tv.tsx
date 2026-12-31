import { type Game, alive, grade } from '../../shared/kill/game.ts';
import { NOTHING } from './board.ts';
import { BoardView, Face, Life, Threat, waiting, whose } from './parts.tsx';

/** The table for a big screen, only to look at. */
export function Screen({ s, up }: { s: Game | null; up: boolean }) {
  if (!s) return <p class="tor">Noch keine Partie. Fang auf dem Handy eine an.</p>;
  const tomb = alive(s, 'nec');
  return (
    <main class="tv">
      <div class="buehne">
        <BoardView s={s} look={NOTHING} tv />
        <section>
          <h1>Wendepunkt {s.tp}</h1>
          <p class={'zug ' + (s.phase === 'kampf' ? s.turn : '')}>{up ? whose(s) : 'Keine Verbindung'}</p>
          {alive(s, 'dw').map((f) => (
            <div key={f.id} class={'r' + (f.ready ? '' : ' fertig')}>
              <Face {...f} />
              <div>
                {f.name}
                <Life f={f} />
              </div>
              <b>{f.w}</b>
            </div>
          ))}
          <p class="gegen">
            <span class="nec">Gruft</span>, {tomb.length} auf dem Brett, {waiting(s, 'nec')} bereit
          </p>
          <div class="nr">
            {tomb.map((f) => (
              <span key={f.id} class={f.ready || !s.threat ? '' : 'fertig'}>
                <Face {...f} />
              </span>
            ))}
          </div>
          <p>
            Bedrohung {s.threat}, Stufe {grade(s)}
          </p>
          <Threat s={s} />
          <p class="jetzt">{s.log[0]}</p>
        </section>
      </div>
    </main>
  );
}
