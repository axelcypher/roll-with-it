/** MCP endpoint (Streamable HTTP, stateless): tools for helpers and the event for clients that can receive one. */
import { STOP_COMMAND, connectCommand } from '../shared/connect.ts';
import { sceneOf } from '../shared/rules.ts';
import type { Broker } from './broker.ts';
import { DeliveryError, EVENT, type Events, ParamError } from './events.ts';
import { ACTION_SCHEMA, GUIDE, IDEA_SCHEMA } from './guide.ts';
import { PAIR_MS } from './auth.ts';
import { SEARCHES, searches } from '../shared/quest-rooms.ts';
import { SIGNS_OF_GAUGES } from '../shared/quest-script.ts';
import { THINGS_DRAWN } from '../shared/quest-objects.ts';
import { ITEMS, LOOKS, MONSTERS } from '../shared/quest.ts';
import { WHEN } from './quest-script.ts';
import { QUEST_GUIDE, type QuestBoard } from './quest.ts';
import type { Table } from './table.ts';

const PROTOCOLS = ['2025-03-26', '2025-06-18', '2025-11-25'];
const WAIT_MS = 50_000;
const MEMORY = 30_000; // characters
const s = (description: string, more: object = {}) => ({ type: 'string', description, ...more });
const object = (properties: object, required: string[] = []) => ({ type: 'object', additionalProperties: false, properties, required });
const SAID = object({
  fund: s('Nur was wörtlich vorgelesen wird, wenn etwas zum Vorschein kommt', { maxLength: 1200 }),
  leer: s('Nur was wörtlich vorgelesen wird, wenn da nichts ist', { maxLength: 1200 }),
});

