/** Whatever opens over the pitch: the dugouts, the report, changes by hand and settings. */
import { useState } from 'preact/hooks';
import { type Bowl, type BowlView, KINDS, type Line, MARKS, type Size, TEAM, WEATHER, WEATHER_TEXT, manOf, carrier, nameOf, onField } from '../../shared/bowl.ts'; // prettier-ignore
import { Settings } from '../settings.tsx';
import { type Act, Dugout, Medal, Token, Values, marksOf, where } from './parts.tsx';

const SIDES = ['b', 'n'] as const;
function Choice<T>({ all, now, pick, off }: { all: [T, string, string?][]; now: T; pick: (v: T) => void; off?: boolean }) {
  return (
    <div class="wahl">
      {all.map(([v, name, text]) => (
        <button key={name} aria-pressed={v === now} disabled={off} onClick={() => pick(v)}>
          {name}
          {text && <small>{text}</small>}
        </button>
      ))}
    </div>
  );
}
const LEAD: [string, string][] = [
  ['n', 'KI führt die Nightmares'],
  ['b', 'KI führt die Barons'],
  ['', 'Zwei Spieler'],
  ['bn', 'KI gegen KI'],
];
const DICE: [boolean, string, string][] = [
  [true, 'Die App', 'würfelt alles'],
  [false, 'Echte Würfel', 'du tippst sie ein'],
];
const Mark = ({ k }: { k: string }) => (
  <i class="mk" style={{ background: MARKS[k]![1] }}>
    {MARKS[k]![0]}
  </i>
);

