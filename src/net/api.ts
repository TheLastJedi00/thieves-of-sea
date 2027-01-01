import type { ShipSlot } from './position';
import type { LookId } from '../economy/prices';
import type { ActiveContract, ShipId } from './schema';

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
/** Aceitar um contrato, diante da Feitoria de `post`. O mapa do tesouro será outro `kind`. */
export interface MissionRequest extends Keyed {
  readonly map: string;
  readonly post: string;
  readonly kind: 'contract';
  /** O posto de destino de uma das ofertas. */
  readonly to: string;
}
export interface MissionReply {
  /** A mesma que a tripulação vê em `m/{m}/k/{n}`. */
  readonly mission: ActiveContract & { readonly kind: 'contract' };
}
