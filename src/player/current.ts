import type { ActionState } from '../input/actions';
import type { BodyInput } from './body';
import type { Body, Frame, FrameId } from './frames';
import { stepHold, type HoldTask, type StationRef } from './hold-task';
import { settleVitals, type Vitals } from './vitals';

/** A corrente que devolve ao navio quem ficou longe dele, preso ou perdido. Puro. */

/** Segundos segurando a ação, e de espera até acordar no navio. */
export const CURRENT_HOLD = 2;
export const CURRENT_WAIT = 10;
/** A partir de quantos metros do navio ela se oferece a quem nada. */
const FAR = 60;
const SEA: StationRef = { kind: 'current', index: 0, frame: 'world' };

/** Quem está vivo e fora do próprio navio pode voltar, a qualquer distância: é o botão de Opções. */
export const canReturn = ({ frame }: Body, own: FrameId, { death }: Vitals): boolean => death === null && frame !== own;

/** Se a corrente se oferece como ação. Só vale sem outro alvo na mira. */
export function offersCurrent({ mode, x, z }: Body, ship: Frame, t: number): boolean {
  if (mode !== 'swim' && mode !== 'dive') return false;
  const { x: sx, z: sz } = ship.poseAt(t);
  return Math.hypot(x - sx, z - sz) > FAR;
}

/** Segurar para se deixar levar. Concluído, começa a espera: `{ since: t }`. */
export const holdCurrent = (task: HoldTask | null, offered: boolean, { pressed, held }: ActionState, t: number): { task: HoldTask | null; done: boolean } =>
  stepHold(task, { target: offered ? SEA : null, pressed, held, duration: CURRENT_HOLD }, t);

/** A espera, desde que se pediu para voltar. */
export interface Return {
  readonly since: number;
}

export interface Waiting {
  readonly vitals: Vitals;
  /** Se ainda está fora do próprio navio. */
  readonly away: boolean;
  /** Se se moveu ou causou dano neste quadro. */
  readonly moved: boolean;
  readonly fought: boolean;
}

/** Se a entrada move o corpo. */
export const isBusy = ({ moveX, moveY, jump, dive }: BodyInput): boolean => moveX !== 0 || moveY !== 0 || jump === true || dive === true;

const wasHurt = ({ wound, health, death }: Vitals, since: number): boolean => death !== null || health.rate < 0 || (wound !== null && wound.t > since);

/**
 * Leva a espera até `t`. Mover-se, ferir ou ser ferido a cancela: não serve para fugir de luta. Quem chega acorda em
 * `respawnPlace()` com a mesma vida e de mãos vazias (`EMPTY_GRIP`).
 */
export function stepReturn(trip: Return | null, { vitals, away, moved, fought }: Waiting, t: number): { trip: Return | null; arrived: boolean } {
  if (!trip || !away || moved || fought || wasHurt(settleVitals(vitals, t), trip.since)) return { trip: null, arrived: false };
  // A folga cobre a soma de frações de segundo num relógio grande.
  return t >= trip.since + CURRENT_WAIT - 1e-6 ? { trip: null, arrived: true } : { trip, arrived: false };
}

/** Segundos que faltam. */
export const returnLeft = ({ since }: Return, t: number): number => Math.max(0, since + CURRENT_WAIT - t);
