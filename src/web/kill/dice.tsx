import type { ComponentChildren } from 'preact';
import { type Weapon, weaponText } from '../../shared/kill/data.ts';
import {
  type Fig,
  type Game,
  type Hit,
  fig,
  freeRoll,
  grades,
  inches,
  kindOf,
  leftOf,
  needs,
  outcome,
  paidRoll,
  striker,
} from '../../shared/kill/game.ts';
import { Face } from './parts.tsx';
import type { Act } from './play.tsx';

/** Dice of one side. Tapping one counts it up, for whoever rolls real ones. */
function Dice({ hits, tap }: { hits: Hit[]; tap?: (i: number) => void }) {
  return (
    <div class="wuerfel">
      {hits.map((x, i) => (
        <button
          key={i}
          class={`g${x.g}${x.block || x.u ? ' block' : ''}`}
          disabled={!tap || x.v === 'D'}
          aria-label={x.v === 'D' ? 'Erfolg durch Deckung' : `Würfel ${x.v}`}
          onClick={() => tap?.(i)}
        >
          {x.v === 'D' ? (
            <svg viewBox="0 0 24 24">
              <path d="M4 4h16v7q0 7-8 10-8-3-8-10z" fill="currentColor" />
            </svg>
          ) : (
            x.v
          )}
        </button>
      ))}
    </div>
  );
}
const Title = ({ a, b, title, text }: { a: Fig; b: Fig; title: string; text: string }) => (
  <div class="kopf">
    <Face {...a} />
    <div>
      <h2>{title}</h2>
      <span class="unter">{text}</span>
    </div>
    <Face {...b} />
  </div>
);
function Weapons({ f, list, on, pick }: { f: Fig; list: number[]; on: number; pick: (i: number) => void }) {
  if (list.length < 2) return null;
  return (
    <div class="waffen">
      {list.map((i) => (
        <button key={i} aria-pressed={i === on} onClick={() => i !== on && pick(i)}>
          {kindOf(f).ws[i]!.n}
        </button>
      ))}
    </div>
  );
}
const Values = ({ s, f, w }: { s: Game; f: Fig; w: Weapon }) => (
  <p class="wz">
    <b>{w.n}</b>: {w.a} Würfel, trifft ab {needs(s, f, w)}, Schaden {w.d[0]} oder {w.d[1]}
    {weaponText(w) && `. ${weaponText(w)}`}
  </p>
);
function Again({ s, act }: { s: Game; act: Act }) {
  const paid = paidRoll(s);
  return (
    <>
      {s.note && <p class="wink">{s.note}</p>}
      {freeRoll(s) && (
        <button class="link" onClick={() => act({ do: 'reroll', free: true })}>
          Schlechtesten Würfel neu: {freeRoll(s) === 'atk' ? 'Mission Tactics' : 'The Long Vigil'}
        </button>
      )}
      {paid && (
        <button class="link" onClick={() => act({ do: 'reroll' })}>
          Schlechtesten Würfel neu: 1 von {s.cp} Befehlspunkten
        </button>
      )}
      <p class="wz">Echte Würfel? Tippe einen Würfel an, bis die Zahl stimmt.</p>
    </>
  );
}
const Roll = ({ text, children }: { text: ComponentChildren; children?: ComponentChildren }) => (
  <div class="wurf">
    <span>{text}</span>
    {children}
  </div>
);

