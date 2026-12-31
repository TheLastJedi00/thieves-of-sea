import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { VERSION_HEADER } from '../../src/net/api';
import { SCHEMA_VERSION } from '../../src/net/schema';
import { loadRules, signUp } from './bench';

/** A API como a Vercel a roda: empacotada, com o código do jogo dentro. */
const folder = mkdtempSync(join(tmpdir(), 'api-'));
const url = 'http://127.0.0.1:3917/v1';
let child: ChildProcess;

beforeAll(async () => {
  await loadRules('pacote');
  execFileSync(process.execPath, [join(import.meta.dirname, '../build.mjs'), folder]);
  writeFileSync(join(folder, 'package.json'), '{"type":"module"}');
  child = spawn(process.execPath, [join(folder, 'index.js')], { env: { ...process.env, PORT: '3917', FIREBASE_DATABASE_URL: 'http://banco?ns=pacote' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((resolve) => child.stdout!.once('data', () => resolve()));
});
afterAll(async () => {
  const gone = new Promise((resolve) => child.once('exit', resolve));
  child.kill();
  await gone;
  rmSync(folder, { recursive: true, force: true });
});

it('responde fora do repositório, sem node_modules por perto', async () => {
  expect(await (await fetch(`${url}/health`)).json()).toEqual({ sea: 'open', version: SCHEMA_VERSION });
  // Conferir o token carrega o Admin SDK.
  const refused = await fetch(`${url}/profile`, { headers: { Authorization: 'Bearer x.y.z' } });
  expect([refused.status, await refused.json()]).toMatchObject([401, { error: { code: 'signed-out' } }]);
});

it('zarpa: a matemática do mar e o mapa do jogo estão no pacote', async () => {
  const { token } = await signUp();
  const ask = async (method: string, path: string, body?: object) => {
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', [VERSION_HEADER]: String(SCHEMA_VERSION) };
    return (await fetch(`${url}/${path}`, { method, headers, body: body && JSON.stringify(body) })).json();
  };
  await ask('PUT', 'profile', { nickname: 'Ana' });
  const { code } = await ask('POST', 'crews', { ship: 'sloop' });
  expect(await ask('POST', `crews/${code}/sail`)).toMatchObject({ code, sailing: { slot: expect.any(Number) } });
});
