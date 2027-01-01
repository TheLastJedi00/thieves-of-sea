import { atRest, type Work } from '../controls/work';
import { BOMB_HITS, HIGH_FLOW } from './balance';
import type { DamagedHull } from './hull';

/**
 * O dano de um navio: furos, água no porão, mastros, vergas e timão. Puro e serializável em JSON. Só muda quando algo
 * acontece: a água sai do relógio, numa conta só, igual em todo cliente e em qualquer ordem de chamada.
 */

export type BlowSource = 'ball' | 'bomb' | 'ground' | 'ram' | 'storm' | 'black';

export interface Hole {
  /** Índice em `layout.holeSlots`. */
  readonly slot: number;
  /** De onde veio: a Tempestade só mantém alguns furos dela abertos. */
  readonly source: BlowSource;
  readonly mend: Work;
}

export interface MastDamage {
  /** Golpes desde o último conserto. */
  readonly hits: number;
  /** Quando caiu e para que bordo, ou `null` se está de pé. */
  readonly fell: { readonly at: number; readonly side: 1 | -1 } | null;
  /** Tábuas já pregadas no toco. */
  readonly planks: number;
  /** Quando se ergueu de novo. */
  readonly raisedAt: number | null;
  /** Verga ou retranca quebrada. */
  readonly yard: boolean;
  readonly mend: Work;
}

export interface ShipDamage {
  /** Geração: sobe 1 a cada volta de naufrágio. */
  readonly life: number;
  readonly holes: readonly Hole[];
  /** Vagas com remendo. */
  readonly patched: readonly number[];
  /** Baldes no porão, no instante `since`. Toda mudança do dano passa por aqui: `since` é a última delas. */
  readonly water: { readonly amount: number; readonly since: number };
  readonly masts: readonly MastDamage[];
  readonly helm: { readonly broken: boolean; readonly mend: Work };
  readonly truceUntil: number | null;
  /** Identidades dos últimos golpes, do mais antigo ao mais novo. */
  readonly recent: readonly string[];
}

/** Um golpe já resolvido: o que ele fura e quebra. */
export interface Blow {
  readonly id: string;
  readonly source: BlowSource;
  readonly t: number;
  /** Vagas. */
  readonly holes: readonly number[];
  readonly masts: readonly number[];
  readonly yards: readonly number[];
  readonly helm: boolean;
  /** Bordo para onde tomba o mastro que cair. */
  readonly side: 1 | -1;
}

/** Quantas identidades se guardam. */
export const MEMORY = 32;

const SOUND: MastDamage = { hits: 0, fell: null, planks: 0, raisedAt: null, yard: false, mend: atRest(0) };

/** Um navio inteiro, desde `t`. */
export const intact = ({ masts }: Pick<DamagedHull, 'masts'>, t: number, life = 0, truceUntil: number | null = null): ShipDamage => ({
  life,
  holes: [],
  patched: [],
  water: { amount: 0, since: t },
  masts: Array.from({ length: masts }, () => SOUND),
  helm: { broken: false, mend: atRest(0) },
  truceUntil,
  recent: [],
});

/** Baldes por segundo com menos de meio porão de água, e dali em diante. */
export function flowOf({ holes }: Pick<ShipDamage, 'holes'>, { flow, slots }: DamagedHull): { readonly shallow: number; readonly deep: number } {
  const low = holes.filter(({ slot }) => slots[slot].low).length;
  const high = holes.length - low;
  return { shallow: flow * (low + HIGH_FLOW * high), deep: flow * (low + high) };
}

type Flooding = Pick<ShipDamage, 'holes' | 'water'>;

/** Baldes no porão em `t`. */
export function waterAt(damage: Flooding, hull: DamagedHull, t: number): number {
  const { amount, since } = damage.water;
  const elapsed = t - since;
  const { shallow, deep } = flowOf(damage, hull);
  if (elapsed <= 0 || deep === 0) return amount;
  const half = hull.capacity / 2;
  const toHalf = Math.max(half - amount, 0) / shallow;
  return elapsed <= toHalf ? amount + shallow * elapsed : Math.min(Math.max(amount, half) + deep * (elapsed - toHalf), hull.capacity);
}

