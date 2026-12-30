import { describe, expect, it } from 'vitest';
import { PLAYER_HEIGHT, STEP_HEIGHT, overlaps, type NavSpace, type Vec3 } from '../player/nav';
import { MOVE_SPEED } from '../player/player';
import { drop, walk } from '../player/reach';
import { Rng } from '../textures/pixel-art';
import { barredProblems } from './barred';
import type { Island } from './islands';
import { LAND, type Land } from './land';
import { LandReach, SWIM } from './land-reach';
import { kitProblems } from './pieces';
import { digSpotsOf, findSpotsOf, harborOf } from './places';
import { cornersOf, placed, SOLIDS, type Solids } from './solids';
import { RUN_SPEED, stride, walkerAt, type Walker } from './test-walker';

/** Quem nada pisa no fundo a partir desta altura. */
const SHALLOW = -0.7;
/** Espaço livre em volta de um lugar de cavar, em metros. */
const DIG_ROOM = 1.5;
/** Passos de 1/60 s da caminhada aleatória, por ilha, divididos entre as partidas. */
const WALK_STEPS = 10_000;
const WALK_STARTS = 10;

/** Ponto escrito a partir do centro da ilha. */
const inIsland = ({ x: ix, z: iz }: Island, { x, y, z }: Vec3): string => `(${(x - ix).toFixed(1)}, ${y.toFixed(1)}, ${(z - iz).toFixed(1)})`;

/** Carrega a folha da ilha enquanto `run` corre: as contas do terreno ficam dez vezes mais rápidas. */
export function withSheet<T>(island: Island, land: Land, run: () => T): T {
  const work = land.build(island, 257);
  let part = work.next();
  while (!part.done) part = work.next();
  land.keep(part.value);
  try {
    return run();
  } finally {
    land.drop(island);
  }
}

/** O que há de errado com o lugar das peças e dos obstáculos. */
export function solidProblems(island: Island, land: Pick<Land, 'terrainAt'>, solids: Solids): string[] {
  const problems: string[] = [];
  const reach = island.radius + island.shoal;
  const outside = (x: number, z: number, radius: number): boolean => Math.hypot(x - island.x, z - island.z) + radius > reach;
  for (const o of solids.obstaclesOf(island)) if (outside(o.x, o.z, o.radius)) problems.push(`obstáculo fora do baixio, em ${inIsland(island, { ...o, y: o.y0 })}`);
  for (const piece of solids.piecesOf(island)) {
    if (piece.island !== island.id) problems.push(`${piece.id}: é da ilha ${piece.island}`);
    if (!piece.id.startsWith(`${island.id}.`)) problems.push(`${piece.id}: nome fora do padrão`);
    if (cornersOf(placed(piece)).some(([x, z]) => outside(x, z, 0))) problems.push(`${piece.id}: passa do baixio`);
    problems.push(...kitProblems(piece, land).map((problem) => `${piece.id}: ${problem}`));
  }
  // Lugares de cavar e esplanada ficam livres, e a céu aberto.
  for (const { id, x, z } of digSpotsOf(island, land)) {
    if (solids.obstaclesNear(x, z, DIG_ROOM).length > 0) problems.push(`${id}: tronco ou pedra a menos de ${DIG_ROOM} m`);
    if (solids.near(x, z).pieces.length > 0) problems.push(`${id}: junto de uma peça`);
  }
  const plaza = harborOf(island)?.plaza;
  if (plaza) {
    const [sin, cos] = [Math.sin(plaza.heading), Math.cos(plaza.heading)];
    for (const o of solids.obstaclesNear(plaza.x, plaza.z, Math.hypot(plaza.width, plaza.depth) / 2)) {
      const [dx, dz] = [o.x - plaza.x, o.z - plaza.z];
      const inside = Math.abs(dx * sin - dz * cos) < plaza.depth / 2 + o.radius && Math.abs(dx * cos + dz * sin) < plaza.width / 2 + o.radius;
      if (inside) problems.push(`obstáculo na esplanada, em ${inIsland(island, { ...o, y: o.y0 })}`);
    }
  }
  return problems;
}

/** Anda de verdade pelo caminho, nadando no fundo e sem saltar, e devolve onde parou. */
function hike(space: NavSpace, path: readonly Vec3[], goal: Vec3): Vec3 {
  let at: Vec3 = path[0];
  for (const next of [...path.slice(1), goal]) {
    if (at.y <= SWIM && next.y < SHALLOW) {
      at = next;
      continue;
    }
    const end = walk(space, at, next.x, next.z);
    at = end.ground ? end : (drop(space, end) ?? end);
    // Preso ou desviado: o caminho não serve.
    if (Math.hypot(at.x - next.x, at.z - next.z) > 1.5) return at;
  }
  return at;
}

/** Lugares a que se deve chegar a pé, com nome. */
export type Goal = Vec3 & { readonly name: string };

/** O ponto mais alto do terreno de uma ilha. */
export function summitOf(island: Island, { terrainAt }: Pick<Land, 'terrainAt'>): Goal {
  let top: Goal = { name: 'topo', x: island.x, y: -Infinity, z: island.z };
  for (let z = island.z - island.radius; z <= island.z + island.radius; z += 2) {
    for (let x = island.x - island.radius; x <= island.x + island.radius; x += 2) {
      const y = terrainAt(x, z);
      if (y > top.y) top = { ...top, x, y, z };
    }
  }
  return top;
}

