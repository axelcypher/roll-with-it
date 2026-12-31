/** The two sides of the printed board. Rooms are first and last column and row, everything else is corridor. */
type Room = [number, number, number, number];
export interface Side {
  name: string;
  rooms: Room[];
  /** What the floor of each room looks like, in the order of `rooms`: how a photo from any side is read. */
  floors: string[];
  /** How this side looks as a whole, for whoever reads a photo. */
  looks: string;
}
export const SIDES_OF_BOARD = {
  vorn: {
    name: 'Vorderseite',
    rooms: [
      [1, 1, 4, 3],
      [5, 1, 8, 3],
      [9, 1, 11, 5],
      [14, 1, 16, 5],
      [17, 1, 20, 4],
      [21, 1, 24, 4],
      [1, 4, 4, 8],
      [5, 4, 8, 8],
      [17, 5, 20, 8],
      [21, 5, 24, 8],
      [10, 7, 15, 11],
      [1, 10, 4, 13],
      [5, 10, 6, 12],
      [7, 10, 8, 12],
      [17, 10, 20, 13],
      [21, 10, 24, 13],
      [1, 14, 4, 17],
      [5, 13, 8, 17],
      [9, 13, 11, 17],
      [14, 13, 17, 17],
      [18, 14, 20, 17],
      [21, 14, 24, 17],
    ],
    floors: [
      'ziegelrot',
      'rot-grau gewürfelt',
      'petrolblau',
      'leuchtend rot mit Rissen',
      'blaulila',
      'braun-orange gemischt',
      'violett',
      'beigegelb mit Rissen',
      'orangebraune Ziegel',
      'gelbgrün',
      'dunkelgrau, der größte Raum in der Mitte',
      'gelb-braun gestreift',
      'graublau, klein',
      'blassgrün, klein',
      'grau-rötlich gewürfelt',
      'gelborange',
      'hellgrau-violett',
      'hellrot-weiß gewürfelt',
      'goldorange Steine',
      'rot',
      'orange-violett',
      'olivgrün',
    ],
    looks:
      'die Vorderseite, ein gemauertes Verlies: Räume dicht an dicht mit hellen Linien dazwischen, Böden in vielen Farben, graulila Gänge, der größte Raum dunkelgrau in der Mitte',
  },
  hoehle: {
    name: 'Höhle',
    rooms: [
      [1, 0, 4, 2],
      [0, 4, 4, 6],
      [1, 8, 4, 10],
      [0, 12, 4, 14],
      [1, 16, 4, 18],
      [6, 1, 8, 4],
      [6, 6, 8, 8],
      [6, 10, 8, 12],
      [6, 14, 8, 17],
      [10, 1, 13, 5],
      [10, 7, 13, 11],
      [10, 13, 13, 17],
      [15, 0, 18, 3],
      [15, 5, 17, 7],
      [15, 11, 17, 13],
      [15, 15, 18, 18],
      [20, 1, 24, 4],
      [19, 5, 25, 13],
      [20, 14, 24, 17],
    ],
    floors: [
      'rosarot und violett',
      'dunkelrot',
      'gelbgrau mit grünem Rand',
      'olivbraun mit runden Steinen',
      'ocker und oliv',
      'rosarot, schmal',
      'orangebraun, klein',
      'orange, klein',
      'rostbraun, schmal',
      'sandgelb mit grünem Rand',
      'blaugrün mit hellem Streifen',
      'türkisgrün',
      'graugrün mit gelbem Licht',
      'olivgelb, klein',
      'graurosa, klein',
      'graurot',
      'olivgelb',
      'beigebraun mit Rippenknochen, der größte Raum am rechten Rand',
      'rosabraun',
    ],
    looks:
      'die Höhlenseite: einzelne Räume mit grauen Felsbrocken an den Rändern, dazwischen überall breite rostbraune Gänge aus Erde, der größte Raum beigebraun am Rand bei dem Schriftzug',
  },
} satisfies Record<string, Side>;
export type BoardName = keyof typeof SIDES_OF_BOARD;
export const boardOf = (name: BoardName): Side => SIDES_OF_BOARD[name];
export const isBoard = (v: unknown): v is BoardName => typeof v === 'string' && Object.hasOwn(SIDES_OF_BOARD, v);
