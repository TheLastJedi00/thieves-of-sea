import { advanceFlight, launch, MAX_FLIGHT, toShip, type Impact, type Shot, type World } from '../combat/flight';
import type { Vec3 } from '../player/nav';
import type { ShipPose } from '../sea/ship-motion';
import { bail, isSunk, waterAt, type ShipDamage } from './damage';
import type { DamagedHull } from './hull';

/** O balde: quanto ele tira do porão e onde cai o que se despeja. Puro. */

/** Segundos para encher. */
export const DIP_TIME = 0.6;
/** Água nos pés que basta para encher, em metros. */
const DIP_DEPTH = 0.1;

/**
 * Se o balde alcança a água: `depth` é a do ponto mais baixo do porão, e `feet`, a dos pés. O último palmo de água não
 * chega a 10 cm em lugar nenhum: aí se enche onde ela está mais funda, ou o porão nunca secaria.
 */
export const reaches = (depth: number, feet: number): boolean => depth > 0 && feet >= Math.min(DIP_DEPTH, depth / 2);

/** Enche um balde com o que houver, até o balde inteiro. Sem água, o mesmo dano. */
export function dip(damage: ShipDamage, hull: DamagedHull, t: number): { readonly damage: ShipDamage; readonly water: number } {
  const water = isSunk(damage, hull, t) ? 0 : Math.min(waterAt(damage, hull, t), 1);
  return water > 0 ? { damage: bail(damage, hull, water, t), water } : { damage, water: 0 };
}

/** A água que se despejou a bordo volta ao porão. */
export const pourBack = (damage: ShipDamage, hull: DamagedHull, water: number, t: number): ShipDamage => (water > 0 && !isSunk(damage, hull, t) ? bail(damage, hull, -water, t) : damage);

/** O navio de que se tira a água. */
export interface Bailed {
  readonly id: string;
  poseAt(t: number): ShipPose;
  /** Se um ponto, no espaço dele, está dentro do casco. */
  holds(point: Vec3): boolean;
}

/**
 * Onde cai a água despejada em `start`, com a rapidez dos arremessos, e se foi a bordo de `ship`. Decide-se no gesto: o
 * mar e o navio se movem pelo relógio.
 */
export function whereFalls(start: Pick<Shot, 't' | 'position' | 'velocity'>, world: World, ship: Bailed): { readonly impact: Impact; readonly aboard: boolean } {
  const shot: Shot = { id: 'balde', ammo: 'ball', explodesAt: null, ...start };
  const impact = advanceFlight(launch(shot), start.t + MAX_FLIGHT, world).impact!;
  // O porão fica abaixo do mar: quem chega ao nível dele dentro do casco não saiu do navio.
  return { impact, aboard: impact.ship === ship.id || (impact.kind === 'water' && ship.holds(toShip(ship.poseAt(impact.t), impact.position))) };
}
