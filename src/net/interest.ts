import { MAP_HALF, QUADRANT } from '../world/map';
import type { Whereabouts } from './schema';

/** Até que distância se escuta cada dado, em metros. O que não está aqui vale o mapa todo ou só a tripulação. */
export const RANGES = {
  /** Velas e vergas: até onde o casco aparece de dia. */
  sails: 2400,
  /** Tiros, vida, luminárias, timão e âncora. */
  fire: 1000,
  /** Posição, item, mãos e canhões. */
  people: 300,
  /** Fogão, pela fumaça. */
  smoke: 60,
} as const;
export type Range = keyof typeof RANGES;

/** Folga para não ligar e desligar na fronteira. */
const SLACK = 1.15;

/** Se se deve escutar o que está a `distance`. `was`: se já se escutava. */
export const hears = (range: Range, distance: number, was: boolean): boolean => distance <= RANGES[range] * (was ? SLACK : 1);

/** Distância de um ponto do mapa ao quadrante mais próximo de alguém: zero dentro dele. */
export function quadrantDistance(x: number, z: number, quadrant: Exclude<Whereabouts, number>): number {
  const gap = (v: number, cell: number): number => {
    const low = cell * QUADRANT - MAP_HALF;
    // Os quadrantes da borda valem também para fora dela.
    const [from, to] = [cell === 0 ? -Infinity : low, low + QUADRANT >= MAP_HALF ? Infinity : low + QUADRANT];
    return Math.max(from - v, v - to, 0);
  };
  return Math.hypot(gap(x, quadrant.charCodeAt(0) - 65), gap(z, Number(quadrant.slice(1)) - 1));
}
