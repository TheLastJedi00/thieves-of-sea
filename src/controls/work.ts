import { clamp } from '../core/math';

/**
 * Trabalho contínuo: uma posição que anda enquanto alguém puxa, gira ou iça. Guarda só o ponto
 * de partida, o ritmo e o instante, então a posição sai do relógio em qualquer cliente e só há
 * algo a transmitir quando o ritmo muda.
 */
export interface Work {
  /** Posição no instante `since`. */
  readonly value: number;
  /** Unidades por segundo, com sinal. */
  readonly rate: number;
  /** Instante no relógio do mar, em segundos. */
  readonly since: number;
}

export interface WorkSpec {
  readonly min: number;
  readonly max: number;
  /** Posições em que o movimento faz uma pausa ao passar, para ser fácil parar nelas. */
  readonly stops: readonly number[];
  /** Duração de cada pausa, em segundos. */
  readonly pause: number;
}

export const atRest = (value: number): Work => ({ value, rate: 0, since: 0 });

/** Posição no instante `t`. */
export function workAt({ value, rate, since }: Work, { min, max, stops, pause }: WorkSpec, t: number): number {
  if (rate === 0 || t <= since) return value;
  let elapsed = t - since;
  const ahead = stops.filter((stop) => (stop - value) * rate > 0).sort((a, b) => (a - b) * rate);
  for (const stop of ahead) {
    const reach = (stop - value) / rate;
    if (elapsed < reach) break;
    if (elapsed <= reach + pause) return stop;
    elapsed -= pause;
  }
  return clamp(value + rate * elapsed, min, max);
}

/** Muda o ritmo a partir de `t`, conservando o progresso. */
export const setRate = (work: Work, spec: WorkSpec, rate: number, t: number): Work =>
  rate === work.rate ? work : { value: workAt(work, spec, t), rate, since: t };

/** Se ainda há caminho a andar no instante `t`; as pausas contam como movimento. */
export function isMoving(work: Work, spec: WorkSpec, t: number): boolean {
  if (work.rate === 0) return false;
  return workAt(work, spec, t) !== (work.rate > 0 ? spec.max : spec.min);
}
