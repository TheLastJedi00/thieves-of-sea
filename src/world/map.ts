import { clamp } from '../core/math';

/**
 * O mapa: extensão, quadrantes e regiões. Fixo e puro, em metros, no espaço do mar: norte é -Z,
 * leste é +X, e (0, 0) é o centro.
 */

/** Do centro à borda. */
export const MAP_HALF = 5000;
/** Lado do quadrante. */
export const QUADRANT = 500;

export const REGIONS = {
  middle: 'Mar do Meio',
  palms: 'Mar das Palmeiras',
  embers: 'Mar das Brasas',
  crags: 'Mar dos Rochedos',
} as const;

export type RegionId = keyof typeof REGIONS;
export const REGION_IDS = Object.keys(REGIONS) as RegionId[];

/** Raio do Mar do Meio: nenhuma ilha dos outros mares tem o centro dentro dele. */
export const MIDDLE_RADIUS = 900;

/** Os outros três mares são setores iguais: Rochedos ao norte, Brasas a sudeste e Palmeiras a sudoeste. */
export function regionAt(x: number, z: number): RegionId {
  if (Math.hypot(x, z) < MIDDLE_RADIUS) return 'middle';
  if (Math.abs(Math.atan2(x, -z)) <= Math.PI / 3) return 'crags';
  return x > 0 ? 'embers' : 'palms';
}

/** Nome do quadrante, de A1 (noroeste) a T20 (sudeste). Fora do mapa, o mais próximo. */
export function quadrantAt(x: number, z: number): string {
  const cell = (v: number): number => clamp(Math.floor((v + MAP_HALF) / QUADRANT), 0, (2 * MAP_HALF) / QUADRANT - 1);
  return String.fromCharCode(65 + cell(x)) + (cell(z) + 1);
}
