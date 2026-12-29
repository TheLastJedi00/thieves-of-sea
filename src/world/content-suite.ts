import { describe, expect, it } from 'vitest';
import { describeAnimals } from './animal-suite';
import { describeCliffs } from './cliff-suite';
import { describeIslands } from './island-suite';
import type { Island, Trail } from './islands';
import { LAND } from './land';
import { describeLandNav, summitOf, type Goal } from './land-suite';
import { describePlants } from './plant-suite';

/** Trilha da praia ao topo: inclinação máxima em graus, altura da ponta de baixo e o que conta como topo, em parte da altura. */
export const TRAIL_RULES = { slope: 30, beach: 2, top: 0.85 } as const;
/** Trecho em que a inclinação é medida, em metros. */
const STRIDE = 2;

/** Pontos ao longo de uma trilha, no mundo, a cada `STRIDE` metros. */
function along(island: Island, { path }: Trail): { x: number; z: number }[] {
  const at = ([x, z]: readonly [number, number]) => ({ x: island.x + x, z: island.z + z });
  return [
    ...path.slice(1).flatMap((end, i) => {
      const [a, b] = [at(path[i]), at(end)];
      const count = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / STRIDE));
      return Array.from({ length: count }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / count, z: a.z + ((b.z - a.z) * k) / count }));
    }),
    at(path[path.length - 1]),
  ];
}

/** O que falta às trilhas de uma ilha média ou grande. Vazio se uma delas vai da praia ao topo, e nenhuma é íngreme. */
export function trailProblems(island: Island, terrainAt: (x: number, z: number) => number = LAND.terrainAt): string[] {
  const problems: string[] = [];
  let climbs = false;
  (island.trails ?? []).forEach((trail, index) => {
    const points = along(island, trail).map(({ x, z }) => ({ x, z, y: terrainAt(x, z) }));
    let steepest = 0;
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      steepest = Math.max(steepest, Math.atan2(Math.abs(b.y - a.y), Math.hypot(b.x - a.x, b.z - a.z)));
    }
    const slope = (steepest * 180) / Math.PI;
    if (slope > TRAIL_RULES.slope) problems.push(`trilha ${index}: ${slope.toFixed(0)}°`);
    const ends = [points[0].y, points[points.length - 1].y];
    climbs ||= Math.min(...ends) <= TRAIL_RULES.beach && Math.max(...ends) >= TRAIL_RULES.top * island.height;
  });
  if (!climbs) problems.push('nenhuma trilha da praia ao topo');
  return problems;
}

/** As pontas das trilhas em terra, enquanto a ilha não tem os achados e as peças a que elas levam. */
const trailEnds = (island: Island): Goal[] =>
  (island.finds ? [] : (island.trails ?? [])).flatMap(({ path }, index) =>
    [path[0], path[path.length - 1]].flatMap(([dx, dz]) => {
      const [x, z] = [island.x + dx, island.z + dz];
      const y = LAND.terrainAt(x, z);
      return y > 0 ? [{ name: `ponta da trilha ${index}`, x, y, z }] : [];
    }),
  );

/**
 * Tudo o que o conteúdo de um grupo de ilhas precisa ter: portos, achados, lugares de cavar, trilhas, circulação,
 * plantas e animais. `finds` é a soma dos achados; sem ele, não cobra os achados nem os lugares de cavar que faltam.
 */
export function describeContent(title: string, islands: readonly Island[], finds?: number): void {
  const wide = (island: Island): boolean => island.kind === 'medium' || island.kind === 'large';
  describeIslands(title, islands, { complete: finds !== undefined, finds });
  // Quem sobe por vale e escada tem o próprio teste, que anda pelo caminho.
  const climbs = islands.filter((island) => island.climbs || island.bluffs || island.islets);
  if (climbs.length > 0) describeCliffs(title, climbs);
  const byTrail = islands.filter((island) => wide(island) && !island.climbs);
  if (byTrail.length > 0) {
    describe(`Trilhas: ${title}`, () => {
      it.each(byTrail.map((island) => [island.name, island] as const))('%s: vai da praia ao topo por até 30°', (_, island) => {
        expect(trailProblems(island)).toEqual([]);
      });
    });
  }
  describeLandNav(title, islands, { goals: (island) => [...(wide(island) ? [summitOf(island, LAND)] : []), ...trailEnds(island)] });
  describePlants(title, islands);
  describeAnimals(title, islands);
}
