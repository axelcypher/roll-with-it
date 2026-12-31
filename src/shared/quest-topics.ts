/** Where every setting of HeroQuest lives: one list for the page of the DM, the page of the players and the page of the host. */

/** What the search leads to: the words on the page, more words for it, who has it there (d = DM, f = players without a DM, m = players with one), and the text to go to if it is another. */
export type Find = readonly [label: string, words: string, who: string, at?: string];
export interface TopicName {
  id: string;
  name: string;
  about: string;
  finds: readonly Find[];
}

export const NOW: readonly Find[] = [
  ['Wer führt die Monster?', 'KI Claude Astra ChatGPT wir selbst', 'dfm'],
  ['Wie hart spielen die Monster?', 'Schwierigkeit schwer leicht gnädig normal gemein', 'df'],
];

export const TOPICS: readonly TopicName[] = [
  {
    id: 'helden',
    name: 'Helden',
    about: 'Helden und Söldner dazu',
    finds: [
      ['Held aussetzen lassen oder zurückholen', 'Pause fehlt abwesend wieder dazu', 'd', 'Helden und Söldner dazu'],
      ['Anderer Held', 'dazu neu hinzufügen Spieler', 'd'],
      ['Söldner', 'dazu Gold anheuern', 'd'],
      ['Weitere Helden', 'Klassen Erweiterung Waldläufer dazu', 'd'],
    ],
  },
  {
    id: 'brett',
    name: 'Brett',
    about: 'Aufdecken, Dinge, Seite des Bretts',
    finds: [
      ['Alles zeigen', 'aufdecken Nebel verdeckt', 'd'],
      ['Brett verdecken', 'Nebel zudecken', 'd'],
      ['Dinge auf dem Brett', 'Möbel Türen Fallen Truhen Liste', 'd'],
      ['Offene Türen', 'Tür einrichten', 'fm'],
      ['Gesperrte Felder', 'Geröll Steine einrichten', 'fm'],
      ['Welche Seite des Bretts?', 'Rückseite Vorderseite umdrehen', 'df'],
    ],
  },
  {
    id: 'abenteuer',
    name: 'Abenteuer',
    about: 'Aufbauen, Texte und Ereignisse, neu beginnen',
    finds: [
      ['Texte und Ereignisse', 'vorlesen auslösen Ablauf Raumtexte Szenario', 'd'],
      ['Bilder für den Fernseher', 'TV Rätsel zeigen einblenden ausblenden hochladen Handout', 'd'],
      ['Truhen und Fallen', 'offen ausgelöst Schätze', 'd'],
      ['Abenteuer aufbauen und verwalten', 'Szenario Szenarien umbenennen löschen Spielzeit laden', 'd', 'Aufbauen'],
      ['Gelöschte Abenteuer', 'zurückholen Papierkorb', 'd'],
      ['Abenteuer als Text einfügen', 'importieren JSON ablegen', 'd'],
      ['Neues Abenteuer mit diesen Helden', 'von vorn neu beginnen zurücksetzen leeren', 'd'],
      ['Eigene Karten', 'Gegenstände Ausrüstung drucken Editor', 'd'],
    ],
  },
  {
    id: 'stand',
    name: 'Spielstand',
    about: 'Sichern, laden, Verlauf, Fotos',
    finds: [
      ['Stand sichern', 'speichern', 'dfm'],
      ['Gesicherte Stände', 'laden früher zurück', 'dfm'],
      ['Verlauf', 'Schritte Würfe was ist passiert Protokoll', 'd'],
      ['Fotos', 'Bilder', 'dfm'],
      ['Neues Abenteuer mit diesen Helden', 'von vorn neu beginnen zurücksetzen leeren', 'fm'],
    ],
  },
  {
    id: 'regeln',
    name: 'Regeln',
    about: 'Regelsatz wählen oder ändern',
    finds: [
      ['Regeln', 'Hausregeln zu fünft Original Werte der Monster', 'df'],
      ['Eigene Regeln', 'kopieren ändern Monster stärker schwächer', 'df', 'ändern'],
    ],
  },
  {
    id: 'ansicht',
    name: 'Ansicht und Ton',
    about: 'Hell oder dunkel, Fernseher, Vorlesen',
    finds: [
      ['Helle oder dunkle Ansicht', 'Farben Licht', 'dfm', 'e Ansicht'],
      ['Für den Fernseher', 'TV großer Bildschirm', 'dfm'],
      ['Züge vorlesen', 'Ton Stimme Sprache laut', 'dfm'],
      ['Feste Kamera nehmen', 'Foto', 'dfm'],
    ],
  },
  {
    id: 'codes',
    name: 'Codes und Geräte',
    about: 'Mitspieler, DM, Rechner, Kamera',
    finds: [
      [
        'Beitrittscode und Leitung',
        'Beitrittscode QR Mitspieler einladen Rechner KI verbinden Anmeldung Leitungscode',
        'dfm',
        'Spielleitung',
      ],
      ['Zugang als DM', 'Code Passwort werden wechseln', 'dfm', 'DM'],
      ['DM-Zugang zurücksetzen', 'Code vergessen', 'd'],
      ['Feste Kamera', 'Schlüssel Bilder', 'd'],
    ],
  },
];

export const topicsOf = (who: 'd' | 'f' | 'm') =>
  TOPICS.map((t) => ({ ...t, finds: t.finds.filter((f) => f[2].includes(who)) })).filter((t) => t.finds.length > 0);