const EVENING = 'Kennung abend aus lies_tisch oder der Anfrage, damit nichts in einem anderen Spiel landet';
const TOOLS = [
  {
    name: 'lies_tisch',
    description:
      'Zeigt Szene, Figuren mit Trefferpunkten, Gegner, Merkzettel, den ganzen bisherigen Verlauf und die offene Anfrage. Enthält Geheimnisse der Spielleitung.',
    inputSchema: object({}),
    annotations: { readOnlyHint: true },
  },
  {
    name: 'warte_auf_anfrage',
    description:
      'Wartet bis zu 50 Sekunden auf die nächste Anfrage der Spielleitung. Für Helfer, die keine Ereignisse empfangen. Beantworten mit antworte.',
    inputSchema: object({ name: s('Name des Helfers, wie er am Tisch angezeigt wird', { maxLength: 30 }) }, ['name']),
  },
  {
    name: 'antworte',
    description: `Beantwortet eine Anfrage (Ereignis ${EVENT} oder warte_auf_anfrage). Bei art "aktion" nur ausgaenge, bei "einfall" nur einfall. Meldet angenommen, zusatz (kam spät, liegt bereit), bereits_beantwortet, abgeschlossen oder ungueltig mit Feld.\n\n${GUIDE}`,
    inputSchema: object(
      { anfrage: s('Kennung der Anfrage'), ausgaenge: ACTION_SCHEMA, einfall: IDEA_SCHEMA, name: s('Name des Helfers', { maxLength: 30 }) },
      ['anfrage'],
    ),
  },
  {
    name: 'verbinde_laptop',
    description:
      'Für Claude Code oder Codex auf einem Rechner der Spielleitung (Desktop-PC oder Laptop, Windows, macOS oder Linux), wenn sie sagt: "Verbinde diesen Rechner mit Roll with It." Liefert den Befehl samt Kopplungscode, der dort den Helfer im Hintergrund startet. Nicht aus einer Cloud-Sitzung oder einem Chat ohne Terminal aufrufen. Ein schon verbundener Helfer läuft ungestört weiter.',
    inputSchema: object({}),
  },
  {
    name: 'notiere',
    description: 'Schreibt einen kurzen Eintrag auf den Merkzettel der Spielleitung.',
    inputSchema: object({ text: s('Der Eintrag', { maxLength: 300 }), abend: s(EVENING) }, ['text', 'abend']),
  },
  {
    name: 'lies_abenteuer',
    description: 'Gibt das geladene Abenteuer als JSON zurück (Figuren, Szenen, vorbereitete Texte). Voller Geheimnisse der Spielleitung.',
    inputSchema: object({}),
    annotations: { readOnlyHint: true },
  },
  {
    name: 'lade_abenteuer',
    description:
      'Ersetzt das Abenteuer und beginnt den Abend von vorn. Nur auf ausdrücklichen Wunsch der Spielleitung. Das alte Abenteuer bleibt als Sicherung erhalten. Bei einem Fehler wird nichts geändert und das falsche Feld genannt.',
    inputSchema: object(
      {
        abenteuer: { type: 'object', description: 'Das ganze Abenteuer, Aufbau wie bei lies_abenteuer' },
        abend: s(EVENING),
        bestaetigt: { type: 'boolean', description: 'true, wenn die Spielleitung das wirklich will' },
      },
      ['abenteuer', 'bestaetigt', 'abend'],
    ),
    annotations: { destructiveHint: true },
  },
  {
    name: 'heroquest_lies',
    description:
      'Zeigt das HeroQuest-Brett der Seite /heroquest: Helden, Monster mit ihren erlaubten Feldern, und ob gerade jemand auf die Züge der Monster wartet (anfrage). Gibt es ein Foto vom echten Brett, kommt es als Bild mit. Mit warten bis zu 50 Sekunden auf die nächste Anfrage warten.',
    inputSchema: object({ warten: { type: 'boolean', description: 'Erst antworten, wenn die Monster dran sind' } }),
    annotations: { readOnlyHint: true },
  },
  {
    name: 'heroquest_verlauf',
    description:
      'Gibt den gespeicherten Verlauf der HeroQuest-Spiele aus, zum Auswerten nach dem Spiel: jeden Schritt mit Zeit (UTC), Runde, wer ihn eingab, Text und geänderten Werten. Ändert nichts. Ohne spiel kommt die Liste der Spiele. Ein neues beginnt mit jedem aufgebauten Abenteuer und jedem geladenen Stand. Ein langer Verlauf kommt in Teilen: Steht in weiter eine Zahl, noch einmal mit ab aufrufen. Enthält alle Geheimnisse des DM, auch Verdecktes und Kommendes: nicht für die Züge der Monster benutzen und niemandem zeigen, der noch mitspielt.',
    inputSchema: object({
      spiel: { type: 'integer', minimum: 0, description: 'Nummer aus der Liste der Spiele' },
      ab: { type: 'integer', minimum: 0, description: 'Ab diesem Schritt, die Zahl aus weiter' },
    }),
    annotations: { readOnlyHint: true },
  },
  {
    name: 'heroquest_antworte',
    description: `Sagt die Züge der Monster an, wenn heroquest_lies eine anfrage nennt.\n\n${QUEST_GUIDE}`,
    inputSchema: object(
      {
        anfrage: s('Kennung aus heroquest_lies oder dem Ereignis'),
        zuege: {
          type: 'array',
          description: 'Jedes Monster einmal, in der Reihenfolge, in der sie ziehen',
          items: object(
            {
              id: s('Kennung des Monsters; neue vom Foto heißen neu1, neu2 in der Reihenfolge von figuren'),
              nach: s('Zielfeld wie F7, auch das eigene'),
              angriff: { type: ['string', 'null'], description: 'Kennung des Helden oder null' },
              erst: s('Reihenfolge', { enum: ['ziehen', 'angreifen'] }),
              satz: s('Was es tut, höchstens zwölf Wörter'),
            },
            ['id', 'nach'],
          ),
        },
        seite: s('Nur mit Foto: welche Seite des Bretts liegt', { enum: ['Vorderseite', 'Höhle'] }),
        figuren: {
          type: 'array',
          description:
            'Nur mit Foto: wo die Figuren wirklich stehen. Bekannte mit id, neue Monster mit art. Unsichere weglassen und in hinweis nennen',
          items: object({
            id: s('Bekannte Figur'),
            art: s('Art eines neuen Monsters'),
            feld: { type: ['string', 'null'], description: 'Feld wie C4, null = nicht zu finden' },
            sicher: { type: 'boolean', description: 'false, wenn jemand am Tisch nachsehen soll' },
            oder: s('Nur mit sicher false: das zweite Feld, das in Frage kommt'),
          }),
        },
        absicht: s('Was die Monster vorhaben, in einem Satz; nur für deine nächste Antwort', { maxLength: 400 }),
        erzaehlung: s('Ein bis zwei Sätze zum Vorlesen, wie eine Spielleitung den Zug erzählt', { maxLength: 500 }),
        hinweis: s('Was am Tisch jemand prüfen soll', { maxLength: 300 }),
        name: s('Name des Helfers', { maxLength: 30 }),
      },
      ['anfrage', 'zuege'],
    ),
  },
  {
    name: 'heroquest_abenteuer',
    description:
      'Legt ein Abenteuer für den DM der Seite /heroquest ab. Aufgebaut wird es erst, wenn der DM es auf seiner Seite wählt, dann ist alles verdeckt. Ein neues mit demselben Namen ersetzt das alte in der Liste. Der Inhalt ist geheim: Zeig ihn niemandem, der mitspielt.',
    inputSchema: object(
      {
        name: s('Wie der DM es in der Liste findet. Verrät nichts', { maxLength: 60 }),
        dauer: { type: 'integer', minimum: 5, maximum: 1440, description: 'Geschätzte Spielzeit in Minuten. Ohne schätzt die App' },
        monster: {
          type: 'array',
          items: object(
            {
              art: s('Art des Monsters', { enum: Object.keys(MONSTERS) }),
              feld: s('Feld wie C4'),
              name: s('Eigener Name', { maxLength: 24 }),
              notiz: s('Nur für den DM', { maxLength: 300 }),
              ...Object.fromEntries(
                ['kraft', 'intelligenz', 'bewegung', 'angriff', 'abwehr'].map((k) => [
                  k,
                  { type: 'integer', minimum: 0, maximum: 20, description: 'Sonst gilt der übliche Wert' },
                ]),
              ),
            },
            ['art', 'feld'],
          ),
        },
        brett: s('Seite des Bretts, sonst die Vorderseite', { enum: ['vorderseite', 'hoehle'] }),
        dinge: {
          type: 'array',
          items: object(
            {
              art: s(
                'Was es ist. ding liegt auch auf Möbeln, dort kann man gehen. Eigene Bilder haben als ding oder moebel: ' +
                  THINGS_DRAWN.map((t) => t.name).join(', ') +
                  ', auch als Teil des Namens',
                { enum: Object.keys(ITEMS) },
              ),
              feld: s('Feld wie C4, bei größeren das links oben. Nicht bei Türen'),
              kante: s('Nur bei Türen: v:x,y ist die Wand rechts neben dem Feld, h:x,y die darunter, x und y ab 0'),
              breit: { type: 'integer', minimum: 1, maximum: 6 },
              hoch: { type: 'integer', minimum: 1, maximum: 6 },
              name: s('Lesen alle, sobald es aufgedeckt ist', { maxLength: 40 }),
              notiz: s('Nur für den DM', { maxLength: 300 }),
              anzeige: s('id einer Anzeige: Sie zählt eins weiter, wenn der DM das Ding wegnimmt, die Truhe öffnet oder die Falle auslöst'),
            },
            ['art'],
          ),
        },
        tueren: { type: 'array', items: s('Kante einer schon offenen Tür, wie v:9,9') },
        gesperrt: { type: 'array', items: s('Feld, durch das niemand geht, wie C4') },
        anzeigen: {
          type: 'array',
          description: 'Eigene Anzeigen des Szenarios, etwa Glockenschläge 4 von 16. Mit von 1 ist es ein Haken, mit text ein Satz',
          items: object(
            {
              id: s('Kennung, darauf beziehen sich die Ereignisse', { maxLength: 30 }),
              name: s('Beschriftung. Lesen bei alle auch die Spieler', { maxLength: 30 }),
              zeichen: s('Bild', { enum: SIGNS_OF_GAUGES }),
              wert: { type: 'integer', description: 'Wert in Runde 1, sonst 0' },
              von: { type: 'integer', description: 'Ziel, 0 = keins' },
              je_runde: { type: 'integer', description: 'Um so viel geht es mit jeder neuen Runde von selbst weiter' },
              text: s('Ein Satz statt einer Zahl', { maxLength: 120 }),
              alle: { type: 'boolean', description: 'true: Spieler und Fernseher sehen sie. Sonst nur der DM, er kann es umstellen' },
            },
            ['id', 'name'],
          ),
        },
        raeume: {
          type: 'array',
          description:
            'Texte zum Vorlesen je Raum oder Gang, nur für den DM. Beim Aufdecken und Umsehen wählt er, was zum Vorschein kommt, und liest den passenden Text',
          items: object({
            feld: s('Irgendein Feld darin. Ohne feld gelten die Texte überall, wo es keine eigenen gibt'),
            name: s('Überschrift', { maxLength: 40 }),
            aufdecken: s(
              'Nur was wörtlich vorgelesen wird, wenn der Raum aufgedeckt wird. Nicht nötig, wenn ein Ereignis mit wann aufgedeckt den Text schon hat',
              {
                maxLength: 2000,
              },
            ),
            notiz: s('Nur für den DM, nicht zum Vorlesen, auch Hinweise zu den Suchen', { maxLength: 800 }),
            ...Object.fromEntries(searches.map((k) => [k, { ...SAID, description: `Wenn jemand danach sucht: ${SEARCHES[k][0]}` }])),
            besonderes: {
              type: 'array',
              description: 'Was man hier eigens untersuchen kann, etwa ein Brunnen',
              items: object(
                {
                  name: s('Wie es heißt', { maxLength: 40 }),
                  feld: s('Wo es steht. Gegenstände auf diesem Feld gehören dazu'),
                  ...SAID.properties,
                  notiz: s('Nur für den DM, nicht zum Vorlesen: Regeln dazu', { maxLength: 800 }),
                },
                ['name'],
              ),
            },
          }),
        },
        bilder: {
          type: 'array',
          description:
            'Bilder für den Fernseher, etwa Rätsel. Der DM blendet sie von Hand ein und aus, vorher sieht sie außer ihm niemand. Lösungen gehören nicht hinein. Höchstens 40, zusammen mit dem Abenteuer höchstens 32 MB',
          items: object(
            {
              name: s('Wie es beim DM heißt. Auf dem Fernseher steht der Name nicht', { maxLength: 60 }),
              notiz: s('Nur für den DM, etwa wann es dran ist', { maxLength: 300 }),
              daten: s('PNG, JPEG oder WebP in Base64, auch als data:-Adresse, höchstens 10 MB'),
            },
            ['name', 'daten'],
          ),
        },
        gegenstaende: {
          type: 'array',
          description: 'Was die Helden finden können. Nur der DM sieht es, bis er es einem Helden gibt, dann zeigen es alle Seiten kurz an',
          items: object(
            {
              name: s('Lesen dann alle', { maxLength: 40 }),
              text: s('Was es kann, lesen dann alle', { maxLength: 200 }),
              notiz: s('Nur für den DM', { maxLength: 300 }),
              feld: s('Wo es zu finden ist, etwa das Feld der Truhe'),
              anzahl: { type: 'integer', description: 'Sonst 1' },
              verbrauchbar: { type: 'boolean', description: 'Beim Benutzen wird es eins weniger' },
              heilt: { type: 'integer', description: 'Körperkraft, die ein Benutzen zurückgibt' },
              anzeige: s('id einer Anzeige, die eins weiter zählt, sobald ein Held es bekommt'),
              nur_hier: { type: 'boolean', description: 'true: Beim nächsten Abenteuer ist es weg' },
            },
            ['name'],
          ),
        },
        ereignisse: {
          type: 'array',
          description:
            'Texte und Ereignisse, nur für den DM. Ist wann erfüllt, meldet die Seite es dem DM. Er liest vor, ändert, löst aus oder lässt aus. Nichts geschieht von selbst',
          items: object(
            {
              id: s('Kennung', { maxLength: 30 }),
              name: s('Überschrift', { maxLength: 60 }),
              text: s('Nur was wörtlich vorgelesen wird. Regeln, Geheimnisse und Regie gehören in hinweis', { maxLength: 2000 }),
              hinweis: s('Nur für den DM, nicht zum Vorlesen: Regeln, Geheimnisse, Regie', { maxLength: 800 }),
              wann: {
                type: 'object',
                description: `Alles Genannte muss gelten, ohne wann entscheidet der DM. ${WHEN}`,
              },
              jede: { type: 'integer', description: 'Danach wieder nach so vielen Punkten der Anzeige oder Runden, sonst einmal' },
              monster: {
                type: 'array',
                description:
                  'Wie monster oben, dazu felder (statt feld, reihum), anzahl, mehr (bei jedem Mal so viele mehr), hoechstens (so viele davon leben zugleich) und wenn (wie wann). Ist ein Feld besetzt, gilt das nächste freie im selben Raum oder Gang',
                items: { type: 'object' },
              },
              werte: {
                type: 'array',
                description: 'name eines Monsters, dazu angriff, abwehr, bewegung, intelligenz oder kraft_dazu',
                items: { type: 'object' },
              },
              tueren: { type: 'array', description: 'kante, mit zu true fällt sie zu, sonst geht sie auf', items: { type: 'object' } },
              dinge: { type: 'array', description: 'Wie dinge oben', items: { type: 'object' } },
              zeigen: object(
                {
                  titel: s('Große Zeile', { maxLength: 60 }),
                  text: s('Ein Satz darunter', { maxLength: 200 }),
                  bild: s('Name eines Gegenstands oder Möbelstücks mit eigenem Bild, oder eine Monsterart', { maxLength: 40 }),
                  wirkung: s('Wie es aussieht', { enum: LOOKS }),
                },
                ['titel'],
              ),
              gesperrt: { type: 'array', items: s('Feld, das gesperrt wird') },
              frei: { type: 'array', items: s('Gesperrtes Feld, das frei wird') },
              aufdecken: { type: 'array', items: s('Feld, dessen Raum oder Gang aufgedeckt wird') },
              anzeigen: {
                type: 'array',
                description: 'id, dazu um (Punkte dazu), auf (neuer Wert), text oder alle',
                items: { type: 'object' },
              },
            },
            ['id', 'name'],
          ),
        },
      },
      ['name'],
    ),
  },
];

