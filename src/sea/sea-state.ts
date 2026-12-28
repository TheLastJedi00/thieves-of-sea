import { lerp, smoothstep } from '../core/math';
import type { SeaMix, SeaStateId } from './waves';

/** Duração da troca de um modelo de mar para outro, em segundos. */
export const SEA_TRANSITION = 8;

/**
 * Estado do mar, compartilhável como JSON. É tudo o que uma sessão precisa trocar, junto com
 * o relógio, para todos os clientes verem a mesma água.
 */
export interface SeaState {
  readonly from: SeaMix;
  readonly to: SeaMix;
  /** Início da transição no relógio do mar, em segundos. */
  readonly startedAt: number;
  readonly duration: number;
}

const only = (id: SeaStateId): SeaMix => ({ coast: 0, open: 0, storm: 0, [id]: 1 });

/** Mar parado em um único modelo. */
export const steadySea = (id: SeaStateId): SeaState => ({ from: only(id), to: only(id), startedAt: 0, duration: 0 });

/** Mistura dos modelos no instante `t`. */
export function mixAt({ from, to, startedAt, duration }: SeaState, t: number): SeaMix {
  const f = duration > 0 ? smoothstep(startedAt, startedAt + duration, t) : 1;
  return { coast: lerp(from.coast, to.coast, f), open: lerp(from.open, to.open, f), storm: lerp(from.storm, to.storm, f) };
}

/** Começa em `t` a troca para o modelo `id`, partindo da mistura daquele instante. */
export const changeSea = (state: SeaState, id: SeaStateId, t: number, duration = SEA_TRANSITION): SeaState => ({
  from: mixAt(state, t),
  to: only(id),
  startedAt: t,
  duration,
});
