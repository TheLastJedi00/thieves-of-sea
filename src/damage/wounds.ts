import { SPEED_NOTCHES, type Wounds } from '../controls/ship-controls';
import { BROKEN_HELM, BROKEN_YARD, WATER_DRAG } from './balance';
import { levelAt, sinksAt, type ShipDamage } from './damage';
import type { DamagedHull } from './hull';

/** O dano como `advance()` e as ordens dos controles o sentem. */
export function woundsOf(damage: ShipDamage, hull: DamagedHull): Wounds {
  const end = sinksAt(damage, hull) ?? Infinity;
  /** Com o porão cheio, o navio não anda nem vira mais: perde a velocidade na rampa da rota. */
  const afloat = (t: number): number => (t > end ? 0 : 1);
  const wheel = damage.helm.broken ? BROKEN_HELM : 1;
  return {
    since: damage.water.since,
    speedAt: (t) => afloat(t) * (1 - WATER_DRAG.speed * levelAt(damage, hull, t)),
    turnAt: (t) => afloat(t) * wheel * (1 - (WATER_DRAG.turn * Math.round(levelAt(damage, hull, t) * SPEED_NOTCHES)) / SPEED_NOTCHES),
    sails: damage.masts.map(({ fell, yard }) => (fell ? 0 : yard ? BROKEN_YARD : 1)),
    wheel,
  };
}
