import type { ShipModel } from '../net/ship-model';
import type { ShipUserData } from './build-ship';
import { muzzleOf } from './cannon-geometry';
import { floorOf, hullOf } from './damage-model';
import type { ShipConfig } from './types';

/** O navio construído como a sessão de rede o vê. */
export function sessionModel({ handling, motion, masts, profile, length, beam, parts, guns, traverse, stores, rig, cargoSpots }: ShipUserData, config: ShipConfig): ShipModel {
  const plain = ({ x, y, z }: { x: number; y: number; z: number }) => ({ x, y, z });
  return {
    handling, motion, masts, profile, length, beam, traverse, stores, rig,
    hull: hullOf(config),
    floor: floorOf(config),
    spots: cargoSpots.length,
    lamps: parts.lamps.spots.length,
    guns: guns.length,
    muzzle: (gun, aim) => {
      const { position, direction } = muzzleOf(guns[gun], { ...aim, recoil: 0 });
      return { position: plain(position), direction: plain(direction) };
    },
  };
}
