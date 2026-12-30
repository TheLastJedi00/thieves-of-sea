import { windAt } from '../climate/climate';
import { courseAt } from '../sea/ship-motion';
import { windHeading } from '../sea/wind';
import type { HullProfile } from '../ships/hull-profile';
import { waysOut, waysOutLabel } from './aground';
import { SEABED, type Seabed } from './grounding';
import type { Voyage } from './voyage';

/** De quanto em quanto tempo se procuram as saídas de novo, em segundos: o vento gira, e o navio anda pouco. */
const LOOK_AGAIN = 1;

/** Os avisos do encalhe: o que acabou de acontecer e, no timão, por onde sair. */
export class Stranding {
  /** O que o timão mostra, ou `null` com o navio livre. */
  label: string | null = null;
  private lookedAt = -Infinity;

  constructor(private readonly seabed: Seabed = SEABED) {}

  /** O aviso do momento em que o navio encalha ou se solta, ou `null`. */
  update({ aground, course }: Voyage, hull: HullProfile, t: number): string | null {
    const was = this.label !== null;
    if (!aground) {
      this.label = null;
      this.lookedAt = -Infinity;
      return was ? 'O navio se soltou!' : null;
    }
    if (Math.abs(t - this.lookedAt) >= LOOK_AGAIN) {
      this.lookedAt = t;
      const place = courseAt(course, t);
      this.label = aground.tide === null ? waysOutLabel(waysOut(this.seabed, hull, place, aground, windHeading(windAt(place.x, place.z, t)))) : 'Encalhado · a maré está levando o navio';
    }
    return was ? null : 'Encalhamos!';
  }
}
