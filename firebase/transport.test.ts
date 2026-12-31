import { describe, expect, it } from 'vitest';
import { LostError } from '../src/net/transport';
import { describeTransport, type TransportBench } from '../src/net/transport-suite';
import { RulesBench } from './bench';
import { TestClient } from './client';

/** Um canto aberto e outro fechado: aqui se prova o transporte, e não as regras do jogo. */
const RULES = JSON.stringify({ rules: { open: { '.read': true, '.write': true }, closed: { '.read': true, '.write': false } } });
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function open(): Promise<Omit<TransportBench, 'connect'> & { connect(id: string, page?: EventTarget): TestClient }> {
  const bench = await RulesBench.open('transporte', RULES);
  await bench.clear();
  const clients: TestClient[] = [];
  const down = new Set<unknown>();
  return {
    root: 'open',
    forbidden: 'closed/x',
    connect: (id: string, page?: EventTarget) => {
      clients.push(new TestClient(bench, id, page));
      return clients.at(-1)!;
    },
    // Cada cliente faz idas e voltas: o que estava a caminho chega antes da resposta delas.
    settle: async () => {
      for (let round = 0; round < 3; round++) {
        await wait(30);
        for (const client of clients) if (client.status !== 'closed' && !down.has(client)) await client.read(`open/volta/${round}`);
      }
    },
    drop: (client) => {
      down.add(client);
      (client as TestClient).drop();
    },
    restore: (client) => {
      down.delete(client);
      (client as TestClient).restore();
    },
    close: async () => {
      for (const client of clients) client.close();
    },
  };
}
describeTransport('Firebase', open);

describe('transporte do Firebase', () => {
  it('transação pega pela queda falha, e não vale depois, quando a rede volta', async () => {
    const bench = await open();
    const [a, b] = [bench.connect('a'), bench.connect('b')];
    await a.write({ 'open/n': 3 });
    const taken = a.transact('open/n', (value) => {
      // A rede cai com a conta feita e o pedido por sair.
      a.drop();
      return (value as number) - 1;
    });
    await expect(taken).rejects.toBeInstanceOf(LostError);
    a.restore();
    await wait(300);
    await a.read('open/volta/x');
    expect([2, 3]).toContain(await b.read('open/n'));
    await bench.close();
  });

  it('sem rede, quem pede espera por ela, e encerrar solta quem esperava', async () => {
    const bench = await open();
    const a = bench.connect('a');
    await a.read('open/x');
    a.drop();
    const read = a.read('open/x');
    a.restore();
    expect(await read).toBeNull();
    a.drop();
    const pending = [a.read('open/x'), a.write({ 'open/x': 1 }), a.transact('open/x', () => 1)].map((it) => expect(it).rejects.toBeInstanceOf(LostError));
    a.close();
    await Promise.all(pending);
    await bench.close();
  });

  it('a página que se deixa por outra solta a conexão, e a retoma se voltar', async () => {
    const bench = await open();
    const page = new EventTarget();
    const [a, b] = [bench.connect('a', page), bench.connect('b')];
    await a.write({ 'open/a': true });
    await a.onDisconnect({ 'open/a': null });
    page.dispatchEvent(new Event('pagehide'));
    await wait(300);
    expect([a.status, await b.read('open/a')]).toEqual(['offline', null]);
    page.dispatchEvent(new Event('pageshow'));
    expect(await a.read('open/a')).toBeNull();
    expect(a.status).toBe('online');
    // Encerrada, ela não volta.
    a.close();
    page.dispatchEvent(new Event('pageshow'));
    await wait(300);
    expect(a.status).toBe('closed');
    await bench.close();
  });

  it('o que um transporte não gravou não sai pelo seguinte', async () => {
    const bench = await open();
    const a = bench.connect('a');
    await a.read('open/x');
    a.drop();
    void a.write({ 'open/fantasma': true }).catch(() => undefined);
    a.close();
    const again = bench.connect('a');
    await wait(300);
    expect(await again.read('open/fantasma')).toBeNull();
    await bench.close();
  });
});