export interface SheetProps {
  view: BowlView;
  tab: string;
  who: string | null;
  act: Act;
  open: (tab: string, who?: string) => void;
  /** Lets somebody tap a square for a figure or the ball. */
  place: (id: string, mode: 'put' | 'ball') => void;
  light: boolean;
  setLight: (v: boolean) => void;
  turned: boolean;
  setTurned: (v: boolean) => void;
}
function Fresh({ view, act, open }: SheetProps) {
  const { b } = view;
  const [size, setSize] = useState<Size>(b.size);
  const [bot, setBot] = useState(b.bot);
  const [virtual, setVirtual] = useState(b.virtual);
  const running = b.phase !== 'toss' && b.phase !== 'over';
  return (
    <>
      <h2>Neues Spiel</h2>
      <h3>Feld</h3>
      <Choice<Size>
        all={[
          ['sevens', 'Sevens', '20 × 11, 7 Spieler, 6 Züge'],
          ['normal', 'Normal', '26 × 15, 11 Spieler, 8 Züge'],
        ]}
        now={size}
        pick={setSize}
      />
      <h3>Wer spielt?</h3>
      <Choice all={LEAD} now={bot} pick={setBot} />
      <h3>Wer würfelt?</h3>
      <Choice all={DICE} now={virtual} pick={setVirtual} />
      {running && <p class="perg">Das laufende Spiel endet damit. Mit dem Pfeil auf dem Feld holst du es zurück.</p>}
      <div class="kn-r">
        <button
          class="gross v"
          disabled={view.busy}
          onClick={() => {
            act({ type: 'new', size, bot, virtual });
            open('feld');
          }}
        >
          Los geht’s
        </button>
        <button class="gross" onClick={() => open('feld')}>
          Doch nicht
        </button>
      </div>
    </>
  );
}
const Bench = ({ view: { b }, open }: SheetProps) => (
  <>
    <h2>Ersatzbank</h2>
    {SIDES.map((s) => (
      <Dugout key={s} b={b} side={s} tap={(m) => open('spieler', m.id)} />
    ))}
    <p class="mut">Tipp eine Figur an, um sie zu sehen oder umzusetzen.</p>
    {SIDES.map((s) => (
      <section key={s}>
        <h3>Kader {TEAM[s].short}</h3>
        {b.men
          .filter((m) => m.side === s)
          .map((m) => (
            <button key={m.id} class="reihe" onClick={() => open('spieler', m.id)}>
              <Token m={m} />
              <span>
                <b>{nameOf(m)}</b>
                <small>{[...KINDS[m.kind].skills, m.veteran && 'Veteran'].filter(Boolean).join(', ')}</small>
              </span>
              <small>{where(m)}</small>
            </button>
          ))}
      </section>
    ))}
  </>
);
function Report({ b }: { b: Bowl }) {
  const turns: Line[][] = [[]];
  for (const l of b.log) {
    if (l.kind === 'turn' && turns[0]!.length) turns.unshift([]);
    turns[0]!.push(l);
  }
  return (
    <>
      <h2>Verlauf</h2>
      <div class="bericht">
        {!b.log.length && <div>Noch ist nichts passiert.</div>}
        {turns.flat().map((l, i) =>
          l.kind === 'turn' ? (
            <div key={i} class="log t">
              {l.t}
            </div>
          ) : (
            <div key={i} class={'log' + (l.kind ? ' x' : '')}>
              <i class={l.side} />
              <span>{l.t}</span>
            </div>
          ),
        )}
      </div>
    </>
  );
}
function Player({ view, who, act, open, place }: SheetProps) {
  const { b, busy } = view;
  const m = manOf(b, who ?? '');
  if (!m) return null;
  const { id } = m;
  return (
    <>
      <button class="link" onClick={() => open(onField(m) ? 'feld' : 'bank')}>
        ‹ Zurück
      </button>
      <div class="reihe kopfz">
        <Medal m={m} />
        <span>
          <b>{nameOf(m)}</b>
          <small>{TEAM[m.side].name}</small>
        </span>
      </div>
      <Values m={m} />
      <p>
        {[...KINDS[m.kind].skills, m.veteran && (m.veteran === 'used' ? 'Veteran (verbraucht)' : 'Veteran')].filter(Boolean).join(', ')}
      </p>
      <h3>Wo ist die Figur?</h3>
      <Choice
        all={[
          ...(onField(m) ? ([['field', 'Auf dem Feld']] as [string, string][]) : []),
          ['reserve', 'Reserve'],
          ['ko', 'K. o.'],
          ['out', 'Verletzt'],
        ]}
        now={m.box as string}
        off={busy}
        pick={(box) => box !== 'field' && act({ type: 'box', id, box: box as 'ko' })}
      />
      <div class="wahl">
        <button disabled={busy} onClick={() => place(id, 'put')}>
          {onField(m) ? 'Auf ein anderes Feld setzen' : 'Auf das Feld setzen'}
        </button>
        <button disabled={busy} onClick={() => place(id, 'ball')}>
          Ball umlegen
        </button>
      </div>
      <h3>Marker</h3>
      {Object.keys(MARKS).map((k) => (
        <button
          key={k}
          class="reihe"
          disabled={busy || !onField(m)}
          aria-pressed={marksOf(m).includes(k)}
          onClick={() => act({ type: 'mark', id, mark: k })}
        >
          <Mark k={k} />
          <span>{MARKS[k]![2]}</span>
          <b>{marksOf(m).includes(k) && 'liegt'}</b>
        </button>
      ))}
    </>
  );
}
function Score({ view, act, open }: SheetProps) {
  const { b, busy } = view;
  const holder = carrier(b);
  return (
    <>
      <h2>Spielstand ändern</h2>
      {SIDES.map((side) => (
        <section key={side}>
          <h3>{TEAM[side].short}</h3>
          {(
            [
              ['score', 'Touchdowns'],
              ['turn', 'Zug'],
              ['rerolls', 'Team-Re-rolls'],
            ] as const
          ).map(([what, name]) =>
            // prettier-ignore
            <div key={what} class="zaehl">
              <span>{name}</span>
              <button disabled={busy} aria-label={name + ' weniger'} onClick={() => act({ type: 'count', what, side, by: -1 })}>
                −
              </button>
              <b>{b[what][side]}</b>
              <button disabled={busy} aria-label={name + ' mehr'} onClick={() => act({ type: 'count', what, side, by: 1 })}>
                +
              </button>
            </div>,
          )}
        </section>
      ))}
      {b.phase === 'play' && (
        <>
          <h3>Wer ist am Zug?</h3>
          <Choice all={SIDES.map((s) => [s, TEAM[s].short])} now={b.on} off={busy} pick={(side) => act({ type: 'side', side })} />
          {holder && (
            <>
              <h3>Touchdown</h3>
              <p>{nameOf(holder)} hat den Ball. Das zählt den Punkt, danach kommt der neue Anstoß.</p>
              <div class="kn-r">
                <button
                  class="gross"
                  disabled={busy}
                  onClick={() => {
                    act({ type: 'td' });
                    open('feld');
                  }}
                >
                  Touchdown zählen
                </button>
              </div>
            </>
          )}
        </>
      )}
      <div class="kn-r">
        <button class="gross v" onClick={() => open('feld')}>
          Fertig
        </button>
      </div>
    </>
  );
}
const More = ({ view: { b, busy }, act, open, light, setLight, turned, setTurned }: SheetProps) => (
  <>
    <h2>Mehr</h2>
    <Settings
      now={
        <>
          <h3>Wer spielt?</h3>
          <Choice all={LEAD} now={b.bot} off={busy} pick={(bot) => act({ type: 'set', bot })} />
          <h3>Wer würfelt?</h3>
          <Choice all={DICE} now={b.virtual} pick={(virtual) => act({ type: 'set', virtual })} />
          {!b.virtual && (
            <p class="mut">Wen es trifft, wenn der Zufall einen Spieler sucht, und den W16 bei Verletzungen würfelt die App.</p>
          )}
        </>
      }
      nowFinds={[
        ['Wer spielt?', 'KI Claude zwei Spieler Gegner', ''],
        ['Wer würfelt?', 'App echte Würfel', ''],
      ]}
      topics={[
        {
          id: 'neu',
          name: 'Neues Spiel',
          about: 'Feld, Spieler und Würfel wählen',
          finds: [['Neues Spiel', 'von vorn beginnen Sevens', '']],
          go: () => open('neu'),
        },
        {
          id: 'ansicht',
          name: 'Ansicht',
          about: 'Hell oder dunkel, Querformat, Fernseher',
          finds: [
            ['Querformat', 'drehen', ''],
            ['Dunkel oder hell', 'Farben Licht', '', 'Dunkel'],
            ['Rasen oder Stein', 'Feld Untergrund', '', 'Rasen'],
            ['Ansicht für den Fernseher', 'TV großer Bildschirm', ''],
          ],
          body: () => (
            <>
              <Choice<boolean>
                all={[
                  [false, 'Wie das Gerät liegt'],
                  [true, 'Querformat'],
                ]}
                now={turned}
                pick={setTurned} /* prettier-ignore */
              />
              <Choice<boolean>
                all={[
                  [false, 'Dunkel'],
                  [true, 'Hell'],
                ]}
                now={light}
                pick={setLight} /* prettier-ignore */
              />
              <Choice<boolean>
                all={[
                  [false, 'Rasen'],
                  [true, 'Stein'],
                ]}
                now={b.stone}
                pick={(stone) => act({ type: 'set', stone })} /* prettier-ignore */
              />
              <p>
                <a href="/bloodbowl?tv">Ansicht für den Fernseher</a>
              </p>
            </>
          ),
        },
        {
          id: 'regeln',
          name: 'Regeln und Marker',
          about: `Wetter: ${WEATHER(b.weather)}`,
          finds: [
            ['Wetter', 'Regen Sonne', ''],
            ['Was den Zug sofort beendet', 'Turnover Ballverlust', ''],
            ['Marker', 'Zeichen Bedeutung', ''],
            ['Woher Werte und Regeln stammen', 'Quellen', ''],
          ],
          body: () => (
            <>
              <h3>Wetter: {WEATHER(b.weather)}</h3>
              <p>{WEATHER_TEXT[b.weather] ?? 'Keine Wirkung'}.</p>
              {b.bribes.b + b.bribes.n > 0 && (
                <p>
                  Bestechungen: Barons {b.bribes.b}, Nightmares {b.bribes.n}.
                </p>
              )}
              <h3>Was den Zug sofort beendet</h3>
              <ul>
                <li>Ein eigener Spieler stürzt beim Laufen oder beim Block.</li>
                <li>Der Ball wird nicht aufgehoben.</li>
                <li>Nach Pass oder Übergabe hat niemand vom eigenen Team den Ball.</li>
                <li>Ein Spieler fliegt nach einem Foul vom Platz.</li>
                <li>Ein Touchdown.</li>
              </ul>
              <h3>Marker</h3>
              {Object.keys(MARKS).map((k) => (
                <div key={k} class="reihe">
                  <Mark k={k} />
                  <span>{MARKS[k]![2]}</span>
                </div>
              ))}
              <h3>Woher Werte und Regeln stammen</h3>
              <ul>
                <li>
                  <a href="https://bloodbowlbase.ru/bb2025/core_rules/">Blood Bowl Base</a> und{' '}
                  <a href="https://bbroster.com/new-team">BB Roster</a>. Das sind Fanseiten, im Zweifel gilt euer Regelbuch.
                </li>
                <li>Weiten für Pass und Abfangen sind gerechnet. Am Tisch entscheidet das Lineal.</li>
                <li>Es gibt keinen Apotheker und keine Verlängerung. Beide Teams haben gleich viele Fans.</li>
              </ul>
            </>
          ),
        },
        {
          id: 'foto',
          name: 'Foto vom Feld',
          about: 'So klappt das Erkennen',
          body: () => (
            <>
              <ul>
                <li>Das ganze Feld ins Bild, schräg von oben. Kleine Nummern auf den Bases helfen, gleiche Figuren auseinanderzuhalten.</li>
                <li>Dafür muss der Helfer auf dem PC laufen. Was unsicher ist, bekommt ein „?“.</li>
                <li>Mit echten Fotos ist das noch nicht erprobt.</li>
              </ul>
            </>
          ),
        },
        {
          id: 'codes',
          name: 'Codes und Geräte',
          about: 'Mitspieler, Rechner und Anmeldung',
          finds: [['Beitrittscode und Leitung', 'QR einladen Leitungscode KI verbinden', '']],
          href: '/bloodbowl/leitung',
        },
        { id: 'raus', name: 'Anderes Spiel', about: 'Zur Auswahl der Spiele', href: '/?spiel' },
      ]}
    />
  </>
);

export function Sheet(p: SheetProps) {
  switch (p.tab) {
    case 'bank':
      return <Bench {...p} />;
    case 'verlauf':
      return <Report b={p.view.b} />;
    case 'spieler':
      return <Player {...p} />;
    case 'stand':
      return <Score {...p} />;
    case 'neu':
      return <Fresh {...p} />;
    default:
      return <More {...p} />;
  }
}
