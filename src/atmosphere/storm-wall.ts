/**
 * O paredão das tempestades visto de longe: quanta nuvem o olhar atravessa. Lógica pura; o GLSL de
 * `src/lighting/atmosphere-glsl.ts` repete `stormChord` e `stormDepth`. Distâncias em raios de tempestade.
 */
import { STORM_RADIUS, type Storm } from '../climate/storms';
import { clamp, smoothstep } from '../core/math';
import type { Direction } from './day';

/** Alto da nuvem, em metros. */
export const WALL_HEIGHT = 700;
/** Espessura da nuvem por raio atravessado no meio dela: no centro, sobra 1% do que está atrás. */
const DENSITY = 3.6;
/** Só cabem duas por quadro. A segunda se desfaz quando a terceira chega a esta distância dela, em metros. */
export const MAX_WALLS = 2;
const SWAP_FADE = 500;

interface Spot {
  readonly x: number;
  readonly y: number;
}

/** Uma tempestade desenhada: o centro no plano, a partir do olho, em raios (`y` = sul). */
export interface Wall extends Spot {
  readonly id: number;
  readonly density: number;
}

/** Começo (`x`) e fim (`y`) do trecho do olhar dentro da nuvem. `top` é a altura dela acima do olho. */
export function stormChord(storm: Spot, dir: Direction, reach: number, top: number): Spot {
  const flat = Math.max(dir.x * dir.x + dir.z * dir.z, 0.0001);
  const toward = storm.x * dir.x + storm.y * dir.z;
  const outside = storm.x * storm.x + storm.y * storm.y - 1;
  const half = Math.sqrt(Math.max(toward * toward - flat * outside, 0)) / flat;
  const last = Math.min(reach, top / Math.max(dir.y, 0.0001));
  return { x: clamp(toward / flat - half, 0, last), y: clamp(toward / flat + half, 0, last) };
}

/** Nuvem atravessada nesse trecho: a densidade cai do centro à beira com o quadrado da distância, e a soma tem forma fechada. */
export function stormDepth(storm: Spot, dir: Direction, from: number, to: number): number {
  const flat = Math.max(dir.x * dir.x + dir.z * dir.z, 0.0001);
  const toward = storm.x * dir.x + storm.y * dir.z;
  const outside = storm.x * storm.x + storm.y * storm.y - 1;
  return Math.max((to - from) * (toward * (to + from) - outside - (flat * (to * to + to * from + from * from)) / 3), 0);
}

/**
 * As tempestades a desenhar para um olho em `x`, `z`, da mais longe à mais perto. `share` é quanto do mar
 * vem do clima do lugar: com um mar imposto, elas não existem.
 */
export function wallsInSight(storms: readonly Storm[], x: number, z: number, fogEnd: number, share = 1): Wall[] {
  const near = storms.map((storm) => ({ storm, distance: Math.hypot(storm.x - x, storm.z - z) })).sort((a, b) => a.distance - b.distance);
  const walls = near.slice(0, MAX_WALLS).flatMap(({ storm, distance }, i) => {
    const next = i === MAX_WALLS - 1 ? near[MAX_WALLS] : undefined;
    const density = DENSITY * share * storm.strength * (next ? smoothstep(0, SWAP_FADE, next.distance - distance) : 1);
    if (density <= 0 || distance - storm.radius >= fogEnd) return [];
    return [{ id: storm.id, x: (storm.x - x) / STORM_RADIUS, y: (storm.z - z) / STORM_RADIUS, density }];
  });
  return walls.reverse();
}

/** Todas as tempestades para um olho em `x`, `z`, também além da névoa: para o que se vê de mais longe que elas. */
export const wallsAround = (storms: readonly Storm[], x: number, z: number, share = 1): Wall[] =>
  storms.map((storm) => ({ id: storm.id, x: (storm.x - x) / STORM_RADIUS, y: (storm.z - z) / STORM_RADIUS, density: DENSITY * share * storm.strength }));

/** Quanto as nuvens tapam do que está a `reach` raios do olho, de 0 a 1. Sem ele, do que está além delas. */
export function coverAlong(walls: readonly Wall[], dir: Direction, top: number, reach = Infinity): number {
  const depth = walls.reduce((sum, wall) => {
    const { x, y } = stormChord(wall, dir, reach, top);
    return sum + wall.density * stormDepth(wall, dir, x, y);
  }, 0);
  return 1 - Math.exp(-depth);
}
