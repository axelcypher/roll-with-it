/** Neutral building blocks for telling an outcome without any AI. Names, tools and foes are filled in later. */
import type { Kind, Outcome, Outcomes, Result } from './types.ts';

export const PLAN = ['Der Plan ist einfach: ', 'Der Plan klingt gut: ', 'Das ist der Plan: '];
export const RESULT_LINE: Record<Result, string[]> = {
  k: [
    'Und es klappt. Ganz genau so.',
    'Niemand hat daran geglaubt. Es klappt trotzdem.',
    'Kurz ist es ganz still. Dann ist klar: Es hat geklappt.',
    'Und siehe da: Es geht.',
    'Es sieht seltsam aus, aber es funktioniert.',
  ],
  h: [
    'Das klappt. Nur nicht ganz so wie gedacht.',
    'Es klappt, gerade so. Aber es hat Folgen.',
    'Das meiste davon klappt. Der Rest leider nicht.',
    'Es klappt. Dann passiert noch etwas.',
    'Knapp, aber es reicht. Ganz ohne Preis geht es nicht.',
  ],
  s: [
    'Leider geht er nicht auf.',
    'Es sieht kurz gut aus. Dann geht es schief.',
    'Es kommt ganz anders.',
    'Die Idee war gut. Der Rest nicht.',
    'Es fehlt nur ein kleines Stück. Aber es fehlt.',
  ],
};
export const LEAD: Record<Kind, Record<Result, string[][]>> = {
  free: {
    k: [
      ['Alle halten den Atem an.', 'Und dann zieht {N} es wirklich durch.'],
      ['Eigentlich dürfte das nicht gehen.', 'Bei {N} geht es.'],
      ['Einen Moment lang ist es ganz still.', 'Dann ist klar: Der Plan von {N} geht auf.'],
    ],
    h: [
      ['{N} zieht es durch, und es gelingt.', 'Jedenfalls fast alles daran.'],
      ['Der Plan von {N} geht auf.', 'Nur hat er eine Seite, an die keiner gedacht hat.'],
      ['Es gelingt, ganz knapp.', 'Und dann passiert noch etwas.'],
    ],
    s: [
      ['Der Anfang sieht wirklich gut aus.', 'Dann merkt {N}, dass der Plan nur einen Anfang hat.'],
      ['{N} gibt alles für diesen Plan.', 'Der Plan gibt leider nichts zurück.'],
      ['Einen Moment lang glauben alle daran.', 'Dann ist der Moment vorbei.'],
    ],
  },
  force: {
    k: [
      ['{N} holt Schwung und zögert keinen Moment.', 'Alles wackelt. Dann sitzt es.'],
      ['{N} spannt alle Muskeln an und legt los.', 'Erst gibt nichts nach. Dann alles auf einmal.'],
      ['Es sieht unmöglich aus. {N} macht es trotzdem.', 'Und es gelingt, beim ersten Versuch.'],
    ],
    h: [
      ['{N} legt alles hinein, und es gelingt.', 'Nur hört der Schwung danach nicht auf.'],
      ['Es gelingt, mit einem lauten Krachen.', '{N} stolpert drei Schritte weiter, als {er} wollte.'],
      ['{N} schafft es, aber nur mit Mühe.', 'Und der Lärm ist im ganzen Umkreis zu hören.'],
    ],
    s: [
      ['{N} holt Schwung, und für einen Augenblick sieht es großartig aus.', 'Dann rutscht {ihm} der Boden unter den Füßen weg.'],
      ['{N} nimmt all {ihre} Kraft zusammen.', 'Es bewegt sich nichts. Kein Stück.'],
      ['{N} stürmt los, einen Schritt zu schnell.', 'Der Schwung trägt {ihn} einfach vorbei.'],
    ],
  },
  talk: {
    k: [
      ['{N} sagt es laut, mit fester Stimme.', 'Einen Moment lang rührt sich niemand. Dann wirkt es.'],
      ['{N} findet genau den richtigen Ton.', 'Mit jedem Satz wird es stiller, und alle hören zu.'],
      ['Es sind nur ein paar Worte.', 'Aber {N} meint sie ernst, und das merkt man.'],
    ],
    h: [
      ['{N} redet, und die Worte kommen an.', 'Vielleicht ein wenig zu gut.'],
      ['Es klingt überzeugend, bis {N} noch einen Satz anhängt.', 'Den hätte es nicht gebraucht.'],
      ['Man glaubt {ihm}. Fast.', 'Ein Rest von Misstrauen bleibt in der Luft hängen.'],
    ],
    s: [
      ['{N} fängt an zu reden, und es klingt gut.', 'Dann verhaspelt {er} sich, genau an der wichtigsten Stelle.'],
      ['{N} redet und redet.', 'Irgendwann merkt {er}, dass schon lange keiner mehr zuhört.'],
      ['Die ersten Worte sitzen.', 'Bei den nächsten zieht jemand die Augenbrauen hoch.'],
    ],
  },
  head: {
    k: [
      ['{N} atmet ruhig aus und lässt sich Zeit.', 'Dann geht alles ganz leicht.'],
      ['{N} achtet auf jede Kleinigkeit.', 'Und auf einmal passt alles zusammen.'],
      ['Niemand achtet auf {ihn}.', 'Als sie es merken, ist es längst geschehen.'],
    ],
    h: [
      ['{N} bleibt ganz ruhig, und es gelingt.', 'Nur am Ende gibt es doch noch ein Geräusch.'],
      ['Der Plan geht auf, Schritt für Schritt.', 'Beim letzten Schritt schaut {N} einen Moment zu lange weg.'],
      ['Es klappt, knapp.', '{N} hält noch den Atem an, da rührt sich etwas.'],
    ],
    s: [
      ['{N} ist ganz ruhig. Alles läuft nach Plan.', 'Dann knackt etwas, viel zu laut.'],
      ['{N} schaut genau hin und ist sich sicher.', 'Genau eine Sekunde lang.'],
      ['Eigentlich war es ein guter Plan.', 'Leider hat er ein Loch, und {N} tritt genau hinein.'],
    ],
  },
};
export const WITH: Record<Result, string[]> = {
  k: [
    'Mit {W} hat hier wirklich niemand gerechnet.',
    'Dass das ausgerechnet mit {W} geht, wird später keiner glauben.',
    '{N} macht es tatsächlich mit {W}.',
  ],
  h: [
    'Mit {W} geht es, aber nicht ganz so wie gedacht.',
    '{N} macht es mit {W}, und das hat Folgen.',
    'Es liegt an {W}, dass es klappt. Und auch alles, was danach kommt.',
  ],
  s: ['Mit {W} sah das in Gedanken viel besser aus.', '{N} versucht es wirklich mit {W}.', 'Es liegt nicht an {W}. Jedenfalls nicht nur.'],
};

