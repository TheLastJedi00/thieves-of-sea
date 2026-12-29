import { describe, expect, it } from 'vitest';
import type { Island } from './islands';
import { landWith } from './land';
import { lavaEdge } from './lava';
import { pathDistance } from './path';
import { CLEAR, HABITS, PASSAGE, PLANT_KINDS, plantsOf, trunksOf, type Plants } from './plants';

/** Plantas numa ilha só: mais que isto pesa na carga. */
const MOST = 12_000;
const STEEPEST = (35 * Math.PI) / 180;

/** O que há de errado com as plantas de uma ilha. Vazio se está tudo certo. */
export function plantProblems(island: Island, plants: Plants = plantsOf(island)): string[] {
  const { trails = [], plaza, digs = [], finds = [], lava = [], radius, shoal } = island;
  const { patches = [], spots = [] } = island.plants ?? {};
  const problems: string[] = [];
  const land = landWith([island]);
  const [sin, cos] = [Math.sin(((plaza?.turn ?? 0) * Math.PI) / 180), Math.cos(((plaza?.turn ?? 0) * Math.PI) / 180)];
  if (plants.count > MOST) problems.push(`${plants.count} plantas`);

  for (let i = 0; i < plants.count; i++) {
    const kind = PLANT_KINDS[plants.kind[i]];
    const [x, y, z, size] = [plants.x[i], plants.y[i], plants.z[i], plants.size[i]];
    const { trunk } = HABITS[kind];
    const body = (trunk?.radius ?? 0) * size;
    const wrong = (what: string): void => void problems.push(`${kind} em (${x.toFixed(1)}, ${z.toFixed(1)}): ${what}`);
    const [wx, wz] = [island.x + x, island.z + z];
    if (Math.abs(land.terrainAt(wx, wz) - y) > 0.01) wrong('fora do chão');
    if (land.slopeAt(wx, wz) > STEEPEST + 0.02) wrong('numa encosta');
    if (Math.hypot(x, z) + body > radius + shoal) wrong('além do baixio');
    if (trails.some(({ path, width }) => pathDistance(path, x, z) < width / 2 + body)) wrong('na trilha');
    if (digs.some(([dx, dz]) => Math.hypot(x - dx, z - dz) < 1.5 + body)) wrong('num lugar de cavar');
    if (finds.some((find) => Math.hypot(x - find.x, z - find.z) < 2 + body)) wrong('num achado');
    if (lava.length > 0 && lavaEdge(lava, x, z) < CLEAR.lava + body - 0.01) wrong('junto à lava viva');
    if (plaza) {
      const [dx, dz] = [x - plaza.x, z - plaza.z];
      if (Math.abs(dx * sin - dz * cos) < plaza.depth / 2 + body && Math.abs(dx * cos + dz * sin) < plaza.width / 2 + body) wrong('na esplanada');
    }
  }

  const isNear = (kind: number, x: number, z: number): boolean => plants.x.some((px, i) => plants.kind[i] === kind && Math.hypot(px - x, plants.z[i] - z) < 0.01);
  for (const { kind, x, z } of spots) if (!isNear(PLANT_KINDS.indexOf(kind), x, z)) problems.push(`${kind} posta em (${x}, ${z}) não nasceu`);
  patches.forEach(({ kinds, x, z, radius, across = radius }, n) => {
    const reach = Math.max(radius, across);
    const names: readonly string[] = typeof kinds === 'string' ? [kinds] : Object.keys(kinds);
    if (!plants.x.some((px, i) => names.includes(PLANT_KINDS[plants.kind[i]]) && Math.hypot(px - x, plants.z[i] - z) < 1.1 * reach)) problems.push(`mancha ${n} vazia, em (${x}, ${z})`);
  });

  const trunks = trunksOf(island, plants).sort((a, b) => a.x - b.x);
  trunks.forEach((a, i) => {
    for (let j = i + 1; j < trunks.length && trunks[j].x - a.x < 8; j++) {
      const b = trunks[j];
      if (Math.hypot(a.x - b.x, a.z - b.z) - a.radius - b.radius < PASSAGE - 0.01) problems.push(`sem passagem entre dois troncos, em (${(a.x - island.x).toFixed(1)}, ${(a.z - island.z).toFixed(1)})`);
    }
  });
  return problems;
}

/** Plantas e pedras de um grupo de ilhas: cada mancha pega, e nada nasce onde se anda, cava ou acha. */
export function describePlants(title: string, islands: readonly Island[]): void {
  describe(`Plantas: ${title}`, () => {
    it.each(islands.map((island) => [island.name, island] as const))('%s: toda mancha pega, e o que precisa ficar livre está livre', (_, island) => {
      expect(plantProblems(island)).toEqual([]);
    });
  });
}
