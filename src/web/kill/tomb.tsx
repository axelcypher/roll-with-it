import { EVENTS, PLOYS } from '../../shared/kill/data.ts';
import { type Game, fig, guards, kindOf } from '../../shared/kill/game.ts';
import { Face } from './parts.tsx';
import type { Act } from './play.tsx';

/** What the tomb just did, for the people who move its figures on the table. */
export function Tomb({ s, act }: { s: Game; act: Act }) {
  const n = s.npo!;
  const f = fig(s, n.id);
  const e = n.end && fig(s, n.end.e);
  const lines = n.steps.map((t, i) => (i ? `Dann ${t}.` : `${f.name} ${t}.`));
  if (n.moved) lines.push('Stell die Figur auf dem Tisch dorthin, wo sie jetzt auf dem Brett steht.');
  if (e) lines.push(n.end!.t === 'shoot' ? `${f.name} schießt auf ${e.name}.` : `${f.name} kämpft gegen ${e.name}.`);
  if (!lines.length) lines.push(`${f.name} findet kein Ziel und wartet.`);
  return (
    <>
      {s.note && <p class="wink">{s.note}</p>}
      <div class="kopf">
        <Face {...f} />
        <div>
          <h2>
            {f.name} {s.counter ? 'kontert' : 'zieht'}
          </h2>
          <span class="unter">
            {f.order === 'O' ? 'Offensivbefehl' : 'Defensivbefehl'}, {f.w} von {kindOf(f).w} Wunden
          </span>
        </div>
      </div>
      <ol class="tun">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ol>
      {guards(s).map((g) => (
        <button key={g.id} class="link" onClick={() => act({ do: 'interrupt', id: g.id })}>
          Wache nutzen: {g.name} schießt zuerst
        </button>
      ))}
    </>
  );
}
export function tombBar(s: Game, act: Act) {
  const { moved, end } = s.npo!;
  const what = !end ? 'weiter' : end.t === 'shoot' ? 'Schuss auswürfeln' : 'Kampf auswürfeln';
  return (
    <button class="haupt" onClick={() => act({ do: 'tombgo' })}>
      {moved ? `Steht, ${what}` : what[0]!.toUpperCase() + what.slice(1)}
    </button>
  );
}

export function Strategy({ s, act, fix }: { s: Game; act: Act; fix: () => void }) {
  const r = s.strat;
  return (
    <>
      {!r ? (
        <p class="wink">Du beginnst. Die Gruft schläft, bis es laut wird.</p>
      ) : (
        <p class="wink">
          {s.threat ? `Du ${r.a}, Gruft ${r.b}. ` : 'Die Gruft schläft noch. '}
          {r.mine ? 'Du beginnst und bekommst 1 Befehlspunkt.' : 'Die Gruft beginnt, du bekommst 2 Befehlspunkte.'}
        </p>
      )}
      {!!r?.came.length && (
        <p class="wink">
          <b class="nec">Verstärkung:</b> {r.came.join(', ')}. Stell sie dorthin, wo das Brett sie zeigt.
        </p>
      )}
      {s.events.map((e) => (
        <p key={e} class="wink">
          <b class="nec">{EVENTS[e].n}:</b> {EVENTS[e].text}
        </p>
      ))}
      {!!r?.told?.length && <p class="wink">{r.told.join(' ')}</p>}
      {!!r?.draw && (
        <p class="wink">
          Zieh {r.draw === 1 ? 'eine Ereigniskarte' : `${r.draw} Ereigniskarten`} vom Stapel und führe sie aus. Was sich auf dem Brett
          ändert,{' '}
          <button class="link" onClick={fix}>
            trägst du hier ein
          </button>
          .
        </p>
      )}
      <h3>Strategische Listen, du hast {s.cp} BP</h3>
      {PLOYS.map((p, i) => {
        const on = s.ploys.includes(i);
        return (
          <>
            <button key={p.n} class="list" aria-pressed={on} disabled={!on && !s.cp} onClick={() => act({ do: 'ploy', i })}>
              <b>
                {p.n}
                <span>{on ? 'aktiv' : '1 BP'}</span>
              </b>
              <small>{p.text}</small>
            </button>
            {i === 0 && on && (
              <div class="wahl">
                {(['O', 'D'] as const).map((o) => (
                  <button key={o} aria-pressed={s.tactic === o} onClick={() => s.tactic !== o && act({ do: 'tactic', order: o })}>
                    Gegen {o === 'O' ? 'Offensiv' : 'Defensiv'}
                  </button>
                ))}
              </div>
            )}
          </>
        );
      })}
    </>
  );
}
