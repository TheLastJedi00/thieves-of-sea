import type { FrameId } from '../player/frames';

/**
 * A carga: volumes que se levam nos braços, se guardam nos navios e boiam. Puro e serializável, com instantes no lugar
 * de valores por quadro. Cada mudança é uma função da lista inteira, que recusa com `null`: vale igual num estado local
 * e numa transação.
 */
export interface Cargo {
  /** Única: a da missão ou `<mapa>:<ponto>:<ciclo>` (spec 019). */
  readonly id: string;
  /** Tipo, em `CARGO_KINDS`. */
  readonly kind: string;
  readonly at: { readonly in: 'hands'; readonly player: string } | Resting;
}

/** Fora das mãos. `depth`: quanto falta subir em `since`. */
export type Resting =
  | { readonly in: 'ship'; readonly ship: string; readonly spot: number }
  | { readonly in: 'ground'; readonly frame: FrameId; readonly x: number; readonly y: number; readonly z: number; readonly since: number }
  | { readonly in: 'water'; readonly x: number; readonly z: number; readonly depth: number; readonly since: number };

/** O que se pede à carga. */
export type CargoOrder =
  | { readonly kind: 'take'; readonly id: string; readonly player: string }
  /** Deixar em `at` o que `player` leva. */
  | { readonly kind: 'put'; readonly player: string; readonly at: Resting }
  /** Soltar do fundo: dali o volume sobe sozinho. */
  | { readonly kind: 'raise'; readonly id: string; readonly x: number; readonly z: number; readonly depth: number };

/** Volumes por sessão, e quantos deles na água. */
export const MAX_CARGO = 64;
export const MAX_AFLOAT = 32;
/** Quanto um volume dura boiando e no chão, em segundos. */
export const FLOAT_TIME = 600;
export const GROUND_TIME = 1800;
/** Subida do fundo, em m/s. */
export const RISE_SPEED = 1;

type At = Cargo['at'];

/** Quanto falta para chegar à superfície, em metros. */
export const depthOf = (at: At, t: number): number => (at.in === 'water' ? Math.max(at.depth - RISE_SPEED * Math.max(t - at.since, 0), 0) : 0);

/** Instante em que o volume some. Num navio ou nas mãos, nunca. */
export const goneAt = (at: At): number => (at.in === 'water' ? at.since + at.depth / RISE_SPEED + FLOAT_TIME : at.in === 'ground' ? at.since + GROUND_TIME : Infinity);

export const carriedBy = (list: readonly Cargo[], player: string): Cargo | null => list.find(({ at }) => at.in === 'hands' && at.player === player) ?? null;
export const isTaken = (list: readonly Cargo[], ship: string, spot: number): boolean => list.some(({ at }) => at.in === 'ship' && at.ship === ship && at.spot === spot);

const sinceOf = (at: At): number => ('since' in at ? at.since : Infinity);

/** Tira o que já sumiu em `t` e o que passa dos limites, do mais antigo ao mais novo. Sem nada a tirar, devolve a mesma lista. */
export function settle(list: readonly Cargo[], t: number): readonly Cargo[] {
  const left = list.some(({ at }) => goneAt(at) <= t) ? list.filter(({ at }) => goneAt(at) > t) : list;
  return trim(trim(left, MAX_AFLOAT, ({ in: where }) => where === 'water'), MAX_CARGO, () => true);
}

/** Deixa até `max` dos volumes que `counts` conta. Os de navios e mãos ficam sempre. */
function trim(list: readonly Cargo[], max: number, counts: (at: At) => boolean): readonly Cargo[] {
  const counted = list.filter(({ at }) => counts(at));
  if (counted.length <= max) return list;
  const loose = counted.filter(({ at }) => 'since' in at).sort((a, b) => sinceOf(a.at) - sinceOf(b.at));
  const out = new Set(loose.slice(0, counted.length - max));
  return list.filter((cargo) => !out.has(cargo));
}

/** Põe um volume novo no mapa, ou `null` se ele já existe ou se o lugar está ocupado. */
export function add(list: readonly Cargo[], cargo: Cargo, t: number): readonly Cargo[] | null {
  const { at } = cargo;
  const blocked = list.some(({ id }) => id === cargo.id) || (at.in === 'ship' && isTaken(list, at.ship, at.spot)) || (at.in === 'hands' && carriedBy(list, at.player) !== null);
  return blocked ? null : settle([...list, cargo], t);
}

/** Atende um pedido em `t`, ou devolve `null`: alguém chegou antes, as mãos não servem ou o lugar está ocupado. */
export function fulfil(list: readonly Cargo[], order: CargoOrder, t: number): readonly Cargo[] | null {
  const now = settle(list, t);
  const move = (cargo: Cargo, at: At): readonly Cargo[] => settle(now.map((other) => (other === cargo ? { ...cargo, at } : other)), t);
  if (order.kind === 'put') {
    const cargo = carriedBy(now, order.player);
    const { at } = order;
    return !cargo || (at.in === 'ship' && isTaken(now, at.ship, at.spot)) ? null : move(cargo, at);
  }
  const cargo = now.find(({ id }) => id === order.id);
  if (!cargo || cargo.at.in === 'hands') return null;
  if (order.kind === 'raise') return cargo.at.in === 'ground' ? move(cargo, { in: 'water', x: order.x, z: order.z, depth: Math.max(order.depth, 0), since: t }) : null;
  return carriedBy(now, order.player) || depthOf(cargo.at, t) > 0 ? null : move(cargo, { in: 'hands', player: order.player });
}
