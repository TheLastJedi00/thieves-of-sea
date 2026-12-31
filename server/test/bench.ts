import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ApiErrorCode } from '../../src/net/api';
import { VERSION_HEADER } from '../../src/net/api';
import type { Json } from '../../src/net/codec';
import { SCHEMA_VERSION } from '../../src/net/schema';
import { createApp } from '../src/app';
import { servicesFrom, type Services } from '../src/services';

/** A API de pé, num banco só deste arquivo de testes, nos emuladores. */
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!AUTH) throw new Error('Rode com os emuladores: npm test');

export interface Account {
  readonly uid: string;
  readonly token: string;
}
export interface Answer {
  readonly status: number;
  // O teste diz o que espera.
  readonly body: any;
  readonly headers: Headers;
}

const signIn = async (method: string, body: object): Promise<Account> => {
  const response = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${method}?key=teste`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true, ...body }) });
  const { localId, idToken } = (await response.json()) as { localId: string; idToken: string };
  return { uid: localId, token: idToken };
};
export const signUp = (): Promise<Account> => signIn('signUp', {});
export const googleAccount = (sub: string): Promise<Account> =>
  signIn('signInWithIdp', { requestUri: 'http://localhost', postBody: `providerId=google.com&id_token=${encodeURIComponent(JSON.stringify({ sub, email: `${sub}@example.com`, email_verified: true }))}` });

/** Põe as regras do jogo, com os índices, num banco do emulador. */
export async function loadRules(name: string): Promise<void> {
  const url = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}/.settings/rules.json?ns=${name}`;
  const response = await fetch(url, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: readFileSync(new URL('../../firebase/database.rules.json', import.meta.url)) });
  if (!response.ok) throw new Error(`Regras recusadas: ${await response.text()}`);
}

/** Uma conta com apelido, pronta para jogar. */
export async function player(bench: ApiBench, nickname: string): Promise<Account> {
  const account = await signUp();
  await bench.services.vault.write([{ path: `profiles/${account.uid}`, fields: { nickname } }]);
  return account;
}

export class ApiBench {
  /** Quanto o relógio da API está adiantado, em milissegundos. */
  ahead = 0;
  readonly services: Services;
  private server!: Server;
  private url = '';

  private constructor(name: string, change: (services: Services) => Partial<Services>) {
    const services = { ...servicesFrom({ ...process.env, FIREBASE_DATABASE_URL: `http://banco?ns=${name}`, ALLOWED_ORIGINS: 'https://jogo.example' }), now: () => Date.now() + this.ahead };
    this.services = { ...services, ...change(services) };
  }

  static async open(name: string, change: (services: Services) => Partial<Services> = () => ({})): Promise<ApiBench> {
    const bench = new ApiBench(name, change);
    await bench.clear();
    await loadRules(name);
    await new Promise<void>((resolve) => (bench.server = createApp(bench.services).listen(0, () => resolve())));
    bench.url = `http://127.0.0.1:${(bench.server.address() as AddressInfo).port}`;
    return bench;
  }

  close(): void {
    this.server.close();
  }

  async clear(): Promise<void> {
    const { bank } = this.services;
    const all = (await bank.get('', 'shallow=true')) as Record<string, Json> | null;
    await bank.patch(Object.fromEntries(Object.keys(all ?? {}).map((key) => [key, null])));
  }

  async call(method: string, path: string, account: Account | null = null, body?: object, headers: Record<string, string> = {}): Promise<Answer> {
    const response = await fetch(`${this.url}/v1/${path}`, {
      method,
      headers: { [VERSION_HEADER]: String(SCHEMA_VERSION), ...(account && { Authorization: `Bearer ${account.token}` }), ...(body && { 'Content-Type': 'application/json' }), ...headers },
      body: body && JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text && JSON.parse(text), headers: response.headers };
  }

  /** O código do erro, ou `null` se deu certo. */
  async refusal(...request: Parameters<ApiBench['call']>): Promise<ApiErrorCode | null> {
    const { status, body } = await this.call(...request);
    return status < 400 ? null : body.error.code;
  }
}
