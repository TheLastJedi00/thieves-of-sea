import { invLerp } from '../core/math';
import { SEA_STATES, type SeaMix, type SeaStateId } from '../sea/waves';

/** Compressão da crista em que a espuma começa e em que cobre tudo. */
export interface FoamLevels {
  start: number;
  full: number;
}

/** Limiares por estado: os raros cumes do Litoral, cristas brancas no Alto mar e, com as ondas mais comprimidas, ainda mais largas na Tempestade. */
export const FOAM_LEVELS: Record<SeaStateId, FoamLevels> = {
  coast: { start: 0.915, full: 0.84 },
  open: { start: 0.84, full: 0.6 },
  storm: { start: 0.84, full: 0.6 },
};

/**
 * Rastro: a espuma que a crista deixou há `age` segundos no mesmo ponto da água. Sai da
 * própria fase das ondas, sem guardar histórico.
 */
export const FOAM_TRAIL = [
  { age: 0.8, strength: 0.62 },
  { age: 1.8, strength: 0.36 },
] as const;

export function foamLevels(mix: SeaMix): FoamLevels {
  const blend = (key: keyof FoamLevels) => SEA_STATES.reduce((sum, { id }) => sum + mix[id] * FOAM_LEVELS[id][key], 0);
  return { start: blend('start'), full: blend('full') };
}

/** Fração da água coberta de espuma, pela compressão da onda (`SurfaceSample.compression`). */
export const foamAmount = (compression: number, { start, full }: FoamLevels): number => invLerp(start, full, compression);
