import { stormsAt } from '../climate/storms';
import type { ShipPlace } from '../sea/ship-motion';
import { BORDER_WIDTH } from './border';
import type { Arch } from './pieces/arch';
import { ISLANDS, berthOf, type Island } from './islands';
import { BEACON } from './lighthouse';
import { MAP_HALF, REGIONS, type RegionId } from './map';
import { harborOf } from './places';
import { clearanceAt } from './shore';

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

/** Do fim do baixio ao navio, em metros, e rumos em que se procura um lugar. */
const OFFING = 40;
const BEARINGS = 24;

/** Ao largo da ilha, de proa para ela, do lado com mais mar livre. */
function offshore({ x, z, radius, shoal }: Island): ShipPlace {
  let best: ShipPlace | null = null;
  let widest = -1;
  for (let i = 0; i < BEARINGS; i++) {
    const heading = (2 * Math.PI * i) / BEARINGS;
    const away = radius + shoal + OFFING;
    const place = { x: x - Math.sin(heading) * away, z: z + Math.cos(heading) * away, heading };
    // Mais longe, as vizinhas também contam: o lado aberto deixa ver a ilha sozinha.
    const free = clearanceAt(place.x, place.z) > 0 ? clearanceAt(place.x - Math.sin(heading) * 300, place.z + Math.cos(heading) * 300) : -1;
    if (free > widest) [best, widest] = [place, free];
  }
  return best!;
}

/** Do arco ao navio, e do farol ao navio, em metros. */
const ARCH_OFFING = 140;
const LIGHTHOUSE_OFFING = 900;

/** Diante de um arco de navio, de proa para o vão, do lado com mais mar livre. */
function beforeArch({ x, z }: Island, { from, to }: Arch): ShipPlace {
  const [cx, cz] = [x + (from[0] + to[0]) / 2, z + (from[1] + to[1]) / 2];
  const along = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const [a, b] = [along, along + Math.PI].map((heading) => ({ x: cx - Math.sin(heading) * ARCH_OFFING, z: cz + Math.cos(heading) * ARCH_OFFING, heading }));
  // Perto do arco os dois lados são rasos demais para comparar.
  const free = ({ x, z, heading }: ShipPlace): number => clearanceAt(x - Math.sin(heading) * 300, z + Math.cos(heading) * 300);
  return free(a) > free(b) ? a : b;
}

/** De onde a silhueta de um posto avançado precisa dizer de que mar ele é, em metros. */
const OUTPOST_OFFING = 300;

/** Diante de um posto, de proa para ele, a 300 m da esplanada ou, se ali é raso, na entrada do canal. */
function beforeOutpost(island: Island): ShipPlace | null {
  const harbor = harborOf(island);
  if (!harbor || island.kind !== 'outpost') return null;
  const { plaza: { x, z, heading }, approach } = harbor;
  const place = { x: x + Math.sin(heading) * OUTPOST_OFFING, z: z - Math.cos(heading) * OUTPOST_OFFING, heading: heading + Math.PI };
  return clearanceAt(place.x, place.z) > 0 ? place : approach;
}

export interface DestinationGroup {
  readonly label: string;
  readonly places: readonly Destination[];
}

/**
 * As 82 ilhas, por mar: nos postos avançados, o navio para no lugar de atracar; nas outras, ao largo. Depois,
 * os postos vistos de longe, os arcos de navio e o farol, as quinas do mapa, de proa para fora, e um ponto na água preta ao norte, com o vento levando de volta.
 */
export const DESTINATION_GROUPS: readonly DestinationGroup[] = [
  ...(Object.keys(REGIONS) as RegionId[]).map((region) => ({
    label: REGIONS[region],
    places: ISLANDS.filter((island) => island.region === region).map((island) => ({ id: island.id, label: island.name, place: berthOf(island) ?? offshore(island) })),
  })),
  {
    label: 'Postos, a 300 m',
    places: ISLANDS.flatMap((island) => {
      const place = beforeOutpost(island);
      return place ? [{ id: `view-${island.id}`, label: `Diante de ${island.name}`, place }] : [];
    }),
  },
  {
    label: 'Marcos',
    places: [
      ...ISLANDS.flatMap((island) =>
        (island.arches ?? []).filter(({ ship }) => ship).map((arch) => ({ id: `arch-${island.id}`, label: `Arco de navio: ${island.name}`, place: beforeArch(island, arch) })),
      ),
      ...(BEACON ? [{ id: 'lighthouse', label: 'Diante do farol', place: { x: BEACON.x, z: BEACON.z + LIGHTHOUSE_OFFING, heading: 0 } }] : []),
    ],
  },
  {
    label: 'Beira do mapa',
    places: [
      corner('nw', 'Quina NO', -1, -1),
      corner('ne', 'Quina NE', 1, -1),
      corner('se', 'Quina SE', 1, 1),
      corner('sw', 'Quina SO', -1, 1),
      { id: 'beyond', label: 'Fora da borda', place: { x: 0, z: -MAP_HALF - BORDER_WIDTH - 50, heading: Math.PI } },
    ],
  },
];

export const DESTINATIONS: readonly Destination[] = DESTINATION_GROUPS.flatMap(({ places }) => places);
