import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Accounts } from '../src/accounts';
import { EMPTY_WALLET, Purse, replyOf, walletPath } from '../src/purse';
import { MAX_WRITES } from '../src/vault';
import { ApiBench, googleAccount, signUp, type Account } from './bench';

let bench: ApiBench;
/** Falhas a provocar: o que falha, uma vez. */
let broken: 'remove' | 'wipe' | null = null;
const fail = (what: typeof broken): void => {
  if (broken !== what) return;
  broken = null;
  throw new Error(`Falha provocada: ${what}`);
};

beforeAll(async () => {
  bench = await ApiBench.open('perfil', ({ accounts, vault }) => ({
    accounts: { ...accounts, remove: async (uid) => (fail('remove'), accounts.remove(uid)) } satisfies Accounts,
    vault: Object.assign(Object.create(vault) as typeof vault, {
      write: async (edits: Parameters<typeof vault.write>[0]) => {
        if (edits.some(({ path, fields }) => path.startsWith('profiles/') && fields === null)) fail('wipe');
        expect(edits.length).toBeLessThanOrEqual(MAX_WRITES);
        await vault.write(edits);
      },
    }),
  }));
});
beforeEach(() => {
  broken = null;
});
afterAll(() => bench.close());

const named = async (account: Account, nickname: string): Promise<Account> => {
  expect(await bench.refusal('PUT', 'profile', account, { nickname })).toBeNull();
  return account;
};
/** Uma carteira com tantos lançamentos. */
const earn = async ({ uid }: Account, gold: number, entries = 1): Promise<void> => {
  await new Purse(bench.services.vault, Date.now).order(uid, `ganho-${uid}`, { reason: 'sale', ref: 'caixote', map: null }, (it) => ({ ...it, gold, owned: ['hull.3'], livery: '0.0.0.3.0', outfit: 0 }));
  for (let i = 1; i < entries; i += 400) await bench.services.vault.write(Array.from({ length: Math.min(400, entries - i) }, (_, k) => ({ path: `${walletPath(uid)}/ledger/antigo-${i + k}`, fields: { gold: 0 } })));
};
const ledgerOf = ({ uid }: Account) => bench.services.vault.list(`${walletPath(uid)}/ledger`);
const nicknameOf = async (account: Account) => (await bench.services.vault.read(`profiles/${account.uid}`))?.nickname ?? null;
const exists = async ({ uid }: Account) => (await bench.services.accounts.find(uid)) !== null;
let sub = 0;
const google = (): Promise<Account> => googleAccount(`g${Date.now()}${sub++}`);

describe('perfil', () => {
  it('nasce vazio, ganha apelido e guarda as datas', async () => {
    const account = await signUp();
    expect((await bench.call('GET', 'profile', account)).body).toEqual({ nickname: null, lastShip: null, createdAt: null, updatedAt: null, wallet: replyOf(EMPTY_WALLET) });
    const first = (await bench.call('PUT', 'profile', account, { nickname: '  João   Pé ' })).body;
    expect(first).toMatchObject({ nickname: 'João Pé', createdAt: expect.closeTo(Date.now(), -5) });
    bench.ahead += 5000;
    const second = (await bench.call('PUT', 'profile', account, { nickname: 'João Pé' })).body;
    expect(second.createdAt).toBe(first.createdAt);
    expect(second.updatedAt).toBeGreaterThan(first.updatedAt);
    expect((await bench.call('GET', 'profile', account)).body).toEqual(second);
  });

  it('recusa apelido ruim e não mexe no que havia', async () => {
    const account = await named(await signUp(), 'Barba Azul');
    for (const nickname of ['c4r4lho', 'ab', 7, undefined]) expect(await bench.refusal('PUT', 'profile', account, { nickname })).toBe('bad-nickname');
    expect(await nicknameOf(account)).toBe('Barba Azul');
  });

  it('apagar leva o perfil, a carteira e a conta, também se falha no meio e se pede de novo', async () => {
    for (const what of [null, 'wipe', 'remove'] as const) {
      const account = await named(await signUp(), 'Barba Azul');
      await earn(account, 10, what === null ? 650 : 2);
      broken = what;
      if (what) {
        expect((await bench.call('DELETE', 'profile', account)).status).toBe(500);
        expect(await exists(account)).toBe(true);
      }
      expect((await bench.call('DELETE', 'profile', account)).status).toBe(204);
      expect([await nicknameOf(account), await bench.services.vault.read(walletPath(account.uid)), await ledgerOf(account), await exists(account)]).toEqual([null, null, [], false]);
    }
  });

  it('traz a carteira, também ao mudar o apelido', async () => {
    const account = await named(await signUp(), 'Barba Azul');
    await earn(account, 320);
    const wallet = { gold: 320, owned: ['hull.3'], livery: '0.0.0.3.0', outfit: 0 };
    expect((await bench.call('GET', 'profile', account)).body).toMatchObject({ nickname: 'Barba Azul', wallet });
    expect((await bench.call('PUT', 'profile', account, { nickname: 'Barba Ruiva' })).body).toMatchObject({ nickname: 'Barba Ruiva', wallet });
  });
});

