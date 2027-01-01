/** Uma chave nova para um pedido da economia. Para insistir depois de uma falha, use a mesma. */
export const newKey = (): string => Array.from(crypto.getRandomValues(new Uint32Array(4)), (it) => it.toString(36).padStart(7, '0')).join('');
