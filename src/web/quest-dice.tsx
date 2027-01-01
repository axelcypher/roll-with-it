/** Dice for the table: tap a number, everybody sees the result. An attack also counts hits, shields and body points. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { type Face, type Roll, count, outcome, shieldOf, title } from '../shared/quest-dice.ts';
import { skillsOf } from '../shared/quest-monsters.ts';
import { type Blow, type Fig, type QuestOp, type QuestView, attacked, diceOf, lastAttack, openBlow, strikes } from '../shared/quest.ts';

const SKULL =
  '<path d="M50 18C30 18 20 31 20 47C20 57 25 63 31 67L32 79Q32 84 37 84H63Q68 84 68 79L69 67C75 63 80 57 80 47C80 31 70 18 50 18Z" fill="#17110d"/><circle cx="38" cy="49" r="8.500" fill="#f7eedb"/><circle cx="62" cy="49" r="8.500" fill="#f7eedb"/><path d="M50 57L45 66H55Z" fill="#f7eedb"/><path d="M43 74V84M50 74V84M57 74V84" stroke="#f7eedb" stroke-width="3"/>';
const shield = (fill: string, ink: string) =>
  `<path d="M50 14C60 21 71 23 81 23C82 53 73 74 50 87C27 74 18 53 19 23C29 23 40 21 50 14Z" fill="${fill}" stroke="#17110d" stroke-width="6" stroke-linejoin="round"/><path d="M50 29V72M33 44H67" stroke="${ink}" stroke-width="7" stroke-linecap="round"/>`;
const PICTURE: Record<Face, string> = { kopf: SKULL, weiss: shield('#fffaf0', '#17110d'), schwarz: shield('#17110d', '#f7eedb') };
const NAME: Record<Face, string> = { kopf: 'Totenkopf', weiss: 'weißer Schild', schwarz: 'schwarzer Schild' };
const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
const pips = (n: number) =>
  PIPS[n]!.map((p) => `<circle cx="${26 + (p % 3) * 24}" cy="${26 + Math.floor(p / 3) * 24}" r="8.500" fill="#fff4e6"/>`).join('');

/** `dull`: this side does nothing for whoever rolled it. */
const Die = ({ face, dull, n }: { face: Face | number; dull?: boolean; n: number }) => (
  <svg
    viewBox="0 0 100 100"
    class={'wurf' + (typeof face === 'number' ? ' rot' : '') + (dull ? ' matt' : '')}
    style={`--n:${n}`}
    role="img"
    aria-label={typeof face === 'number' ? String(face) : NAME[face]}
    dangerouslySetInnerHTML={{
      __html: `<rect x="3" y="3" width="94" height="94" rx="17"/>${typeof face === 'number' ? pips(face) : PICTURE[face]}`,
    }}
  />
);
const Dice = ({ faces, good }: { faces: (Face | number)[]; good?: Face }) => (
  <span class="wuerfe">
    {faces.map((f, n) => (
      <Die key={n} {...{ face: f, n }} dull={!!good && f !== good} />
    ))}
  </span>
);
export const Result = ({ r }: { r: Roll }) => (
  <div class={'ergebnis' + (r.undone ? ' weg' : '')} key={r.id}>
    <small>
      {title(r)}
      {r.foe && r.by && r.by !== r.who && ` · ${r.by}`}
      {r.undone && ' · zurückgenommen'}
    </small>
    <Dice faces={r.red ?? r.white ?? []} good={r.foe && 'kopf'} />
    {r.foe && r.foe.dice.length > 0 && (
      <span class="abwehr">
        Abwehr <Dice faces={r.foe.dice} good={shieldOf(r.foe.side)} />
      </span>
    )}
    <strong>{outcome(r)}</strong>
  </div>
);
/** What a hero has to fend off. */
export const BlowDice = ({ b }: { b: Blow }) => (
  <div class="ergebnis" key={b.id}>
    <small>
      {b.who} gegen {b.name}
    </small>
    <Dice faces={b.white} good="kopf" />
    <strong>{hits(b)}</strong>
  </div>
);
export const hits = (b: Blow) => (count(b.white, 'kopf') === 1 ? '1 Totenkopf' : `${count(b.white, 'kopf')} Totenköpfe`);
/** Real dice are typed in with one tap: how many of them show the right side. */
export const Tally = ({ face, max, set }: { face: Face; max: number; set: (n: number) => void }) => (
  <div class="zahlen" role="group" aria-label={face === 'kopf' ? 'Totenköpfe' : 'Weiße Schilde'}>
    <Die face={face} n={0} />
    {Array.from({ length: max + 1 }, (_, n) => (
      <button key={n} aria-label={`${n} ${face === 'kopf' ? 'Totenköpfe' : 'weiße Schilde'}`} onClick={() => set(n)}>
        {n}
      </button>
    ))}
  </div>
);
/** The newest roll for a while after it fell; whatever fell before the page was opened is old. */
export function useFresh(q: QuestView | null, ms: number): Roll | null {
  const last = q?.rolls.at(-1);
  const old = useRef(last?.id);
  const [on, setOn] = useState('');
  useEffect(() => {
    if (!last || last.id === old.current) return;
    old.current = last.id;
    setOn(last.id);
    const timer = setTimeout(() => setOn(''), ms);
    return () => clearTimeout(timer);
  }, [last?.id]);
  return last && last.id === on ? last : null;
}