export const HITS: { k: string[]; h: string[] } = {
  k: ['{Z} taumelt zwei Schritte zurück.', 'Das sitzt. {Z} hatte damit nicht gerechnet.', 'Es trifft {Z}, und zwar richtig.'],
  h: ['Es trifft {Z}, nur nicht besonders fest.', '{Z} schwankt, bleibt aber stehen.', '{Z} bekommt es ab und wird jetzt richtig wütend.'],
};
export const FOE_TURNS: { k: string[][]; s: string[][] } = {
  s: [
    ['{Z} geht auf {N} los.', 'Einen Moment sieht es harmlos aus. Dann trifft es.'],
    ['{Z} ist schneller, als {N} dachte.', 'Der Schlag sitzt.'],
  ],
  k: [
    ['{Z} holt aus.', '{N} macht einen Schritt zur Seite, und der Schlag geht ins Leere.'],
    ['{Z} stürmt los, einen Schritt zu schnell.', '{N} muss nur ausweichen.'],
  ],
};
/** When a scene brings no words of its own for its end. */
export const DONE = {
  lines: ['Dann ist es vorbei. Von den Gegnern steht keiner mehr.'],
  question: 'Alle atmen durch. Was macht ihr jetzt?',
};
/** One hit on everybody at once. */
export const ALL_HIT: { k: string[]; h: string[] } = {
  k: ['Es trifft sie alle, einen nach dem anderen.', 'Keiner kommt schnell genug weg.'],
  h: ['Es streift jeden ein bisschen, aber keinen richtig.', 'Die meisten ducken sich, und trotzdem bekommt jeder etwas ab.'],
};

