import type { RegionId } from '../world/map';

/** Vento e clima típicos de cada mar, do relógio do mar e de tabelas fixas. Puro. */

interface PrevailingWind {
  /** Rumo dominante, para onde o vento vai, e giro máximo para cada lado, em graus. */
  readonly heading: number;
  readonly sway: number;
  /** Períodos das duas senoides do giro, em minutos: não se alinham numa sessão. */
  readonly periods: readonly [slow: number, fast: number];
}

const WINDS: Readonly<Record<RegionId, PrevailingWind>> = {
  middle: { heading: 210, sway: 25, periods: [31, 13] },
  palms: { heading: 255, sway: 25, periods: [43, 16] },
  embers: { heading: 180, sway: 30, periods: [37, 19] },
  crags: { heading: 285, sway: 30, periods: [41, 17] },
};
/** Parte do giro que cabe a cada senoide. */
const SHARES = [0.65, 0.35] as const;

/** Senoide de período em minutos. O resto da divisão é exato, então o relógio grande não tira precisão. */
const wave = (t: number, minutes: number): number => {
  const period = minutes * 60;
  return Math.sin(((t % period) / period) * 2 * Math.PI);
};

/**
 * Rumo do vento num mar, em radianos. É um número real, e não um ângulo que dá a volta: entre dois
 * mares ele se interpola sem ambiguidade.
 */
export function prevailingWind(id: RegionId, t: number): number {
  const { heading, sway, periods } = WINDS[id];
  return ((heading + sway * (SHARES[0] * wave(t, periods[0]) + SHARES[1] * wave(t, periods[1]))) * Math.PI) / 180;
}
