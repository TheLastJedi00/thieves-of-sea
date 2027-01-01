import type { ShipPlace } from '../sea/ship-motion';
import { berthOf, ISLANDS } from './islands';

/** O porto de um posto avançado: onde os navios nascem e voltam de um naufrágio. */
export interface HarborPlace {
  /** Id da ilha. */
  readonly id: string;
  readonly name: string;
  /** Onde o navio para, no rumo de chegada. */
  readonly place: ShipPlace;
}

export const HARBORS: readonly HarborPlace[] = ISLANDS.flatMap((island) => {
  const place = berthOf(island);
  return place ? [{ id: island.id, name: island.name, place }] : [];
});
