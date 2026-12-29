import { stormsAt } from '../climate/storms';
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

/** À beira da tempestade formada mais próxima de `from`, de proa para ela. Fica no caminho dela, para ela chegar ao navio; se isso cai fora do mapa, atrás dela. */
export function stormPlace(from: Pick<ShipPlace, 'x' | 'z'>, t: number): ShipPlace {
  const formed = stormsAt(t).filter(({ strength }) => strength === 1);
  const far = (storm: { x: number; z: number }): number => Math.hypot(storm.x - from.x, storm.z - from.z);
  const { x, z, radius, heading } = formed.reduce((a, b) => (far(b) < far(a) ? b : a));
  const [dx, dz] = [Math.sin(heading) * radius, -Math.cos(heading) * radius];
  const ahead = Math.max(Math.abs(x + dx), Math.abs(z + dz)) < MAP_HALF;
  return ahead ? { x: x + dx, z: z + dz, heading: heading + Math.PI } : { x: x - dx, z: z - dz, heading };
}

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