const EVENT_DEFINITION = {
  name: EVENT,
  description:
    'Die Spielleitung braucht jetzt Text: Eine Figur versucht etwas (art "aktion"), oder ihr fällt nichts ein (art "einfall"). Mit antworte beantworten, die Runde wartet.',
  delivery: ['webhook'],
  inputSchema: object({}),
  payloadSchema: {
    type: 'object',
    required: ['anfrage', 'art', 'frist_s', 'frist_bis'],
    properties: {
      anfrage: s('Kennung für antworte'),
      anleitung: s('Nur bei heroquest: was zu tun ist'),
      spiel: s('Titel des Abenteuers'),
      abend: s('Wechselt mit jedem Spiel und jedem neuen Anfang. Bei einer anderen Kennung gilt nichts mehr von früher'),
      art: s('aktion, einfall oder heroquest. Bei heroquest gilt nur anleitung', { enum: ['aktion', 'einfall', 'heroquest'] }),
      frist_s: { type: 'integer', description: 'Sekunden, in denen die Antwort noch gut kommt' },
      frist_bis: s('Dasselbe als Zeitpunkt in UTC'),
      figur: { type: 'object', description: 'Wer handelt, mit Zustand (nur bei aktion)' },
      was: s('Was die Figur vorhat'),
      womit: { type: ['string', 'null'], description: 'Gegenstand im Dativ' },
      probe: s('Worauf gewürfelt wird'),
      ziel: { type: 'integer', description: 'Zielzahl' },
      ziel_id: { type: ['string', 'null'], description: 'Kennung des Gegners, gegen den es geht' },
      wiederholt: { type: 'boolean', description: 'Diesen Trick gab es schon' },
      wirkungen: { type: 'object', description: 'Erlaubte Wirkungen je Ausgang, die App rechnet sie selbst' },
      szene: { type: 'object', description: 'Name, vorlesbarer Text, Gegner, Preis des Scheiterns' },
      gruppe: { type: 'array', description: 'Alle Figuren' },
      geheim: { type: 'object', description: 'Fakten und Merkzettel, nur für die Spielleitung' },
      zuletzt: { type: 'array', description: 'Die letzten Aktionen' },
      verlauf: { type: 'object', description: 'Was bisher am Abend passiert ist, nur für die Spielleitung. Alles davon zeigt lies_tisch' },
    },
  },
};

