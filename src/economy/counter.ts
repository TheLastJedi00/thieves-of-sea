import { OUTFITS, outfitName } from '../crew/outfits';
import { ITEM_NAMES } from '../items/crew';
import { STOCK_KINDS, type Stock, type StockConfig, type StockKind, fullStock } from '../items/items';
import type { WalletReply } from '../net/api';
import type { ActiveContract, ActiveTreasure } from '../net/schema';
import { EMBLEMS, lookName, SETS, SWATCHES } from '../ships/livery-looks';
import type { ShipConfig } from '../ships/types';
import { HARBORS } from '../world/harbors';
import { contractAt, cratePay, offersAt } from './contracts';
import { LIVERY_PARTS, lookFor, PLAIN, readLivery, wear, writeLivery, type Livery, type LiveryPart } from './livery';
import { CONFIRM_FROM, CONTRACT_CRATES, crateFrom, GOODS, isGoods, LOOKS, SUPPLIES, supplyOf, type Look, type LookId, STOCK_LIMIT } from './prices';

/** O que cada balcão oferece, linha por linha, como o painel mostra. Puro: quem pede à API é outro. */

/** O que a linha escolhida pede. */
export type Deal =
  | { readonly kind: 'accept'; readonly to: string }
  | { readonly kind: 'map' }
  | { readonly kind: 'abandon'; readonly mission: string; /** É o mapa do tesouro. */ readonly map?: true }
  | { readonly kind: 'supply'; readonly item: StockKind; readonly count: number }
  | { readonly kind: 'look'; readonly buy: LookId | null; readonly wear: { readonly livery?: string; readonly outfit?: number } };

export interface Row {
  readonly id: string;
  readonly name: string;
  readonly detail?: string;
  /** Preço ou estado, em texto. */
  readonly status: string;
  /** Amostra da cor. */
  readonly color?: string;
  /** O que o botão faz, ou `null` se agora não dá. */
  readonly deal: Deal | null;
  readonly action: string;
  /** Pede um segundo toque. */
  readonly confirm?: string;
  /** O navio com esta linha vestida, para provar. */
  readonly trying?: string;
}
export interface Tab {
  readonly id: string;
  readonly name: string;
  readonly rows: readonly Row[];
  /** No lugar do aviso do balcão. */
  readonly note?: string;
}
export interface Counter {
  readonly tabs: readonly Tab[];
  readonly note: string | null;
}

