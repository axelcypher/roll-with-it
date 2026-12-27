export interface Pose {
  spin: number;
  ruht: boolean;
  wx: number;
  wy: number;
  y: number;
  s: number;
}
/** Paints a d20 that shows `n`. */
export function paintDie(x: CanvasRenderingContext2D, size: number, n: number, pose: Pose, colors: string[], light: boolean): void;