class RpcError extends Error {
  code: number;
  data?: object;
  constructor(code: number, message: string, data?: object) {
    super(message);
    this.code = code;
    this.data = data;
  }
}

const LAPTOP = `Führe befehl unverändert im Terminal dieses Rechners aus, in PowerShell, cmd oder einer Unix-Shell. Er lädt ein Skript von der App der Spielleitung und startet es im Hintergrund, es braucht Node 18 oder neuer.
Der Befehl kehrt nach höchstens zwei Minuten von selbst zurück, das Zeitlimit also auf mindestens 150 Sekunden setzen. Der Helfer läuft danach weiter, auch wenn diese Sitzung endet.
In einer Sandbox (zum Beispiel bei Codex) den Befehl mit Freigabe außerhalb der Sandbox ausführen: Er braucht Netz und startet Claude Code und Codex.
Der Code gilt nur einmal. Ist er abgelaufen, dieses Werkzeug noch einmal aufrufen.
Wechselt die Spielleitung den Rechner, auf dem neuen dasselbe tun und auf dem alten beenden ausführen.
Sag der Spielleitung danach in einem Satz, was die Ausgabe meldet, und gib den Code nicht wieder.`;

/** With the switch at the table off, a helper neither reads nor changes anything. */
const READS = ['lies_tisch', 'notiere', 'lies_abenteuer', 'lade_abenteuer'];

