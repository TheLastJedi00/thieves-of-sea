import { windAt } from '../climate/climate';
import { BEST_YIELD, trimOf, yieldOf } from '../sea/sail-trim';
import { windHeading, wrapAngle } from '../sea/wind';
import type { ShipConfig } from '../ships/types';

/** O que o tempo de uma viagem precisa saber do navio. */
export type Sailer = Pick<ShipConfig, 'motion' | 'masts'>;
interface Point {
  readonly x: number;
  readonly z: number;
}

/** Trecho em que se mede o vento, em metros, e quanto a rota se afasta da linha reta. */
const LEG = 250;
export const DETOUR = 1.15;

/** Parte do cruzeiro que as velas dão no rumo `heading`, no melhor ângulo que cada mastro alcança. */
export function bestYield({ masts }: Sailer, heading: number, at: Point, t: number): number {
  const wind = wrapAngle(windHeading(windAt(at.x, at.z, t)) - heading);
  return masts.reduce((sum, { sails: [sail], swing }) => {
    const { ideal } = trimOf(sail.type, swing, 0, wind);
    return sum + yieldOf(trimOf(sail.type, swing, ideal, wind).deviation);
  }, 0) / masts.length;
}

/** Segundos de um lugar a outro, de velas abertas, com o vento de cada trecho na hora em que se passa por ele. `best`: o mais que as velas rendem. */
export function sailingTime(ship: Sailer, from: Point, to: Point, t: number, { best = BEST_YIELD } = {}): number {
  const meters = Math.hypot(to.x - from.x, to.z - from.z);
  const legs = Math.max(1, Math.ceil(meters / LEG));
  const heading = Math.atan2(to.x - from.x, from.z - to.z);
  let spent = 0;
  for (let i = 0; i < legs; i++) {
    const share = (i + 0.5) / legs;
    const at = { x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share };
    spent += (meters * DETOUR) / legs / (ship.motion.speed * Math.min(bestYield(ship, heading, at, t + spent), best));
  }
  return spent;
}
