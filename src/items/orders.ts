import { lightFuse, load } from '../combat/cannon';
import { cook, takeOut } from './galley';
import { isAmmo, isMeat, store, takeCooked, takeFresh, type ChestKind, type Item, type Stock, type StockKind } from './items';
import type { Gear, Grip } from './crew';
import { stow, type Pile } from './inventory';

/** O que as mãos pedem aos baús, ao fogão, aos canhões e às luminárias do navio: só isto muda o que é de todos. */
export type GearOrder =
  /** `count`: até quantos, um se não se diz. */
  | { readonly kind: 'take'; readonly item: StockKind; readonly count?: number }
  | { readonly kind: 'takeCooked'; readonly index: number }
  /** `rest`: o resto da pilha, que vai junto: ou cabe tudo, ou nada. */
  | { readonly kind: 'store'; readonly item: Item; readonly rest?: readonly Item[]; readonly chest: ChestKind | 'planks' }
  | { readonly kind: 'cook'; readonly item: Item }
  | { readonly kind: 'takeRoast' }
  | { readonly kind: 'load'; readonly gun: number; readonly item: Item }
  | { readonly kind: 'light'; readonly gun: number }
  | { readonly kind: 'lamp'; readonly lamp: number };

/**
 * O que veio para a mão, ou por que não deu. `gone`: outro pegou antes; `busy`: o destino foi ocupado; `lost`: a rede
 * caiu no meio. Em `busy`, o item volta à mão; em `lost`, ele se perde, e nunca se duplica.
 */
export type GearReply = { readonly done: true; readonly item: Item | null; /** Quantos vieram, um se não se diz. */ readonly count?: number } | { readonly done: false; readonly reason: 'gone' | 'busy' | 'lost' };

/** Por que um pedido que chegou não deu: o que se pega acabou, ou o destino está ocupado. */
export const refusal = ({ kind }: GearOrder): 'gone' | 'busy' => (kind === 'take' || kind === 'takeCooked' || kind === 'takeRoast' ? 'gone' : 'busy');

/** Se o pedido mexe com o item da mão: só um destes por vez. */
export const usesHand = ({ kind }: GearOrder): boolean => kind !== 'light' && kind !== 'lamp';

/** Cumpre um pedido num navio que só este cliente muda. As luminárias são dos controles. */
export function fulfil(gear: Gear, order: Exclude<GearOrder, { kind: 'lamp' }>, t: number): { readonly gear: Gear; readonly item: Item | null; readonly count?: number } | null {
  switch (order.kind) {
    case 'take':
    case 'takeCooked': {
      const taken = order.kind === 'take' ? takeFresh(gear.stock, order.item, order.count) : { count: 1, ...takeCooked(gear.stock, order.index) };
      return taken?.stock ? { gear: { ...gear, stock: taken.stock }, item: taken.item!, count: taken.count } : null;
    }
    case 'store': {
      const stock = [order.item, ...(order.rest ?? [])].reduce<Stock | null>((stock, item) => stock && store(stock, item), gear.stock);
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

/** A mão depois da resposta: o que se pegou chega a ela, e o que não coube no destino volta. `left`: o que já não cabe na barra. */
export function receive(grip: Grip, order: GearOrder, reply: GearReply, t: number): { readonly grip: Grip; readonly left: Pile } {
  const back = (items: Pile) => {
    const { hold, left } = stow(grip, items, t);
    return { grip: hold, left };
  };
  if (reply.done) return back(reply.item ? Array.from({ length: reply.count ?? 1 }, () => reply.item!) : []);
  return back(reply.reason === 'busy' && 'item' in order && typeof order.item === 'object' ? [...(order.kind === 'store' ? (order.rest ?? []) : []), order.item] : []);
}