export class Mcp {
  private table: Table;
  private broker: Broker;
  private events: Events;
  private version: string;
  private pairing: () => { url: string; code: string } | null;
  private quest?: QuestBoard;
  private loaded: { before: string; after: string } | null = null; // the evenings around the last loaded adventure
  constructor(table: Table, broker: Broker, events: Events, version: string, pairing: Mcp['pairing'], quest?: QuestBoard) {
    this.table = table;
    this.broker = broker;
    this.events = events;
    this.version = version;
    this.pairing = pairing;
    this.quest = quest;
  }

  private readTable() {
    const { adventure: adv, state: t } = this.table;
    const scene = sceneOf(adv, t);
    const open = this.broker.current()?.data;
    return {
      spiel: adv.title,
      abend: this.table.evening,
      szene: {
        nummer: t.scene + 1,
        von: adv.scenes.length,
        name: scene.name,
        zeit: `${scene.start} bis ${scene.end}`,
        vorlesbar: scene.open,
      },
      figuren: adv.heroes.map((h) => ({ name: h.name, art: h.sub, tp: t.hp[h.name], tp_voll: h.hp, ruestung: h.armor })),
      gegner: scene.foes.map((f, i) => ({ id: `g${i}`, name: f.name, tp: t.foes[t.scene]?.[i], tp_voll: f.hp })),
      zaehler: scene.counter ? { name: scene.counter.name, stand: t.counters[t.scene], ziel: scene.counter.max } : null,
      geheim: { fakten: scene.facts.map(([a, b]) => `${a}: ${b}`), merkzettel: t.notes.map((n) => n.text) },
      zuletzt: t.used.slice(-10).map((u) => u.text),
      verlauf: this.broker.memory(MEMORY),
      offene_anfrage: open ? { ...open, verlauf: undefined } : null, // the same as above
    };
  }

