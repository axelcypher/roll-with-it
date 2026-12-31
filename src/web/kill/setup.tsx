import { KINDS, type Kind, type KindId, TEAM, TEAM_SIZE } from '../../shared/kill/data.ts';
import { type KillView, type Op, readTeam } from '../../shared/kill/game.ts';
import { useStored } from '../common.ts';
import { Face } from './parts.tsx';

const FIRST: KindId[] = ['bombard', 'demolisher', 'blademaster', 'headtaker', 'gunner'];
const day = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const ENDS = { sieg: 'gewonnen', verloren: 'verloren' } as Record<string, string>;

export function Setup(p: { view: KillView; trouble: string; act: (op: Op) => void; back: (() => void) | null }) {
  const [team, setTeam] = useStored<KindId[]>('killteam', FIRST);
  const [deck, setDeck] = useStored<'app' | 'echt'>('killteam-stapel', 'app');
  const wrong = readTeam(team);
  const old = p.view.games.filter((g) => g.run !== p.view.run);
  return (
    <main class="aufstellung">
      <header>
        <div class="sturz">
          <h1>Gruftwelt</h1>
          <p>Neue Partie</p>
        </div>
        {p.back ? (
          <button class="link" onClick={p.back}>
            Zurück
          </button>
        ) : (
          <a class="link" href="/?spiel">
            Anderes Spiel
          </a>
        )}
      </header>
      <div class="inhalt">
        <p class="wink">
          Dein Trupp der Deathwatch gegen die Gruft, Auftrag „Den Transponder bergen“, Aufbau nach Karte 3 der Tomb World. Die App zieht die
          Necrons.
        </p>
        <h2>
          Wer geht mit? {team.length} von {TEAM_SIZE}
        </h2>
        <div class="trupp">
          {TEAM.map((k) => {
            const kind: Kind = KINDS[k];
            const on = team.includes(k);
            return (
              <button
                key={k}
                class="reihe"
                aria-pressed={on}
                disabled={!on && team.length >= TEAM_SIZE}
                onClick={() => setTeam(on ? team.filter((x) => x !== k) : [...team, k])}
              >
                <Face kind={k} side="dw" />
                <span>
                  <span class="name">{kind.n}</span>
                  <span class="unter">
                    {kind.move} Zoll, Schutz {kind.save}+, {kind.w} Wunden{kind.gravis ? ', schwere Rüstung' : ''}
                  </span>
                  <span class="unter">{[...new Set(kind.ws.map((w) => w.n.split(',')[0]))].join(', ')}</span>
                </span>
                <i class="haken" />
              </button>
            );
          })}
        </div>
        <h2>Ereigniskarten</h2>
        <div class="wahl">
          <button aria-pressed={deck === 'app'} onClick={() => setDeck('app')}>
            Zieht die App
          </button>
          <button aria-pressed={deck === 'echt'} onClick={() => setDeck('echt')}>
            Echter Stapel
          </button>
        </div>
        {old.length > 0 && (
          <>
            <h2>Frühere Partien</h2>
            {old.map((g) => (
              <button key={g.run} class="list" onClick={() => p.act({ do: 'open', run: g.run })}>
                <b>
                  {day.format(g.at)}
                  <span>{ENDS[g.phase] ?? 'weiterspielen'}</span>
                </b>
                <small>Wendepunkt {g.tp}</small>
              </button>
            ))}
          </>
        )}
        <h2>Spielleitung</h2>
        <a class="link" href="/killteam/leitung">
          Codes und Anmeldung
        </a>
        <details>
          <summary>Was die App rechnet und was nicht</summary>
          <p>
            Sie rechnet Bewegung, Sicht, Deckung, Schüsse, Nahkampf, Bedrohung, Verstärkung und die Züge der Gruft. Flächenwaffen, Schock
            und Betäubung stehen nur als Hinweis dabei: Setze dafür die Wunden von Hand.
          </p>
          <p>Wandstärke und Türbreite sind geschätzt. Fragt im Zweifel das Maßband, unter „Mehr“ lässt sich alles berichtigen.</p>
        </details>
      </div>
      <footer class="leiste">
        <p class="warn" role="status">
          {p.trouble || (typeof wrong === 'string' && team.length === TEAM_SIZE ? wrong : '')}
        </p>
        <button class="haupt" disabled={typeof wrong === 'string'} onClick={() => p.act({ do: 'new', team, deck })}>
          Partie beginnen
        </button>
      </footer>
    </main>
  );
}
