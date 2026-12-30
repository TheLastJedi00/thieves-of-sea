import { clamp, lerp } from '../core/math';
import type { ShipPose } from '../sea/ship-motion';
import type { Aground } from './aground';

/** O casco assentado no fundo: quanto o segura, de 0 a 1, e quanto o inclina, em radianos (positivo ergue estibordo). */
export interface Rest {
  readonly held: number;
  readonly lean: number;
}

/** O assento passando de um estado a outro, a partir de `at`. */
export interface Seat {
  readonly at: number;
  readonly from: Rest;
  readonly to: Rest;
}

/** Segundos até o casco se assentar ou se soltar, parte do balanço que sobra e a inclinação. */
export const SEAT_TIME = 2;
export const SEATED_SWAY = 1 / 4;
export const SEATED_LEAN = (4 * Math.PI) / 180;
const AFLOAT: Rest = { held: 0, lean: 0 };

export function seatAt(seat: Seat | undefined, t: number): Rest {
  if (!seat) return AFLOAT;
  const u = clamp((t - seat.at) / SEAT_TIME, 0, 1);
  const share = u * u * (3 - 2 * u);
  return { held: lerp(seat.from.held, seat.to.held, share), lean: lerp(seat.from.lean, seat.to.lean, share) };
}

/** O navio encalha, no rumo `heading`, ou volta a flutuar, com `aground` nulo: do estado em que o assento estiver. */
export function settle(seat: Seat | undefined, aground: Pick<Aground, 'seaward'> | null, heading: number, t: number): Seat {
  // O bordo do mar desce: é o da terra que o fundo ergue.
  const lean = aground && Math.sin(aground.seaward - heading) > 0 ? -SEATED_LEAN : SEATED_LEAN;
  return { at: t, from: seatAt(seat, t), to: aground ? { held: 1, lean } : AFLOAT };
}

/** A pose do navio com o que o fundo lhe tira do balanço. */
export function seated(pose: ShipPose, { held, lean }: Rest): ShipPose {
  if (held === 0) return pose;
  const sway = lerp(1, SEATED_SWAY, held);
  return { ...pose, y: pose.y * sway, pitch: pose.pitch * sway, roll: pose.roll * sway + lean };
}
