/** Neutral building blocks for telling an outcome without any AI. Names, tools and foes are filled in later. */
import type { Kind, Result } from './types.ts';

export const RESULT_LINE: Record<Result, string[]> = {
  k: [
    'Und es klappt. Ganz genau so.',
    'Niemand hat daran geglaubt. Es klappt trotzdem.',
    'Kurz ist es ganz still. Dann ist klar: Es hat geklappt.',
  ],
  h: [
    'Das klappt. Nur nicht ganz so wie gedacht.',
    'Es klappt, gerade so. Aber es hat Folgen.',
    'Das meiste davon klappt. Der Rest leider nicht.',
  ],
  s: ['Leider geht er nicht auf.', 'Es sieht kurz gut aus. Dann geht es schief.', 'Es kommt ganz anders.'],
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
/** Clever nonsense that works: the whole group profits. */
export const FREE_WIN = {
  lines: ['Alle schauen {ihn} an, und keiner weiß, was er sagen soll.'],
  question: 'Diesen Moment könnt ihr nutzen. Was macht ihr?',
  see: 'verblüffte Gesichter',
  hear: 'einen Moment lang nichts',
  one: 'Es klappt, und alle schauen verblüfft.',
  after: 'Der nächste Wurf der Gruppe hat Vorteil.',
  effect: {
    next: { mode: 1 as const, scene: true, why: 'Vorteil von vorhin: Der nächste Wurf der Gruppe hat Vorteil.' },
  },
};
