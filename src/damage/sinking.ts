import { clamp, smoothstep } from '../core/math';
import { sinksAt, type ShipDamage } from './damage';
import type { DamagedHull } from './hull';

/** O naufrágio: função pura do instante em que o porão enche, somada à pose do mar. Igual em todo cliente. */

/**
 * Segundos desde o porão cheio. `leave`: quem está num cômodo sai ao convés. `awash`: o convés mergulha. `tilted`: o navio
 * chega à inclinação toda, e quem ainda estava seco na ponta alta cai na água. `gone`: não se vê mais. `back`: volta.
 */
export const STAGES = { leave: 6, awash: 8, tilted: 12, gone: 20, back: 30 } as const;

/** Inclinação ao fim, em radianos: juntas, 24,7°. */
const PITCH = (22 * Math.PI) / 180;
const ROLL = (11.4 * Math.PI) / 180;
/** O que sobra de água acima do mastro mais alto ao fim, em metros. */
const COVER = 1.5;

export interface Wreck {
  /** Instante em que o porão encheu. */
  readonly at: number;
  /** A ponta que desce: 1 é a proa, e -1, a popa. */
  readonly end: 1 | -1;
  /** O bordo para onde tomba: 1 é estibordo. */
  readonly side: 1 | -1;
}

/** O naufrágio a que este dano leva, ou `null` se a água não sobe. Sem furos, ou com eles divididos, pela popa e a estibordo. */
export function wreckOf(damage: Pick<ShipDamage, 'holes' | 'water'>, hull: DamagedHull): Wreck | null {
  const at = sinksAt(damage, hull);
  if (at === null) return null;
  const sum = (of: (slot: DamagedHull['slots'][number]) => number): number => damage.holes.reduce((total, { slot }) => total + of(hull.slots[slot]), 0);
  return { at, end: sum(({ position }) => Math.sign(position.z)) < 0 ? 1 : -1, side: sum(({ side }) => side) < 0 ? -1 : 1 };
}

/** Quanto o navio desceu e tombou além do calado de porão cheio, com os sinais de `ShipPose`. */
export function sunken({ at, end, side }: Wreck, hull: DamagedHull, t: number): { readonly down: number; readonly pitch: number; readonly roll: number } {
  const elapsed = clamp(t - at, 0, STAGES.gone);
  if (elapsed === 0) return { down: 0, pitch: 0, roll: 0 };
  // Uma potência só, que começa parada e passa pelo convés e pelo topo do mastro nas horas certas.
  const deck = Math.max(hull.deckAt(0) - hull.sinkage, 0.3);
  const all = hull.top - hull.sinkage + COVER;
  const down = all * (elapsed / STAGES.gone) ** (Math.log(all / deck) / Math.log(STAGES.gone / STAGES.awash));
  const tilt = smoothstep(0, STAGES.tilted, elapsed);
  return { down, pitch: 0 - end * PITCH * tilt, roll: 0 - side * ROLL * tilt };
}
