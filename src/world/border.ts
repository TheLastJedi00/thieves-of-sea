import { MAP_HALF } from './map';

/** Da linha da borda até onde a água já é preta, em metros. */
export const BORDER_WIDTH = 300;

/** Quanto se está fora do mapa: 0 até a linha da borda e 1 a `BORDER_WIDTH` dela. O GLSL da água repete esta conta. */
export function borderAt(x: number, z: number): number {
  const beyond = (v: number): number => Math.max(Math.abs(v) - MAP_HALF, 0);
  return Math.min(Math.hypot(beyond(x), beyond(z)) / BORDER_WIDTH, 1);
}
