import type { StockKind } from '../items/items';
import type { ShipConfig } from '../ships/types';

/**
 * Tudo o que custa ou rende ouro, num lugar só: o jogo mostra e a API cobra e paga com estes números. Puro, sem nada
 * do mundo, para a API o carregar depressa.
 */

/** O que se leva à Feitoria, em ouro. O caixote de contrato vale o que o contrato diz. */
export const GOODS = {
  chestPlain: { name: 'Baú simples', gold: 300 },
  chestIron: { name: 'Baú de ferro', gold: 450 },
  chestCrown: { name: 'Baú de coroa', gold: 800 },
  crockery: { name: 'Louça', gold: 65 },
  cordage: { name: 'Corda', gold: 65 },
  spice: { name: 'Especiaria', gold: 65 },
  silver: { name: 'Prataria', gold: 130 },
  cloth: { name: 'Tecido fino', gold: 130 },
  reliquary: { name: 'Relicário', gold: 260 },
  instrument: { name: 'Instrumento náutico', gold: 260 },
} as const;
export type GoodsKind = keyof typeof GOODS;
export const isGoods = (kind: string): kind is GoodsKind => Object.hasOwn(GOODS, kind);

/** `Cargo.kind` do caixote de contrato. */
export const CONTRACT_CRATE = 'contract';
/** Caixotes por contrato, e quanto paga cada um: uma parte fixa e outra por quilômetro. */
export const CONTRACT_CRATES = 2;
/** A identidade do caixote `n` de um contrato, e o contrato de um caixote, ou `null` se o volume é outra coisa. */
export const crateId = (mission: string, n: number): string => `${mission}:${n}`;
export function crateFrom(id: string): { readonly mission: string; readonly n: number } | null {
  const [, mission, n] = /^([A-Za-z0-9]{12}):([1-9])$/.exec(id) ?? [];
  return mission ? { mission, n: Number(n) } : null;
}
const CRATE_BASE = 50;
const CRATE_PER_KM = 32;
/** Parte que se recebe fora do prazo, ou por um caixote de outra tripulação. */
export const LATE_SHARE = 0.6;

export const crateValue = (meters: number): number => Math.round(CRATE_BASE + (CRATE_PER_KM * meters) / 1000);

/** Chance de cada baú num mapa do tesouro. */
export const CHEST_ODDS = { chestPlain: 0.5, chestIron: 0.35, chestCrown: 0.15 } as const;
/** Chance de cada salvado, entre os que existem. */
export const SALVAGE_ODDS = [
  { share: 0.4, kinds: ['crockery', 'cordage', 'spice'] },
  { share: 0.4, kinds: ['silver', 'cloth'] },
  { share: 0.2, kinds: ['reliquary', 'instrument'] },
] as const satisfies readonly { share: number; kinds: readonly GoodsKind[] }[];

/** O Armazém, por unidade. */
export const SUPPLIES = {
  ball: { name: 'Bala', gold: 4 },
  bomb: { name: 'Bomba', gold: 20 },
  meat: { name: 'Carne crua', gold: 8 },
  plank: { name: 'Tábua', gold: 6 },
} as const;
export type Supply = keyof typeof SUPPLIES;
/** O que se paga por um item do estoque: toda espécie de carne custa o mesmo. */
export const supplyOf = (kind: StockKind): Supply => (kind === 'ball' || kind === 'bomb' || kind === 'plank' ? kind : 'meat');

/** O estoque guardado passa do básico até este múltiplo dele. */
export const STOCK_LIMIT = 2;

/** O Ateliê: cada categoria, quantas opções e o preço de uma. */
export const LOOKS = {
  flag: { name: 'Cor da bandeira', options: 8, gold: 400 },
  trim: { name: 'Friso', options: 6, gold: 800 },
  outfit: { name: 'Roupa', options: 6, gold: 1000 },
  sails: { name: 'Cor das velas', options: 8, gold: 1200 },
  hull: { name: 'Pintura do costado', options: 8, gold: 1500 },
  emblem: { name: 'Emblema na vela', options: 8, gold: 2500 },
  set: { name: 'Conjunto de um mar', options: 4, gold: 6000 },
} as const;
export type Look = keyof typeof LOOKS;

/** Identidade de uma aparência comprada: `hull.3`. A opção 0 é a de cada navio, de graça. */
export type LookId = `${Look}.${number}`;

export function lookOf(id: string): { readonly look: Look; readonly option: number; readonly gold: number } | null {
  const [, look, digits] = /^([a-z]+)\.([1-9]\d?)$/.exec(id) ?? [];
  if (!look || !Object.hasOwn(LOOKS, look)) return null;
  const { options, gold } = LOOKS[look as Look];
  const option = Number(digits);
  return option <= options ? { look: look as Look, option, gold } : null;
}

/** A partir daqui, a compra pede um segundo toque. */
export const CONFIRM_FROM = 1000;
/** O mais que uma conta ganha vendendo. */
export const SALE_LIMITS = { hour: 4000, day: 15000 } as const;

/** Unidades do estoque básico de um navio. */
export type Basics = Readonly<Record<Supply, number>>;

/** O que custa levar o estoque do básico ao limite. */
export const fillCost = (basics: Basics): number => (Object.keys(SUPPLIES) as Supply[]).reduce((sum, item) => sum + SUPPLIES[item].gold * basics[item] * (STOCK_LIMIT - 1), 0);

/** O básico, conforme o que há nos baús: a carne conta por espécie. */
export const basicsOf = ({ stores: { ball, bomb, plank, meat } }: Pick<ShipConfig, 'stores'>, species: number): Basics => ({ ball, bomb, plank, meat: meat * species });
