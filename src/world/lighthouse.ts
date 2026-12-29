import { nextDawn } from '../atmosphere/day';
import { ISLANDS } from './islands';

/**
 * O Farol do Norte: qualquer tripulação o acende, ninguém o apaga, e ele arde até o amanhecer. O estado é do
 * mapa, e não de um navio: só o instante em que foi aceso, ou nulo.
 */
export type LitAt = number | null;

/** A câmara do fogo, no mundo. */
export interface BeaconPlace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** De um clarão ao outro, em segundos, e o brilho entre eles: não se confunde com o de um navio. */
export const LIGHTHOUSE_PERIOD = 5;
const DIMMEST = 0.6;

const home = ISLANDS.find(({ beacon }) => beacon);
export const BEACON: BeaconPlace | null = home ? { x: home.x + home.beacon!.x, y: home.beacon!.y, z: home.z + home.beacon!.z } : null;

/** Se o farol aceso em `litAt` ainda arde no instante `t` do relógio do mar. */
export const lighthouseLit = (litAt: LitAt, t: number): boolean => litAt !== null && t >= litAt && t < nextDawn(litAt);

/** Força do pulso, de 0,6 a 1, igual para todos. */
export const lighthousePulse = (t: number): number => DIMMEST + (1 - DIMMEST) * (0.5 + 0.5 * Math.cos((2 * Math.PI * (t % LIGHTHOUSE_PERIOD)) / LIGHTHOUSE_PERIOD));
