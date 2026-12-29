import type { ShipPlace } from '../sea/ship-motion';
import { BORDER_WIDTH } from './border';
import { ISLANDS, berthOf } from './islands';
import { MAP_HALF } from './map';

/** Lugar aonde o painel de desenvolvimento leva o navio. */
export interface Destination {
  readonly id: string;
  readonly label: string;
  readonly place: ShipPlace;
}

/** Da quina à linha da borda, em metros: perto o bastante para ver a água escurecer. */
const CORNER_INSET = 100;

const corner = (id: string, label: string, east: 1 | -1, south: 1 | -1): Destination => {
  const at = MAP_HALF - CORNER_INSET;
  return { id: `corner-${id}`, label, place: { x: east * at, z: south * at, heading: Math.atan2(east, -south) } };
};

/** Os postos avançados, as quinas do mapa, de proa para fora, e um ponto na água preta ao norte, com o vento levando de volta. */
export const DESTINATIONS: readonly Destination[] = [
  ...ISLANDS.flatMap((island) => {
    const place = berthOf(island);
    return place ? [{ id: island.id, label: island.name, place }] : [];
  }),
  corner('nw', 'Quina NO', -1, -1),
  corner('ne', 'Quina NE', 1, -1),
  corner('se', 'Quina SE', 1, 1),
  corner('sw', 'Quina SO', -1, 1),
  { id: 'beyond', label: 'Fora da borda', place: { x: 0, z: -MAP_HALF - BORDER_WIDTH - 50, heading: Math.PI } },
];
