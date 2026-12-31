export function paintBoard(canvas: HTMLCanvasElement, square: number): void;
/** What an <svg><defs> of the page has to contain: colours and one symbol `f-<kind>` for every figure. */
export const DEFS: string;
export const figure: (kind: string) => string;
export const rng: (seed: number) => () => number;
type Ctx = CanvasRenderingContext2D;
export function groove(c: Ctx, points: number[][], width: number, dark?: string, lit?: string): void;
export function grain(c: Ctx, width: number, height: number, amount: number, seed?: number): void;
export const lin: (id: string, stops: [number, string][], more?: string) => string;
