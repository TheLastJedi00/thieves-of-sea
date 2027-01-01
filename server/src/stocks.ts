import type { Codec, Json } from '../../src/net/codec';
import { mapNodes, type NodeRef } from '../../src/net/schema';
import type { ShipSlot } from '../../src/net/position';
import { STOCK_KINDS, type StockKind } from '../../src/items/items';

/** O estoque de um navio num nó só, para a API o mudar de uma vez. */
export interface Stocks {
  /** O que há de cada item. O que falta está cheio. */
  readonly fresh: Partial<Readonly<Record<StockKind, number>>>;
  /** As últimas compras entregues: o nó e a marca mudam juntos, e nenhuma se entrega duas vezes. */
  readonly orders: readonly string[];
}
/** Chave das marcas. O jogo escuta cada item, e não a baixa. */
const ORDERS = 'z';
const KEPT = 16;

const codec: Codec<Stocks> = {
  write: ({ fresh, orders }) => ({ ...fresh, ...(orders.length > 0 && { [ORDERS]: orders.slice(-KEPT) }) }),
  read: (raw) => {
    const { [ORDERS]: orders, ...items } = (raw ?? {}) as Record<string, Json>;
    const fresh = Object.entries(items);
    if (!fresh.every(([kind, count]) => (STOCK_KINDS as readonly string[]).includes(kind) && Number.isInteger(count))) return undefined;
    return { fresh: Object.fromEntries(fresh), orders: Object.values(orders ?? []) as string[] };
  },
};

export const stocksOf = (map: string, slot: ShipSlot): NodeRef<Stocks> => ({ path: `${mapNodes(map).root}/e/${slot}/s`, write: codec.write, read: (raw) => codec.read(raw) ?? null });
