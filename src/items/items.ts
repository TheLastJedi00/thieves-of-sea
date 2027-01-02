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
/** As armas de cada um. Ficam sempre com ele: nenhum navio as guarda. */
export const ARM_KINDS = ['sword', 'revolver', 'rifle'] as const;
export type ArmKind = (typeof ARM_KINDS)[number];
/** O que se usa no navio, desenhado desde o começo do jogo. */
export type ShipItemKind = MeatKind | AmmoKind | ToolKind;
export type ItemKind = ShipItemKind | DigKind | ArmKind;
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
export interface Arm {
  readonly kind: ArmKind;
}
export type Item = Meat | Ammo | Plank | Bucket | DigTool | Arm;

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
export const isArm = (item: Item): item is Arm => (ARM_KINDS as readonly string[]).includes(item.kind);
export const isLit = (item: Item): boolean => isAmmo(item) && item.litAt !== null;
/** O baú do item. Tábua, balde, pá e mapa não vão a nenhum. */
export const chestOf = (item: Item): ChestKind | null => (isMeat(item) ? 'food' : isAmmo(item) ? 'ammo' : null);

export function fullStock({ meat, ball, bomb, plank }: StockConfig): Stock {
  return { fresh: { pork: meat, chicken: meat, fish: meat, snake: meat, ball, bomb, plank }, cooked: [] };
}

export function freshItem(kind: ItemKind): Item {
  switch (kind) {
    case 'ball':
    case 'bomb':
      return { kind, litAt: null };
    case 'bucket':
      return { kind, water: 0 };
    case 'pork':
    case 'chicken':
    case 'fish':
    case 'snake':
      return { kind, cooked: 0 };
    default:
      return { kind };
  }
}

/** Tira até `most` itens novos; `null` se acabaram. */
export function takeFresh(stock: Stock, kind: StockKind, most = 1): { stock: Stock; item: Item; count: number } | null {
  const left = stock.fresh[kind];
  if (left <= 0) return null;
  const count = Math.min(most, left);
  return { stock: { ...stock, fresh: { ...stock.fresh, [kind]: left - count } }, item: freshItem(kind), count };
}

/** Tira a carne assada da posição `index`. */
export function takeCooked(stock: Stock, index: number): { stock: Stock; item: Meat } | null {
  const item = stock.cooked[index];
  if (!item) return null;
  return { stock: { ...stock, cooked: stock.cooked.filter((_, i) => i !== index) }, item };
}

/** Se o navio guarda o item. Bomba acesa e o que é de cada um, não. */
export const isStorable = (item: Item): item is Meat | Ammo | Plank => !isLit(item) && (isMeat(item) || isAmmo(item) || item.kind === 'plank');

/** Guarda um item, ou devolve `null`. */
export function store(stock: Stock, item: Item): Stock | null {
  if (!isStorable(item)) return null;
  if (isMeat(item) && item.cooked > 0) return { ...stock, cooked: [...stock.cooked, item] };
  return { ...stock, fresh: { ...stock.fresh, [item.kind]: stock.fresh[item.kind] + 1 } };
}
