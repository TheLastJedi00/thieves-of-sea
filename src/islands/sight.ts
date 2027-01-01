import { fogAt, type Atmosphere } from '../atmosphere/atmosphere';
import { invLerp } from '../core/math';
import type { Island } from '../world/islands';

/** Até onde uma ilha é desenhada, em metros da costa: 1.000, mais 70 por metro de altura. */
const BASE = 1000;
const PER_HEIGHT = 70;
export const FARTHEST = 2000;
/** Parte final do alcance em que a ilha se desfaz em pontilhado. */
const FADE = 0.1;
/** Névoa que já esconde o alto da ilha. */
const VEILED = 0.98;

type Fog = Pick<Atmosphere, 'fogDensity' | 'fogHeight' | 'fogStart' | 'fogEnd'>;

/** Até onde a altura da ilha a deixa ver, em tempo limpo. */
export const reachOf = ({ height, reach }: Island): number => reach ?? Math.min(BASE + PER_HEIGHT * height, FARTHEST);

/** Quanto se vê de uma ilha com a costa a `away` metros, de 0 a 1. Com 0, ela não é desenhada. */
export function islandSight(island: Island, away: number, fog: Fog, eyeY: number): number {
  const fixed = island.reach !== undefined;
  const reach = fixed ? reachOf(island) : Math.min(reachOf(island), fog.fogEnd);
  if (away >= reach || (!fixed && fogAt(fog, away, eyeY, island.height) > VEILED)) return 0;
  return 1 - invLerp(1 - FADE, 1, away / reach);
}