export const Step = ({
  label,
  n,
  min,
  max = 12,
  by = 1,
  set,
}: {
  label: string;
  n: number;
  min: number;
  max?: number;
  by?: number;
  set: (n: number) => void;
}) => (
  <span class="menge">
    <span>{label}</span>
    <button type="button" aria-label={`${label}: weniger`} disabled={n <= min} onClick={() => set(n - by)}>
      −
    </button>
    <b aria-live="polite">{n}</b>
    <button type="button" aria-label={`${label}: mehr`} disabled={n >= max} onClick={() => set(n + by)}>
      +
    </button>
  </span>
);
const alive = (f: Fig) => f.hp > 0;
/** Whose attack it most likely is: the hero of this phone, otherwise the one whose turn it is. Never a monster by itself. */
export const usual = (q: QuestView, mine: string) =>
  [mine, q.turn].find((id) => q.figs.some((f) => f.id === id && f.side === 'held' && alive(f))) ?? '';

export interface Duel {
  who: string;
  foe: string;
  plan?: string; // the attack belongs to the move of a monster
}
export function Dicer({
  q,
  mine: own,
  duel,
  setDuel,
  act: send,
  top,
  face,
}: {
  q: QuestView;
  mine: string; // id of the hero of this phone
  duel: Duel;
  setDuel: (d: Duel) => void;
  act: (op: QuestOp) => void;
  /** Back to where the result shows. */
  top: () => void;
  face: (f: Fig) => preact.ComponentChildren;
}) {
  const act = (op: QuestOp) => (send(op), top());
  const who = q.figs.find((f) => f.id === duel.who && alive(f));
  const others = q.figs.filter((f) => alive(f) && who && f.side !== who.side);
  const beside = (f: Fig) => !!(who?.at && f.at && strikes(q, who, who.at, f.at));
  const near = others.filter(beside);
  const foe = others.find((f) => f.id === duel.foe) ?? (near.length === 1 ? near[0] : undefined);
  const [more, setMore] = useState<[key: string, attack: number, defend: number]>(['', 0, 0]);
  const key = `${who?.id}/${foe?.id}`;
  const [, plusA, plusD] = more[0] === key ? more : ['', 0, 0];
  const mine = who ? diceOf(q, who, who.at, foe?.at ?? null) : 1;
  const attack = Math.max(1, Math.min(12, mine + plusA));
  const defend = Math.max(0, Math.min(12, (foe?.defend ?? 0) + plusD));
  const last = q.rolls.at(-1);
  const blow = openBlow(q);
  const fight = (skulls?: number) => {
    if (!who || !foe) return;
    act({ type: 'fight', id: who.id, to: foe.id, attack, defend, plan: duel.plan, skulls, after: lastAttack(q.rolls, who.id) });
    setMore(['', 0, 0]);
    // a monster does not stay chosen, or the next hero somebody taps would be its target
    setDuel(who.side === 'monster' ? { who: usual(q, own), foe: '' } : { who: who.id, foe: foe.id });
  };
  const again = !!who && !duel.plan && attacked(q, who.id);
  const turn = q.turn === 'monster' ? 'Die Monster sind' : `${q.figs.find((f) => f.id === q.turn)?.name} ist`;
  const early = !!who && !duel.plan && !!q.turn && (who.side === 'monster' ? q.turn !== 'monster' : q.turn !== who.id);
  const sorted = (list: Fig[]) => [...list].sort((a, b) => Number(beside(b)) - Number(beside(a)) || Number(!!b.at) - Number(!!a.at));
  const chips = (list: Fig[], on: string | undefined, pick: (id: string) => void) => (
    <div class="kette">
      {list.map((f) => (
        <button key={f.id} aria-pressed={f.id === on} onClick={() => pick(f.id)}>
          {face(f)}
          {f.name}
        </button>
      ))}
    </div>
  );
  return (
    <>
      <div aria-live="polite">
        {blow ? (
          <BlowDice b={blow} />
        ) : last ? (
          <Result r={last} key={last.id} />
        ) : (
          <p class="still">Wähl, wer wen angreift, dann wird gewürfelt.</p>
        )}
      </div>
      {blow && (
        <div class="duell">
          <button class="los" onClick={() => act({ type: 'guard', id: blow.id })}>
            {blow.name}: Abwehr würfeln ({blow.defend})
          </button>
          <p class="still">Oder mit echten Würfeln, wie viele weiße Schilde?</p>
          <Tally face="weiss" max={count(blow.white, 'kopf')} set={(shields) => act({ type: 'guard', id: blow.id, shields })} />
        </div>
      )}
      <div class="reihe rot">
        <span>Bewegung</span>
        {[1, 2, 3].map((n) => (
          <button
            key={n}
            aria-label={`${n} rote Würfel werfen`}
            onClick={() => act({ type: 'roll', n, red: true, id: who?.side === 'held' ? who.id : undefined })}
          >
            {n}
          </button>
        ))}
      </div>
      <h2>Angriff</h2>
      <p class="still">{who ? 'Wer greift an?' : 'Wer greift an? Du kannst auch auf dem Brett tippen.'}</p>
      {chips(
        q.figs.filter((f) => alive(f) && (f.side === 'held' || f.at)),
        who?.id,
        (id) => setDuel({ who: id === who?.id ? '' : id, foe: '' }),
      )}
      {who && (
        <>
          <p class="still">{others.length ? 'Gegen wen?' : 'Auf dem Brett steht kein Gegner.'}</p>
          {chips(sorted(others), foe?.id, (id) => setDuel({ who: who.id, foe: id }))}
        </>
      )}
      {who && foe && !blow && (
        <div class="duell">
          <Step label="Angriff" n={attack} min={1} set={(n) => setMore([key, n - mine, plusD])} />
          <Step label="Abwehr" n={defend} min={0} set={(n) => setMore([key, plusA, n - foe.defend])} />
          {skillsOf(who.kind) && <p class="still">{skillsOf(who.kind)}</p>}
          {early && <p class="wichtig">{turn} gerade am Zug.</p>}
          {again && <p class="wichtig">{who.name} hat in dieser Runde schon angegriffen.</p>}
          <button class="los" onClick={() => fight()}>
            {who.name} greift {foe.name} {again && 'noch einmal '}an
          </button>
          {who.side === 'held' && (
            <>
              <p class="still">Oder mit echten Würfeln, wie viele Totenköpfe?</p>
              <Tally face="kopf" max={Math.max(6, attack)} set={fight} />
            </>
          )}
        </div>
      )}
      <h2>Nur würfeln</h2>
      <p class="still">Kampfwürfel ohne Angriff, das zieht niemandem etwas ab.</p>
      <div class="reihe">
        <span>Kampf</span>
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <button key={n} aria-label={`${n} Kampfwürfel werfen`} onClick={() => act({ type: 'roll', n, id: who?.id })}>
            {n}
          </button>
        ))}
      </div>
      {q.rolls.length > 1 && (
        <>
          <h2>Letzte Würfe</h2>
          <ul class="wurfliste">
            {q.rolls
              .slice(-9, -1)
              .reverse()
              .map((r) => (
                <li key={r.id} class={r.undone ? 'weg' : ''}>
                  {title(r)}: <strong>{outcome(r)}</strong>
                  {r.foe && ` (${count(r.white, 'kopf')} Treffer, ${count(r.foe.dice, shieldOf(r.foe.side))} abgewehrt)`}
                </li>
              ))}
          </ul>
        </>
      )}
    </>
  );
}
