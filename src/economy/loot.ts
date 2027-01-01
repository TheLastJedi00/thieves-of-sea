import { BORDER_WIDTH } from '../world/border';
import { HARBORS } from '../world/harbors';
import { ISLANDS, type FindKind } from '../world/islands';
import { MAP_HALF } from '../world/map';
import { destinationsOf } from './contracts';
import { SALVAGE_ODDS, type GoodsKind } from './prices';
import { mixOf } from './roll';

/** Os achados e o que boia no mar: o que há em cada lugar sai só da semente do mapa, do lugar e do ciclo. Puro, igual no jogo e na API. */

/** Quanto dura um ciclo, em segundos: dois dias do jogo. */
export const LOOT_CYCLE = 48 * 60;
/** Até quando, depois do fim do ciclo, ainda se pega o que havia nele, em segundos: um objeto não some diante de quem está ao lado. */
export const LOOT_GRACE = 600;
const EMPTY = 0.4;
/** Onde o que é raro aparece em dobro. */
const RICH: readonly FindKind[] = ['grotto', 'ruin', 'wreck'];

export interface LootSpot {
  /** `papagaio-rei.gruta.1`, ou `mar.3` no mar. */
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly kind: FindKind;
}
export interface SeaLoot extends Omit<LootSpot, 'kind'> {
  readonly kind: GoodsKind;
}

/** Objetos no mar por ciclo, e o mais longe que ficam de uma rota entre postos, em metros. */
export const SEA_LOOT = 12;
export const SEA_REACH = 600;
const SEA = 'mar';
/** Folga até o baixio de uma ilha, em metros. */
const CLEAR = 30;
const TRIES = 40;

const places = new Map<string, LootSpot>();
/** Um ponto de achado, sem a altura, que só o terreno sabe. */
export function spotOf(id: string): LootSpot | null {
  if (places.size === 0) for (const island of ISLANDS) for (const find of island.finds ?? []) places.set(`${island.id}.${find.id}`, { id: `${island.id}.${find.id}`, kind: find.kind, x: island.x + find.x, z: island.z + find.z });
  return places.get(id) ?? null;
}

/** A ilha do ponto, ou o mar: seus pontos viram juntos. */
const phaseOf = (spot: string): number => mixOf('ciclo', spot.slice(0, spot.indexOf('.')));
/** O ciclo de um ponto em `t`, no relógio do mar, e quando um ciclo começa. */
export const lootCycle = (spot: string, t: number): number => Math.floor(t / LOOT_CYCLE + phaseOf(spot));
export const cycleStart = (spot: string, cycle: number): number => (cycle - phaseOf(spot)) * LOOT_CYCLE;

/** Se em `t` dá para pegar o que havia num ponto em `cycle`. */
export const isLootTime = (spot: string, cycle: number, t: number): boolean => t >= cycleStart(spot, cycle) && t < cycleStart(spot, cycle + 1) + LOOT_GRACE;

/** Um objeto pela tabela dos salvados. `rich`: com o dobro de raros, à custa dos outros por igual. */
function goodsFrom(roll: number, pick: number, rich: boolean): GoodsKind {
  const rare = SALVAGE_ODDS[SALVAGE_ODDS.length - 1].share;
  let left = roll;
  for (const [i, { share, kinds }] of SALVAGE_ODDS.entries()) {
    const odds = !rich ? share : i === SALVAGE_ODDS.length - 1 ? 2 * rare : (share * (1 - 2 * rare)) / (1 - rare);
    if (left < odds || i === SALVAGE_ODDS.length - 1) return kinds[Math.floor(pick * kinds.length)];
    left -= odds;
  }
  throw new Error('sem chances');
}

/** O que há num ponto de achado, ou `null` se ele está vazio neste ciclo. */
export function lootAt(seed: number, { id, kind }: Pick<LootSpot, 'id' | 'kind'>, cycle: number): GoodsKind | null {
  const roll = mixOf('achado', seed, id, cycle);
  return roll < EMPTY ? null : goodsFrom((roll - EMPTY) / (1 - EMPTY), mixOf('qual', seed, id, cycle), RICH.includes(kind));
}

const ROUTES = HARBORS.flatMap(({ id, place }) => destinationsOf(id).filter(({ to }) => id < to).map(({ to }) => [place, HARBORS.find((it) => it.id === to)!.place] as const));
const isOpen = (x: number, z: number): boolean => Math.hypot(x, z) < MAP_HALF - BORDER_WIDTH && ISLANDS.every((island) => Math.hypot(x - island.x, z - island.z) > island.radius + island.shoal + CLEAR);

let latest: { readonly key: string; readonly list: readonly SeaLoot[] } | null = null;
/** O que boia no mar num ciclo, em água livre perto das rotas. */
export function seaLootAt(seed: number, cycle: number): readonly SeaLoot[] {
  const key = `${seed} ${cycle}`;
  if (latest?.key === key) return latest.list;
  const list = Array.from({ length: SEA_LOOT }, (_, i): SeaLoot => {
    const id = `${SEA}.${i + 1}`;
    for (let n = 0; n < TRIES; n++) {
      const roll = (what: string): number => mixOf(what, seed, id, cycle, n);
      const [a, b] = ROUTES[Math.floor(roll('rota') * ROUTES.length)];
      const [dx, dz, along, off] = [b.x - a.x, b.z - a.z, roll('trecho'), (2 * roll('lado') - 1) * SEA_REACH];
      const length = Math.hypot(dx, dz);
      const [x, z] = [a.x + dx * along - (dz / length) * off, a.z + dz * along + (dx / length) * off];
      if (isOpen(x, z)) return { id, x, z, kind: goodsFrom(mixOf('achado', seed, id, cycle), mixOf('qual', seed, id, cycle), false) };
    }
    throw new Error(`Sem água livre para ${id}`);
  });
  latest = { key, list };
  return list;
}

/** O que há em `cycle` num ponto, de achado ou do mar, e onde, ou `null`. */
export function foundAt(seed: number, spot: string, cycle: number): SeaLoot | null {
  const place = spotOf(spot);
  if (!place) return seaLootAt(seed, cycle).find(({ id }) => id === spot) ?? null;
  const kind = lootAt(seed, place, cycle);
  return kind && { id: spot, x: place.x, z: place.z, kind };
}
