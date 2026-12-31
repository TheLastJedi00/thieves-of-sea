import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const folder = mkdtempSync(join(tmpdir(), 'deploy-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const SECRET = 'CHAVE-QUE-NAO-PODE-VAZAR';
const account = { type: 'service_account', project_id: 'mar', client_email: 'deploy@mar.example', private_key: SECRET };
const config = { apiKey: 'a', authDomain: 'mar.firebaseapp.com', databaseURL: 'https://mar-default-rtdb.firebaseio.com', projectId: 'mar', appId: '1' };
const READY = { FIREBASE_DEPLOY_ACCOUNT: JSON.stringify(account), FIREBASE_PROJECT_ID: 'mar', VITE_FIREBASE_CONFIG: JSON.stringify(config), VITE_API_URL: 'https://mar-api.vercel.app' };

let runs = 0;
function check(change: Partial<Record<keyof typeof READY, string>>) {
  const output = join(folder, `${runs++}.txt`);
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(import.meta.dirname, 'deploy-config.mjs')], { encoding: 'utf8', env: { ...READY, ...change, GITHUB_OUTPUT: output } });
  return { status, log: stdout + stderr, ready: readFileSync(output, 'utf8').trim() };
}

describe('configuração do deploy', () => {
  it('com tudo no lugar, publica', () => {
    expect(check({})).toEqual({ status: 0, log: '', ready: 'ready=true' });
  });

  it.each(Object.keys(READY) as (keyof typeof READY)[])('sem %s, pula com um aviso, sem falhar', (name) => {
    const { status, log, ready } = check({ [name]: '' });
    expect([status, ready]).toEqual([0, 'ready=false']);
    expect(log).toMatch(/^::warning /);
    expect(log).toContain(name);
  });

  it.each([
    ['chave cortada', { FIREBASE_DEPLOY_ACCOUNT: READY.FIREBASE_DEPLOY_ACCOUNT.slice(0, -4) }],
    ['texto que não é JSON', { FIREBASE_DEPLOY_ACCOUNT: SECRET }],
    ['chave de outro projeto', { FIREBASE_DEPLOY_ACCOUNT: JSON.stringify({ ...account, project_id: 'outro' }) }],
    ['jogo de outro projeto', { VITE_FIREBASE_CONFIG: JSON.stringify({ ...config, projectId: 'outro' }) }],
    ['jogo sem o banco', { VITE_FIREBASE_CONFIG: JSON.stringify({ ...config, databaseURL: undefined }) }],
    ['API com barra no fim', { VITE_API_URL: 'https://mar-api.vercel.app/' }],
    ['API sem https', { VITE_API_URL: 'http://mar-api.vercel.app' }],
    ['API fora do que o Hosting permite', { VITE_API_URL: 'https://api.example' }],
  ])('%s: falha, sem mostrar a chave', (_name, change) => {
    const { status, log, ready } = check(change);
    expect([status, ready]).toEqual([1, 'ready=false']);
    expect(log).toMatch(/^::error /);
    expect(log).not.toContain(SECRET.slice(0, 8));
  });
});
