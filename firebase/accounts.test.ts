import { expect, it } from 'vitest';
import { ROOT } from '../src/net/schema';
import { openAccounts } from '../src/net/firebase';
import { SERVER_TIME } from '../src/net/transport';
import { RulesBench } from './bench';

// A janela do Google só abre num navegador: a escolha entre as contas se prova em `src/lobby/progress.test.ts`.
it('conta anônima, que se guarda, e conexões que as regras reconhecem, uma de cada vez', async () => {
  const bench = await RulesBench.open('contas');
  await bench.clear();
  const accounts = openAccounts({ apiKey: 'demo', projectId: 'demo-thieves', databaseURL: `http://${bench.host}:${bench.port}?ns=${bench.name}` });
  expect(() => accounts.uid).toThrow();
  await accounts.signIn();
  const { uid } = accounts;
  await accounts.signIn();
  expect([accounts.uid, accounts.google]).toEqual([uid, null]);
  expect(JSON.parse(Buffer.from((await accounts.token()).split('.')[1], 'base64url').toString())).toMatchObject({ user_id: uid });

  const crew = 'crew00000000';
  await bench.put({ [ROOT.crew(crew).path]: ROOT.crew(crew).write({ code: 'ABCDEF', ship: 'sloop', captain: uid, createdAt: Date.now(), members: { [uid]: { nickname: 'Ana', place: 0, joinedAt: Date.now() } }, sailing: null }) });
  for (const name of ['a', 'b']) {
    const link = await accounts.connect();
    const { path } = ROOT.presence(crew, 0, name);
    await link.onDisconnect({ [path]: null });
    await link.write({ [path]: SERVER_TIME });
    expect(ROOT.crew(crew).read(await link.read(ROOT.crew(crew).path))?.captain).toBe(uid);
    link.close();
    await expect.poll(() => bench.peek(path)).toBeNull();
  }

  await accounts.forget();
  await accounts.signIn();
  expect(accounts.uid).not.toBe(uid);
});
