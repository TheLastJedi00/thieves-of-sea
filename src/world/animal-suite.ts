import { describe, expect, it } from 'vitest';
import { ANIMAL_KINDS, ANIMAL_LIMITS, GAITS, SCHOOL, animalsAt, residentsIn, residentsOf, type AnimalKind } from './animals';
import type { Island } from './islands';
import { LAND, type Land } from './land';
import { lavaEdge } from './lava';
import { SOLIDS, type Solids } from './solids';

/** Um dia do jogo e o passo com que ele é visto, em segundos. */
const DAY = 24 * 60;
const STEP = 0.37;

export interface AnimalSuiteOptions {
  readonly land?: Land;
  readonly solids?: Solids;
}

/** O que há de errado com os animais de uma ilha, num dia inteiro. Vazio se está tudo certo. */
export function animalProblems(island: Island, { land = LAND, solids = SOLIDS }: AnimalSuiteOptions = {}): string[] {
  const groups = island.animals ?? [];
  const residents = land === LAND ? residentsOf(island) : residentsIn(island, land, solids);
  const problems = new Set<string>();
  const total = (list: readonly { kind: AnimalKind; count: number }[], kind: AnimalKind): number => list.reduce((sum, one) => sum + (one.kind === kind ? one.count : 0), 0);
  const housed = residents.map(({ kind }) => ({ kind, count: 1 }));
  for (const kind of ANIMAL_KINDS) {
    const [asked, found] = [total(groups, kind), total(housed, kind)];
    if (asked > ANIMAL_LIMITS[kind]) problems.add(`${kind}: ${asked}, e cabem ${ANIMAL_LIMITS[kind]}`);
    if (found < asked) problems.add(`${kind}: só ${found} de ${asked} têm lugar`);
  }
  if (groups.some(({ kind, count }) => kind === 'fish' && count > SCHOOL)) problems.add(`cardume com mais de ${SCHOOL} peixes`);

  for (let t = 0; t < DAY; t += STEP) {
    for (const { kind, id, x, y, z, hidden } of animalsAt(island, t, 'clock', { residents, terrainAt: land.terrainAt })) {
      const wrong = (what: string): void => void problems.add(`${kind} ${id}: ${what}`);
      const ground = land.terrainAt(x, z);
      if (kind === 'bat') {
        const isAtMouth = groups.some((group) => group.kind === kind && Math.hypot(island.x + group.x - x, island.z + group.z - z) < 6);
        if (!hidden && !isAtMouth && y < Math.max(ground, 0) + 0.5) wrong('voa dentro do chão');
        continue;
      }
      if (kind === 'gull' || kind === 'frigate') {
        if (y < Math.max(ground, 0) - 0.01) wrong('voa dentro do chão');
        continue;
      }
      if (!groups.some((group) => group.kind === kind && Math.hypot(island.x + group.x - x, island.z + group.z - z) <= group.radius + 1)) wrong('fora da área');
      if (kind === 'fish') {
        if (y < ground + 0.1 || y > -0.3) wrong('fora da água');
        continue;
      }
      if (Math.abs(y - ground) > 0.01) wrong('pés fora do chão');
      if (ground < GAITS[kind].lowest - 0.3) wrong('na água');
      if (island.lava && lavaEdge(island.lava, x - island.x, z - island.z) < 1) wrong('junto à lava viva');
      if (solids.obstaclesNear(x, z, GAITS[kind].body).length > 0) wrong('dentro de um tronco ou pedra');
      if (solids.near(x, z).pieces.length > 0) wrong('dentro de uma peça');
    }
  }
  return [...problems];
}

/** Animais de um grupo de ilhas: todos têm lugar, e nenhum atravessa nada num dia inteiro. */
export function describeAnimals(title: string, islands: readonly Island[], options: AnimalSuiteOptions = {}): void {
  describe(`Animais: ${title}`, () => {
    it.each(islands.map((island) => [island.name, island] as const))('%s: todos têm lugar, e nenhum sai dele num dia inteiro', (_, island) => {
      expect(animalProblems(island, options)).toEqual([]);
    });
  });
}
