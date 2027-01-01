import { overlaps, supportAt } from '../player/nav';
import { bodyAt } from './first-person';
import type { Seafarer } from './seafarer';
import type { Vessel } from './vessel';

/** Em volta do timão, por ordem: para o lado e para trás, em metros. */
const PLACES: readonly (readonly [number, number])[] = [[0, 0], [1.1, 0.2], [-1.1, 0.2], [0, 1.1], [1.1, 1.2], [-1.1, 1.2], [1.6, -0.8], [-1.6, -0.8], [0.8, -1.6], [-0.8, -1.6]];
/** O quanto o convés pode subir ou descer até lá. */
const STEP = 0.35;

/** Põe o jogador junto do timão, cada um no seu lugar. `rank`: quantos da tripulação estão antes dele. */
export function muster(player: Seafarer, own: Vessel, rank: number, t: number): void {
  const helm = bodyAt(own.object, 'captain', own.frame.id);
  const { nav } = own.data;
  const free = PLACES.flatMap(([dx, dz]) => {
    const [x, z] = [helm.x + dx, helm.z + dz];
    if (dx === 0 && dz === 0) return [helm];
    const floor = supportAt(nav, x, z, helm.y, STEP);
    return floor && Math.abs(floor.y - helm.y) <= STEP && !overlaps(nav, x, z, floor.y) ? [{ ...helm, x, y: floor.y, z }] : [];
  });
  player.place(free[Math.min(rank, free.length - 1)], [own], t);
}
