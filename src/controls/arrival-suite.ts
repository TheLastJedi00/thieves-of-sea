import type { ShipPlace } from '../sea/ship-motion';
import { SHIPS } from '../ships';
import { HullShape } from '../ships/hull-shape';
import { hullProfile } from '../ships/hull-profile';
import type { ShipConfig } from '../ships/types';
import { createControls, type ShipControls } from './ship-controls';
import { startVoyage, type SailingShip, type Voyage } from './voyage';
import { atRest } from './work';

/** Um navio pronto para navegar nos testes, sem o modelo. */
export interface TestShip extends Omit<SailingShip, 'masts'>, Pick<ShipConfig, 'id' | 'name' | 'hull' | 'masts'> {
  readonly shape: HullShape;
}

export const FLEET: readonly TestShip[] = SHIPS.map((config) => {
  const shape = new HullShape(config);
  return { ...config, shape, profile: hullProfile(shape, config) };
});

/** Velas de todos os mastros com a mesma abertura, timão no meio e âncora a bordo. */
export const underSail = (ship: TestShip, open = 1): ShipControls => ({ ...createControls(ship, 0), sails: ship.masts.map(() => atRest(open)) });

/** Viagem já em marcha, a `speed` m/s. */
export function underWay(place: ShipPlace, speed: number, t: number): Voyage {
  const voyage = startVoyage(place, t);
  return { ...voyage, course: { ...voyage.course, fromSpeed: speed, speed } };
}

/** Quanto o fundo entra no casco no lugar, em metros, medido no costado de verdade, de palmo em palmo. Zero ou menos: ele não o toca. */
export function burial({ shape, hull }: TestShip, { x, z, heading }: ShipPlace, terrainAt: (x: number, z: number) => number): number {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  let deepest = -Infinity;
  for (let s = 0; s <= 1; s += 0.02) {
    for (let k = 0; k <= 8; k++) {
      const y = -hull.draft + (k * hull.draft) / 8;
      if (y < shape.section(s)[0].y) continue;
      const at = shape.sectionPointAt(s, y);
      for (const side of [-at.x, at.x]) deepest = Math.max(deepest, terrainAt(x + side * cos - at.z * sin, z + side * sin + at.z * cos) - y);
    }
  }
  return deepest;
}
