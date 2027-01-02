import { donenessOf } from './galley';
import { ARM_KINDS, freshItem, isAmmo, isMeat, MEATS, type Item, type ItemKind } from './items';

/**
 * A barra de cada um, puro: nove casas, com a mão vazia na primeira, os itens iniciais nas seguintes e as livres no fim.
 * Nada dela vai à rede, a não ser o item na mão. Bala e bomba ocupam as duas mãos e nunca entram nela.
 */

export const SLOTS = 9;
/** O que todos têm sempre, a partir da segunda casa. */
export const KIT = [...ARM_KINDS, 'shovel', 'bucket'] as const;
/** A primeira casa livre. */
export const FIRST_FREE = 1 + KIT.length;
/** Segundos da troca de casa: até lá, nada se usa. */
export const SWITCH_TIME = 0.25;
/** Quantos itens iguais cabem numa casa. */
export const PILE = 5;
export const pileOf = (kind: ItemKind): number => (kind === 'plank' || (MEATS as readonly ItemKind[]).includes(kind) ? PILE : 1);

/** O que há numa casa. O último é o que se usa. */
export type Pile = readonly Item[];
export interface Bag {
  readonly piles: readonly Pile[];
  /** A casa escolhida, e desde quando. */
  readonly at: number;
  readonly since: number;
}
/** As mãos: a barra e o que se segura agora, que é o da casa escolhida ou algo que pede as duas mãos. */
export interface Hold {
  readonly item: Item | null;
  readonly bag: Bag;
}

const EMPTY: Pile = [];
export const EMPTY_BAG: Bag = { piles: Array.from({ length: SLOTS }, () => EMPTY), at: 0, since: -SWITCH_TIME };
export const KIT_BAG: Bag = { ...EMPTY_BAG, piles: EMPTY_BAG.piles.map((pile, i) => (i > 0 && i < FIRST_FREE ? [freshItem(KIT[i - 1])] : pile)) };

/** Se a troca de casa já acabou. */
export const isReady = ({ since }: Bag, t: number): boolean => t >= since + SWITCH_TIME - 1e-6;
export const isKit = ({ kind }: Item): boolean => (KIT as readonly ItemKind[]).includes(kind);
/** O que pede as duas mãos: trava a barra, e não entra nela. */
export const isHeavy = (item: Item | null): boolean => item !== null && isAmmo(item);
/** O que se larga, se arremessa e se perde. */
export const isLoose = (item: Item): boolean => !isKit(item) && item.kind !== 'map';

const stacks = (a: Item, b: Item): boolean => a.kind === b.kind && (a.kind === 'plank' || (isMeat(a) && isMeat(b) && donenessOf(a) === donenessOf(b)));
const top = ({ piles, at }: Bag): Item | null => piles[at].at(-1) ?? null;
const withPile = (bag: Bag, at: number, pile: Pile): Bag => ({ ...bag, piles: bag.piles.map((old, i) => (i === at ? pile : old)) });

/** Escolhe uma casa. Com as duas mãos ocupadas, nada muda. */
export function choose<H extends Hold>(hold: H, at: number, t: number): H {
  if (isHeavy(hold.item) || at === hold.bag.at || !hold.bag.piles[at]) return hold;
  const bag = { ...hold.bag, at, since: t };
  return { ...hold, bag, item: top(bag) };
}

/** A casa `steps` adiante, dando a volta. */
export const stepped = ({ at }: Bag, steps: number): number => (((at + steps) % SLOTS) + SLOTS) % SLOTS;

/** Quantos dos itens iguais na mão se vão juntos ao navio, com ela. */
export const pileInHand = ({ item, bag }: Hold): Pile => (item === null ? EMPTY : top(bag) === item ? bag.piles[bag.at] : [item]);

/** Gasta o item da mão, ou `count` da pilha dele. Depois do que ocupa as duas mãos, volta o da casa escolhida. */
export function spend<H extends Hold>(hold: H, count = 1): H {
  const { item, bag } = hold;
  if (!item) return hold;
  const rest = top(bag) === item ? withPile(bag, bag.at, bag.piles[bag.at].slice(0, -count)) : bag;
  return { ...hold, bag: rest, item: top(rest) };
}

/** Troca o item da mão pelo que ele virou: o balde que se enche. */
export const swap = <H extends Hold>(hold: H, item: Item): H => ({ ...hold, item, bag: top(hold.bag) === hold.item ? withPile(hold.bag, hold.bag.at, [...hold.bag.piles[hold.bag.at].slice(0, -1), item]) : hold.bag });

/** As casas em que `item` cabe, a da pilha igual antes das livres, e quantos dele cada uma ainda leva. */
const places = ({ piles }: Bag, item: Item): { readonly at: number; readonly room: number }[] => {
  const free = piles.map((pile, at) => ({ pile, at })).slice(FIRST_FREE);
  const most = pileOf(item.kind);
  return [...free.filter(({ pile }) => pile.length > 0 && pile.length < most && stacks(pile[0], item)), ...free.filter(({ pile }) => pile.length === 0)].map(({ pile, at }) => ({ at, room: most - pile.length }));
};

/** Quantos de `item` cabem na primeira casa dele. Zero: não há espaço. */
export const roomFor = ({ item: held, bag }: Hold, item: Item): number => (isHeavy(held) ? 0 : isHeavy(item) ? 1 : isKit(item) ? 0 : (places(bag, item)[0]?.room ?? 0));

/** Recebe itens iguais, e passa a segurá-los. `left`: os que não couberam. */
export function stow<H extends Hold>(hold: H, items: Pile, t: number): { readonly hold: H; readonly left: Pile } {
  const [item] = items;
  if (!item) return { hold, left: EMPTY };
  if (isHeavy(item)) return isHeavy(hold.item) ? { hold, left: items } : { hold: { ...hold, item }, left: items.slice(1) };
  let [{ bag }, left] = [hold, items];
  for (const { at, room } of places(bag, item)) {
    if (left.length === 0) break;
    bag = { ...withPile(bag, at, [...bag.piles[at], ...left.slice(0, room)]), ...(left === items && { at, since: bag.at === at ? bag.since : t }) };
    left = left.slice(room);
  }
  return { hold: { ...hold, bag, item: isHeavy(hold.item) ? hold.item : top(bag) }, left };
}

/** Se há um item deste tipo na barra ou na mão. */
export const carries = ({ item, bag }: Hold, kind: ItemKind): boolean => item?.kind === kind || bag.piles.some((pile) => pile.some((it) => it.kind === kind));

/** Tira da barra, onde quer que estejam, os itens de um tipo. */
export function without<H extends Hold>(hold: H, kind: ItemKind): H {
  if (!hold.bag.piles.some((pile) => pile.some((item) => item.kind === kind))) return hold.item?.kind === kind ? { ...hold, item: null } : hold;
  const bag = { ...hold.bag, piles: hold.bag.piles.map((pile) => (pile.some((item) => item.kind === kind) ? EMPTY : pile)) };
  return { ...hold, bag, item: isHeavy(hold.item) ? hold.item : top(bag) };
}
