import { climateNodes, weatherAt, type ClimateNodes, type Weather } from '../climate/climate';
import { lerp, smoothstep } from '../core/math';
import type { SeaMix, SeaStateId } from './waves';

/** Duração da troca de um mar para outro, em segundos. */
export const SEA_TRANSITION = 8;

/** Mar de cada região ou um modelo só, em todo o mapa. */
export type SeaChoice = 'live' | SeaStateId;

/** Quanto pesa cada escolha (soma 1): no meio de uma troca, o da região e um imposto se misturam. */
export type SeaBlend = Readonly<Record<SeaChoice, number>>;

/** Mar imposto, com a transição. Só troca a mistura de mares: o vento e a cinza são sempre os do lugar. */
export interface ForcedSea {
  readonly kind: 'forced';
  readonly from: SeaBlend;
  readonly to: SeaBlend;
  /** Início da transição no relógio do mar, em segundos. */
  readonly startedAt: number;
  readonly duration: number;
}

/**
 * Estado do mar, compartilhável como JSON. No jogo é sempre `live`: o mar sai do lugar e do relógio, e
 * não há nada a trocar entre os clientes.
 */
export type SeaState = { readonly kind: 'live' } | ForcedSea;

export const LIVE_SEA: SeaState = { kind: 'live' };

const only = (id: SeaChoice): SeaBlend => ({ live: 0, coast: 0, open: 0, storm: 0, [id]: 1 });
const LIVE_BLEND = only('live');

/** Mar parado em um único modelo. */
export const steadySea = (id: SeaStateId): ForcedSea => ({ kind: 'forced', from: only(id), to: only(id), startedAt: 0, duration: 0 });

function blendAt(state: SeaState, t: number): SeaBlend {
  if (state.kind === 'live') return LIVE_BLEND;
  const { from, to, startedAt, duration } = state;
  const f = duration > 0 ? smoothstep(startedAt, startedAt + duration, t) : 1;
  return { live: lerp(from.live, to.live, f), coast: lerp(from.coast, to.coast, f), open: lerp(from.open, to.open, f), storm: lerp(from.storm, to.storm, f) };
}

const over = ({ live, coast, open, storm }: SeaBlend, mix: SeaMix): SeaMix => ({ coast: coast + live * mix.coast, open: open + live * mix.open, storm: storm + live * mix.storm });

/** Quanto do mar é o de cada lugar, de 0 a 1: com um modelo imposto, 0. */
export const liveShare = (state: SeaState, t: number): number => blendAt(state, t).live;

/** Mistura dos modelos num ponto do mapa e no instante `t`. Um mar imposto é igual em todo lugar. */
export function mixAt(state: SeaState, t: number, x = 0, z = 0): SeaMix {
  const blend = blendAt(state, t);
  const { live, coast, open, storm } = blend;
  return live === 0 ? { coast, open, storm } : over(blend, weatherAt(x, z, t).mix);
}

/** Clima num ponto, com o mar imposto por cima: o vento e a cinza são sempre os do lugar. */
export function seaWeather(state: SeaState, t: number, x: number, z: number): Weather {
  const weather = weatherAt(x, z, t);
  return { ...weather, mix: over(blendAt(state, t), weather.mix) };
}

/** Clima em volta do ponto, com o mar imposto por cima. */
export function seaNodes(state: SeaState, x: number, z: number, t: number): ClimateNodes {
  const nodes = climateNodes(x, z, t);
  const { live, open, storm } = blendAt(state, t);
  if (live === 1) return nodes;
  const values = nodes.values.map((value, i) => (i % 4 === 1 ? open + live * value : i % 4 === 2 ? storm + live * value : value));
  return { ...nodes, values };
}

/** O que um mar imposto deixa às ondas: a parte que é sempre Alto mar e o teto do que o lugar reparte com a Tempestade. */
export interface WaveShares {
  readonly open: number;
  readonly room: number;
}

export function waveSharesAt(state: SeaState, t: number): WaveShares {
  const { live, open, storm } = blendAt(state, t);
  return { open, room: live + storm };
}

/** Começa em `t` a troca para `id`, partindo da mistura daquele instante. */
export const changeSea = (state: SeaState, id: SeaChoice, t: number, duration = SEA_TRANSITION): SeaState => ({
  kind: 'forced',
  from: blendAt(state, t),
  to: only(id),
  startedAt: t,
  duration,
});