describe('dois progressos', () => {
  const pair = async () => ({ anonymous: await named(await signUp(), 'Anônimo'), linked: await named(await google(), 'Do Google') });

  it.each(['anonymous', 'linked'] as const)('fica com um (%s) e apaga o outro', async (which) => {
    const both = await pair();
    const [kept, drop] = which === 'anonymous' ? [both.anonymous, both.linked] : [both.linked, both.anonymous];
    const { status, body } = await bench.call('POST', 'profile/keep', kept, { drop: drop.token });
    expect([status, body.nickname]).toEqual([200, which === 'anonymous' ? 'Anônimo' : 'Do Google']);
    expect([await exists(kept), await exists(drop), await nicknameOf(drop)]).toEqual([true, false, null]);
    expect(await bench.services.vault.read(`choices/${[kept.uid, drop.uid].sort().join('_')}`)).toBeNull();
  });

  it('fica a carteira da escolhida, sem somar a outra, que some com os lançamentos', async () => {
    const { anonymous, linked } = await pair();
    await earn(anonymous, 700);
    await earn(linked, 90, 3);
    const { body } = await bench.call('POST', 'profile/keep', anonymous, { drop: linked.token });
    expect(body.wallet).toMatchObject({ gold: 700 });
    expect(await bench.services.vault.read(walletPath(anonymous.uid))).toMatchObject({ gold: 700 });
    expect([await bench.services.vault.read(walletPath(linked.uid)), await ledgerOf(linked), (await ledgerOf(anonymous)).length]).toEqual([null, [], 1]);
  });

  it('sem a prova de posse da outra conta, nada muda', async () => {
    const { anonymous, linked } = await pair();
    const forged = linked.token.split('.').map((part, i) => (i === 1 ? Buffer.from(JSON.stringify({ sub: linked.uid })).toString('base64url') : part)).join('.');
    expect(await bench.refusal('POST', 'profile/keep', anonymous, { drop: linked.uid })).toBe('signed-out');
    expect(await bench.refusal('POST', 'profile/keep', anonymous, { drop: forged })).toBe('signed-out');
    expect(await bench.refusal('POST', 'profile/keep', anonymous, {})).toBe('invalid');
    expect(await bench.refusal('POST', 'profile/keep', null, { drop: linked.token })).toBe('signed-out');
    expect([await nicknameOf(anonymous), await nicknameOf(linked)]).toEqual(['Anônimo', 'Do Google']);
  });

  it('a mesma conta, ou duas do mesmo tipo, não se escolhem', async () => {
    const [a, b] = [await named(await signUp(), 'Um'.padEnd(4, 'a')), await named(await signUp(), 'Dois')];
    expect(await bench.refusal('POST', 'profile/keep', a, { drop: a.token })).toBe('invalid');
    expect(await bench.refusal('POST', 'profile/keep', a, { drop: b.token })).toBe('invalid');
    expect([await exists(a), await exists(b), await nicknameOf(b)]).toEqual([true, true, 'Dois']);
  });

  it.each(['wipe', 'remove'] as const)('uma falha no meio (%s) não perde o escolhido, e repetir termina', async (what) => {
    const { anonymous, linked } = await pair();
    broken = what;
    expect((await bench.call('POST', 'profile/keep', anonymous, { drop: linked.token })).status).toBe(500);
    expect([await exists(anonymous), await nicknameOf(anonymous)]).toEqual([true, 'Anônimo']);
    // A escolha contrária, com a primeira pela metade, perderia as duas.
    expect(await bench.refusal('POST', 'profile/keep', linked, { drop: anonymous.token })).toBe('conflict');
    expect(await nicknameOf(anonymous)).toBe('Anônimo');
    expect((await bench.call('POST', 'profile/keep', anonymous, { drop: linked.token })).body.nickname).toBe('Anônimo');
    expect([await exists(linked), await nicknameOf(linked)]).toEqual([false, null]);
  });

  it('as duas escolhas ao mesmo tempo: uma das contas sempre fica, inteira', async () => {
    for (let i = 0; i < 5; i++) {
      const { anonymous, linked } = await pair();
      await Promise.all([bench.call('POST', 'profile/keep', anonymous, { drop: linked.token }), bench.call('POST', 'profile/keep', linked, { drop: anonymous.token })]);
      const left = [];
      for (const account of [anonymous, linked]) if (await exists(account)) left.push(await nicknameOf(account));
      expect(left).toHaveLength(1);
      expect(left[0]).not.toBeNull();
    }
  });
});
