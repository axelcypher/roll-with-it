/** Heads by kind, 100 by 100. */
export const HEADS: Record<string, string>;
export const BALL: string;
export const MARK_SIGN: Record<string, string>;
export const blockDie: (face: string, label: string) => string;
export const die: (n: number) => string;
export function paintPitch(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  square: number,
  edge: [number, number],
  pitch: { w: number; h: number; lines: number[]; wide: number; doors: [number, number][] },
  stone?: boolean,
  tall?: boolean,
  crowd?: boolean,
): void;
