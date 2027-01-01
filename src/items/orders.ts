import { lightFuse, load } from '../combat/cannon';
import { cook, takeOut } from './galley';
import { isAmmo, isMeat, store, takeCooked, takeFresh, type ChestKind, type Item, type StockKind } from './items';
import type { Gear, Grip } from './crew';

/** O que as mãos pedem aos baús, ao fogão, aos canhões e às luminárias do navio: só isto muda o que é de todos. */
export type GearOrder =
  | { readonly kind: 'take'; readonly item: StockKind }
  | { readonly kind: 'takeCooked'; readonly index: number }
  | { readonly kind: 'store'; readonly item: Item; readonly chest: ChestKind | 'planks' }
  | { readonly kind: 'cook'; readonly item: Item }
  | { readonly kind: 'takeRoast' }
  | { readonly kind: 'load'; readonly gun: number; readonly item: Item }
  | { readonly kind: 'light'; readonly gun: number }
  | { readonly kind: 'lamp'; readonly lamp: number };

/**
 * O que veio para a mão, ou por que não deu. `gone`: outro pegou antes; `busy`: o destino foi ocupado; `lost`: a rede
 * caiu no meio. Em `busy`, o item volta à mão; em `lost`, ele se perde, e nunca se duplica.
 */
export type GearReply = { readonly done: true; readonly item: Item | null } | { readonly done: false; readonly reason: 'gone' | 'busy' | 'lost' };

/** Por que um pedido que chegou não deu: o que se pega acabou, ou o destino está ocupado. */
export const refusal = ({ kind }: GearOrder): 'gone' | 'busy' => (kind === 'take' || kind === 'takeCooked' || kind === 'takeRoast' ? 'gone' : 'busy');

/** Se o pedido mexe com o item da mão: só um destes por vez. */
export const usesHand = ({ kind }: GearOrder): boolean => kind !== 'light' && kind !== 'lamp';

/** Cumpre um pedido num navio que só este cliente muda. As luminárias são dos controles. */
export function fulfil(gear: Gear, order: Exclude<GearOrder, { kind: 'lamp' }>, t: number): { readonly gear: Gear; readonly item: Item | null } | null {
  switch (order.kind) {
    case 'take':
    case 'takeCooked': {
      const taken = order.kind === 'take' ? takeFresh(gear.stock, order.item) : takeCooked(gear.stock, order.index);
      return taken && { gear: { ...gear, stock: taken.stock }, item: taken.item };
    }
    case 'store': {
      const stock = store(gear.stock, order.item);
      return stock && { gear: { ...gear, stock }, item: null };
    }
    case 'cook': {
      const stove = isMeat(order.item) ? cook(gear.stove, order.item, t) : null;
      return stove && { gear: { ...gear, stove }, item: null };
    }
    case 'takeRoast': {
      const out = takeOut(gear.stove, t);
      return out && { gear: { ...gear, stove: out.stove }, item: out.meat };
    }
    case 'load':
    case 'light': {
      const { gun } = order;
      const cannon = order.kind === 'light' ? lightFuse(gear.cannons[gun], t) : isAmmo(order.item) ? load(gear.cannons[gun], order.item, t) : null;
      return cannon && { gear: { ...gear, cannons: gear.cannons.map((it, i) => (i === gun ? cannon : it)) }, item: null };
    }
  }
}

/** A mão depois da resposta: o que se pegou chega a ela, e o que não coube no destino volta. */
export function receive(grip: Grip, order: GearOrder, reply: GearReply): Grip {
  if (reply.done) return reply.item ? { ...grip, item: reply.item } : grip;
  return reply.reason === 'busy' && 'item' in order && typeof order.item === 'object' ? { ...grip, item: order.item } : grip;
}
