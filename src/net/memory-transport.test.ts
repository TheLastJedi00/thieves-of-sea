import { describe, expect, it } from 'vitest';
import type { Json } from './codec';
import { MemoryServer, type MemoryTransport, type Network } from './memory-transport';
import { LostError, SERVER_TIME } from './transport';
import { describeTransport } from './transport-suite';
import { toJson, toTree } from './tree';

const bench = (network: Partial<Network>) => () => {
  const server = new MemoryServer();
  server.guard = ({ path }) => !path.startsWith('closed');
  return {
    root: 'open',
    forbidden: 'closed/x',
    connect: (id: string) => server.connect(id, network),
    settle: () => server.advance(20_000),
    drop: (client: unknown) => (client as MemoryTransport).drop(),
    restore: (client: unknown) => (client as MemoryTransport).restore(),
    close: async () => undefined,
  };
};
describeTransport('memória', bench({}));
describeTransport('memória, em rede ruim', bench({ delay: 300, jitter: 100, holdRate: 0.05, clockError: 5000, noticeTime: 2000 }));

describe('banco em memória', () => {
  it('entrega com atraso e nunca fora de ordem', async () => {
    const server = new MemoryServer(undefined, 7);
    const [a, b] = [server.connect('a'), server.connect('b', { delay: 100, jitter: 300, holdRate: 0.2 })];
    const values: Json[] = [];
    b.watch('n', (value) => values.push(value));
    await server.advance(5000);
    for (let i = 1; i <= 50; i++) {
      void a.write({ n: i });
      await server.advance(20);
    }
    expect(values.length).toBeLessThan(51);
    await server.advance(30_000);
    expect(values).toEqual([null, ...Array.from({ length: 50 }, (_, i) => i + 1)]);
  });

  it('a primeira estimativa da hora do servidor erra pelo atraso, e não pelo relógio do aparelho', async () => {
    const server = new MemoryServer();
    const a = server.connect('a', { delay: 80, clockError: 5000 });
    await server.advance(1000);
    expect(a.deviceNow() + a.serverOffset - server.now).toBe(-80);
  });

  it('o servidor demora a notar a queda, e quem voltou antes não é desligado por ela', async () => {
    const server = new MemoryServer();
    const a = server.connect('a', { noticeTime: 3000 });
    await server.advance(0);
    void a.write({ 'on/first': true });
    void a.onDisconnect({ 'on/first': null });
    await server.advance(10);
    a.drop();
    await server.advance(1000);
    expect(server.peek('on')).toEqual({ first: true });
    a.restore();
    void a.write({ 'on/second': true });
    void a.onDisconnect({ 'on/second': null });
    await server.advance(3000);
    expect(server.peek('on')).toEqual({ second: true });
    expect(server.connections).toBe(1);
  });

  it('transação com a conexão perdida no meio falha, mesmo que tenha valido', async () => {
    const server = new MemoryServer();
    server.put({ n: 3 });
    const a = server.connect('a', { delay: 100 });
    await server.advance(1000);
    const taken = a.transact('n', (value) => (value as number) - 1);
    const outcome = expect(taken).rejects.toBeInstanceOf(LostError);
    await server.advance(350);
    expect(server.peek('n')).toBe(2);
    a.drop();
    await server.advance(1000);
    await outcome;
  });

  it('a transação refaz a conta com o valor que ganhou a corrida', async () => {
    const server = new MemoryServer();
    server.put({ post: null });
    const [a, b] = [server.connect('a', { delay: 50 }), server.connect('b', { delay: 90 })];
    await server.advance(1000);
    const claim = (seat: number) => (value: Json) => (value === null ? seat : undefined);
    const both = Promise.all([a.transact('post', claim(1)), b.transact('post', claim(2))]);
    await server.advance(2000);
    expect(await both).toEqual([{ committed: true, value: 1 }, { committed: false, value: 1 }]);
  });

  it('as regras recebem a hora do servidor já no lugar da marca', async () => {
    const server = new MemoryServer();
    const seen: Json[] = [];
    server.guard = ({ after, now }) => {
      seen.push(after);
      return after === now;
    };
    const a = server.connect('a', { delay: 40, clockError: -9000 });
    await server.advance(500);
    const written = a.write({ lit: SERVER_TIME });
    await server.advance(500);
    await written;
    expect(seen).toEqual([server.peek('lit')]);
  });

  it('guarda e devolve valores como o RTDB', () => {
    const trip = (value: Json): Json => toJson(toTree(value));
    expect(trip({ a: null, b: {}, c: [] })).toBeNull();
    expect(trip([1, null, 3])).toEqual([1, null, 3]);
    expect(trip([null, null, null, 4])).toEqual({ 3: 4 });
    expect(trip({ 0: 'a', 1: 'b' })).toEqual(['a', 'b']);
    expect(trip({ 0: 'a', x: 'b' })).toEqual({ 0: 'a', x: 'b' });
    expect(trip(false)).toBe(false);
    expect(() => toTree({ 'a.b': 1 })).toThrow();
    expect(() => toTree(NaN)).toThrow();
  });
});
