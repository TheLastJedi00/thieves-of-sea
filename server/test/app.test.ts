import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROOT, SCHEMA_VERSION } from '../../src/net/schema';
import { MAX_REQUESTS } from '../src/limits';
import { ApiBench, signUp } from './bench';

let bench: ApiBench;
beforeAll(async () => {
  bench = await ApiBench.open('app');
});
afterAll(() => bench.close());

describe('entrada da API', () => {
  it('o estado do serviço não pede conta', async () => {
    const { status, body, headers } = await bench.call('GET', 'health');
    expect([status, body]).toEqual([200, { sea: 'open', version: SCHEMA_VERSION }]);
    expect(headers.get('cache-control')).toContain('max-age=10');
  });

  it('o resto pede um token que valha', async () => {
    expect(await bench.refusal('GET', 'nada')).toBe('signed-out');
    expect(await bench.refusal('GET', 'nada', { uid: 'x', token: 'x.y.z' })).toBe('signed-out');
    const { token, uid } = await signUp();
    const [head, body, end] = token.split('.');
    const other = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), aud: 'outro-projeto' })).toString('base64url');
    expect(await bench.refusal('GET', 'nada', { uid, token: `${head}.${other}.${end}` })).toBe('signed-out');
    expect(await bench.refusal('GET', 'nada', { uid, token })).toBe('not-found');
  });

  it('corpo que não se lê é erro de quem pede, em JSON e com o que fazer', async () => {
    const account = await signUp();
    const response = await bench.call('PUT', 'nada', account, { x: 'x'.repeat(10_000) });
    expect(response).toMatchObject({ status: 400, body: { error: { code: 'invalid' } } });
    expect(response.body.error.message.length).toBeGreaterThan(10);
  });

  it('CORS: só o endereço do jogo e o de desenvolvimento', async () => {
    const preflight = (Origin: string) => bench.call('OPTIONS', 'profile', null, undefined, { Origin, 'Access-Control-Request-Method': 'PUT' });
    for (const origin of ['https://jogo.example', 'http://localhost:4200']) {
      const { status, headers } = await preflight(origin);
      expect([status, headers.get('access-control-allow-origin')]).toEqual([204, origin]);
      expect(headers.get('access-control-allow-headers')).toContain('x-game-version');
      // Também num erro, para o jogo poder lê-lo.
      expect((await bench.call('GET', 'nada', null, undefined, { Origin: origin })).headers.get('access-control-allow-origin')).toBe(origin);
    }
    for (const origin of ['https://outro.example', 'https://jogo.example.outro.com', 'http://localhost:3000']) {
      const { status, headers } = await preflight(origin);
      expect([status, headers.get('access-control-allow-origin')]).toEqual([403, null]);
    }
  });

  it('20 pedidos por minuto por conta, e o minuto seguinte recomeça', async () => {
    const [account, other] = [await signUp(), await signUp()];
    for (let i = 0; i < MAX_REQUESTS; i++) expect(await bench.refusal('GET', 'nada', account)).toBe('not-found');
    const refused = await bench.call('GET', 'nada', account);
    expect(refused).toMatchObject({ status: 429, body: { error: { code: 'too-many' } } });
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await bench.refusal('GET', 'nada', other)).toBe('not-found');
    bench.ahead += 60_000;
    expect(await bench.refusal('GET', 'nada', account)).toBe('not-found');
  });

  it('pedidos demais ao mesmo tempo também não passam do limite', async () => {
    const account = await signUp();
    const codes = await Promise.all(Array.from({ length: 40 }, () => bench.refusal('GET', 'nada', account)));
    expect(codes.filter((code) => code === 'not-found').length).toBeLessThanOrEqual(MAX_REQUESTS);
    expect(new Set(codes)).toEqual(new Set(['not-found', 'too-many']));
    expect(ROOT.quota(account.uid).read(await bench.services.bank.get(ROOT.quota(account.uid).path))!.requests).toBeLessThanOrEqual(MAX_REQUESTS);
  });
});

describe('banco por REST', () => {
  const node = { path: 'conta', write: (value: number) => value, read: (raw: unknown) => (typeof raw === 'number' ? raw : null) };
  beforeEach(() => bench.services.bank.patch({ conta: null }));

  it('quem grava depois de outro lê de novo, e nada se perde', async () => {
    const { bank } = bench.services;
    const add = () => bank.transact(node, (value) => (value ?? 0) + 1);
    const results = await Promise.all([add(), add(), add()]);
    expect(results.map(({ value }) => value).sort()).toEqual([1, 2, 3]);
    expect(await bank.transact(node, () => undefined)).toEqual({ value: 3, changed: false });
    await bank.transact(node, () => null);
    expect(await bank.get('conta')).toBeNull();
  });

  it('sempre atrás de outro, desiste depois de 5 vezes', async () => {
    const { bank } = bench.services;
    const change = vi.fn(async (value: number | null) => {
      await bank.patch({ conta: Math.random() });
      return value ?? 0;
    });
    await expect(bank.transact(node, change)).rejects.toMatchObject({ code: 'busy' });
    expect(change).toHaveBeenCalledTimes(5);
  });

  it('dado estranho não se apaga nem se sobrescreve', async () => {
    await bench.services.bank.patch({ conta: 'texto' });
    await expect(bench.services.bank.transact(node, () => 1)).rejects.toThrow('não se lê');
    expect(await bench.services.bank.get('conta')).toBe('texto');
  });

});