export function Rolling({ s, act }: { s: Game; act: Act }) {
  const D = s.dice!;
  const [f, e] = [fig(s, D.a), fig(s, D.b)];
  const w = kindOf(f).ws[D.wi]!;
  const mine = f.side === 'dw';
  const set = (of: 'a' | 'd') => (i: number) => act({ do: 'die', of, i });
  if (D.t === 'shoot') {
    const r = D.st ? outcome(s, D) : null;
    let title = `Schuss auf ${e.name}`;
    if (r && D.st === 2) title = r.dmg ? `${r.dmg} Schaden, ${r.left ? `noch ${r.left}` : 'ausgeschaltet'}` : 'Kein Schaden';
    return (
      <>
        <Title
          a={f}
          b={e}
          title={title}
          text={`${f.name}${D.st === 2 ? ` auf ${e.name}` : ''}, ${inches(D.d)}${D.guard ? ', aus der Wache' : ''}`}
        />
        {!r && (
          <>
            {mine && <Weapons f={f} list={D.ws} on={D.wi} pick={(i) => act({ do: 'weapon', i })} />}
            <Values s={s} f={f} w={w} />
            <div class="schalter">
              <button aria-pressed={D.cover} onClick={() => act({ do: 'cover' })}>
                Ziel in Deckung
              </button>
              <button aria-pressed={D.dark} onClick={() => act({ do: 'dark' })}>
                Sicht verdeckt
              </button>
            </div>
            <p class="wink">Deckung und Sicht hat die App berechnet. Du kannst sie ändern.</p>
          </>
        )}
        {r && (
          <Roll text={`Angriff, ${mine ? 'dein Wurf' : 'die Gruft würfelt'}`}>
            <Dice hits={r.A} tap={set('a')} />
          </Roll>
        )}
        {r && D.st === 2 && (
          <Roll text={`Abwehr von ${e.name}, hält ab ${kindOf(e).save}${D.def.includes('D') ? '. Schild: Deckung' : ''}`}>
            {r.B.length ? <Dice hits={r.B} tap={set('d')} /> : <p>Keine Würfel übrig.</p>}
          </Roll>
        )}
        {r && <Again s={s} act={act} />}
      </>
    );
  }
  const v = kindOf(e).ws[D.wj]!;
  const A = D.A ?? (D.st ? grades(s, D.atk, w, f) : []);
  const B = D.B ?? (D.st ? grades(s, D.def as number[], v, e) : []);
  const line = (p: Fig, q: Weapon, hits: Hit[], of: 'a' | 'd') => (
    <Roll
      text={
        <>
          <b class={p.side}>{p.name}</b>, {p.w} Wunden. {q.n}, ab {needs(s, p, q)}, Schaden {q.d[0]} oder {q.d[1]}
        </>
      }
    >
      {D.st > 0 && <Dice hits={hits} tap={D.st === 1 ? set(of) : undefined} />}
    </Roll>
  );
  const melee = kindOf(e).ws.flatMap((x, i) => (x.t === 'm' ? [i] : []));
  return (
    <>
      <Title a={f} b={e} title="Nahkampf" text={`${f.name} gegen ${e.name}`} />
      {D.st === 0 && mine && <Weapons f={f} list={D.ws} on={D.wi} pick={(i) => act({ do: 'weapon', i })} />}
      {D.st === 0 && !mine && <Weapons f={e} list={melee} on={D.wj} pick={(i) => act({ do: 'retaliate', i })} />}
      {D.end && (
        <p class="fazit">{e.out || f.out ? `${e.out ? e.name : f.name} ausgeschaltet` : `${f.name} ${f.w}, ${e.name} ${e.w} Wunden`}</p>
      )}
      {D.st === 2 && !D.end && <Blows s={s} act={act} />}
      {line(f, w, A, 'a')}
      {line(e, v, B, 'd')}
      {D.st === 0 && (
        <p class="wink">Beide würfeln gleichzeitig. Danach setzt ihr abwechselnd je einen Erfolg ein: zuschlagen oder abwehren.</p>
      )}
      {D.st === 0 && weaponText(mine ? w : v) && <p class="wz">{weaponText(mine ? w : v)}</p>}
      {D.st === 1 && <Again s={s} act={act} />}
      {D.say.slice(0, 3).map((t, i) => (
        <p key={D.say.length - i} class="wz">
          {t}
        </p>
      ))}
    </>
  );
}
function Blows({ s, act }: { s: Game; act: Act }) {
  const { m, w, mine, blocks } = striker(s);
  const has = leftOf(mine);
  return (
    <>
      <p class="wink">{m.name} ist dran.</p>
      <div class="zuege">
        {[2, 1]
          .filter((g) => has.some((x) => x.g === g))
          .map((g) => (
            <>
              <button key={`h${g}`} onClick={() => act({ do: 'blow', crit: g === 2 })}>
                {g === 2 ? 'Kritisch' : 'Normal'}: {w.d[g - 1]} Schaden
              </button>
              <button key={`w${g}`} disabled={!blocks(g)} onClick={() => act({ do: 'blow', crit: g === 2, block: true })}>
                {g === 2 ? 'Kritisch' : 'Normal'} abwehren
              </button>
            </>
          ))}
      </div>
    </>
  );
}
export function rollingBar(s: Game, act: Act) {
  const D = s.dice!;
  const main = (op: string, text: string) => (
    <button class="haupt" onClick={() => act({ do: op })}>
      {text}
    </button>
  );
  const mine = fig(s, D.a).side === 'dw';
  if (D.st === 0)
    return (
      <>
        {(!s.npo || D.guard) && <button onClick={() => act({ do: 'back' })}>Zurück</button>}
        {main('roll', mine || D.t === 'fight' ? 'Würfeln' : 'Gruft würfeln lassen')}
      </>
    );
  if (D.t === 'shoot') return D.st === 1 ? main('roll', 'Abwehr würfeln') : main('settle', 'Übernehmen');
  if (D.st === 1) return main('blows', 'Erfolge einsetzen');
  return D.end ? main('fought', 'Übernehmen') : null;
}
