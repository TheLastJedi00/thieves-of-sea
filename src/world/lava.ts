import { lerp } from '../core/math';
import type { Island, LavaRun } from './islands';
import type { Land } from './land';
import { pathDistance } from './path';
import type { Soil } from './soil';
import type { SolidPiece } from './solids';

/**
 * Lava viva: círculos e linhas com largura. O que se vê e o que fere saem do mesmo contorno, sem depender dos nós
 * da folha. Entre o calor da morna e o da viva não há nada.
 */

/** Calor na beira e no meio da lava viva. */
export const LIVE_HEAT = [0.7, 1] as const;
/** Calor da pedra encostada na viva, e a quantos metros dela ele chega a zero. */
export const WARM_HEAT = 0.4;
export const WARM_REACH = 6;

/** Distância à beira da lava viva mais próxima, em metros: negativa dentro dela. */
export function lavaEdge(runs: readonly LavaRun[], x: number, z: number): number {
  let edge = Infinity;
  for (const { points, width } of runs) edge = Math.min(edge, pathDistance(points, x, z) - width / 2);
  return edge;
}

/** Calor da lava viva no ponto, de 0,7 na beira a 1 no meio. Zero fora dela. */
export function liveHeat(runs: readonly LavaRun[], x: number, z: number): number {
  let heat = 0;
  for (const { points, width } of runs) {
    const off = pathDistance(points, x, z) / (width / 2);
    if (off <= 1) heat = Math.max(heat, lerp(LIVE_HEAT[1], LIVE_HEAT[0], off));
  }
  return heat;
}

/** Calor da pedra em volta da lava viva, que nunca fere. */
export const warmthOf = (runs: readonly LavaRun[], x: number, z: number): number => WARM_HEAT * Math.min(1, Math.max(0, 1 - lavaEdge(runs, x, z) / WARM_REACH));

/**
 * O `soil` de uma peça com lava viva. As linhas partem de `from`, no mundo. Fora da lava, vale `null`, e quem
 * responde é a folha; com `floor`, o piso de uma gruta, a peça responde sozinha, com a pedra morna em volta.
 */
export function lavaSoil(runs: readonly LavaRun[], from: { readonly x: number; readonly z: number }): (x: number, z: number) => Soil | null;
export function lavaSoil(runs: readonly LavaRun[], from: { readonly x: number; readonly z: number }, floor: Soil): (x: number, z: number) => Soil;
export function lavaSoil(runs: readonly LavaRun[], from: { readonly x: number; readonly z: number }, floor: Soil | null = null): (x: number, z: number) => Soil | null {
  return (x, z) => {
    const heat = liveHeat(runs, x - from.x, z - from.z) || (floor ? warmthOf(runs, x - from.x, z - from.z) : 0);
    return heat > 0 ? { kind: 'lava', heat } : floor;
  };
}

/** Um trecho reto de lava viva a céu aberto, ou um lago. Só tem solo: não barra, não fura e não sustenta. */
export interface LavaPiece extends SolidPiece {
  readonly run: LavaRun;
  /** Pontas do trecho, a partir do centro da ilha: iguais num lago. */
  readonly ends: readonly [from: LavaRun['points'][number], to: LavaRun['points'][number]];
}

export const isLavaPiece = (piece: SolidPiece): piece is LavaPiece => 'run' in piece;

/** A lava viva de uma ilha, trecho a trecho: assim, a área de uma língua torta não toma o que está ao lado dela. */
export function lavaPieces(island: Island, { terrainAt }: Pick<Land, 'terrainAt'>): LavaPiece[] {
  const { lava: runs = [] } = island;
  const soil = lavaSoil(runs, island);
  return runs.flatMap((run, i) => {
    const { points, width } = run;
    const starts = points.length === 1 ? points : points.slice(0, -1);
    return starts.map((from, k): LavaPiece => {
      const to = points[k + 1] ?? from;
      const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
      const [x, z] = [island.x + (from[0] + to[0]) / 2, island.z + (from[1] + to[1]) / 2];
      const [half, long] = [width / 2, (Math.hypot(dx, dz) + width) / 2];
      return {
        id: `${island.id}.lava.${i + 1}.${k + 1}`,
        island: island.id,
        kind: 'rock',
        x,
        y: terrainAt(x, z),
        z,
        heading: Math.atan2(dx, -dz),
        nav: { floors: [], ramps: [], walls: [], blocks: [] },
        obstacles: [],
        holes: [],
        soil,
        soilArea: { x0: -half, x1: half, z0: -long, z1: long },
        run,
        ends: [from, to],
      };
    });
  });
}
