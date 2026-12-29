import type { MastConfig, ShipConfig } from '../ships/types';
import { changeSpeed, changeTurn, courseAt, isTurning, type ShipCourse, type ShipPlace } from '../sea/ship-motion';
import { yieldsAt } from './sailing';
import { driveAt, movedSince, type ShipControls } from './ship-controls';

/** Passos da rota por segundo, e a duração de um: a taxa de quadros não muda a rota. */
const TICKS = 20;
export const VOYAGE_TICK = 1 / TICKS;

export interface Voyage {
  readonly course: ShipCourse;
  /** Último passo do relógio já aplicado. */
  readonly tick: number;
}

/** O que a rota precisa saber do navio. */
export interface SailingShip extends Pick<ShipConfig, 'handling' | 'motion'> {
  readonly masts: readonly MastConfig[];
}

export const startVoyage = ({ x, z, heading }: ShipPlace, t: number): Voyage => ({
  course: { x, z, heading, fromSpeed: 0, speed: 0, startedAt: t },
  tick: Math.floor(t / VOYAGE_TICK),
});

/** A mesma viagem, contada `seconds` mais tarde: adianta o relógio sem mover o navio (painel de desenvolvimento). */
export const postpone = ({ course, tick }: Voyage, seconds: number): Voyage => {
  const { startedAt, speedAt = startedAt, turnAt = startedAt } = course;
  return { course: { ...course, startedAt: startedAt + seconds, speedAt: speedAt + seconds, turnAt: turnAt + seconds }, tick: tick + Math.round(seconds * TICKS) };
};

/**
 * Leva a rota até `t` com os controles de agora. Chame também logo antes de cada ordem nova, para
 * os passos anteriores a ela valerem com os controles antigos. O vento nas velas muda com o rumo, com o
 * lugar e com a hora. Um passo só é avaliado se o navio vira, se algo se mexeu a bordo desde o anterior
 * ou a cada segundo cheio: a regra não olha os quadros, então os degraus de velocidade caem no mesmo
 * instante em todo cliente.
 */
export function advance(voyage: Voyage, controls: ShipControls, { handling, motion: { speed: cruise }, masts }: SailingShip, t: number): Voyage {
  const last = Math.floor(t / VOYAGE_TICK);
  if (last <= voyage.tick) return voyage;
  let { course } = voyage;
  for (let tick = voyage.tick + 1; tick <= last; tick++) {
    const time = tick * VOYAGE_TICK;
    const before = (tick - 1) * VOYAGE_TICK;
    if (tick % TICKS !== 0 && !isTurning(course, before) && !movedSince(controls, before)) {
      // Nada muda até o próximo segundo cheio: os controles só trocam entre duas chamadas.
      tick += TICKS - 1 - (tick % TICKS);
      continue;
    }
    const drive = driveAt(controls, handling, yieldsAt(controls, masts, courseAt(course, time), time), time);
    if (drive.speed * cruise !== course.speed) course = changeSpeed(course, drive.speed * cruise, time);
    if (drive.turn !== (course.turn ?? 0)) course = changeTurn(course, drive.turn, time);
  }
  return { course, tick: last };
}
