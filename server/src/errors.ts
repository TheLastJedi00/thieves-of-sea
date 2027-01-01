import type { ApiErrorCode } from '../../src/net/api';

const STATUS: Readonly<Record<ApiErrorCode, number>> = {
  'signed-out': 401, invalid: 400, 'not-found': 404, 'too-many': 429, 'no-nickname': 409, 'bad-nickname': 422, 'wrong-code': 404, 'crew-full': 409, 'not-captain': 403,
  'already-sailing': 409, 'ship-too-small': 409, outdated: 409, 'sea-full': 503, 'sea-closed': 503, busy: 503, conflict: 409, 'no-gold': 409,
  'not-aboard': 403, 'too-far': 409, 'offer-gone': 409, 'mission-active': 409, 'not-holding': 409, sold: 409, worthless: 409, 'no-share': 409, 'too-soon': 409, 'sale-limit': 409,
  'ship-far': 409, 'stock-full': 409, owned: 409, 'not-owned': 403, internal: 500,
};
const MESSAGES: Readonly<Record<ApiErrorCode, string>> = {
  'signed-out': 'Entre de novo para continuar.',
  invalid: 'O pedido não tem o formato esperado.',
  'not-found': 'Não há nada aqui.',
  'too-many': 'Pedidos demais. Espere um pouco.',
  'no-nickname': 'Escolha um apelido antes.',
  'bad-nickname': 'Este apelido não serve. Use de 3 a 16 letras, números, espaços, - ou _.',
  'wrong-code': 'Nenhuma tripulação tem este código. Confira com quem o enviou.',
  'crew-full': 'A tripulação está completa.',
  'not-captain': 'Só o capitão pode fazer isso.',
  'already-sailing': 'O navio já está no mar.',
  'ship-too-small': 'A tripulação não cabe neste navio.',
  outdated: 'Há uma versão nova do jogo. Recarregue a página.',
  'sea-full': 'O mar está cheio agora.',
  'sea-closed': 'O mar fechou até o mês que vem.',
  busy: 'Não deu certo agora. Tente de novo.',
  conflict: 'Outra escolha já foi feita com estas contas.',
  'no-gold': 'Falta ouro para isto.',
  'not-aboard': 'Você não está a bordo neste mar.',
  'too-far': 'Chegue mais perto do balcão.',
  'offer-gone': 'A Feitoria já não oferece este contrato.',
  'mission-active': 'A tripulação já tem um contrato. Entregue os caixotes ou desista dele.',
  'not-holding': 'Isto não está nas suas mãos.',
  sold: 'Isto já foi vendido.',
  worthless: 'Esta Feitoria não compra isto.',
  'no-share': 'Quem recolheu isto já não está a bordo.',
  'too-soon': 'O escrivão desconfia: rápido demais. Espere um pouco.',
  'sale-limit': 'A Feitoria não compra mais de você por enquanto.',
  'ship-far': 'O navio está longe demais. Ancore a até 150 m do posto.',
  'stock-full': 'Os baús não levam tanto: no máximo, o dobro do básico.',
  owned: 'Isto já é seu.',
  'not-owned': 'Isto ainda não é seu.',
  internal: 'Algo deu errado do nosso lado. Tente de novo.',
};

/** Uma recusa que quem joga pode entender. */
export class Refusal extends Error {
  readonly status: number;

  constructor(readonly code: ApiErrorCode, readonly retryAfter?: number, message = MESSAGES[code]) {
    super(message);
    this.status = STATUS[code];
  }
}

/** O corpo de um pedido, com os campos ainda por conferir. */
export type Unchecked<T> = { readonly [K in T extends unknown ? keyof T : never]?: unknown };
