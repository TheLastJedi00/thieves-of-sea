import { describe, expect, it } from 'vitest';
import type { LookId } from '../../src/economy/prices';
import { Purse, EMPTY_WALLET, type Wallet } from '../src/purse';
import { servicesFrom } from '../src/services';

const { vault } = servicesFrom(process.env);
let ahead = 0;
const now = (): number => Date.now() + ahead;
const purse = new Purse(vault, now);
let count = 0;
const someone = (): string => `bolsa${Date.now()}x${count++}`;
const newKey = (): string => `chave-${Date.now()}-${count++}`;

const earn = (uid: string, gold: number, key = newKey()) => purse.order(uid, key, { reason: 'sale', ref: 'teste', map: null }, (wallet) => ({ ...wallet, gold: wallet.gold + gold }));
const spend = (uid: string, gold: number, key = newKey()) => purse.order(uid, key, { reason: 'purchase', ref: `-${gold}`, map: 'aB3dE9' }, (wallet) => ({ ...wallet, gold: wallet.gold - gold }));
const entriesOf = async (uid: string) => vault.readAll(await vault.list(`wallets/${uid}/ledger`));
const sumOf = async (uid: string): Promise<number> => (await entriesOf(uid)).reduce((sum, entry) => sum + (entry!.gold as number), 0);
const codeOf = (promise: Promise<unknown>): Promise<string | null> => promise.then(() => null, (error: { code?: string }) => error.code ?? String(error));

describe('cofre', () => {
  it('muda vários documentos juntos, ou nenhum, e de dois ao mesmo tempo nenhum se perde', async () => {
    const [a, b] = [`prova/${someone()}`, `prova/${someone()}`];
    const add = () => vault.transact([a, b], ([one, two]) => ({ result: null, edits: [{ path: a, fields: { n: ((one?.n as number) ?? 0) + 1 } }, { path: b, fields: { n: ((two?.n as number) ?? 0) - 1 } }] }));
    await Promise.all(Array.from({ length: 4 }, add));
    expect(await vault.readAll([b, a, `prova/${someone()}`])).toEqual([{ n: -4 }, { n: 4 }, null]);
    await expect(vault.transact([a], () => { throw new Error('não'); })).rejects.toThrow('não');
    expect(await vault.transact([a], ([one]) => ({ result: one?.n, edits: [] }))).toBe(4);
  });

  it('lista tudo de uma coleção, também em mais de uma página', async () => {
    const root = `prova/${someone()}/itens`;
    expect(await vault.list(root)).toEqual([]);
    const paths = Array.from({ length: 7 }, (_, i) => `${root}/i${i}`);
    await vault.write(paths.map((path) => ({ path, fields: { a: 1 } })));
    expect((await vault.list(root, 3)).sort()).toEqual(paths);
  });
});

describe('carteira', () => {
  it('nasce vazia, e ler não grava nada', async () => {
    const uid = someone();
    expect(await purse.read(uid)).toEqual(EMPTY_WALLET);
    expect(await vault.read(`wallets/${uid}`)).toBeNull();
  });

  it('guarda ouro, compras e aparência', async () => {
    const uid = someone();
    const full: Wallet = { ...EMPTY_WALLET, gold: 40, owned: ['hull.3', 'set.1'] as LookId[], livery: '0.0.0.3.0', outfit: 0, hourAt: 5, hourGold: 6, dayAt: 7, dayGold: 8 };
    await purse.order(uid, newKey(), { reason: 'purchase', ref: 'hull.3', map: null }, () => full);
    expect(await purse.read(uid)).toEqual(full);
    expect(await purse.readAll([someone(), uid])).toEqual([EMPTY_WALLET, full]);
  });

  it('cada mudança deixa um lançamento, com valor, motivo, referência, mapa, saldo e hora', async () => {
    const uid = someone();
    await earn(uid, 500);
    await spend(uid, 120);
    const entries = (await entriesOf(uid)).map((it) => it!).sort((a, b) => Number(b.gold) - Number(a.gold));
    expect(entries).toMatchObject([
      { gold: 500, reason: 'sale', ref: 'teste', map: null, balance: 500, at: expect.closeTo(now(), -4) },
      { gold: -120, reason: 'purchase', ref: '-120', map: 'aB3dE9', balance: 380, at: expect.closeTo(now(), -4) },
    ]);
  });

  it('a chave repetida devolve a mesma resposta, sem novo efeito, também ao mesmo tempo e depois de outras', async () => {
    const uid = someone();
    await earn(uid, 1000);
    const key = newKey();
    const replies = await Promise.all(Array.from({ length: 5 }, () => spend(uid, 300, key)));
    await spend(uid, 50);
    replies.push(await spend(uid, 300, key));
    expect(new Set(replies.map(({ reply }) => JSON.stringify(reply))).size).toBe(1);
    expect(replies.filter(({ fresh }) => fresh)).toHaveLength(1);
    expect(replies[0].reply.gold).toBe(700);
    expect((await purse.read(uid)).gold).toBe(650);
    expect(await sumOf(uid)).toBe(650);
  });

  it('a mesma chave noutro pedido é recusada', async () => {
    const uid = someone();
    const key = newKey();
    await earn(uid, 1000, key);
    expect(await codeOf(spend(uid, 300, key))).toBe('invalid');
    expect((await purse.read(uid)).gold).toBe(1000);
  });

  it('o saldo nunca fica negativo, também com gastos ao mesmo tempo', async () => {
    const uid = someone();
    await earn(uid, 1000);
    expect(await codeOf(spend(uid, 1001))).toBe('no-gold');
    const results: (string | null)[] = [];
    // Ocupado pede para tentar de novo, como o cliente faz.
    const insist = async (key: string): Promise<void> => {
      for (;;) {
        const code = await codeOf(spend(uid, 300, key));
        if (code !== 'busy') return void results.push(code);
      }
    };
    await Promise.all(Array.from({ length: 6 }, () => insist(newKey())));
    expect(results.filter((it) => it === null)).toHaveLength(3);
    expect(results.filter((it) => it === 'no-gold')).toHaveLength(3);
    expect([(await purse.read(uid)).gold, await sumOf(uid)]).toEqual([100, 100]);
  });

  it('o saldo é a soma dos lançamentos depois de mil operações aleatórias', async () => {
    const people = Array.from({ length: 20 }, someone);
    const expected = new Map(people.map((uid) => [uid, 0]));
    let seed = 7;
    const random = (): number => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
    await Promise.all(people.map(async (uid) => {
      let last = newKey();
      for (let i = 0; i < 50; i++) {
        const gold = Math.ceil(random() * 400);
        const earns = random() < 0.5;
        // De vez em quando, um pedido repetido.
        const again = random() < 0.1;
        if (!again) last = newKey();
        const before = expected.get(uid)!;
        const code = await codeOf((earns ? earn : spend)(uid, gold, last));
        if (again) expect(['invalid', 'no-gold', null]).toContain(code);
        else {
          expect(code).toBe(earns || gold <= before ? null : 'no-gold');
          if (code === null) expected.set(uid, before + (earns ? gold : -gold));
        }
        if (again && code === null) expected.set(uid, (await purse.read(uid)).gold);
      }
    }));
    for (const uid of people) {
      const { gold } = await purse.read(uid);
      expect(gold).toBeGreaterThanOrEqual(0);
      expect([gold, await sumOf(uid)]).toEqual([expected.get(uid), gold]);
    }
  });
});
