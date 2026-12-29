import { Vector2, Vector4 } from 'three';
import type { LampUniforms } from '../textures/surface-material';
import { LAMP_ZONES, zoneOf } from './lamp-zones';
import type { LampSpot } from './layout';
import type { PartPoses } from './part-poses';

/** Mais luminárias que isto num navio não cabem no shader. */
export const MAX_LAMPS = 10;
/** Até onde chega o clarão de um tiro. */
const FLASH_REACH = 16;
/** Até onde a luz chega, em metros. */
export const LAMP_REACH = { inside: 7, outside: 10 };

export const lampPart = (index: number): string => `lamp_${index}`;

/** Luminárias de um navio: as que estão acesas, agrupadas por cômodo para o shader. */
export class ShipLamps {
  readonly uniforms: LampUniforms = {
    surfaceLamps: { value: Array.from({ length: MAX_LAMPS + 1 }, () => new Vector4()) },
    surfaceLampZones: { value: LAMP_ZONES.map(() => new Vector2()) },
  };
  private lit: readonly boolean[] = [];
  private burst: Pick<LampSpot, 'room' | 'position'> | null = null;
  private stale = true;

  constructor(readonly spots: readonly LampSpot[]) {
    if (spots.length > MAX_LAMPS) throw new Error(`Luminárias demais: ${spots.length}`);
  }

  isLit(index: number): boolean {
    return this.lit[index] ?? false;
  }

  /** Se há luz acesa num cômodo, ou no convés com `null`. */
  litIn(room: string | null): boolean {
    return this.spots.some((spot, i) => spot.room === room && this.isLit(i));
  }

  /** Clarão de um tiro ou explosão: uma luminária a mais, por um instante. Só um por navio. */
  flash(spot: Pick<LampSpot, 'room' | 'position'> | null): void {
    this.stale ||= spot !== this.burst;
    this.burst = spot;
  }

  update(lit: readonly boolean[], poses: PartPoses): void {
    if (lit === this.lit && !this.stale) return;
    this.lit = lit;
    this.stale = false;
    let next = 0;
    const { surfaceLamps, surfaceLampZones } = this.uniforms;
    surfaceLampZones.value.forEach((zone, k) => {
      const first = next;
      this.spots.forEach(({ room, position: { x, y, z } }, i) => {
        if (lit[i] && zoneOf(room) === k) surfaceLamps.value[next++].set(x, y, z, room === null ? LAMP_REACH.outside : LAMP_REACH.inside);
      });
      if (this.burst && zoneOf(this.burst.room) === k) {
        const { x, y, z } = this.burst.position;
        surfaceLamps.value[next++].set(x, y, z, FLASH_REACH);
      }
      zone.set(first, next - first);
    });
    this.spots.forEach((_, i) => poses.set(lampPart(i), 'open', lit[i] ? 1 : 0));
  }
}