  /** Meant for another game, or for the evening before. Without the mark nobody can tell. */
  private astray(evening: unknown) {
    if (evening === this.table.evening) return null;
    return typeof evening === 'string'
      ? { status: 'anderer_abend', grund: 'Inzwischen ist ein anderes Spiel oder ein neuer Abend offen. Lies zuerst mit lies_tisch nach.' }
      : {
          status: 'abend_fehlt',
          grund: 'Gib abend mit, die Kennung steht in lies_tisch und in jeder Anfrage. So landet nichts im falschen Spiel.',
        };
  }

  private async call(client: string, name: string, a: Record<string, unknown>, signal: AbortSignal): Promise<object> {
    const helper =
      String(a.name ?? '')
        .trim()
        .slice(0, 30) || client;
    if (!this.table.state.ai && READS.includes(name))
      return { status: 'abgeschaltet', grund: 'Die Spielleitung hat die Hilfe von der KI gerade ausgeschaltet.' };
    switch (name) {
      case 'lies_tisch':
        return this.readTable();
      case 'warte_auf_anfrage': {
        const r = await this.broker.next(helper, WAIT_MS, signal);
        return { anfrage: r?.data ?? null, ...(r ? { anleitung: GUIDE } : {}) };
      }
      case 'antworte':
        return this.broker.answer(helper, a.anfrage, a);
      case 'verbinde_laptop': {
        const p = this.pairing();
        if (!p) return { status: 'nicht_eingerichtet', grund: 'Die Spielleitung muss sich zuerst einmal auf /leitung anmelden.' };
        if (!p.url) return { status: 'nicht_eingerichtet', grund: 'Auf dem Server fehlt PUBLIC_URL, die Adresse der App.' };
        return {
          status: 'bereit',
          befehl: connectCommand(p.url, p.code),
          gilt_minuten: PAIR_MS / 60_000,
          beenden: STOP_COMMAND,
          anleitung: LAPTOP,
        };
      }
      case 'notiere': {
        const text = String(a.text ?? '').trim();
        if (!text) throw new RpcError(-32602, 'text fehlt');
        const astray = this.astray(a.abend);
        if (astray) return astray;
        if (this.table.locked) return { status: 'uebung', grund: 'Gerade läuft eine Übung, die Notiz ginge danach verloren.' };
        if (this.table.state.notes.some((n) => n.text === text)) return { status: 'notiert' }; // sent twice
        this.table.apply({ type: 'note', id: 'n' + Date.now().toString(36), text });
        return { status: 'notiert' };
      }
      case 'lies_abenteuer':
        return { spiel: this.table.adventure.title, abend: this.table.evening, abenteuer: this.table.adventure };
      case 'lade_abenteuer': {
        if (a.bestaetigt !== true) throw new RpcError(-32602, 'bestaetigt muss true sein');
        // the same call again must not throw away an evening that has begun
        const again = this.loaded?.after === this.table.evening && a.abend === this.loaded.before;
        if ((again || a.abend === this.table.evening) && JSON.stringify(a.abenteuer) === JSON.stringify(this.table.adventure))
          return { status: 'geladen', titel: this.table.adventure.title, abend: this.table.evening };
        const astray = this.astray(a.abend);
        if (astray) return astray;
        const before = this.table.evening;
        const error = this.table.load(a.abenteuer);
        if (error) return { status: 'ungueltig', grund: error };
        this.loaded = { before, after: this.table.evening };
        return { status: 'geladen', titel: this.table.adventure.title, abend: this.table.evening };
      }
      case 'heroquest_lies':
        if (a.warten === true) await this.quest?.wait(WAIT_MS, signal);
        return this.quest?.view() ?? {};
      case 'heroquest_verlauf':
        return this.quest?.story(a) ?? {};
      case 'heroquest_antworte':
        return this.quest?.answer(helper, a.anfrage, a) ?? {};
      case 'heroquest_abenteuer': {
        const why = this.quest?.addMap(a);
        return why ? { status: 'ungueltig', grund: why } : { status: 'abgelegt' };
      }
    }
    throw new RpcError(-32602, `unknown tool ${name.slice(0, 60)}`);
  }

