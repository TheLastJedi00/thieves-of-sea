import { SHIPS } from '../ships';
import { HullShape } from '../ships/hull-shape';
import { ShipLayout } from '../ships/layout';
import { damagedHull, type DamagedHull } from './hull';

/** Os três navios, como o dano os vê, para os testes. */
export const HULLS = SHIPS.map((config) => {
  const shape = new HullShape(config);
  const layout = new ShipLayout(config, shape);
  return { name: config.name, config, shape, layout, hull: damagedHull(config, shape, layout) };
});

/** Índices das vagas de uma altura, num bordo ou nos dois. */
export const slotsOf = ({ slots }: DamagedHull, low: boolean, side?: 1 | -1): number[] => slots.flatMap((slot, i) => (slot.low === low && (side === undefined || slot.side === side) ? [i] : []));
