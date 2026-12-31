import { SPEED_NOTCHES, type Wounds } from '../controls/ship-controls';
import { BROKEN_HELM, BROKEN_YARD, WATER_DRAG } from './balance';
import { levelAt, type ShipDamage } from './damage';
import type { DamagedHull } from './hull';

/** O dano como `advance()` e as ordens dos controles o sentem. */
export function woundsOf(damage: ShipDamage, hull: DamagedHull): Wounds {
  const wheel = damage.helm.broken ? BROKEN_HELM : 1;
  return {
    since: damage.water.since,
    speedAt: (t) => 1 - WATER_DRAG.speed * levelAt(damage, hull, t),
    turnAt: (t) => wheel * (1 - (WATER_DRAG.turn * Math.round(levelAt(damage, hull, t) * SPEED_NOTCHES)) / SPEED_NOTCHES),
    sails: damage.masts.map(({ fell, yard }) => (fell ? 0 : yard ? BROKEN_YARD : 1)),
    wheel,
  };
}
