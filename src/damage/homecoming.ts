import type { Cannon } from '../combat/cannon';
import type { Item } from '../items/items';
import type { Body, FrameId } from '../player/frames';
import { heal, healthAt, type Vitals } from '../player/vitals';
import { HARBORS, type HarborPlace } from '../world/harbors';
import { intact, settle, type ShipDamage } from './damage';
import type { DamagedHull } from './hull';
import { inTruce } from './truce';

/** A volta do navio que naufragou: em que porto, como e com quem. Puro. */

/** Segundos de trégua depois da volta. */
export const TRUCE_TIME = 60;
/** Outro navio a menos que isto de um porto o ocupa, em metros. */
export const HARBOR_ROOM = 60;
/** Até onde do naufrágio quem está na água volta com o navio, em metros, e a vida que tem ao menos. */
export const RESCUE_REACH = 200;
export const SAVED_HEALTH = 50;

interface Spot {
  readonly x: number;
  readonly z: number;
}
const apart = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);

/** O porto mais perto do naufrágio sem nenhum dos `others` nele. Com todos ocupados, o mais perto. */
export function harborFor(wreck: Spot, others: readonly Spot[]): HarborPlace {
  const free = HARBORS.filter(({ place }) => others.every((ship) => apart(ship, place) >= HARBOR_ROOM));
  return (free.length > 0 ? free : HARBORS).reduce((best, it) => (apart(it.place, wreck) < apart(best.place, wreck) ? it : best));
}

/** O navio de volta em `t`: inteiro, seco, noutra geração e em trégua. */
export const renewed = ({ life }: ShipDamage, hull: DamagedHull, t: number): ShipDamage => intact(hull, t, life + 1, t + TRUCE_TIME);

/** Acaba com a trégua antes da hora. Sem ela, devolve o mesmo dano. */
export const endTruce = (damage: ShipDamage, hull: DamagedHull, t: number): ShipDamage => (inTruce(damage, t) ? { ...settle(damage, hull, t), truceUntil: null } : damage);

/** Se a tripulação acendeu um canhão ou uma bomba. `held`: o que ela tem nas mãos. */
export const isArmed = (cannons: readonly Cannon[], held: readonly (Item | null)[]): boolean =>
  cannons.some(({ fuseAt }) => fuseAt !== null) || held.some((item) => item?.kind === 'bomb' && item.litAt !== null);

/** Se este tripulante volta com o navio `own`: a bordo dele ou na água por perto. Quem está em terra fica. */
export const isRescued = (body: Body, own: FrameId, wreck: Spot, groundAt: (x: number, z: number) => number): boolean =>
  body.frame === own || (body.frame === 'world' && (body.mode === 'swim' || body.mode === 'dive' || (body.mode === 'air' && groundAt(body.x, body.z) < 0)) && apart(body, wreck) <= RESCUE_REACH);

/** A vida de quem volta com ele. */
export const revived = (vitals: Vitals, t: number): Vitals => heal(vitals, Math.max(SAVED_HEALTH - healthAt(vitals, t), 0), t);
