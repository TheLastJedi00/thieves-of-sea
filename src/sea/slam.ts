import { invLerp } from '../core/math';
import type { SeaState } from './sea-state';
import { courseAt, shipPoint, shipPose, type FloatingHull, type ShipCourse } from './ship-motion';
import { seaMoment, surfaceAt } from './waves';

/**
 * Impacto do casco nas ondas: um ponto do costado bate quando a água sobe por ele depressa
 * demais. Avaliado em passos fixos do relógio do mar e só a partir da rota e do estado do mar,
 * então todos os clientes detectam os mesmos impactos, em qualquer taxa de quadros.
 */

/** Passo da detecção, em segundos. */
export const SLAM_TICK = 1 / 20;
/**
 * Velocidade da água subindo pelo casco (m/s) em que o impacto começa e em que é máximo, em um
 * navio de `REFERENCE_LENGTH`. Cresce com a raiz do comprimento (escala de Froude): a mesma
 * batida é forte para a Chalupa e fraca para o Galeão.
 */
const SLAM_START = 2;
const SLAM_FULL = 3.4;
const REFERENCE_LENGTH = 22;
/** Passos atrasados que ainda são avaliados; depois de uma pausa maior, os demais se perdem. */
export const MAX_CATCH_UP = 5;

/** Navio visto pela detecção. */
export interface SlamShip {
  /** Identidade do navio, parte da semente do jato. */
  readonly key: string;
  readonly hull: FloatingHull;
  readonly course: ShipCourse;
  /** Quanto a água a bordo o afunda, em metros. */
  readonly draughtAt?: (t: number) => number;
  /** Pontos de impacto no espaço do navio. */
  readonly points: readonly { readonly x: number; readonly y: number; readonly z: number }[];
}

export interface Slam {
  /** Índice em `SlamShip.points`. */
  readonly point: number;
  readonly tick: number;
  /** 0 no limiar, 1 no impacto máximo. */
  readonly strength: number;
  /** Semente do jato, igual em todos os clientes. */
  readonly seed: number;
}

/** Escala das velocidades de impacto pelo tamanho do navio. */
export const slamScale = (length: number): number => Math.sqrt(length / REFERENCE_LENGTH);

/** Quanto cada ponto está abaixo da água (negativo = acima) no instante `t`. */
function immersions({ hull, course, points, draughtAt }: SlamShip, sea: SeaState, t: number): number[] {
  const pose = shipPose(hull, courseAt(course, t), sea, t);
  const sunk = draughtAt?.(t) ?? 0;
  const water = seaMoment(sea, t, { originX: pose.x, originZ: pose.z });
  return points.map((p) => {
    const { x, y, z } = shipPoint(pose, p.x, p.y, p.z);
    return surfaceAt(water, x - pose.x, z - pose.z).height - y + sunk;
  });
}

/**
 * Impactos do passo `tick`: a velocidade com que a água sobe pelo ponto imerso chegou ao pico,
 * acima do limiar, entre `tick - 2` e `tick - 1`. Medir no pico, e não ao cruzar o limiar, dá a
 * força da batida inteira.
 */
export function slamsAt(ship: SlamShip, sea: SeaState, tick: number): Slam[] {
  const depths = [3, 2, 1, 0].map((back) => immersions(ship, sea, (tick - back) * SLAM_TICK));
  const scale = slamScale(ship.hull.length);
  return ship.points.flatMap((_, point) => {
    const [before, peak, after] = [1, 2, 3].map((i) => (depths[i][point] > 0 ? (depths[i][point] - depths[i - 1][point]) / SLAM_TICK : 0));
    if (peak < SLAM_START * scale || peak <= before || peak < after) return [];
    return [{ point, tick, strength: invLerp(SLAM_START, SLAM_FULL, peak / scale), seed: slamSeed(`${ship.key}:${point}`, tick) }];
  });
}

/** Passos a avaliar no instante `t`, depois do passo `last`. */
export function ticksSince(last: number, t: number): number[] {
  const now = Math.floor(t / SLAM_TICK);
  const first = Math.max(last + 1, now - MAX_CATCH_UP + 1);
  return Array.from({ length: Math.max(now - first + 1, 0) }, (_, i) => first + i);
}

/** Hash FNV-1a da identidade do ponto e do passo. */
export function slamSeed(key: string, tick: number): number {
  let hash = 0x811c9dc5;
  for (const char of `${key}:${tick}`) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  return hash >>> 0;
}
