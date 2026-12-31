import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Json } from './codec';
import { DeniedError, SERVER_TIME, type Transport } from './transport';

/** Um banco para os testes: `settle` espera tudo o que está a caminho chegar. */
export interface TransportBench {
  /** Raiz em que qualquer cliente pode ler e escrever. */
  readonly root: string;
  connect(id: string): Transport;
  settle(): Promise<void>;
  /** Derruba e devolve a rede de um cliente. */
  drop(client: Transport): void;
  restore(client: Transport): void;
  /** Caminho em que as regras recusam qualquer escrita. */
  readonly forbidden: string;
  close(): Promise<void>;
}

/** O que todo transporte cumpre: roda no de memória, no local e no do Firebase, com o emulador. */
export function describeTransport(name: string, open: () => TransportBench | Promise<TransportBench>): void {
  describe(`transporte: ${name}`, () => {
    let bench: TransportBench;
    let a: Transport;
    let b: Transport;
    const at = (path: string): string => `${bench.root}/${path}`;
    const seen = (client: Transport, path: string): Json[] => {
      const values: Json[] = [];
      client.watch(at(path), (value) => values.push(value));
      return values;
    };
    /** Espera a promessa com a rede andando. */
    const done = async <T>(promise: Promise<T>): Promise<T> => {
      const guarded = promise.then((value) => ({ value }), (error: unknown) => ({ error }));
      await bench.settle();
      const result = await guarded;
      if ('error' in result) throw result.error;
      return result.value;
    };

    beforeEach(async () => {
      bench = await open();
      [a, b] = [bench.connect('a'), bench.connect('b')];
      await bench.settle();
    });
    afterEach(async () => {
      a.close();
      b.close();
      await bench.close();
    });

    it('o que um grava, o outro escuta, a começar pelo vazio', async () => {
      const values = seen(b, 'x');
      await bench.settle();
      await done(a.write({ [at('x')]: { n: 1, list: [0, 5] } }));
      expect(values).toEqual([null, { n: 1, list: [0, 5] }]);
      expect(await done(b.read(at('x/list/1')))).toBe(5);
    });

    it('quem grava vê a mudança na hora', async () => {
      const values = seen(a, 'x');
      await bench.settle();
      const written = a.write({ [at('x')]: 7 });
      expect(values.at(-1)).toBe(7);
      await done(written);
      expect(values).toEqual([null, 7]);
    });

    it('várias mudanças valem juntas, e nulo apaga', async () => {
      await done(a.write({ [at('x/one')]: 1, [at('x/two')]: 2 }));
      await done(a.write({ [at('x/one')]: null, [at('x/three')]: 3 }));
      expect(await done(b.read(at('x')))).toEqual({ two: 2, three: 3 });
      await done(a.write({ [at('x/two')]: null, [at('x/three')]: null }));
      expect(await done(b.read(at('x')))).toBeNull();
    });

    it('gravação recusada falha, e quem gravou volta a ver o que havia', async () => {
      const values: Json[] = [];
      a.watch(bench.forbidden, (value) => values.push(value));
      await bench.settle();
      await expect(done(a.write({ [bench.forbidden]: 'x' }))).rejects.toBeInstanceOf(DeniedError);
      expect(values.at(-1)).toBeNull();
      await expect(done(a.transact(bench.forbidden, () => 'x'))).rejects.toBeInstanceOf(DeniedError);
    });

    it('duas transações sobre o mesmo valor contam as duas', async () => {
      await done(a.write({ [at('n')]: 10 }));
      const take = (value: Json): Json => (value as number) - 1;
      const results = await done(Promise.all([a.transact(at('n'), take), b.transact(at('n'), take), a.transact(at('n'), take)]));
      expect(results.map(({ committed }) => committed)).toEqual([true, true, true]);
      expect(await done(b.read(at('n')))).toBe(7);
    });

    it('o último item é de um só: a outra transação desiste', async () => {
      await done(a.write({ [at('n')]: 1 }));
      const take = (value: Json): Json | undefined => (typeof value === 'number' && value > 0 ? value - 1 : undefined);
      const results = await done(Promise.all([a.transact(at('n'), take), b.transact(at('n'), take)]));
      expect(results.map(({ committed }) => committed).sort()).toEqual([false, true]);
      expect(await done(a.read(at('n')))).toBe(0);
    });

    it('a hora do servidor é a mesma para todos', async () => {
      const [mine, theirs] = [seen(a, 'time'), seen(b, 'time')];
      await done(a.write({ [at('time')]: SERVER_TIME }));
      expect(typeof theirs.at(-1)).toBe('number');
      expect(mine.at(-1)).toBe(theirs.at(-1));
    });

    it('a queda grava o que foi registrado, e só ela', async () => {
      await done(a.write({ [at('here/a')]: true, [at('here/b')]: true }));
      await done(a.onDisconnect({ [at('here/a')]: null, [at('left')]: SERVER_TIME }));
      await done(a.onDisconnect({ [at('here/b')]: null }));
      await done(a.cancelDisconnect([at('here/b')]));
      expect(await done(b.read(at('here')))).toEqual({ a: true, b: true });
      bench.drop(a);
      await bench.settle();
      expect(a.status).toBe('offline');
      expect(await done(b.read(at('here')))).toEqual({ b: true });
      expect(typeof (await done(b.read(at('left'))))).toBe('number');
    });

    it('encerrar vale como queda', async () => {
      await done(a.write({ [at('here')]: true }));
      await done(a.onDisconnect({ [at('here')]: null }));
      a.close();
      await bench.settle();
      expect(a.status).toBe('closed');
      expect(await done(b.read(at('here')))).toBeNull();
      await expect(done(a.write({ [at('here')]: true }))).rejects.toThrow();
    });

    it('quem volta recebe o que mudou, e o que gravou sem rede segue', async () => {
      const values = seen(a, 'x');
      const mine = seen(b, 'y');
      await bench.settle();
      bench.drop(a);
      await done(b.write({ [at('x')]: 'novo' }));
      expect(values).toEqual([null]);
      const written = a.write({ [at('y')]: 'guardado' });
      await bench.settle();
      expect(mine.at(-1)).toBeNull();
      bench.restore(a);
      await done(written);
      await bench.settle();
      expect(a.status).toBe('online');
      expect(values.at(-1)).toBe('novo');
      expect(mine.at(-1)).toBe('guardado');
    });

    it('quem deixa de escutar não recebe mais nada', async () => {
      const values: Json[] = [];
      const received: string[] = [];
      b.onReceive((path) => received.push(path));
      const stop = b.watch(at('x'), (value) => values.push(value));
      await done(a.write({ [at('x')]: 1 }));
      const count = values.length;
      stop();
      await bench.settle();
      received.length = 0;
      await done(a.write({ [at('x')]: 2 }));
      expect(values).toHaveLength(count);
      expect(received).toEqual([]);
    });
  });
}
