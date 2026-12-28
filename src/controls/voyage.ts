import type { HandlingConfig } from '../ships/types';
import { changeSpeed, changeTurn, type ShipCourse, type ShipPlace } from '../sea/ship-motion';
import { driveAt, inMotion, type ShipControls } from './ship-controls';

/** Passo em que a rota ouve os controles, em segundos: a taxa de quadros não muda a rota. */
export const VOYAGE_TICK = 1 / 20;

export interface Voyage {
  readonly course: ShipCourse;
  /** Último passo do relógio já aplicado. */
  readonly tick: number;
}

export const startVoyage = ({ x, z, heading }: ShipPlace, t: number): Voyage => ({
  course: { x, z, heading, fromSpeed: 0, speed: 0, startedAt: t },
  tick: Math.floor(t / VOYAGE_TICK),
});

/**
 * Leva a rota até `t` com os controles de agora. Chame também logo antes de cada ordem nova, para
 * os passos anteriores a ela valerem com os controles antigos.
 */
export function advance(voyage: Voyage, controls: ShipControls, handling: HandlingConfig, cruise: number, t: number): Voyage {
  const last = Math.floor(t / VOYAGE_TICK);
  if (last <= voyage.tick) return voyage;
  let { course } = voyage;
  for (let tick = voyage.tick + 1; tick <= last; tick++) {
    const time = tick * VOYAGE_TICK;
    const drive = driveAt(controls, handling, time);
    if (drive.speed * cruise !== course.speed) course = changeSpeed(course, drive.speed * cruise, time);
    if (drive.turn !== (course.turn ?? 0)) course = changeTurn(course, drive.turn, time);
    // Nada mais se mexe: os passos seguintes pediriam o mesmo.
    if (!inMotion(controls, time)) break;
  }
  return { course, tick: last };
}
