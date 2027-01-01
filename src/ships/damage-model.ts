import { damagedHull, type DamagedHull } from '../damage/hull';
import { shipModel } from './ship-model';
import type { ShipConfig } from './types';

/** Um tipo de navio, como o dano o vê. Mede-se uma vez. */

const hulls = new WeakMap<ShipConfig, DamagedHull>();
export function hullOf(config: ShipConfig): DamagedHull {
  let hull = hulls.get(config);
  if (!hull) hulls.set(config, (hull = damagedHull(config, shipModel(config).shape, shipModel(config).layout)));
  return hull;
}

const floors = new WeakMap<ShipConfig, number>();
/** O ponto mais baixo do piso do porão, que sobe um pouco para as pontas: dali se mede a água, e em nenhum lugar há mais que ela. */
export function floorOf(config: ShipConfig): number {
  let floor = floors.get(config);
  if (floor === undefined) {
    const { from, to, floor: at } = shipModel(config).layout.room('hold')!;
    floor = Math.min(...Array.from({ length: 21 }, (_, i) => at(from + ((to - from) * i) / 20)));
    floors.set(config, floor);
  }
  return floor;
}
