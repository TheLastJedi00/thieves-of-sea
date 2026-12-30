import { nextDawn } from '../atmosphere/day';
import { ISLANDS } from './islands';
import { terrainAt } from './land';
import { towerPiece } from './pieces/tower';

/**
 * O Farol do Norte: qualquer tripulação o acende, ninguém o apaga, e ele arde até o amanhecer. O estado é do
 * mapa, e não de um navio: só o instante em que foi aceso, ou nulo.
 */
export type LitAt = number | null;

/** O meio do fogo, no mundo. */
export interface BeaconPlace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** De um clarão ao outro, em segundos, e o brilho entre eles: não se confunde com o de um navio. */
export const LIGHTHOUSE_PERIOD = 5;
const DIMMEST = 0.6;

/** O fogo de cada farol, tirado da torre dele: o mapa só tem um. */
export const beacons = (): readonly (BeaconPlace & { readonly island: string })[] =>
  ISLANDS.flatMap((island) =>
    (island.pieces ?? []).flatMap((data) => {
      if (data.kind !== 'tower' || !data.lighthouse) return [];
      const { x, y, z, plan } = towerPiece(data, island, { terrainAt });
      return [{ island: island.id, x, y: y + plan.fire![1], z }];
    }),
  );
export const BEACON: BeaconPlace | null = beacons()[0] ?? null;

/** Se o farol aceso em `litAt` ainda arde no instante `t` do relógio do mar. */
export const lighthouseLit = (litAt: LitAt, t: number): boolean => litAt !== null && t >= litAt && t < nextDawn(litAt);

/** Força do pulso, de 0,6 a 1, igual para todos. */
export const lighthousePulse = (t: number): number => DIMMEST + (1 - DIMMEST) * (0.5 + 0.5 * Math.cos((2 * Math.PI * (t % LIGHTHOUSE_PERIOD)) / LIGHTHOUSE_PERIOD));