export const goldText = (gold: number): string => `${gold.toLocaleString('pt-BR')} de ouro`;
export const harborName = (id: string): string => HARBORS.find((harbor) => harbor.id === id)?.name ?? id;
const distance = (meters: number): string => `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
const LOADING = 'Abrindo a sua carteira…';
export const SOLO_NOTE = 'O ouro só corre no jogo em rede.';

/** Quanto falta para `dueAt`, em minutos e segundos. */
export function timeLeft(dueAt: number, t: number): string {
  const left = Math.max(Math.ceil(dueAt - t), 0);
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

/** A entrega em curso, numa linha. */
export function contractLine({ to, dueAt, crates }: ActiveContract, t: number): string {
  const left = crates.length === 1 ? '1 caixote' : `${crates.length} caixotes`;
  return `${harborName(to)} · ${left} · ${t <= dueAt ? timeLeft(dueAt, t) : 'atrasado, paga 60%'}`;
}

/** O mapa do tesouro: o da tripulação, para devolver, ou um novo. */
const treasureRow = (treasure: ActiveTreasure | null): Row =>
  treasure
    ? { id: treasure.id, name: GOODS[treasure.chest].name, detail: 'O mapa está no suporte das pás', status: goldText(GOODS[treasure.chest].gold), deal: { kind: 'abandon', mission: treasure.id, map: true }, action: 'Desistir', confirm: 'Desistir mesmo: o baú fica na terra' }
    : { id: 'map', name: 'Mapa do tesouro', detail: 'Um baú enterrado numa ilha por perto', status: 'De graça', deal: { kind: 'map' }, action: 'Pegar o mapa' };

/** O balcão da Feitoria: três contratos, ou o que já se aceitou, e o mapa do tesouro. */
export function buyerCounter(post: string, contract: ActiveContract | null, ship: Pick<ShipConfig, 'motion' | 'masts'>, t: number, treasure: ActiveTreasure | null = null): Counter {
  const rows: Row[] = contract
    ? [{
        id: contract.id, name: `Entrega em ${harborName(contract.to)}`, detail: contractLine(contract, t), status: `${contract.value} por caixote`,
        deal: { kind: 'abandon', mission: contract.id }, action: 'Desistir', confirm: 'Desistir mesmo: os caixotes perdem o valor',
      }]
    : offersAt(post, t).map(({ to, meters, value }) => {
        const { dueAt } = contractAt(post, to, ship, t)!;
        return { id: to, name: `Levar a ${harborName(to)}`, detail: `${distance(meters)} · ${CONTRACT_CRATES} caixotes · ${Math.floor((dueAt - t) / 60)} min`, status: goldText(CONTRACT_CRATES * value), deal: { kind: 'accept', to }, action: 'Aceitar' };
      });
  return { tabs: [{ id: 'contracts', name: 'Entregas', rows }, { id: 'treasure', name: 'Mapa do tesouro', rows: [treasureRow(treasure)], note: 'Um mapa por vez. Cave com a pá e traga o baú: todos a bordo recebem o valor cheio.' }], note: contract ? 'Uma entrega por vez. Fora do prazo, paga 60%.' : 'Os caixotes esperam no cais. Cada um a bordo recebe o valor cheio.' };
}

/** Quantas unidades vão numa compra. */
const LOTS = { ball: 4, bomb: 1, meat: 2, plank: 2 } as const;

/** O Armazém. Sozinho (`wallet: 'free'`), dá de graça o que falta para o básico. */
export function grocerCounter(stock: Stock, stores: StockConfig, wallet: WalletReply | null | 'free'): Counter {
  const basics = fullStock(stores).fresh;
  const free = wallet === 'free';
  const rows = STOCK_KINDS.map((item): Row => {
    const [have, basic] = [stock.fresh[item], basics[item]];
    const most = basic * (free ? 1 : STOCK_LIMIT);
    const supply = supplyOf(item);
    const price = SUPPLIES[supply].gold;
    const room = Math.max(most - have, 0);
    const gold = free || !wallet ? Infinity : wallet.gold;
    const count = free ? room : Math.min(LOTS[supply], room, Math.max(Math.floor(gold / price), 1));
    const line = { id: item, name: ITEM_NAMES[item], detail: `${have} a bordo, cabem ${most}`, action: free ? 'Pegar' : `Comprar ${count}` };
    if (room === 0) return { ...line, status: 'Cheio', deal: null, action: 'Cheio' };
    if (!wallet) return { ...line, status: `${price} cada`, deal: null };
    if (free) return { ...line, status: `${room} de graça`, deal: { kind: 'supply', item, count } };
    if (gold < price) return { ...line, status: `Faltam ${price - gold}`, deal: null };
    return { ...line, status: count === 1 ? `${price} de ouro` : `${count} por ${count * price}`, deal: { kind: 'supply', item, count } };
  });
  return { tabs: [{ id: 'supplies', name: 'Suprimentos', rows }], note: free ? SOLO_NOTE : wallet ? 'O que passa do básico se perde se o navio afundar.' : LOADING };
}

const LOOK_TABS: readonly Look[] = ['flag', 'trim', 'outfit', 'sails', 'hull', 'emblem', 'set'];
const TAB_NAMES: Readonly<Record<Look, string>> = { flag: 'Bandeira', trim: 'Friso', outfit: 'Roupa', sails: 'Velas', hull: 'Costado', emblem: 'Emblema', set: 'Conjuntos' };

function colorOf(look: Look, option: number): string | undefined {
  if (option === 0) return undefined;
  if (look === 'outfit') return OUTFITS[option - 1].sleeves ?? OUTFITS[option - 1].trousers;
  return look === 'set' ? SETS[option - 1].hull : (look === 'emblem' ? EMBLEMS : SWATCHES[look])[option - 1].color;
}

const same = (a: Livery, b: Livery, parts: readonly LiveryPart[]): boolean => parts.every((part) => a[part] === b[part]);

/** O Ateliê. `shown`: o que o navio veste agora, que pode ser de um colega. */
export function dyerCounter(wallet: WalletReply | null, shown: string | null): Counter {
  const mine = readLivery(wallet?.livery) ?? PLAIN;
  const now = readLivery(shown) ?? PLAIN;
  const owned = new Set<string>(wallet?.owned);
  const tabs = LOOK_TABS.map((look): Tab => {
    const { options, gold } = LOOKS[look];
    // Quem tem um conjunto pode usar só uma parte dele.
    const extra = look === 'set' || look === 'outfit' ? [] : Array.from({ length: LOOKS.set.options }, (_, i) => options + 1 + i).filter((i) => owned.has(lookFor(look, i)!));
    const rows = [...Array.from({ length: options + 1 }, (_, i) => i), ...extra].map((option): Row => {
      const id = look === 'set' ? (option ? (`set.${option}` as LookId) : null) : lookFor(look, option);
      const livery = look === 'outfit' ? null : wear(mine, look, option);
      const worn = look === 'outfit' ? (wallet?.outfit ?? 0) === option : same(now, livery!, look === 'set' ? LIVERY_PARTS : [look]);
      const has = id === null || owned.has(id);
      const line = {
        id: `${look}.${option}`, name: look === 'outfit' ? outfitName(option) : look === 'set' && option === 0 ? 'As cores de graça' : lookName(look, option),
        color: colorOf(look, option), ...(livery && { trying: writeLivery(livery) }),
      };
      const put = { kind: 'look' as const, wear: livery ? { livery: writeLivery(livery) } : { outfit: option } };
      if (!wallet) return { ...line, status: has ? 'De graça' : goldText(gold), deal: null, action: 'Aplicar' };
      if (worn && has) return { ...line, status: 'Em uso', deal: null, action: 'Em uso' };
      if (has) return { ...line, status: id === null ? 'De graça' : 'Seu', deal: { ...put, buy: null }, action: 'Aplicar' };
      if (wallet.gold < gold) return { ...line, status: `Faltam ${(gold - wallet.gold).toLocaleString('pt-BR')}`, deal: null, action: goldText(gold) };
      return { ...line, status: goldText(gold), deal: { ...put, buy: id }, action: `Comprar por ${gold.toLocaleString('pt-BR')}`, ...(gold >= CONFIRM_FROM && { confirm: `Confirmar: ${goldText(gold)}` }) };
    });
    return { id: look, name: TAB_NAMES[look], rows };
  });
  return { tabs, note: wallet ? 'O que se compra é seu para sempre, nos três navios.' : LOADING };
}

/** O que se diz de um volume levado à Feitoria de `post`. `sells` é falso só quando já se sabe que ela não o compra. */
export function saleOffer({ id, kind }: { readonly id: string; readonly kind: string }, post: string, contract: ActiveContract | null, t: number): { readonly name: string; readonly value: string | null; readonly sells: boolean } {
  if (isGoods(kind)) return { name: GOODS[kind].name, value: goldText(GOODS[kind].gold), sells: true };
  const crate = crateFrom(id);
  if (!crate) return { name: 'Caixote', value: 'aqui não vale nada', sells: false };
  if (crate.mission !== contract?.id) return { name: 'Caixote alheio', value: null, sells: true };
  const pay = cratePay(contract, { own: true, post, t });
  return pay === null ? { name: 'Caixote', value: `vale em ${harborName(contract.to)}`, sells: false } : { name: 'Caixote', value: goldText(pay), sells: true };
}

