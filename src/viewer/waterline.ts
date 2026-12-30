import { clamp } from '../core/math';
import { VIEW_RANGE } from './view-range';

/** Menor distância, em metros, entre o olho e a superfície: mais perto, o plano próximo da câmera a cortaria. */
export const EYE_CLEARANCE = 0.1;
/** Quanto o olho passa da superfície até trocar de lado, em metros: sem isso, a onda o faria alternar. */
const HOLD = 0.05;
/** Folga do plano próximo: a água desenhada é inclinada e tem até 3 cm de erro. */
const NEAR_MARGIN = 1.35;

export type Side = 'above' | 'below';

export interface EyeSide {
  readonly side: Side;
  /** Metros até a superfície, sempre positivos. */
  readonly gap: number;
}

/**
 * Lado da água em que está um olho a `depth` metros abaixo dela (negativo acima), com o lado de antes, e a
 * que distância dela desenhá-lo: nunca no meio da superfície, onde o quadro mostraria metade de cada lado.
 */
export function eyeSide(depth: number, was: Side): EyeSide {
  const side = was === 'below' ? (depth < -HOLD ? 'above' : 'below') : depth > HOLD ? 'below' : 'above';
  return { side, gap: Math.max(side === 'below' ? depth : -depth, EYE_CLEARANCE) };
}

/** Plano próximo da câmera com a superfície a `gap` metros: os cantos dele não a alcançam. */
export function nearFor(gap: number, fov: number, aspect: number): number {
  const up = Math.tan((fov * Math.PI) / 360);
  const corner = Math.hypot(1, up, up * aspect);
  return clamp(gap / (corner * NEAR_MARGIN), EYE_CLEARANCE / (corner * NEAR_MARGIN), VIEW_RANGE.near);
}
