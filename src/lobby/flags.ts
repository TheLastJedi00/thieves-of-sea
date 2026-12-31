import { draw, type Ink } from './pixels';

/** Lado de uma bandeira, em pixels. */
export const FLAG = 12;
const bands = (at: number, colors: string): Ink => colors[Math.min(Math.floor((at * colors.length) / FLAG), colors.length - 1)] as Ink;
const quarters = (x: number, y: number, colors: string): Ink => colors[(y < 6 ? 0 : 2) + (x < 6 ? 0 : 1)] as Ink;
const cross = (x: number, y: number): boolean => x === 5 || x === 6 || y === 5 || y === 6;
const saltire = (x: number, y: number): boolean => Math.abs(x - y) < 2 || Math.abs(11 - x - y) < 2;
const inner = (x: number, y: number, edge: number): boolean => x >= edge && y >= edge && x < FLAG - edge && y < FLAG - edge;
/** Rabo de andorinha. */
const cut = (x: number, y: number): boolean => x > 11 - (y < 6 ? y : 11 - y) + 2;

/** O código internacional de sinais. As letras são quadradas, e os números, flâmulas que afinam. */
const FLAGS: Readonly<Record<string, (x: number, y: number) => Ink | null>> = {
  A: (x, y) => (cut(x, y) ? null : x < 5 ? 'w' : 'b'),
  B: (x, y) => (cut(x, y) ? null : 'r'),
  C: (_, y) => bands(y, 'bwrwb'),
  D: (_, y) => bands(y, 'ybby'),
  E: (_, y) => bands(y, 'br'),
  F: (x, y) => (Math.abs(x - 5.5) + Math.abs(y - 5.5) <= 5 ? 'r' : 'w'),
  G: (x) => bands(x, 'ybybyb'),
  H: (x) => bands(x, 'wr'),
  J: (_, y) => bands(y, 'bwb'),
  K: (x) => bands(x, 'yb'),
  L: (x, y) => quarters(x, y, 'ykky'),
  M: (x, y) => (saltire(x, y) ? 'w' : 'b'),
  N: (x, y) => ((Math.floor(x / 3) + Math.floor(y / 3)) % 2 ? 'w' : 'b'),
  P: (x, y) => (inner(x, y, 4) ? 'w' : 'b'),
  Q: () => 'y',
  R: (x, y) => (cross(x, y) ? 'y' : 'r'),
  S: (x, y) => (inner(x, y, 4) ? 'b' : 'w'),
  T: (x) => bands(x, 'rwb'),
  U: (x, y) => quarters(x, y, 'rwwr'),
  V: (x, y) => (saltire(x, y) ? 'r' : 'w'),
  W: (x, y) => (inner(x, y, 4) ? 'r' : inner(x, y, 2) ? 'w' : 'b'),
  X: (x, y) => (cross(x, y) ? 'b' : 'w'),
  Y: (x, y) => ((x + y) % 6 < 3 ? 'y' : 'r'),
  Z: (x, y) => (x > y ? (x + y < 11 ? 'y' : 'b') : x + y < 11 ? 'k' : 'r'),
  2: (x, y) => ((x - 4) ** 2 + (y - 5.5) ** 2 < 7 ? 'w' : 'b'),
  3: (x) => bands(x, 'rwb'),
  4: (x, y) => (x === 4 || x === 5 || y === 5 || y === 6 ? 'w' : 'r'),
  5: (x) => bands(x, 'yb'),
  6: (_, y) => bands(y, 'kw'),
  7: (_, y) => bands(y, 'yr'),
  8: (x, y) => (x === 4 || x === 5 || y === 5 || y === 6 ? 'r' : 'w'),
  9: (x, y) => quarters(x, y, 'wkry'),
};
/** Cada caractere dos códigos tem a sua. */
export const flagAt = (sign: string, x: number, y: number): Ink | null => (/\d/.test(sign) && Math.abs(y - 5.5) > 5.5 - x * 0.28 ? null : (FLAGS[sign]?.(x, y) ?? null));

/** A bandeira de um caractere, com um contorno que a separa do fundo. */
export const flag = (sign: string): HTMLCanvasElement =>
  draw(FLAG + 2, FLAG + 2, (x, y) => {
    const ink = (i: number, k: number): Ink | null => (i < 0 || k < 0 || i >= FLAG || k >= FLAG ? null : flagAt(sign, i, k));
    const [i, k] = [x - 1, y - 1];
    return ink(i, k) ?? (ink(i - 1, k) || ink(i + 1, k) || ink(i, k - 1) || ink(i, k + 1) ? 'k' : null);
  });
