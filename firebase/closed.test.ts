import { beforeAll, expect, it } from 'vitest';
import { RulesBench } from './bench';

let bench: RulesBench;
beforeAll(async () => {
  bench = await RulesBench.open('fechado');
});

it('fora do que está previsto, tudo é negado, com ou sem conta', async () => {
  for (const uid of [null, 'u0']) {
    for (const path of ['', 'qualquer', 'm', 't', 'on', 'off', 'slots', 'codes', 'limits']) {
      expect(await bench.reads(uid, path), `ler ${path}`).toBe(false);
      if (path) expect(await bench.writes(uid, { [path]: 1 }), `gravar ${path}`).toBe(false);
    }
  }
});

it('o Firestore nega tudo ao cliente', async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  for (const path of ['profiles/u0', 'wallets/u0', 'wallets/u0/ledger/x', 'sales/abcdefghijkl:1', 'missions/abcdefghijkl', 'outra/x']) {
    const url = `http://${host}/v1/projects/demo-thieves/databases/(default)/documents/${path}`;
    expect((await fetch(url)).status, path).toBe(403);
    expect((await fetch(url, { method: 'PATCH', body: '{"fields":{}}' })).status, path).toBe(403);
  }
});
