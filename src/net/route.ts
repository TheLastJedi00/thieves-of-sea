import type { Company } from '../controls/alongside';
import { type ShipControls, type Wounds } from '../controls/ship-controls';
import { SEABED, type Seabed } from '../controls/grounding';
import { advance, VOYAGE_TICK, type SailingShip, type Voyage } from '../controls/voyage';
import { changeDrift, courseAt, type ShipCourse } from '../sea/ship-motion';
import { wrapAngle } from '../sea/wind';

/** A rota oficial: retomada por quem assume o navio e mostrada sem saltos a quem só a recebe. */

/**
 * A viagem publicada, pronta para `advance()`. Quem a escreveu publica toda mudança de rota antes de cada mudança de
 * controles: até a última destas, nada mais mudou, e refazer esses passos com os controles de hoje erraria.
 */
export function resume(voyage: Voyage, { sails, yards, helm, anchor }: ShipControls, t: number): Voyage {
  const ordered = Math.max(...[...sails, ...yards, helm, anchor].map(({ since }) => since).filter((since) => since <= t));
  return { ...voyage, tick: Math.max(voyage.tick, Math.floor(ordered / VOYAGE_TICK)) };
}

/**
 * A viagem de quem pega o navio depois de um tempo sem ninguém a levá-lo. Os outros o viram seguir a última rota
 * publicada, mesmo com o timão ainda a girar: continua dali, para não saltar. Se nesse tempo ele tocou o fundo ou outro
 * navio (`company`), a rota se refaz passo a passo, com o toque. `wounds`: o dano dele.
 */
export function takeOver(voyage: Voyage, controls: ShipControls, ship: SailingShip, t: number, seabed: Seabed = SEABED, company?: Company, wounds?: Wounds): Voyage {
  const from = resume(voyage, controls, t);
  const { voyage: { aground, touches }, groundings } = advance(from, controls, ship, t, seabed, wounds, company);
  if (voyage.aground || voyage.touches || aground || touches || groundings.some(({ kind }) => kind === 'ship') || seabed.contactAt(ship.profile, courseAt(voyage.course, t))) return from;
  return { ...from, tick: Math.max(from.tick, Math.floor(t / VOYAGE_TICK)) };
}

/** Tempo em que a diferença entre a rota antiga e a nova se desfaz, em segundos. */
const BLEND_TIME = 0.5;
/** Diferença que não se nota, e a partir da qual o navio mudou de lugar, em metros. */
const UNSEEN = 1e-3;
const ELSEWHERE = 30;

/** A rota de um navio como se mostra. */
export class CourseView {
  private course: ShipCourse | null = null;
  private shown: ShipCourse | null = null;
  private gap = { x: 0, z: 0, heading: 0, since: -Infinity };

  show(voyage: Voyage, t: number): Voyage {
    const { course } = voyage;
    if (course !== this.course) {
      if (this.shown) {
        const [was, is] = [courseAt(this.shown, t), courseAt(course, t)];
        const [x, z] = [was.x - is.x, was.z - is.z];
        const away = Math.hypot(x, z);
        const heading = wrapAngle(was.heading - is.heading);
        this.gap = away > ELSEWHERE || (away < UNSEEN && Math.abs(heading) < UNSEEN) ? { x: 0, z: 0, heading: 0, since: -Infinity } : { x, z, heading, since: t };
      }
      this.course = this.shown = course;
    }
    const left = 1 - (t - this.gap.since) / BLEND_TIME;
    if (left <= 0) {
      this.shown = course;
      return voyage;
    }
    const share = left * left * (3 - 2 * left);
    // A mesma rota contada de agora, deslocada.
    const now = changeDrift(course, course.driftX ?? 0, course.driftZ ?? 0, t);
    this.shown = { ...now, x: now.x + this.gap.x * share, z: now.z + this.gap.z * share, heading: now.heading + this.gap.heading * share };
    return { ...voyage, course: this.shown };
  }
}
