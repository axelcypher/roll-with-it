/** Who plays, how players and helpers get in, and which adventure is on the table. */
import { useRef, useState } from 'preact/hooks';
import { connectCommand } from '../shared/connect.ts';
import type { Adventure, State } from '../shared/types.ts';
import type { LeadView } from '../shared/views.ts';
import { api, sayError } from './common.ts';
import { Qr } from './qr.tsx';
import { Settings } from './settings.tsx';
import type { Store } from './store.ts';

const dollars = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' $';

export function TablePanel(p: { adv: Adventure; s: State; view: LeadView; store: Store; close: () => void; out: () => void }) {
  const { adv, s, view, store } = p;
  const [message, setMessage] = useState('');
  const [pairing, setPairing] = useState('');
  const [sure, setSure] = useState<'' | 'reset' | 'code' | 'load' | 'lead'>('');
  const [loaded, setLoaded] = useState<Adventure | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const base = view.join.url || location.origin;
  const link = `${base}/?code=${view.join.code}`;
  /** `again`: what was typed stays there when it did not work. */
  const attempt = async (fn: () => Promise<unknown>, done = '', again = false) => {
    try {
      await fn();
      setMessage(done);
    } catch (e) {
      setMessage(sayError(e));
      if (again) return;
    }
    setSure('');
  };
  const read = async (f: File | undefined) => {
    if (!f) return;
    try {
      setLoaded(JSON.parse(await f.text()));
      setSure('load');
      setMessage('');
    } catch {
      setMessage('Diese Datei ist kein gültiges JSON.');
    }
    if (file.current) file.current.value = '';
  };
  const save = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(adv, null, 1)], { type: 'application/json' }));
    a.download = 'abenteuer.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <aside class="memo tisch" aria-label="Tisch einrichten">
      <div class="kopfz">
        <h2>Tisch einrichten</h2>
        <button aria-label="Schließen" onClick={p.close}>
          ×
        </button>
      </div>
      {message && (
        <p class="hin" role="status">
          {message}
        </p>
      )}

      <Settings
        now={
          <>
            <h3>Mitspielen</h3>
            <div class="bei">
              <Qr text={link} />
              <div>
                <p>Handy auf den Code halten, oder</p>
                <p class="adr">{base.replace(/^https?:\/\//, '')}</p>
                <p>öffnen und das hier eintippen:</p>
                <p class="code">{view.join.code}</p>
              </div>
            </div>
            <p>{view.players.length ? 'Am Handy dabei: ' + view.players.join(', ') : 'Noch ist niemand am Handy dabei.'}</p>
            {sure === 'code' ? (
              <p class="sicher">
                Alle müssen dann neu beitreten.
                <button class="mini" onClick={() => attempt(() => api('/api/lead/join-code', {}), 'Der neue Code gilt ab jetzt.')}>
                  Ja, neuer Code
                </button>
                <button class="mini" onClick={() => setSure('')}>
                  Nein
                </button>
              </p>
            ) : (
              <button class="mini" onClick={() => setSure('code')}>
                Neuer Beitrittscode
              </button>
            )}

            <h3>Wer spielt mit?</h3>
            <div class="wer">
              {adv.heroes.map((h) => {
                const here = !s.away.includes(h.name);
                return (
                  <button
                    key={h.name}
                    class={here ? 'mini da' : 'mini'}
                    aria-pressed={here}
                    onClick={() => store.do({ type: 'away', who: h.name, away: here })}
                  >
                    {h.name}
                  </button>
                );
              })}
            </div>
          </>
        }
        nowFinds={[
          ['Beitrittscode', 'Mitspieler einladen QR neuer Code', '', 'Mitspielen'],
          ['Wer spielt mit?', 'Helden aussetzen fehlt', ''],
        ]}
        topics={[
          {
            id: 'ki',
            name: 'Hilfe von der KI',
            about: view.helpers.length ? 'Verbunden: ' + view.helpers.join(', ') : 'Gerade keine verbunden',
            finds: [
              ['Rechner verbinden', 'Computer Helfer Terminal Claude Codex ChatGPT', ''],
              ...(view.paid ? [['Bezahlte KI', 'Kosten Geld Dollar OpenAI Claude Keine', '', 'Keine'] as const] : []),
            ],
            body: () => (
              <>
                {view.helpElsewhere !== null && (
                  <p class="sicher">
                    {view.helpElsewhere
                      ? `Deine Helfer sind gerade im Spiel „${view.helpElsewhere}“.`
                      : 'Die Helfer sind gerade in einem anderen Spiel.'}
                    {view.helpElsewhere && (
                      <button
                        class="mini"
                        onClick={() => attempt(() => api('/api/lead/help-here', {}), 'Die Helfer sind jetzt in diesem Spiel.')}
                      >
                        Hierher holen
                      </button>
                    )}
                  </p>
                )}
                <p>
                  {view.helpers.length
                    ? 'Verbunden: ' + view.helpers.join(', ') + '.'
                    : 'Gerade ist keine KI verbunden. Alles andere geht trotzdem.'}
                  {view.times.map((t) => (
                    <span key={t.helper} class="zeit">
                      {t.helper} braucht meist {Math.round(t.ms / 1000)} s ({t.count} {t.count === 1 ? 'Antwort' : 'Antworten'}).
                    </span>
                  ))}
                </p>
                {pairing ? (
                  <>
                    <p>Auf deinem Rechner im Terminal, gilt 10 Minuten und nur einmal. Der Helfer läuft danach im Hintergrund:</p>
                    <pre>{connectCommand(location.origin, pairing)}</pre>
                  </>
                ) : (
                  <button
                    class="mini"
                    onClick={() => attempt(async () => setPairing((await api<{ code: string }>('/api/lead/pairing', {})).code))}
                  >
                    Rechner verbinden
                  </button>
                )}
                {view.paid && (
                  <>
                    <p class="kosten">
                      Eine bezahlte KI springt nur ein, wenn sonst niemand antwortet. Neben der Wahl steht, was ein langer Abend etwa
                      kostet. Heute bisher: {dollars(view.paid.spent)} von höchstens {dollars(view.paid.cap)}.{' '}
                      {view.paid.full
                        ? 'Die Grenze ist erreicht, es geht ohne weiter.'
                        : view.paid.trouble
                          ? `${view.paid.chosen} nimmt gerade nichts an, vielleicht ist das Guthaben leer.`
                          : view.paid.offers.some((o) => o.name === view.paid!.chosen && o.to > view.paid!.cap)
                            ? 'An einem langen Abend kann diese Grenze vor dem Ende erreicht sein.'
                            : ''}
                    </p>
                    <div class="wer" role="group" aria-label="Bezahlte KI">
                      {[null, ...view.paid.offers].map((o) => {
                        const name = o?.name ?? null;
                        return (
                          <button
                            key={name}
                            class={view.paid!.chosen === name ? 'mini da' : 'mini'}
                            aria-pressed={view.paid!.chosen === name}
                            onClick={() => attempt(() => api('/api/lead/paid', { name }))}
                          >
                            {o ? `${o.name}, ${o.from} bis ${o.to} $` : 'Keine'}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
                {view.ears === 'loading' && <p>Die Spracherkennung wird gerade geladen, das passiert nur einmal.</p>}
                {view.ears === 'broken' && (
                  <p>Die Spracherkennung konnte nicht geladen werden. Ich versuche es alle 10 Minuten noch einmal.</p>
                )}
              </>
            ),
          },
          {
            id: 'abenteuer',
            name: 'Abenteuer',
            about: adv.title,
            finds: [
              ['Abend von vorn beginnen', 'neu zurücksetzen', ''],
              ['Anderes Abenteuer laden', 'Datei importieren', ''],
              ['Abenteuer sichern', 'speichern Datei herunterladen', ''],
            ],
            body: () => (
              <>
                <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => read(e.currentTarget.files?.[0])} />
                {sure === 'load' ? (
                  <p class="sicher">
                    „{loaded?.title}“ laden? {view.practice ? 'Im Chatroom läuft noch eine Übung, sie endet damit. ' : ''}Der Abend beginnt
                    dann von vorn.
                    <button
                      class="mini"
                      onClick={() =>
                        attempt(
                          () => api('/api/lead/adventure' + (view.practice ? '?uebung=ende' : ''), loaded),
                          'Das Abenteuer ist geladen.',
                          true,
                        )
                      }
                    >
                      {view.practice ? 'Übung beenden und laden' : 'Ja, laden'}
                    </button>
                    <button class="mini" onClick={() => setSure('')}>
                      Nein
                    </button>
                  </p>
                ) : sure === 'reset' ? (
                  <p class="sicher">
                    Trefferpunkte, Merkzettel und Szenen gehen auf Anfang.
                    <button
                      class="mini"
                      onClick={() => {
                        store.do({ type: 'reset' });
                        setSure('');
                        p.close();
                      }}
                    >
                      Ja, von vorn
                    </button>
                    <button class="mini" onClick={() => setSure('')}>
                      Nein
                    </button>
                  </p>
                ) : (
                  <div class="wer">
                    <button class="mini" onClick={() => setSure('reset')}>
                      Abend von vorn beginnen
                    </button>
                    <button class="mini" onClick={() => file.current?.click()}>
                      Anderes Abenteuer laden
                    </button>
                    <button class="mini" onClick={save}>
                      Abenteuer sichern
                    </button>
                  </div>
                )}
              </>
            ),
          },
          {
            id: 'ueben',
            name: 'Üben',
            about: 'Chatroom mit gespielten Figuren',
            finds: [['Chatroom öffnen', 'Übung Test', '']],
            body: () => (
              <>
                <p>Modelle aus deinen Abos spielen die Figuren, du leitest. Am besten auf einem zweiten Bildschirm.</p>
                <a class="mini" href="/uebung" target="uebung">
                  Chatroom öffnen
                </a>
              </>
            ),
          },
          {
            id: 'code',
            name: 'Leitung und Anmeldung',
            about: view.accounts ? 'Leitungscode, andere Spiele, abmelden' : 'Leitungscode, abmelden',
            finds: [
              ...(view.newCode !== 'no' ? [['Leitungscode ändern', 'Passwort', ''] as const] : []),
              ...(view.accounts ? [['Andere Spiele', 'wechseln Konto', ''] as const] : []),
              ['Hier abmelden', 'raus Logout', ''],
            ],
            body: () => (
              <>
                {view.newCode !== 'no' &&
                  (sure === 'lead' ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const data = Object.fromEntries(new FormData(e.currentTarget));
                        void attempt(
                          () => api('/api/lead/code', data),
                          'Der neue Leitungscode gilt. Wer nur den alten kannte, ist abgemeldet.',
                          true,
                        );
                      }}
                    >
                      <p>
                        {view.newCode === 'yes' && 'Damit kommst du auch ohne dein Konto auf diese Seite. '}
                        Die Mitspieler und deine Helfer bleiben verbunden.
                      </p>
                      {view.newCode === 'old' && (
                        <input name="old" type="password" aria-label="Bisheriger Leitungscode" placeholder="Bisheriger Code" required />
                      )}
                      <input
                        name="code"
                        type="password"
                        autocomplete="new-password"
                        aria-label="Neuer Leitungscode"
                        placeholder="Neuer Code, mindestens 8 Zeichen"
                        minLength={8}
                        maxLength={100}
                        required
                      />
                      <div class="wer">
                        <button class="mini">Code festlegen</button>
                        <button type="button" class="mini" onClick={() => setSure('')}>
                          Abbrechen
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div>
                      <button class="link" onClick={() => setSure('lead')}>
                        Leitungscode ändern
                      </button>
                    </div>
                  ))}
                {view.accounts && (
                  <div>
                    <a class="link" href="/leitung?spiele">
                      Andere Spiele
                    </a>
                  </div>
                )}
                <button class="link" onClick={() => attempt(async () => (await api('/api/lead/logout', {}), p.out()))}>
                  Hier abmelden
                </button>
              </>
            ),
          },
        ]}
      />
      <p class="ver">Version {view.version}</p>
    </aside>
  );
}
