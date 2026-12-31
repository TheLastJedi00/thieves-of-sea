import type { Json } from './codec';

/**
 * O que o jogo pede ao banco em tempo real, sem saber qual é. Três o cumprem: o de memória (testes), o local
 * (sozinho) e o do Firebase, o único lugar que conhece o SDK. Todos passam por `transport-suite.ts`.
 */

/** Vira a hora do servidor, em milissegundos, ao ser gravada. Até a confirmação, quem gravou lê uma estimativa. */
export const SERVER_TIME = { '.sv': 'timestamp' } as const;

/** Valores por caminho, gravados juntos ou não gravados. Nulo apaga. Nenhum caminho pode conter outro. */
export type Changes = Readonly<Record<string, Json>>;
export type Unsubscribe = () => void;

/** `offline` tenta voltar sozinho; `closed`, não. */
export type LinkStatus = 'connecting' | 'online' | 'offline' | 'closed';

export interface Transacted {
  /** Falso se `change` desistiu. */
  readonly committed: boolean;
  readonly value: Json;
}

export interface Transport {
  readonly status: LinkStatus;
  onStatus(listener: (status: LinkStatus) => void): Unsubscribe;
  /** Primeira estimativa da hora do servidor menos a do aparelho, em milissegundos. Erra com o atraso da conexão. */
  readonly serverOffset: number;

  /** Escuta um caminho: chama com o valor de agora e a cada mudança, já com o que este cliente gravou e ainda não foi confirmado. Quem perde o direito de ler passa a ver o caminho vazio. */
  watch(path: string, listener: (value: Json) => void): Unsubscribe;
  /** O valor no servidor. */
  read(path: string): Promise<Json>;
  /** Grava. A promessa se cumpre com a confirmação do servidor e falha se as regras recusam. Sem conexão, espera por ela. */
  write(changes: Changes): Promise<void>;
  /**
   * Muda um valor a partir do que o servidor tem. `change` pode ser chamada mais de uma vez, com valores diferentes, e
   * desiste com `undefined`. Quem escuta só vê o resultado confirmado. Falha se a conexão cai antes da resposta: não se
   * sabe se valeu, e quem pediu relê o nó.
   */
  transact(path: string, change: (value: Json) => Json | undefined): Promise<Transacted>;
  /** O que o servidor grava quando esta conexão cai. Vale para uma queda só: ao voltar, registra-se de novo. */
  onDisconnect(changes: Changes): Promise<void>;
  /** Desiste do que foi registrado nestes caminhos. */
  cancelDisconnect(paths: readonly string[]): Promise<void>;

  /** Cada valor que chega de um caminho escutado, para o contador de tráfego. */
  onReceive(listener: (path: string, value: Json) => void): Unsubscribe;
  /** Encerra a conexão de vez. O que foi registrado em `onDisconnect` vale. */
  close(): void;
}

/** O servidor recusou, por regra ou por valor inválido. */
export class DeniedError extends Error {}
/** A conexão caiu, ou foi encerrada, antes da resposta. */
export class LostError extends Error {}
