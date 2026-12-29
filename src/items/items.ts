/** Itens que o jogador carrega e o estoque do navio. Lógica pura: sem Three.js, DOM nem hora. */

export const MEATS = ['pork', 'chicken', 'fish', 'snake'] as const;
export const AMMO = ['ball', 'bomb'] as const;
export type MeatKind = (typeof MEATS)[number];
export type AmmoKind = (typeof AMMO)[number];
export type ItemKind = MeatKind | AmmoKind;
export const ITEM_KINDS: readonly ItemKind[] = [...MEATS, ...AMMO];

export interface Meat {
  readonly kind: MeatKind;
  /** Segundos que já passou no forno. */
  readonly cooked: number;
}
export interface Ammo {
  readonly kind: AmmoKind;
  /** Quando o pavio da bomba foi aceso, ou `null`. */
  readonly litAt: number | null;
}
export type Item = Meat | Ammo;

/** O que há nos baús do navio. */
export interface Stock {
  /** Itens como saíram da carga: carne crua, balas e bombas apagadas. */
  readonly fresh: Readonly<Record<ItemKind, number>>;
  /** Carnes que já foram ao forno, cada uma com o seu ponto. */
  readonly cooked: readonly Meat[];
}

/** Quantidades de um navio com o estoque cheio: cada carne, balas e bombas. */
export interface StockConfig {
  readonly meat: number;
  readonly ball: number;
  readonly bomb: number;
}

export type ChestKind = 'food' | 'ammo';

export const isMeat = (item: Item): item is Meat => (MEATS as readonly string[]).includes(item.kind);
export const isLit = (item: Item): boolean => !isMeat(item) && item.litAt !== null;
export const chestOf = (item: Item): ChestKind => (isMeat(item) ? 'food' : 'ammo');

export function fullStock({ meat, ball, bomb }: StockConfig): Stock {
  return { fresh: { pork: meat, chicken: meat, fish: meat, snake: meat, ball, bomb }, cooked: [] };
}

export const freshItem = (kind: ItemKind): Item => ((MEATS as readonly string[]).includes(kind) ? { kind: kind as MeatKind, cooked: 0 } : { kind: kind as AmmoKind, litAt: null });

/** Tira um item novo; `null` se acabou. */
export function takeFresh(stock: Stock, kind: ItemKind): { stock: Stock; item: Item } | null {
  const left = stock.fresh[kind];
  if (left <= 0) return null;
  return { stock: { ...stock, fresh: { ...stock.fresh, [kind]: left - 1 } }, item: freshItem(kind) };
}

/** Tira a carne assada da posição `index`. */
export function takeCooked(stock: Stock, index: number): { stock: Stock; item: Meat } | null {
  const item = stock.cooked[index];
  if (!item) return null;
  return { stock: { ...stock, cooked: stock.cooked.filter((_, i) => i !== index) }, item };
}

/** Guarda um item. Bomba acesa não se guarda: devolve `null`. */
export function store(stock: Stock, item: Item): Stock | null {
  if (isLit(item)) return null;
  if (isMeat(item) && item.cooked > 0) return { ...stock, cooked: [...stock.cooked, item] };
  return { ...stock, fresh: { ...stock.fresh, [item.kind]: stock.fresh[item.kind] + 1 } };
}
