import { expect, it } from 'vitest';
import type { Accounts, Rival } from '../net/accounts';
import type { ProfileReply } from '../net/api';
import { linkGoogle, type Choice } from './progress';

const profile = (nickname: string | null): ProfileReply => ({ nickname, lastShip: null, createdAt: null, updatedAt: null, wallet: { gold: 0, owned: [], livery: '0.0.0.0.0', outfit: 0 } });

/** Duas contas, e o que se pediu, na ordem. `fail`: o que falha uma vez. */
function bench(mine: string | null, theirs: string | null, fail?: 'keep' | 'claim' | 'adopt') {
  const log: string[] = [];
  let broken = fail;
  const run = async (what: string, name: typeof broken): Promise<void> => {
    if (broken === name) {
      broken = undefined;
      throw new Error(`Falha provocada: ${name}`);
    }
    log.push(what);
  };
  const rival: Rival = { google: 'ana@exemplo', token: async () => 'google', adopt: () => run('adota', 'adopt'), claim: () => run('vincula', 'claim'), dismiss: () => void log.push('solta') };
  const accounts = { token: async () => 'anônima', linkGoogle: async () => rival } as Partial<Accounts> as Accounts;
  const api = {
    profile: async () => profile(mine),
    profileOf: async () => profile(theirs),
    keep: async (drop: string, token = 'anônima') => {
      await run(`fica ${token}, some ${drop}`, 'keep');
      return profile(token === 'google' ? theirs : mine);
    },
  };
  return { log, link: () => linkGoogle(accounts, api) };
}

it('com progresso nos dois, nada muda antes da escolha', async () => {
  const { log, link } = bench('Ana', 'Ana do Mar');
  const choice = (await link()) as Choice;
  expect([choice.mine.nickname, choice.theirs.nickname, log]).toEqual(['Ana', 'Ana do Mar', []]);
});

it('ficar com o deste navegador apaga o do Google e só então vincula', async () => {
  const { log, link } = bench('Ana', 'Ana do Mar');
  await ((await link()) as Choice).keepMine();
  expect(log).toEqual(['fica anônima, some google', 'vincula']);
});

it('ficar com o do Google apaga o deste navegador e só então troca de conta', async () => {
  const { log, link } = bench('Ana', 'Ana do Mar');
  await ((await link()) as Choice).keepTheirs();
  expect(log).toEqual(['fica google, some anônima', 'adota']);
});

it('uma falha no meio não troca a escolha, e repeti-la a termina', async () => {
  for (const fail of ['keep', 'claim'] as const) {
    const { log, link } = bench('Ana', 'Ana do Mar', fail);
    const choice = (await link()) as Choice;
    await expect(choice.keepMine()).rejects.toThrow(fail);
    await choice.keepMine();
    expect(log.at(-1)).toBe('vincula');
    expect(log.some((it) => it.startsWith('fica google'))).toBe(false);
  }
});

it('sem progresso de um dos lados, fica o outro, sem perguntar', async () => {
  const empty = bench('Ana', null);
  expect(await empty.link()).toBe('linked');
  expect(empty.log).toEqual(['fica anônima, some google', 'vincula']);
  const fresh = bench(null, 'Ana do Mar');
  expect(await fresh.link()).toBe('switched');
  expect(fresh.log).toEqual(['fica google, some anônima', 'adota']);
});