/** Looking, listening and knowing, when the scene has no words of its own for it. */
export const LOOK: Outcomes = {
  k: {
    lines: ['{N} lässt sich Zeit.', 'Und dann passt auf einmal alles zusammen.'],
    question: '{N}, was genau wolltest du herausfinden?',
    see: 'ein wichtiges Detail',
    hear: 'ein leises „Aha“',
    one: 'Auf einmal passt alles zusammen.',
    after: 'Verrate {ihm} etwas aus dieser Szene, das weiterhilft.',
  },
  h: {
    lines: ['Da ist etwas, ganz sicher.', 'Aber bevor {N} es richtig zu fassen bekommt, ist es wieder weg.'],
    question: '{N}, was glaubst du, was das war?',
    see: 'etwas, nur kurz',
    hear: 'ein Geräusch, gleich wieder weg',
    one: 'Da ist etwas, aber nur ganz kurz.',
    after: 'Gib {ihm} einen halben Hinweis.',
  },
  s: {
    lines: ['{N} schaut und horcht und überlegt.', 'Nichts. Jedenfalls nichts, was {ihm} auffällt.'],
    question: 'Was macht ihr stattdessen?',
    see: 'nichts Auffälliges',
    hear: 'nichts Besonderes',
    one: 'Nichts, was {ihm} auffällt.',
    after: 'Kein Hinweis. Jemand anderes darf es versuchen.',
  },
};

export const EASY: Outcome = {
  lines: [],
  question: 'Und was machen die anderen?',
  see: 'nichts Besonderes',
  hear: 'nichts Besonderes',
  one: 'Das geht einfach so.',
  after: 'Keine Folge. Weiter mit der nächsten Person.',
};

export const ALL_DOWN = [
  'Einer nach dem anderen sackt zusammen, und es wird dunkel.',
  'Dann wird es wieder hell. Jemand hat euch zugedeckt.',
  'Neben euch wird leise gestritten, was man jetzt mit euch macht.',
];
export const DOWN = ['{N} sackt zusammen und bleibt liegen.', 'Einen Moment lang ist es sehr still.'];
type Healed = { self: string[]; other: string[] };
export const HEAL: { potion: Healed; spell: Healed; care: Healed; fail: string[]; rest: Outcome } = {
  potion: {
    self: [
      '{N} zieht den Korken und trinkt alles in einem Zug.',
      'Es schmeckt nach Kirschen und ein bisschen nach alten Schuhen.',
      'Dann wird es warm, bis in die Zehen.',
    ],
    other: [
      '{N} hält {H} das Fläschchen an die Lippen.',
      'Ein Schluck, ein Husten, dann noch ein Schluck.',
      'Langsam kommt die Farbe zurück ins Gesicht.',
    ],
  },
  spell: {
    self: ['{N} schließt kurz die Augen und atmet tief ein.', 'Der Schmerz lässt nach, und die Kraft kommt zurück.'],
    other: [
      '{N} streckt die Hand nach {H} aus, und ein warmes Licht breitet sich aus.',
      'Die Wunden schließen sich, als wären sie nie da gewesen.',
    ],
  },
  care: {
    self: ['{N} beißt die Zähne zusammen und zieht den Verband fest.', 'Schön ist er nicht. Aber er hält.'],
    other: ['{N} kniet sich neben {H} und verbindet, was zu verbinden ist.', 'Schön sieht es nicht aus. Aber es hält.'],
  },
  fail: ['{N} wickelt und wickelt, und am Ende ist der Verband überall, nur nicht auf der Wunde.'],
  rest: {
    lines: [],
    question: '{H}, wie fühlst du dich?',
    see: 'die Farbe kehrt ins Gesicht zurück',
    hear: 'ein tiefer Atemzug',
    one: '',
    after: '',
  },
};

