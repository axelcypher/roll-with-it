import type { Art, Hero, Mode, State } from './types.ts';

/** What the page of the game master gets. */
export interface LeadView {
  rev: number;
  adventureRev: number;
  state: State;
  steps: string[]; // keys of the last steps that are in this state
  helpers: string[];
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
}
/** What a player gets: the own sheet and nothing about scenes, foes or notes. */
export interface PlayerView {
  rev: number;
  art: Art;
  heroes: { name: string; sub: string; portrait: string; taken: boolean }[];
  me: {
    hero: Hero;
    hp: number;
    uses: Record<string, number>;
    ask: { id: string; skill: string; mode: Mode; weapon: string | null } | null;
  } | null;
}
