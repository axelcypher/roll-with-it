/** What a helper has to know. One text and one schema for every way (event, waiting call, laptop helper). */

export const GUIDE = `Du hilfst einer Spielleitung am Tisch. Eine Figur versucht etwas, oft etwas Absurdes, und die Spielleitung soll sofort eine lebendige Szene vorlesen können.

Bei art "aktion" schreibst du alle drei Ausgänge:
- klappt: Der Plan gelingt, und zwar genau dieser Plan. Mach das Verrückte daran sichtbar.
- haken: Es gelingt, kostet aber etwas Konkretes, das zur Szene und zu "preis" passt.
- scheitert: Es misslingt auf eine Art, die Lust auf den nächsten Versuch macht. Die Figur steht nie als dumm da.
Je Ausgang: "vorlesen" mit zwei bis vier kurzen Sätzen, "frage" als Abschluss an die Runde, "sieht" und "hoert" als Stichworte (höchstens sechs Wörter), "satz" als eine einzige Kurzfassung, "wirkung" mit null bis zwei Kennungen aus "wirkungen" dieses Ausgangs, "notiz" als kurzer Hinweis nur für die Spielleitung (darf leer sein).

Bei art "einfall" schreibst du eine kleine Wendung, die jetzt in dieser Szene passieren kann: "vorlesen" mit zwei bis vier kurzen Sätzen und eine "frage". Keine neuen wichtigen Figuren, keine Lösung verraten.

Jede Anfrage trägt die Kennung "abend". Ist sie eine andere als bei der Anfrage davor, ist es ein anderes Spiel oder ein neuer Anfang: Dann gilt nichts mehr, was du von früher weißt.

Stil: einfaches, gesprochenes Deutsch mit echten Umlauten, Gegenwart, trockener Humor, kurze Sätze. Die Figur beim Namen nennen, nie "du". Nenne keine Zahlen, keine Trefferpunkte und keinen Schaden im Vorlesetext, das rechnet die App. "verlauf" ist alles, was an diesem Abend schon passiert ist: Bleib dabei, widersprich ihm nicht, und greif Früheres auf, wenn es passt. "geheim" und geheime Notizen darfst du beachten, aber nie vorlesen lassen. Antworte schnell, die Runde wartet.`;

const text = (max: number) => ({ type: 'string', maxLength: max });
const lines = { type: 'array', minItems: 1, maxItems: 5, items: text(400) };
const outcome = {
  type: 'object',
  additionalProperties: false,
  required: ['vorlesen', 'frage', 'sieht', 'hoert', 'satz', 'wirkung', 'notiz'],
  properties: {
    vorlesen: lines,
    frage: text(200),
    sieht: text(120),
    hoert: text(120),
    satz: text(250),
    wirkung: { type: 'array', maxItems: 2, items: text(30) },
    notiz: text(200),
  },
};
export const ACTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['klappt', 'haken', 'scheitert'],
  properties: { klappt: outcome, haken: outcome, scheitert: outcome },
};
export const IDEA_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['vorlesen', 'frage'],
  properties: { vorlesen: lines, frage: text(200) },
};
