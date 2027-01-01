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

/** Para onde vai o vento dominante de um mar, sem o giro. */
export function windOf(id: RegionId): { readonly x: number; readonly z: number } {
  const heading = (WINDS[id].heading * Math.PI) / 180;
  return { x: Math.sin(heading), z: -Math.cos(heading) };
}

/** Valor que oscila entre dois extremos, com período em minutos. */
interface Swing {
  readonly range: readonly [low: number, high: number];
  readonly period: number;
}

const NONE: Swing = { range: [0, 0], period: 40 };

/** Parte de Litoral no mar (o resto é Alto mar) e cinza no ar. */
const WEATHERS: Readonly<Record<RegionId, { coast: Swing; ash: Swing }>> = {
  middle: { coast: { range: [0.4, 0.6], period: 45 }, ash: NONE },
  palms: { coast: { range: [0.7, 0.9], period: 38 }, ash: NONE },
  embers: { coast: { range: [0.2, 0.5], period: 35 }, ash: { range: [0.6, 1], period: 42 } },
  crags: { coast: { range: [0, 0.2], period: 44 }, ash: NONE },
};

const swingAt = ({ range: [low, high], period }: Swing, t: number): number => low + ((high - low) * (1 + wave(t, period))) / 2;

/** Clima de um mar sem tempestade: Litoral e cinza, de 0 a 1. */
export function typicalWeather(id: RegionId, t: number): { readonly coast: number; readonly ash: number } {
  const { coast, ash } = WEATHERS[id];
  return { coast: swingAt(coast, t), ash: swingAt(ash, t) };
}
