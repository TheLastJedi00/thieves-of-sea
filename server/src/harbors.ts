import type { Json } from '../../src/net/codec';
import { mapNodes, seaTime, type MapSlots } from '../../src/net/schema';
import type { ShipSlot } from '../../src/net/position';
import { startVoyage } from '../../src/controls/voyage';
import { courseAt, type ShipPlace } from '../../src/sea/ship-motion';
import { berthOf, ISLANDS } from '../../src/world/islands';

/** Os postos avançados, onde os navios nascem. Só `zarpar` carrega este arquivo: ele traz o mapa do mundo. */
export const HARBORS: readonly { readonly id: string; readonly place: ShipPlace }[] = ISLANDS.flatMap((island) => {
  const place = berthOf(island);
  return place ? [{ id: island.id, place }] : [];
});

/** Onde está cada navio de um mapa: pela rota, ou no posto em que vai nascer. `voyages`: as rotas do mapa, como no banco. */
export function placesOf(map: string, { ships }: MapSlots, voyages: Json, now: number): ShipPlace[] {
  const routes = Object.entries(voyages ?? {});
  return Object.entries(ships).flatMap(([slot, { harbor }]) => {
    const voyage = mapNodes(map).voyage(Number(slot) as ShipSlot).read(routes.find(([key]) => key === slot)?.[1]);
    const place = voyage ? courseAt(voyage.course, seaTime(now)) : HARBORS.find(({ id }) => id === harbor)?.place;
    return place ? [place] : [];
  });
}

/** O posto mais longe do navio mais próximo. Sem nenhum navio, um qualquer, pelo sorteio de 0 a 1. */
export function farthestHarbor(ships: readonly ShipPlace[], random: number): string {
  if (ships.length === 0) return HARBORS[Math.floor(random * HARBORS.length)].id;
  const room = ({ place }: (typeof HARBORS)[number]): number => Math.min(...ships.map(({ x, z }) => Math.hypot(x - place.x, z - place.z)));
  return HARBORS.reduce((best, it) => (room(it) > room(best) ? it : best)).id;
}

/** A viagem de um navio novo, parado no posto. */
export const voyageFrom = (harbor: string, now: number): Json => mapNodes('x').voyage(0).write(startVoyage(HARBORS.find(({ id }) => id === harbor)!.place, seaTime(now)));
