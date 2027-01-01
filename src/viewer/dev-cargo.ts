import { LocalCargoDesk } from '../cargo/desk';
import type { Cargo } from '../cargo/cargo';
import { WORLD } from '../player/frames';
import { terrainAt } from '../world/land';
import type { Freight } from './freight';
import type { Seafarer } from './seafarer';
import type { Vessel } from './vessel';

/** Onde o painel de desenvolvimento põe caixotes. */
export type CargoLay = 'hands' | 'ahead' | 'bottom' | 'ship' | 'many';

let made = 0;

/** Põe caixotes de teste na viagem de quem está sozinho. */
export function layCargo({ desk }: Freight, where: CargoLay, player: Seafarer, own: Vessel | null, t: number): void {
  if (!(desk instanceof LocalCargoDesk)) return;
  const { eye } = player.view;
  if (!eye) return;
  const add = (at: Cargo['at']): boolean => desk.add({ id: `teste:${made++}`, kind: 'crate', at });
  const { yaw } = player.body;
  const heading = (player.deck?.frame.poseAt(t).heading ?? 0) - yaw;
  /** Solto a tantos metros, num rumo a partir do olhar: no chão, ou boiando. */
  const loose = (away: number, turn: number, sunk = false): void => {
    const [x, z] = [eye.x + Math.sin(heading + turn) * away, eye.z - Math.cos(heading + turn) * away];
    const y = terrainAt(x, z);
    add(y > -0.3 || sunk ? { in: 'ground', frame: WORLD.id, x, y, z, since: t } : { in: 'water', x, z, depth: 0, since: t });
  };
  if (where === 'hands') add({ in: 'hands', player: desk.me });
  else if (where === 'ahead') loose(1.4, 0);
  else if (where === 'bottom') loose(1.4, 0, true);
  else if (where === 'ship') own?.data.cargoSpots.forEach((_, spot) => add({ in: 'ship', ship: own.frame.id, spot }));
  else for (let i = 0; i < 48; i++) loose(4 + i * 0.8, i * 2.4);
}
