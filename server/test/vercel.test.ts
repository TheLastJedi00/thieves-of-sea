import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { SCHEMA_VERSION } from '../../src/net/schema';
import { loadRules } from './bench';

/** O que se entrega à Vercel (`build-vercel.mjs`), rodado como ela o roda: importa a função e lhe passa os pedidos. */
const folder = mkdtempSync(join(tmpdir(), 'vercel-'));
const api = join(folder, 'functions/index.func');
const url = 'http://127.0.0.1:3919';
const read = (path: string) => JSON.parse(readFileSync(join(folder, path), 'utf8'));
let child: ChildProcess;

beforeAll(async () => {
  await loadRules('vercel');
  execFileSync(process.execPath, [join(import.meta.dirname, '../build-vercel.mjs'), folder]);
  const { handler } = read('functions/index.func/.vc-config.json');
  const launcher = `import { createServer } from 'node:http';
    const { default: app } = await import(${JSON.stringify(pathToFileURL(join(api, handler)).href)});
    createServer(app).listen(3919, '127.0.0.1', () => console.log('pronto'));`;
  child = spawn(process.execPath, ['--input-type=module', '--eval', launcher], { cwd: api, env: { ...process.env, VERCEL: '1', FIREBASE_DATABASE_URL: 'http://banco?ns=vercel' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((resolve, reject) => {
    child.stdout!.once('data', () => resolve());
    child.once('exit', (code) => reject(new Error(`A função caiu ao acordar: ${code}`)));
  });
});
afterAll(async () => {
  const gone = new Promise((resolve) => child.once('exit', resolve));
  child.kill();
  await gone;
  rmSync(folder, { recursive: true, force: true });
});

it('descreve uma função só, que recebe todos os endereços', () => {
  expect(read('config.json')).toEqual({ version: 3, routes: [{ src: '/(.*)', dest: '/' }] });
  expect(read('functions/index.func/.vc-config.json')).toMatchObject({ handler: 'index.js', launcherType: 'Nodejs', runtime: expect.stringMatching(/^nodejs\d+\.x$/) });
});

it('a função exporta a API e não abre porta por conta própria', async () => {
  expect(await (await fetch(`${url}/v1/health`)).json()).toEqual({ sea: 'open', version: SCHEMA_VERSION });
  expect((await fetch(`${url}/v1/profile`)).status).toBe(401);
  await expect(fetch('http://127.0.0.1:3000/v1/health')).rejects.toThrow();
});
