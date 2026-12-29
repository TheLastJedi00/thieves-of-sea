import { clamp, invLerp, lerp, smoothstep } from '../core/math';

/** Como a vela trabalha: a redonda recebe o vento por trás; a de carangueja e a latina abrem para um bordo. */
export type SailCut = 'square' | 'gaff' | 'lateen';

const deg = (degrees: number): number => (degrees * Math.PI) / 180;

/** Desvios que separam vela inflada, cheia, murchando e murcha. */
export const PERFECT_TRIM = deg(5);
export const GOOD_TRIM = deg(15);
export const LOST_TRIM = deg(60);
/** Rendimento com a vela perfeita e com ela murcha. */
export const BEST_YIELD = 1.1;
export const WORST_YIELD = 0.35;

/** Vento a 45° da proa: o mais fechado que a carangueja e a latina aproveitam, com a vela a 10°. */
const CLOSE_HAULED = deg(135);
const CLOSE_ANGLE = deg(10);

export interface SailTrim {
  /** Ângulo que melhor aproveita o vento, dentro do giro da vela. Positivo para estibordo. */
  readonly ideal: number;
  /** Quanto falta para o vento encher a vela, de 0 para cima, em radianos. */
  readonly deviation: number;
}

/**
 * Situação de uma vela no ângulo `angle`, com giro máximo `swing`, para o vento que vai para `wind`
 * em relação à proa. O desvio é contínuo em todo o círculo, também quando a vela ideal troca de bordo.
 */
export function trimOf(cut: SailCut, swing: number, angle: number, wind: number): SailTrim {
  if (cut === 'square') return { ideal: clamp(wind, -swing, swing), deviation: Math.min(Math.abs(angle - wind), 2 * Math.PI - Math.abs(angle - wind)) };
  const off = Math.abs(wind);
  const open = lerp(swing, CLOSE_ANGLE, invLerp(0, CLOSE_HAULED, off));
  const ideal = wind < 0 ? -open : open;
  // Mais perto da proa que 45°, nenhuma vela enche.
  const pinching = Math.max(off - CLOSE_HAULED, 0) * (LOST_TRIM / (Math.PI - CLOSE_HAULED));
  // Com vento de popa, os dois bordos servem; dali, o errado perde o dobro do que o vento virou.
  const wrongSide = Math.abs(angle + ideal) + 2 * off;
  return { ideal, deviation: Math.min(Math.abs(angle - ideal), wrongSide) + pinching };
}

/** Parte da velocidade de cruzeiro que a vela aberta dá. */
export function yieldOf(deviation: number): number {
  if (deviation <= PERFECT_TRIM + 1e-9) return BEST_YIELD;
  return lerp(1, WORST_YIELD, invLerp(GOOD_TRIM, LOST_TRIM, deviation));
}

/** Aparência da vela, sem saltos: 0 murcha, 1 cheia, até 1,25 inflada. */
export const fullnessOf = (deviation: number): number =>
  deviation < GOOD_TRIM ? lerp(1.25, 1, smoothstep(PERFECT_TRIM, GOOD_TRIM, deviation)) : 1 - smoothstep(GOOD_TRIM, LOST_TRIM, deviation);

/** Estado da vela em palavras. */
export function fullnessLabel(deviation: number): string {
  if (deviation <= PERFECT_TRIM + 1e-9) return 'inflada';
  if (deviation <= GOOD_TRIM) return 'cheia';
  return deviation < LOST_TRIM ? 'murchando' : 'murcha';
}
