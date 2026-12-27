/** Lets only well-formed steps of the game master through. */
import { ADJUST_KEYS, type Op } from '../shared/types.ts';

type Test = (v: unknown) => boolean;
const text =
  (max: number): Test =>
  (v) =>
    typeof v === 'string' && v.length <= max;
const int =
  (min: number, max: number): Test =>
  (v) =>
    Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const bool: Test = (v) => typeof v === 'boolean';
const maybe =
  (t: Test): Test =>
  (v) =>
    v === undefined || t(v);
const orNull =
  (t: Test): Test =>
  (v) =>
    v === null || t(v);
const id: Test = (v) => typeof v === 'string' && /^[\w-]{4,64}$/.test(v);
const at = int(0, Number.MAX_SAFE_INTEGER);

const PATCH: Record<(typeof ADJUST_KEYS)[number], Test> = {
  skill: text(40),
  target: int(1, 60),
  mode: int(0, 2),
  tool: text(80),
  foe: orNull(int(0, 20)),
  ask: int(0, 20),
  variant: int(0, 1_000_000),
  source: (v) => v === 'kit' || v === 'prepared' || v === 'ai',
  damage: orNull(int(0, 999)),
  weapon: orNull(int(0, 11)),
  sure: bool,
  tired: bool,
  heal: orNull(text(40)),
};
const patch: Test = (v) =>
  !!v &&
  typeof v === 'object' &&
  Object.entries(v).every(([k, x]) => ADJUST_KEYS.includes(k as never) && PATCH[k as keyof typeof PATCH](x));

const OPS: Record<Op['type'], Record<string, Test>> = {
  act: { id, at, who: text(40), text: text(500), example: maybe(int(0, 50)) },
  foeTurn: { id, at },
  adjust: { id, patch },
  who: { id: maybe(id), who: text(40) },
  roll: { id, n: int(1, 20), phone: maybe(id), source: maybe(PATCH.source) },
  finish: { id, apply: bool, note: id },
  undo: { id: maybe(id) },
  scene: { scene: int(0, 50) },
  hp: { who: text(40), by: int(-500, 500) },
  foeHp: { scene: int(0, 50), foe: int(0, 20), by: int(-999, 999) },
  counter: { to: int(0, 10) },
  note: { id, text: text(300) },
  noteDel: { id },
  use: { who: text(40), talent: text(60), used: int(0, 12) },
  away: { who: text(40), away: bool },
  ai: { on: bool },
  idea: { id, at },
  twist: { read: (v) => Array.isArray(v) && v.length > 0 && v.length <= 10 && v.every(text(1000)) },
  reset: {},
};

export function readOp(raw: unknown): Op | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.type !== 'string' || !Object.hasOwn(OPS, o.type)) return null;
  const fields = OPS[o.type as Op['type']];
  if (Object.keys(o).some((k) => k !== 'type' && !Object.hasOwn(fields, k))) return null;
  if (!Object.entries(fields).every(([k, t]) => t(o[k]))) return null;
  return o as Op;
}
