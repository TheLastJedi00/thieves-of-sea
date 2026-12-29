import type { IslandData, Point } from './islands';

/** Distância à costa em metros: positiva em terra, negativa na água. */
export function coastDistance(coast: readonly Point[], x: number, z: number): number {
  let nearest = Infinity;
  let inside = false;
  let from = coast[coast.length - 1];
  // Roda dezenas de vezes por altura pedida: sem objetos temporários.
  for (let i = 0; i < coast.length; i++) {
    const to = coast[i];
    const ex = to[0] - from[0];
    const ez = to[1] - from[1];
    const px = x - from[0];
    const pz = z - from[1];
    const along = (px * ex + pz * ez) / (ex * ex + ez * ez);
    const t = along < 0 ? 0 : along > 1 ? 1 : along;
    const dx = px - ex * t;
    const dz = pz - ez * t;
    const squared = dx * dx + dz * dz;
    if (squared < nearest) nearest = squared;
    // Cada lado que a linha para leste cruza troca de dentro para fora.
    if (from[1] > z !== to[1] > z && px < (ex * pz) / ez) inside = !inside;
    from = to;
  }
  return inside ? Math.sqrt(nearest) : -Math.sqrt(nearest);
}

/** O mesmo para a ilha inteira, com os contornos extras: a distância à costa mais próxima, a partir do centro dela. */
export function landDistance({ coast, islets }: Pick<IslandData, 'coast' | 'islets'>, x: number, z: number): number {
  let distance = coastDistance(coast, x, z);
  if (islets) for (const islet of islets) distance = Math.max(distance, coastDistance(islet.coast, x, z));
  return distance;
}
