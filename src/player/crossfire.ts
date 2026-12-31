import type { Airborne, Landing } from '../combat/projectiles';
import type { GroundHitFinder } from '../world/ground-hit';
import { ballHarm, landingHarms, type ShotHarm, type Victim } from './damage';
import type { Vec3 } from './nav';

/** O que voou entre dois quadros: os voos de antes, já com os de agora, e os que acabaram. */
export interface Volley {
  readonly flights: readonly Airborne[];
  readonly landings: readonly Landing[];
  readonly from: number;
  readonly to: number;
}

/** O que atinge alguém, e quem o causou. */
export type Blow = ShotHarm & { readonly by: number | null };

/** Um tiro que a rede trouxe tarde ainda fere por onde já passou, mas não além disto, em segundos. */
export const LATE_HARM = 2;

/** O que os tiros de um quadro fazem a uma pessoa. `roomAt`: cômodo do navio `ship` em que está um ponto do mundo. */
export function shotHarms({ flights, landings, from, to }: Volley, victim: Victim, roomAt: (ship: string, point: Readonly<Vec3>) => string | null, groundAt: GroundHitFinder): Blow[] {
  const blows: Blow[] = [];
  for (const { flight: { shot, step }, crew, by } of flights) {
    const landing = landings.find((landing) => landing.shot.id === shot.id);
    // Quem acaba de chegar é visto desde o disparo.
    const start = step === 0 ? shot.t : from;
    const harms = [ballHarm(shot, crew, start, landing?.impact.t ?? to, victim)];
    if (landing) {
      const { ship, position } = landing.impact;
      harms.push(...landingHarms(landing, victim, ship === null ? null : roomAt(ship, position), groundAt));
    }
    for (const harm of harms) if (harm && (step > 0 || harm.t >= to - LATE_HARM)) blows.push({ ...harm, by });
  }
  return blows;
}
