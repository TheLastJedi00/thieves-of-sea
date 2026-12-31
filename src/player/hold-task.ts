import { clamp } from '../core/math';
import type { FrameId } from './frames';
import type { StationKind } from './targeting';

/** De qual posto se trata, no navio ou no mundo. Comer e deixar-se levar pela corrente não têm posto: o lugar é o próprio corpo. */
export interface StationRef {
  readonly kind: StationKind | 'eat' | 'current';
  readonly index: number;
  readonly frame: FrameId;
}

/** Trabalho que se conclui segurando a ação sobre um posto: acender o farol, vender, comer. */
export interface HoldTask {
  readonly station: StationRef;
  readonly startedAt: number;
  /** Em segundos. */
  readonly duration: number;
}

/** O que chega às mãos neste quadro. Morrer é o mesmo que não ter alvo. */
export interface Hold {
  readonly target: StationRef | null;
  readonly pressed: boolean;
  readonly held: boolean;
  /** Quanto o alvo pede que se segure. */
  readonly duration: number;
}

const sameStation = (a: StationRef, b: StationRef): boolean => a.kind === b.kind && a.index === b.index && a.frame === b.frame;

/** Começa, segue, conclui ou cancela o trabalho. Concluído, só um toque novo começa outro. */
export function stepHold(task: HoldTask | null, { target, pressed, held, duration }: Hold, t: number): { task: HoldTask | null; done: boolean } {
  if (target && pressed && held) return { task: { station: { kind: target.kind, index: target.index, frame: target.frame }, startedAt: t, duration }, done: false };
  if (!task || !target || !held || !sameStation(task.station, target)) return { task: null, done: false };
  // A folga cobre a soma de frações de segundo num relógio grande.
  return t >= task.startedAt + task.duration - 1e-6 ? { task: null, done: true } : { task, done: false };
}

/** Quanto já se segurou, de 0 a 1. */
export const holdProgress = ({ startedAt, duration }: Pick<HoldTask, 'startedAt' | 'duration'>, t: number): number => clamp((t - startedAt) / duration, 0, 1);
