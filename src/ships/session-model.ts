import type { ShipModel } from '../net/ship-model';
import type { ShipUserData } from './build-ship';
import { muzzleOf } from './cannon-geometry';

/** O navio construído como a sessão de rede o vê. */
export function sessionModel({ handling, motion, masts, profile, length, beam, parts, guns, traverse, stores }: ShipUserData): ShipModel {
  const plain = ({ x, y, z }: { x: number; y: number; z: number }) => ({ x, y, z });
  return {
    handling, motion, masts, profile, length, beam, traverse, stores,
    lamps: parts.lamps.spots.length,
    guns: guns.length,
    muzzle: (gun, aim) => {
      const { position, direction } = muzzleOf(guns[gun], { ...aim, recoil: 0 });
      return { position: plain(position), direction: plain(direction) };
    },
  };
}
