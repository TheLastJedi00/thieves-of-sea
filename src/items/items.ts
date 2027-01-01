/** Itens que o jogador carrega e o estoque do navio. Lógica pura: sem Three.js, DOM nem hora. */

export const MEATS = ['pork', 'chicken', 'fish', 'snake'] as const;
export const AMMO = ['ball', 'bomb'] as const;
export type MeatKind = (typeof MEATS)[number];
export type AmmoKind = (typeof AMMO)[number];
/** O que conserta o navio: só um item por vez, como os outros. */
export type ToolKind = 'plank' | 'bucket';
/** O que serve para achar um tesouro. Sem balcão nem conta: a pá volta ao suporte, e o mapa é da tripulação. */
export const DIG_KINDS = ['shovel', 'map'] as const;
export type DigKind = (typeof DIG_KINDS)[number];
/** O que se usa no navio, desenhado desde o começo do jogo. */
export type ShipItemKind = MeatKind | AmmoKind | ToolKind;
export type ItemKind = ShipItemKind | DigKind;
export const ITEM_KINDS: readonly ShipItemKind[] = [...MEATS, ...AMMO, 'plank', 'bucket'];
/** O que o navio guarda e conta. O balde não: os dos ganchos são os do navio menos os que estão nas mãos. */
export const STOCK_KINDS = [...MEATS, ...AMMO, 'plank'] as const;
export type StockKind = (typeof STOCK_KINDS)[number];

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
export interface Plank {
  readonly kind: 'plank';
}
export interface Bucket {
  readonly kind: 'bucket';
  /** Água que leva, de 0 (vazio) a 1. */
  readonly water: number;
}
export interface DigTool {
  readonly kind: DigKind;
}
export type Item = Meat | Ammo | Plank | Bucket | DigTool;

/** O que há nos baús do navio. */
export interface Stock {
  /** Itens como saíram da carga: carne crua, balas, bombas apagadas e tábuas. */
  readonly fresh: Readonly<Record<StockKind, number>>;
  /** Carnes que já foram ao forno, cada uma com o seu ponto. */
  readonly cooked: readonly Meat[];
}

/** Quantidades de um navio com o estoque cheio: cada carne, balas, bombas e tábuas. */
export interface StockConfig {
  readonly meat: number;
  readonly ball: number;
  readonly bomb: number;
  readonly plank: number;
}

export type ChestKind = 'food' | 'ammo';

export const isMeat = (item: Item): item is Meat => (MEATS as readonly string[]).includes(item.kind);
export const isAmmo = (item: Item): item is Ammo => (AMMO as readonly string[]).includes(item.kind);
export const isDigTool = (item: Item): item is DigTool => (DIG_KINDS as readonly string[]).includes(item.kind);
export const isLit = (item: Item): boolean => isAmmo(item) && item.litAt !== null;
/** O baú do item. Tábua, balde, pá e mapa não vão a nenhum. */
export const chestOf = (item: Item): ChestKind | null => (isMeat(item) ? 'food' : isAmmo(item) ? 'ammo' : null);

export function fullStock({ meat, ball, bomb, plank }: StockConfig): Stock {
  return { fresh: { pork: meat, chicken: meat, fish: meat, snake: meat, ball, bomb, plank }, cooked: [] };
}

export function freshItem(kind: ItemKind): Item {
  if (kind === 'plank' || kind === 'shovel' || kind === 'map') return { kind };
  if (kind === 'bucket') return { kind, water: 0 };
  return kind === 'ball' || kind === 'bomb' ? { kind, litAt: null } : { kind, cooked: 0 };
}

/** Tira um item novo; `null` se acabou. */
export function takeFresh(stock: Stock, kind: StockKind): { stock: Stock; item: Item } | null {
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

/** Guarda um item. Bomba acesa, balde, pá e mapa não se guardam aqui: devolve `null`. */
export function store(stock: Stock, item: Item): Stock | null {
  if (isLit(item) || item.kind === 'bucket' || isDigTool(item)) return null;
  if (isMeat(item) && item.cooked > 0) return { ...stock, cooked: [...stock.cooked, item] };
  return { ...stock, fresh: { ...stock.fresh, [item.kind]: stock.fresh[item.kind] + 1 } };
}
