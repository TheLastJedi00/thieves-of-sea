import { describe, expect, it, vi } from 'vitest';
import type { WalletReply } from './api';
import { CallError } from './call-error';
import { refusalText, SILENT, Teller, type Bank } from './teller';

const wallet = (gold: number): WalletReply => ({ gold, owned: [], livery: '0.0.0.0.0', outfit: 0 });
const profile = (gold: number) => ({ nickname: 'Ana', lastShip: null, createdAt: 1, updatedAt: 1, wallet: wallet(gold) });
function open(over: Partial<Bank>) {
  let n = 0;
  const bank = { anonymous: true, profile: vi.fn(async () => profile(100)), ...over } as unknown as Bank;
  return new Teller(bank, 'aB3dE9', () => `chave${n++}`);
}

describe('os pedidos dos balcões', () => {
  it('a venda só muda a carteira com a resposta', async () => {
    let answer: (reply: unknown) => void = () => undefined;
    const teller = open({ sell: vi.fn(() => new Promise((resolve) => (answer = resolve))) as never });
    await teller.refresh();
    const sale = teller.sell('porto-do-meio', 'abc:1');
    expect([teller.busy, teller.wallet!.gold]).toEqual([true, 100]);
    answer({ object: 'abc:1', gold: 50, wallet: wallet(150) });
    await sale;
    expect([teller.busy, teller.wallet!.gold]).toEqual([false, 150]);
  });

  it('sem resposta, insiste com a mesma chave; recusada ou feita, a próxima é outra', async () => {
    const answers = [new CallError('offline', ''), new CallError('internal', ''), new CallError('too-far', 'Longe'), null, null];
    const sell = vi.fn(async () => {
      const error = answers.shift();
      if (error) throw error;
      return { object: 'x', gold: 1, wallet: wallet(1) };
    });
    const teller = open({ sell } as never);
    for (let i = 0; i < 5; i++) await teller.sell('p', 'x').catch(() => undefined);
    expect(sell.mock.calls.map(([it]: never[]) => (it as { key: string }).key)).toEqual(['chave0', 'chave0', 'chave0', 'chave1', 'chave2']);
  });

  it('um pedido por vez, e objetos diferentes nunca dividem a chave', async () => {
    const sell = vi.fn(async () => Promise.reject(new CallError('offline', '')));
    const teller = open({ sell } as never);
    const first = teller.sell('p', 'x');
    await expect(teller.sell('p', 'y')).rejects.toThrow(SILENT);
    await first.catch(() => undefined);
    await teller.sell('p', 'y').catch(() => undefined);
    expect(sell.mock.calls.map(([it]: never[]) => (it as { key: string }).key)).toEqual(['chave0', 'chave1']);
  });

  it('uma leitura antiga não desfaz a resposta de uma compra mais nova', async () => {
    let answer: (reply: unknown) => void = () => undefined;
    const teller = open({ profile: vi.fn(() => new Promise((resolve) => (answer = resolve))) as never, buy: vi.fn(async () => ({ item: 'flag.1', count: 1, wallet: wallet(20) })) as never });
    const reading = teller.refresh();
    await teller.buyLook('flag.1');
    answer(profile(420));
    expect(await reading).toBe(0);
    expect(teller.wallet!.gold).toBe(20);
  });

  it('diz o que houve: a recusa da API, ou que ninguém responde', () => {
    expect(refusalText(new CallError('sold', 'Este objeto já foi vendido.'))).toBe('Este objeto já foi vendido.');
    for (const error of [new CallError('offline', 'x'), new CallError('internal', 'x'), new Error('x')]) expect(refusalText(error)).toBe(SILENT);
  });
});
