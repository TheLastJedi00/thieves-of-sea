import { clamp } from '../core/math';
import type { Point } from './islands';

/** Distância a um caminho de um ou mais pontos, em metros. */
export function pathDistance(path: readonly Point[], x: number, z: number): number {
  let nearest = Infinity;
  let from = path[0];
  for (const to of path) {
    const ex = to[0] - from[0];
    const ez = to[1] - from[1];
    const px = x - from[0];
    const pz = z - from[1];
    const length = ex * ex + ez * ez;
    const t = length === 0 ? 0 : clamp((px * ex + pz * ez) / length, 0, 1);
    nearest = Math.min(nearest, (px - ex * t) ** 2 + (pz - ez * t) ** 2);
    from = to;
  }
  return Math.sqrt(nearest);
}
