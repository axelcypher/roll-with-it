/** The board games that have codes and a page of the game master of their own. */
export const BOARDS = ['heroquest', 'killteam', 'bloodbowl'] as const;
export type Board = (typeof BOARDS)[number];
export const BOARD_NAMES: Record<Board, string> = { heroquest: 'HeroQuest', killteam: 'Kill Team', bloodbowl: 'Blood Bowl' };

export interface DoorView {
  setUp: boolean; // the installation has a code for the game master
  account: { label: string; url: string } | null;
  version: string;
  /** Null: nobody leads this game in this browser. */
  in: {
    how: 'lead' | 'host' | 'dm';
    join: { code: string; url: string };
    before: boolean; // the one code for everything from before still opens this game
    own: boolean; // there is a code that leads this game only
    helper: boolean | null; // a computer with an AI is ready; null = this game needs none
  } | null;
}
