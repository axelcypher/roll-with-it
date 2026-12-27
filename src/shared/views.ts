import type { Art, Hero, Mode, State } from './types.ts';

/** What the page of the game master gets. */
export interface LeadView {
  rev: number;
  adventureRev: number;
  state: State;
  steps: string[]; // keys of the last steps that are in this state
  helpers: string[];
  helpElsewhere: string | null; // title of the game where the helpers of the installation are, if not in this one; '' = this page may not know it
  newCode: 'yes' | 'old' | 'no'; // may this page set the code of the game master; `old`: together with the old one
  times: { helper: string; count: number; ms: number }[];
  players: string[];
  join: { code: string; url: string };
  /** The paid APIs to choose from, and what they cost this evening. */
  paid: {
    offers: { name: string; from: number; to: number }[];
    chosen: string | null;
    spent: number;
    cap: number;
    full: boolean;
    trouble: boolean;
  } | null;
  ears: 'off' | 'loading' | 'ready' | 'broken';
  version: string;
  game: string; // which of the games on this server
  accounts: boolean; // there can be more than one
  practice: boolean; // the table is only a rehearsal right now
}
/** What the page of the game master knows before anybody is signed in to a game. */
export interface Entry {
  setUp: boolean;
  in: boolean;
  account: { label: string; url: string } | null;
  games: { id: string; title: string | null; created: number | null; open: boolean }[] | null; // null = no account signed in; no title = its file can not be read
  free: boolean; // the first game has a code and does not belong to an account yet
}
/** What a player gets: the own sheet and nothing about scenes, foes or notes. */
export interface PlayerView {
  rev: number;
  evening: string; // goes along with every step
  art: Art;
  heroes: { name: string; sub: string; portrait: string; taken: boolean }[];
  me: {
    hero: Hero;
    hp: number;
    uses: Record<string, number>;
    ask: { id: string; skill: string; mode: Mode; weapon: string | null } | null;
  } | null;
}

export type Pace = 'calm' | 'normal' | 'wild';
export interface Said {
  id: number;
  at: number;
  who: string; // a hero; empty = the game master
  kind: 'say' | 'roll' | 'info';
  text: string;
  cut?: boolean; // somebody fell into the word
  live?: { ms: number; gone: number }; // still being said: how long it takes, how much of it is over
}
export const MAX_SAY = 4000; // what the game master says at once
/** The chat room of a rehearsal. Only the game master sees it. */
export interface RoomView {
  active: boolean;
  paused: '' | 'hand' | 'silence' | 'limit' | 'trouble';
  trouble: string;
  pace: Pace;
  saving: boolean; // they talk less than wanted, because the limit of the hour is near
  table: number; // the adventure the messages belong to
  own: boolean; // the own adventure, not the small one that comes with the app
  titles: { own: string; demo: string };
  art: Art;
  can: ('claude' | 'codex')[]; // programs that are ready on a connected computer
  players: {
    name: string;
    sub: string;
    portrait: string;
    hp: number;
    max: number;
    model: string;
    character: string;
    doing: '' | 'thinks' | 'talks';
    ask: string | null;
  }[];
  messages: Said[];
  faces: Record<string, string>; // name -> portrait, also when the rehearsal is over
  reading: { id: string; text: string; ask?: string } | null; // what the page of the game master shows to read aloud; `ask`: a question before it
  rolled: string | null; // whose number waits on the page of the game master
  used: { claude: number; codex: number; claudeMax: number; codexMax: number };
  ears: LeadView['ears'];
  game: string; // which of the games on this server
  helpElsewhere: LeadView['helpElsewhere'];
  version: string;
}
