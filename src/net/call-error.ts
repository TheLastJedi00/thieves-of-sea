import type { ApiErrorCode } from './api';

/** Um pedido que não deu certo, com o que mostrar a quem joga. `offline`: nem chegou à API. */
export class CallError extends Error {
  constructor(readonly code: ApiErrorCode | 'offline', message: string, readonly retryAfter?: number) {
    super(message);
  }
}
export const OFFLINE = 'Sem conexão com o jogo. Confira a internet e tente de novo.';
