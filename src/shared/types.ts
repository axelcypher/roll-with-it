/** Everything the table knows. The adventure is data, the state is what changes during the evening. */

export type Result = 'k' | 'h' | 's'; // works, works but, goes wrong
export type Kind = 'force' | 'talk' | 'head' | 'free';
export type Art = 'village' | 'campfire' | 'door' | 'clockwork' | 'belfry';
export type Mode = 0 | 1 | 2; // normal, advantage, disadvantage

export interface Weapon {
  name: string;
  bonus: number;
  dice: [count: number, faces: number];
  plus: number;
  note?: string;
}
export interface Talent {
  name: string;
  text: string;
  uses: number;
}
export interface Hero {
  name: string;
  pronoun: 'sie' | 'er';
  sub: string;
  portrait: string;
  armor: number;
  hp: number;
  startHp?: number;
  initiative: number;
  speed: string;
  attack: number;
  abilities: Record<string, number>;
  skills: Record<string, number>;
  weapons: Weapon[];
  talents: Talent[];
  bench?: boolean; // does not play at first, for example a spare character
}

/** A rule that waits for the next roll. */
export interface Next {
  who?: string; // a hero; empty = anyone
  talkOnly?: boolean;
  mode?: Mode;
  dc?: number;
  scene?: boolean; // only in this scene
  why: string;
}
export interface Effect {
  self?: number;
  foes?: [index: number, hp: number][];
  counter?: number;
  next?: Omit<Next, 'who'> & { self?: boolean };
}
export interface Outcome {
  lines: string[];
  question: string;
  see: string;
  hear: string;
  one: string;
  after: string;
  effect?: Effect;
}
export type Outcomes = Record<Result, Outcome>;
/** Something the scene already knows: which roll it takes, or that it simply works. */
export interface Key {
  words: string[]; // one of them has to be in the plan; "glocke zieh" means both parts
  skill?: string;
  target?: number;
  win?: Outcome; // then there is nothing to roll
}
export interface Example extends Outcomes {
  who: string;
  text: string;
  skill: string;
  target: number;
}
export interface Idea {
  lines: string[];
  question: string;
}
export interface Scene {
  name: string;
  start: string;
  end: string;
  art: Art;
  foes: { name: string; hp: number; portrait: string }[];
  foeWord?: string; // "goblin": the word in a plan that means one of them
  foeIndex?: number; // which one is meant by that word
  foeAny?: string; // "Einer der Goblins"
  foeArmor: number;
  foe?: { bonus: number; dice: string; damage: number; call?: string };
  counter?: { name: string; max: number };
  price: string;
  softPrice?: string;
  softFail?: Outcome;
  open: string[];
  facts: [string, string][];
  ideas: Idea[];
  outcomes: Outcomes;
  more?: Partial<Record<Result, Outcome[]>>; // further texts that take turns with outcomes
  quiet?: Outcomes; // when nobody should notice: sneaking and nimble fingers
  keys?: Key[];
  done?: { foesLeft?: number; lines: string[]; question: string }; // when the counter is full or only so many foes stand
  hits?: { k: string[]; h: string[] };
  foeTurns?: { k: string[][]; s: string[][] };
  examples: Example[];
}
export interface Adventure {
  version: 1;
  title: string;
  playerArt?: Art;
  notes: string[];
  heroes: Hero[];
  scenes: Scene[];
}

export interface Note {
  id: string;
  text: string;
  fresh?: boolean;
}
export interface Ai {
  status: 'off' | 'wait' | 'ready' | 'none';
  since: number;
  by?: string;
  outcomes?: Outcomes;
}
export interface Action {
  id: string;
  at: number;
  foeTurn: boolean;
  who: string;
  text: string;
  skill: string;
  target: number;
  mode: Mode;
  tool: string; // "dem Gürtel"
  foe: number | null;
  tired: boolean;
  why: string;
  guess: 0 | 1 | 2; // known, guessed, no idea
  free: boolean;
  weapon: number | null; // of the hero; null = something improvised
  sure: boolean; // works without a roll
  key: number | null;
  took: Next | null; // the waiting rule that this roll uses up
  ask: number;
  variant: number;
  example: number | null;
  die: number | null;
  damage: number | null;
  source: 'kit' | 'prepared' | 'ai';
  ai: Ai;
}
export interface PhoneRoll {
  id: string;
  who: string;
  label: string;
  n: number;
  both?: [number, number];
  damage?: number;
  at: number;
}
export interface Undo {
  scene: number;
  who: string;
  self: number;
  foes: [number, number][];
  counter: number;
  note: string | null;
  next: Next | null;
  text: string;
  plan: string | null;
}
export interface State {
  scene: number;
  hp: Record<string, number>;
  foes: number[][];
  counters: number[];
  notes: Note[];
  next: Next | null;
  used: { scene: number; text: string }[];
  seen: boolean[];
  away: string[]; // heroes that nobody plays tonight
  uses: Record<string, number>; // "hero|talent" -> used up
  ai: boolean;
  turn: number;
  action: Action | null;
  idea: { id: string; at: number; by?: string; idea?: Idea } | null;
  rolls: PhoneRoll[];
  undos: Undo[]; // the last one first
}

export type Op =
  | { type: 'act'; id: string; at: number; who: string; text: string; example?: number }
  | { type: 'foeTurn'; id: string; at: number }
  | { type: 'adjust'; id: string; patch: Partial<Pick<Action, AdjustKey>> }
  | { type: 'who'; who: string }
  | { type: 'roll'; id: string; n: number; phone?: string }
  | { type: 'finish'; id: string; apply: boolean; note: string }
  | { type: 'undo' }
  | { type: 'scene'; scene: number }
  | { type: 'hp'; who: string; by: number }
  | { type: 'foeHp'; scene: number; foe: number; by: number }
  | { type: 'counter'; to: number }
  | { type: 'note'; id: string; text: string }
  | { type: 'noteDel'; id: string }
  | { type: 'use'; who: string; talent: string; used: number }
  | { type: 'away'; who: string; away: boolean }
  | { type: 'ai'; on: boolean }
  | { type: 'idea'; id: string; at: number }
  | { type: 'reset' };

/** Only the server makes these: answers of a helper and rolls of a player's phone. */
export type ServerOp =
  | Op
  | { type: 'aiWait'; id: string; by: string }
  | { type: 'aiNone'; id: string }
  | { type: 'aiAnswer'; id: string; by: string; outcomes: Outcomes }
  | { type: 'ideaAnswer'; id: string; by: string; idea: Idea }
  | { type: 'phone'; roll: PhoneRoll };

export const ADJUST_KEYS = ['skill', 'target', 'mode', 'tool', 'foe', 'ask', 'variant', 'source', 'damage', 'weapon', 'sure'] as const;
export type AdjustKey = (typeof ADJUST_KEYS)[number];
