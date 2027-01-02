import { shipSpace, type Vec3 } from '../player/nav';
import { strikeNav } from '../world/ground-hit';
import type { ShipUserData } from './build-ship';
import { strikeMast, type RigState } from './rig-targets';

/** Quanto abaixo da borda a bala ainda entra por cima dela, em metros. */
const OVER_RAIL = 0.05;

/**
 * Em que fração de um trecho curto, no espaço do navio, uma bala de mão para nele, ou `null`: costado, paredes, pisos,
 * móveis e mastros, por dentro e por fora. Ao contrário das de canhão, ela passa por cima da amurada até o convés.
 */
export function strikeShip({ nav, hit, rig }: Pick<ShipUserData, 'nav' | 'hit' | 'rig'>, state: RigState, from: Vec3, to: Vec3): number | null {
  let first = strikeNav(shipSpace(nav), nav, from, to);
  const mast = strikeMast(rig, state, from, to);
  if (mast < first) first = mast;
  if (!hit(from) && hit(to)) {
    const at = (k: number): Vec3 => ({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: from.z + (to.z - from.z) * k });
    let [low, high] = [0, 1];
    for (let i = 0; i < 8; i++) {
      const middle = (low + high) / 2;
      if (hit(at(middle))) high = middle;
      else low = middle;
    }
    const { x, y, z } = at(high);
    if (high < first && y < (nav.rail?.brim(x, z) ?? Infinity) - OVER_RAIL) first = high;
  }
  return first <= 1 ? first : null;
}