/** After a fight: nobody is left who could do something about it. */
export const CALM: Outcomes = {
  k: {
    lines: ['Niemand hält {N} davon ab.'],
    question: 'Und was machen die anderen?',
    see: 'es gelingt in aller Ruhe',
    hear: 'es ist ruhig geworden',
    one: 'Es klappt, und niemand hält {N} auf.',
    after: 'Es klappt.',
  },
  h: {
    lines: ['Es dauert länger als gedacht, und danach ist etwas kaputt.'],
    question: '{N}, was genau ist kaputtgegangen?',
    see: 'es gelingt, aber etwas geht dabei kaputt',
    hear: 'ein leises Knacks',
    one: 'Es klappt, aber etwas geht dabei kaputt.',
    after: 'Es klappt.',
  },
  s: {
    lines: ['Zum Glück schaut kaum jemand zu.'],
    question: 'Versucht es jemand anderes, oder geht ihr weiter?',
    see: '{N} schaut sich um, ob es jemand gesehen hat',
    hear: 'ein Räuspern',
    one: 'Es klappt nicht, aber es passiert auch nichts Schlimmes.',
    after: 'Keine Folge.',
  },
};

/** Something done to another hero: the table decides how serious it was. */
export const FRIEND: Outcomes = {
  k: {
    lines: ['{H} hat damit überhaupt nicht gerechnet.'],
    question: '{H}, was machst du jetzt?',
    see: '{H} mit großen Augen',
    hear: 'ein empörtes „He!“',
    one: '{H} hat damit überhaupt nicht gerechnet.',
    after: 'Kein Schaden. War es ernst gemeint, zieh {H} selbst ein paar TP ab.',
  },
  h: {
    lines: ['Dabei verlieren beide das Gleichgewicht.'],
    question: '{H}, was machst du jetzt?',
    see: 'zwei, die fast umfallen',
    hear: 'ein empörtes „He!“',
    one: '{N} und {H} verlieren beide das Gleichgewicht.',
    after: 'Kein Schaden. War es ernst gemeint, zieh {H} selbst ein paar TP ab.',
  },
  s: {
    lines: ['{H} macht einfach einen Schritt zur Seite.'],
    question: '{H}, was sagst du dazu?',
    see: '{N} greift ins Leere',
    hear: 'ein leises Lachen',
    one: '{H} macht einfach einen Schritt zur Seite.',
    after: 'Keine Folge.',
  },
};
export const EMPTY: Outcome = {
  lines: ['{N} versucht es, aber da ist nichts mehr.', 'Das war schon das letzte Mal.'],
  question: '{N}, was machst du stattdessen?',
  see: 'eine leere Hand',
  hear: 'ein enttäuschtes Seufzen',
  one: '{N} versucht es, aber da ist nichts mehr.',
  after: 'Schon verbraucht, keine Wirkung.',
};
export const TALENT: Outcome = {
  lines: ['{N} holt tief Luft und sammelt sich.', 'Dann ist die Kraft da, und alle spüren es.'],
  question: '{N}, was machst du damit?',
  see: '{N} steht auf einmal anders da',
  hear: 'ein tiefer Atemzug',
  one: '{N} sammelt sich, und alle spüren die Kraft.',
  after: '',
};
