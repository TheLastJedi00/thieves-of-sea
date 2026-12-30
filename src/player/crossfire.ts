import type { Airborne, Landing } from '../combat/projectiles';
import type { GroundHitFinder } from '../world/ground-hit';
import { ballHarm, landingHarms, type ShotHarm, type Victim } from './damage';
import { WORLD } from './frames';
import type { Vec3 } from './nav';

/** O que voou entre dois quadros: os voos de antes, já com os de agora, e os que acabaram. */
export interface Volley {
  readonly flights: readonly Airborne[];
  readonly landings: readonly Landing[];
  readonly from: number;
  readonly to: number;
}

/** O que os tiros de um quadro fazem a uma pessoa. `roomAt`: cômodo do navio `ship` em que está um ponto do mundo. */
export function shotHarms({ flights, landings, from, to }: Volley, victim: Victim, roomAt: (ship: string, point: Readonly<Vec3>) => string | null, groundAt: GroundHitFinder): ShotHarm[] {
  // Só há uma tripulação fora dos navios: a de quem joga. O arremesso dela em terra não a fere.
  const crewOf = (origin: string): string => (origin === WORLD.id ? victim.crew : origin);
  const harms: ShotHarm[] = [];
  for (const { flight: { shot }, from: origin } of flights) {
    const end = landings.find((landing) => landing.shot.id === shot.id)?.impact.t ?? to;
    const harm = ballHarm(shot, crewOf(origin), Math.max(from, shot.t), end, victim);
    if (harm) harms.push(harm);
  }
  for (const landing of landings) {
    const { ship, position } = landing.impact;
    harms.push(...landingHarms({ ...landing, from: crewOf(landing.from) }, victim, ship === null ? null : roomAt(ship, position), groundAt));
  }
  return harms;
}
