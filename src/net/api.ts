import type { ShipSlot } from './position';
import type { LookId } from '../economy/prices';
import type { StockKind } from '../items/items';
import type { ActiveContract, ActiveTreasure, ShipId } from './schema';

/** O que o jogo e a API dizem um ao outro. Só tipos: quem chama e quem responde importam daqui. */

/** Versão do esquema que o jogo aberto entende, em todo pedido de tripulação. */
export const VERSION_HEADER = 'x-game-version';

export type ApiErrorCode =
  /** Falta a conta, ou o token venceu. */
  | 'signed-out'
  /** O pedido não tem o formato previsto. */
  | 'invalid'
  | 'not-found'
  /** Pedidos ou códigos errados demais: `retryAfter` diz quanto esperar. */
  | 'too-many'
  /** Ainda não há apelido, ou ele não serve. */
  | 'no-nickname' | 'bad-nickname'
  | 'wrong-code' | 'crew-full' | 'not-captain' | 'already-sailing' | 'ship-too-small'
  /** O jogo aberto é de outra versão: recarregar. */
  | 'outdated'
  /** Lotado agora. */
  | 'sea-full'
  /** A cota do mês acabou. */
  | 'sea-closed'
  /** Falha passageira: tentar de novo. */
  | 'busy'
  /** A escolha entre os dois progressos já foi outra. */
  | 'conflict'
  /** Falta ouro. */
  | 'no-gold'
  /** Quem pede não está num navio deste mapa, ou está longe da loja. */
  | 'not-aboard' | 'too-far'
  /** A Feitoria já não oferece este contrato, ou a tripulação já tem um. */
  | 'offer-gone' | 'mission-active'
  /** O objeto não está nas mãos de quem pede, já foi vendido, ou não vale nada nesta Feitoria. */
  | 'not-holding' | 'sold' | 'worthless'
  /** Ninguém a bordo estava na tripulação quando ele foi recolhido. */
  | 'no-share'
  /** Não houve tempo de chegar até aqui, ou a conta já ganhou o máximo: `retryAfter` diz quanto falta. */
  | 'too-soon' | 'sale-limit'
  /** O navio está longe do posto, ou o item já chegou ao dobro do básico. */
  | 'ship-far' | 'stock-full'
  /** A aparência já é da conta, ou ainda não é. */
  | 'owned' | 'not-owned'
  | 'internal';

export interface ApiError {
  readonly error: {
    readonly code: ApiErrorCode;
    /** Para mostrar a quem joga. */
    readonly message: string;
    /** Segundos até valer a pena tentar de novo. */
    readonly retryAfter?: number;
  };
}

export interface HealthReply {
  /** `busy`: não se criam tripulações. `full`: só volta quem já tem lugar. `closed`: a cota do mês acabou. */
  readonly sea: 'open' | 'busy' | 'full' | 'closed';
  readonly version: number;
}

/** A carteira de uma conta, como ela ficou. */
export interface WalletReply {
  readonly gold: number;
  /** As aparências compradas. */
  readonly owned: readonly LookId[];
  /** Como a conta veste o navio (`economy/livery.ts`) e a si mesma, de 0 a 6. */
  readonly livery: string;
  readonly outfit: number;
}

export interface ProfileReply {
  /** `null` até escolher um. */
  readonly nickname: string | null;
  readonly lastShip: ShipId | null;
  /** Em milissegundos, ou `null` sem perfil. */
  readonly createdAt: number | null;
  readonly updatedAt: number | null;
  /** O ouro e as compras. Os ganhos dos colegas não se anunciam: quem mostra o saldo relê o perfil. */
  readonly wallet: WalletReply;
}
export interface NicknameRequest {
  readonly nickname: string;
}
/** Quem pede é a conta que fica; `drop` é o token da outra, que é apagada. */
export interface KeepRequest {
  readonly drop: string;
}

export interface ShipRequest {
  readonly ship: ShipId;
}
/** A tripulação como quem pediu a encontra. Daí em diante, o jogo a escuta em `t/{crew}`. */
export interface CrewReply {
  readonly crew: string;
  readonly code: string;
  readonly ship: ShipId;
  readonly captain: string;
  /** Lugar no cais, para a presença. */
  readonly place: number;
  readonly sailing: { readonly map: string; readonly slot: ShipSlot } | null;
}

/**
 * O que toda escrita da economia leva: uma chave única, sorteada por quem pede (`newKey`). Repetir o pedido com a mesma
 * chave devolve a mesma resposta, sem novo efeito: depois de uma falha, insiste-se com ela.
 */
export interface Keyed {
  readonly key: string;
}
/** Aceitar um contrato, ou pegar um mapa do tesouro, diante da Feitoria de `post`. `to`: o destino de uma das ofertas. */
export type MissionRequest = Keyed & { readonly map: string; readonly post: string } & ({ readonly kind: 'contract'; readonly to: string } | { readonly kind: 'map' });
/** A missão, como a tripulação a vê em `m/{m}/k/{n}`. */
export type ContractReply = { readonly mission: ActiveContract & { readonly kind: 'contract' } };
export type TreasureReply = { readonly mission: ActiveTreasure & { readonly kind: 'map' } };
export type MissionReply = ContractReply | TreasureReply;

/** Vender o que se tem nas mãos, diante da Feitoria de `post`. O valor é a API que diz. */
export interface SaleRequest extends Keyed {
  readonly map: string;
  readonly post: string;
  /** Identidade do volume (`Cargo.id`). */
  readonly object: string;
}
export interface SaleReply {
  readonly object: string;
  /** O que esta conta recebeu: 0 se ela não estava a bordo quando o volume foi recolhido. Cada colega recebe o valor cheio. */
  readonly gold: number;
  readonly wallet: WalletReply;
}

/** Comprar no Ateliê (`item` é uma aparência), ou no Armazém, para o navio ancorado a até 150 m de `post`. */
export type PurchaseRequest = Keyed & ({ readonly item: LookId } | { readonly item: StockKind; readonly count: number; readonly map: string; readonly post: string });
export interface PurchaseReply {
  readonly item: LookId | StockKind;
  readonly count: number;
  readonly wallet: WalletReply;
}

/** Vestir o que já é da conta: o navio, a pessoa ou os dois. `map`: onde se navega, ou `null` no cais. */
export interface LiveryRequest extends Keyed {
  readonly map: string | null;
  /** Como `economy/livery.ts` a escreve. */
  readonly livery?: string;
  readonly outfit?: number;
}
export interface LiveryReply {
  readonly wallet: WalletReply;
}