/** Parte do porão com água, de 0 a 1. */
export const levelAt = (damage: Flooding, hull: DamagedHull, t: number): number => waterAt(damage, hull, t) / hull.capacity;

/** Instante em que o porão enche, ou `null` se a água não sobe. */
export function sinksAt(damage: Flooding, hull: DamagedHull): number | null {
  const { amount, since } = damage.water;
  if (amount >= hull.capacity) return since;
  const { shallow, deep } = flowOf(damage, hull);
  if (deep === 0) return null;
  const half = hull.capacity / 2;
  return since + Math.max(half - amount, 0) / shallow + (hull.capacity - Math.max(amount, half)) / deep;
}

export function isSunk(damage: Flooding, hull: DamagedHull, t: number): boolean {
  const at = sinksAt(damage, hull);
  return at !== null && at <= t;
}

/** Grava a água de `t`: faça isto antes de mudar qualquer coisa no dano. Um instante anterior à última mudança vale como ela. */
export function settle(damage: ShipDamage, hull: DamagedHull, t: number): ShipDamage {
  const since = Math.max(t, damage.water.since);
  return { ...damage, water: { amount: waterAt(damage, hull, since), since } };
}

/** Se a trégua protege deste golpe: só do que outros navios causam. */
const isSpared = ({ truceUntil }: ShipDamage, { source, t }: Blow): boolean => truceUntil !== null && t < truceUntil && (source === 'ball' || source === 'bomb' || source === 'ram');

/**
 * Aplica um golpe em `t`, uma vez só por `id`. Devolve o mesmo objeto se nada muda: golpe repetido ou só de lascas, navio
 * em trégua ou já no fundo.
 */
export function strike(damage: ShipDamage, blow: Blow, hull: DamagedHull, t = blow.t): ShipDamage {
  if (damage.recent.includes(blow.id) || isSpared(damage, blow) || isSunk(damage, hull, t)) return damage;
  const slots = [...new Set(blow.holes)].filter((slot) => slot in hull.slots && !damage.holes.some((hole) => hole.slot === slot));
  const now = settle(damage, hull, t);
  const { since } = now.water;
  let hurt = slots.length > 0;
  const masts = damage.masts.map((mast, i) => {
    const hits = blow.masts.filter((it) => it === i).length * (blow.source === 'bomb' ? BOMB_HITS : 1);
    const yard = mast.yard || blow.yards.includes(i);
    // Do toco, nada mais cai.
    if (mast.fell || (hits === 0 && yard === mast.yard)) return mast;
    hurt = true;
    const total = mast.hits + hits;
    if (total < hull.mastHits) return { ...mast, hits: total, yard };
    return { ...SOUND, hits: total, fell: { at: since, side: blow.side } };
  });
  const breaks = blow.helm && !damage.helm.broken;
  if (!hurt && !breaks) return damage;
  return {
    ...now,
    holes: [...damage.holes, ...slots.map((slot) => ({ slot, source: blow.source, mend: atRest(0) }))],
    patched: damage.patched.filter((slot) => !slots.includes(slot)),
    masts,
    helm: breaks ? { broken: true, mend: atRest(0) } : damage.helm,
    recent: [...damage.recent, blow.id].slice(-MEMORY),
  };
}

/** Fecha um furo com um remendo. */
export function patch(damage: ShipDamage, hull: DamagedHull, slot: number, t: number): ShipDamage {
  if (!damage.holes.some((hole) => hole.slot === slot)) return damage;
  return { ...settle(damage, hull, t), holes: damage.holes.filter((hole) => hole.slot !== slot), patched: [...damage.patched, slot] };
}

/** Tira baldes do porão ou, com `buckets` negativo, devolve água a ele. */
export function bail(damage: ShipDamage, hull: DamagedHull, buckets: number, t: number): ShipDamage {
  const now = settle(damage, hull, t);
  return { ...now, water: { ...now.water, amount: Math.min(Math.max(now.water.amount - buckets, 0), hull.capacity) } };
}
