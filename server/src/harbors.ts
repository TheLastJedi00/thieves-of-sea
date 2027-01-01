import type { Json } from '../../src/net/codec';
import { mapNodes, seaTime, shipFrameId, type MapSlots } from '../../src/net/schema';
import type { ShipSlot } from '../../src/net/position';
import type { Cargo } from '../../src/cargo/cargo';
import { spill } from '../../src/cargo/spill';
import { STAGES } from '../../src/damage/sinking';
import { startVoyage, type Voyage } from '../../src/controls/voyage';
import { courseAt, type ShipPlace } from '../../src/sea/ship-motion';
import { HARBORS } from '../../src/world/harbors';
import { terrainAt } from '../../src/world/land';

/** Os postos avançados. Só `zarpar` carrega este arquivo: ele traz o mapa do mundo. */
export { HARBORS };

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

/** A carga do mapa, com a do navio `slot`, e a de quem é dele, já a boiar onde ele está. */
export function spillFrom(cargo: readonly Cargo[], slot: ShipSlot, seats: readonly number[], { course }: Voyage, now: number): readonly Cargo[] {
  const t = seaTime(now);
  const { x, z } = courseAt(course, t);
  return spill(cargo, { ship: shipFrameId(slot), aboard: seats.map(String), x, z, sinksAt: t - STAGES.gone, groundAt: terrainAt }, t);
}
