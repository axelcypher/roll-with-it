/** Which rules count: choose a set, see what it changes, make one of your own. */
import { useState } from 'preact/hooks';
import { BUILT_IN, FIVE, ORIGINAL, type Rules, STATS, STAT_NAMES, advice, differences } from '../shared/quest-rules.ts';
import { FIRST_BOX, type QuestOp, type QuestView, printed } from '../shared/quest.ts';
import { MORE } from '../shared/quest-monsters.ts';
import { Step } from './quest-dice.tsx';

/** All monsters to choose from, those of the first box on top. */
export const KindOptions = () => (
  <>
    {Object.keys(FIRST_BOX).map((k) => (
      <option key={k}>{k}</option>
    ))}
    <optgroup label="Weitere Monster">
      {Object.keys(MORE).map((k) => (
        <option key={k}>{k}</option>
      ))}
    </optgroup>
  </>
);
const Changes = ({ list }: { list: string[] }) => (
  <ul class="aenderungen">
    {list.map((c) => (
      <li key={c}>{c}</li>
    ))}
  </ul>
);

export function RuleSets({ q, act }: { q: QuestView; act: (op: QuestOp) => void }) {
  const [look, setLook] = useState('');
  const [draft, setDraft] = useState<Rules | null>(null);
  const [kind, setKind] = useState('Ork');
  const five = q.figs.filter((f) => f.side === 'held' && !f.kind).length >= 5;
  const seen = q.presets.find((r) => r.name === look && r.name !== q.rules.name);
  const built = (r: Rules) => BUILT_IN.some((b) => b.name === r.name);
  const active = seen ?? q.rules;
  const hints = advice(q.rules);
  if (draft) {
    const value = (s: (typeof STATS)[number]) => draft.values[kind]?.[s] ?? printed(kind, s);
    const list = differences(ORIGINAL, draft, printed);
    return (
      <>
        <h2>Eigene Regeln</h2>
        <form
          class="edit regeln"
          onSubmit={(e) => {
            e.preventDefault();
            act({ type: 'rulesave', rules: draft });
            setLook(draft.name.trim());
            setDraft(null);
          }}
        >
          <label>
            Name
            <input
              class="lang"
              required
              maxLength={40}
              value={draft.name}
              onInput={(e) => setDraft({ ...draft, name: e.currentTarget.value })}
            />
          </label>
          <label>
            Monster
            <select value={kind} onChange={(e) => setKind(e.currentTarget.value)}>
              <KindOptions />
            </select>
          </label>
          <div class="stufen">
            {STATS.map((s) => (
              <Step
                key={s}
                label={STAT_NAMES[s]}
                n={value(s)}
                min={s === 'hp' ? 1 : 0}
                max={20}
                set={(n) => setDraft({ ...draft, values: { ...draft.values, [kind]: { ...draft.values[kind], [s]: n } } })}
              />
            ))}
          </div>
          <p class="still">Hinweise für den DM</p>
          <div class="stufen">
            <Step label="Mehr Monster je Raum ohne Ork" n={draft.extra} min={0} max={3} set={(extra) => setDraft({ ...draft, extra })} />
            <Step label="Endgegner, mehr Körperkraft" n={draft.boss} min={0} max={10} set={(boss) => setDraft({ ...draft, boss })} />
            <Step
              label="Goldfunde in Prozent"
              n={Math.round(draft.gold * 100)}
              min={25}
              max={500}
              by={25}
              set={(n) => setDraft({ ...draft, gold: n / 100 })}
            />
          </div>
          <p class="still">{list.length ? 'Anders als im Original:' : 'Noch wie im Original.'}</p>
          <Changes list={list} />
          <div class="wahl">
            <button class="link">Speichern</button>
            <button type="button" class="link" onClick={() => setDraft(null)}>
              Abbrechen
            </button>
          </div>
        </form>
      </>
    );
  }
  return (
    <>
      <h2>Regeln</h2>
      <div class="wahl">
        {q.presets.map((r) => (
          <button key={r.name} aria-pressed={r.name === q.rules.name} onClick={() => setLook(r.name)}>
            {r.name}
          </button>
        ))}
      </div>
      {seen ? (
        <>
          <p class="still">
            Das ändert „{seen.name}“ gegenüber „{q.rules.name}“. Es gilt für neue Monster, die auf dem Brett behalten ihre Werte.
          </p>
          <Changes list={differences(q.rules, seen, printed)} />
          <div class="wahl">
            <button
              class="link"
              onClick={() => {
                act({ type: 'rules', to: seen.name });
                setLook('');
              }}
            >
              „{seen.name}“ nehmen
            </button>
            <button class="link" onClick={() => setLook('')}>
              Bei „{q.rules.name}“ bleiben
            </button>
          </div>
        </>
      ) : (
        <>
          {five && q.rules.name === ORIGINAL.name && (
            <p>
              Ihr seid zu fünft.{' '}
              <button class="link" onClick={() => setLook(FIVE.name)}>
                „{FIVE.name}“ ansehen
              </button>
            </p>
          )}
          {hints.length > 0 && (
            <>
              <p class="still">Das machst du von Hand:</p>
              <Changes list={hints} />
              <p class="still">
                Ist das Abenteuer schon für fünf Helden geschrieben, sind diese Zusätze darin enthalten. Zählt sie dann nicht doppelt. Ist
                es mit den stärkeren Orks zu schwer, lass zusätzliche Monster in Räumen mit Ork weg.
              </p>
            </>
          )}
        </>
      )}
      <button class="link" onClick={() => setDraft(built(active) ? { ...active, name: `${active.name}, eigene` } : active)}>
        {built(active) ? `„${active.name}“ kopieren und ändern` : `„${active.name}“ ändern`}
      </button>
    </>
  );
}