/** Aonde não se vai a pé, sem saltar, ou de onde não se volta ao mar. */
export function goalProblems(reach: LandReach, goals: readonly Goal[]): string[] {
  const { island, space } = reach;
  return goals.flatMap((goal) => {
    const where = `${goal.name}, em ${inIsland(island, goal)}`;
    if (overlaps(space, goal.x, goal.z, goal.y)) return [`${where}: sem lugar para o corpo`];
    const [route, back] = [reach.routeTo(goal), reach.routeBack(goal)];
    if (!route) return [`${where}: não se chega a pé`];
    if (!back) return [`${where}: não se volta a pé`];
    const there = hike(space, route, goal);
    if (Math.hypot(there.x - goal.x, there.z - goal.z) > 0.5 || Math.abs(there.y - goal.y) > 0.5) return [`${where}: o caminho para em ${inIsland(island, there)}`];
    const shore = back[back.length - 1];
    const home = hike(space, back, shore);
    return Math.hypot(home.x - shore.x, home.z - shore.z) > 1.5 ? [`${where}: a volta para em ${inIsland(island, home)}`] : [];
  });
}

/** De onde não se volta ao mar, nem saltando. */
export const trapProblems = (reach: LandReach): string[] => reach.traps().map(({ at, count }) => `sem volta em ${inIsland(reach.island, at)}, com ${count} nós`);

/** Anda, corre e salta sem rumo, e diz o primeiro passo em que o corpo atravessou algo ou ficou preso. */
export function wanderProblems(reach: LandReach, seed = 1): string[] {
  const { island, space } = reach;
  const rng = new Rng(seed);
  const starts = reach.sample(WALK_STARTS);
  return starts.flatMap((start) => {
    let walker = walkerAt(space, start);
    let heading = 0;
    for (let i = 0; i < WALK_STEPS / starts.length; i++) {
      if (i % 40 === 0) heading = rng.range(-Math.PI, Math.PI);
      const before = walker;
      walker = stride(space, walker, { heading, speed: i % 240 < 80 ? MOVE_SPEED : RUN_SPEED, jump: i % 25 === 0 });
      const problem = wrongStep(space, before, walker);
      if (problem) return [`${problem}, em ${inIsland(island, walker)}, no passo ${i} de ${inIsland(island, start)}`];
    }
    for (let i = 0; i < 600 && !walker.ground; i++) walker = stride(space, walker, { heading: 0, speed: 0 });
    return reach.returns(walker) ? [] : [`sem volta de ${inIsland(island, walker)}, saindo de ${inIsland(island, start)}`];
  });
}

function wrongStep(space: NavSpace, before: Walker, now: Walker): string | null {
  if (overlaps(space, now.x, now.z, now.y)) return 'dentro de algo sólido';
  if (space.ceilingAt(now.x, now.z, now.y, STEP_HEIGHT) < now.y + PLAYER_HEIGHT - 1e-3) return 'cabeça no teto';
  if (space.crosses(before, now)) return 'do outro lado de uma parede';
  if (now.y - before.y > 3 * STEP_HEIGHT) return 'altura que salta';
  return null;
}

export interface LandSuiteOptions {
  readonly land?: Land;
  readonly solids?: Solids;
  /** Outros lugares a que se deve chegar a pé, além dos achados, dos lugares de cavar e do porto. */
  readonly goals?: (island: Island) => readonly Goal[];
}

/**
 * Circulação em terra de um grupo de ilhas: o lugar do que é sólido, o caminho a pé até os achados, a volta de
 * todo lugar alcançado e a caminhada aleatória, a 3 e a 5 m/s, com saltos. Um teste por ilha.
 */
export function describeLandNav(title: string, islands: readonly Island[], { land = LAND, solids = SOLIDS, goals = () => [] }: LandSuiteOptions = {}): void {
  describe(`Circulação em terra: ${title}`, () => {
    it.each(islands.map((island) => [island.name, island] as const))(
      '%s: tudo no lugar, com ida e volta a pé, sem armadilha e sem atravessar nada',
      (_, island) => {
        withSheet(island, land, () => {
          expect(solidProblems(island, land, solids)).toEqual([]);
          const reach = new LandReach(island, land, solids);
          const harbor = harborOf(island);
          const places: Goal[] = [
            ...findSpotsOf(island, land).filter(({ y }) => y > SWIM).map(({ id, x, y, z }) => ({ name: id, x, y, z })),
            ...digSpotsOf(island, land).map(({ id, x, y, z }) => ({ name: id, x, y, z })),
            ...(harbor ? [{ name: 'esplanada', x: harbor.plaza.x, y: harbor.plaza.y, z: harbor.plaza.z }] : []),
            ...goals(island),
          ];
          expect(goalProblems(reach, places)).toEqual([]);
          expect(trapProblems(reach)).toEqual([]);
          expect(barredProblems(island, reach.reached())).toEqual([]);
          expect(wanderProblems(reach)).toEqual([]);
        });
      },
      180_000,
    );
  });
}
