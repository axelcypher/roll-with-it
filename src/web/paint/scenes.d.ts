export interface Anchors {
  fire: number[] | null;
  eyes: number[] | null;
  gears: unknown[];
  ice: unknown;
}
export interface Flake {
  x: number;
  y: number;
}
export const FLAKES: Flake[];
export function mix(a: string, b: string, t: number): string;
/** Paints the still picture of a scene and returns where its living parts are. */
export function paintScene(c: HTMLCanvasElement, w: number, h: number, scene: number, light: boolean): Anchors;
export function paintLife(
  x: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: number,
  light: boolean,
  anchors: Partial<Anchors>,
  t: number,
  flakes: Flake[],
): void;