  private async handle(client: string, method: string, p: Record<string, unknown>, signal: AbortSignal): Promise<object> {
    switch (method) {
      case 'initialize':
        return {
          protocolVersion: PROTOCOLS.includes(String(p.protocolVersion)) ? p.protocolVersion : '2025-06-18',
          capabilities: { tools: {}, events: {} },
          serverInfo: { name: 'roll-with-it', version: this.version },
          instructions:
            'Roll with It: schnelle Hilfe für eine Spielleitung am Tisch. Anfragen kommen als Ereignis oder über warte_auf_anfrage und werden mit antworte beantwortet.',
        };
      case 'ping':
        return {};
      case 'tools/list':
        return { tools: TOOLS };
      case 'events/list':
        return { events: [EVENT_DEFINITION] };
      case 'tools/call': {
        const args = (p.arguments ?? {}) as Record<string, unknown>;
        if (typeof args !== 'object' || Array.isArray(args)) throw new RpcError(-32602, 'arguments must be an object');
        const name = String(p.name ?? '').replace(/^rollwithit_/, '');
        const result = await this.call(client, name, args, signal);
        const photo = name === 'heroquest_lies' && this.quest?.image();
        return {
          content: [
            { type: 'text', text: JSON.stringify(result) },
            ...(photo
              ? [{ text: 'Foto vom Brett:', data: photo }, ...this.quest!.more()].flatMap((p) => [
                  { type: 'text', text: p.text },
                  { type: 'image', data: p.data, mimeType: 'image/jpeg' },
                ])
              : []),
          ],
          structuredContent: result,
        };
      }
      case 'events/subscribe':
        return this.events.subscribe(client, p);
      case 'events/unsubscribe':
        return this.events.unsubscribe(client, p);
    }
    throw new RpcError(-32601, `method not found: ${method.slice(0, 60)}`);
  }

  /** One JSON-RPC message; null means "accepted, nothing to say". */
  async message(client: string, raw: unknown, signal: AbortSignal): Promise<object | null> {
    const m = raw as { id?: unknown; method?: unknown; params?: unknown };
    const id = m?.id ?? null;
    if (!m || typeof m !== 'object' || typeof m.method !== 'string' || (m.params != null && typeof m.params !== 'object'))
      return { jsonrpc: '2.0', id, error: { code: -32600, message: 'invalid request' } };
    if (m.id === undefined) return null;
    try {
      return { jsonrpc: '2.0', id, result: await this.handle(client, m.method, (m.params ?? {}) as Record<string, unknown>, signal) };
    } catch (e) {
      if (e instanceof RpcError) return { jsonrpc: '2.0', id, error: { code: e.code, message: e.message, data: e.data } };
      if (e instanceof ParamError) return { jsonrpc: '2.0', id, error: { code: -32602, message: e.message } };
      if (e instanceof DeliveryError)
        return { jsonrpc: '2.0', id, error: { code: -32015, message: 'CallbackEndpointError', data: { reason: e.reason } } };
      console.error('mcp', m.method, e);
      return { jsonrpc: '2.0', id, error: { code: -32603, message: 'internal error' } };
    }
  }
}
