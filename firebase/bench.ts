import { readFileSync } from 'node:fs';
import type { Json } from '../src/net/codec';
import type { Changes } from '../src/net/transport';

/** Um banco só para um arquivo de testes, nos emuladores, com as regras do repositório. */
const HOST = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if (!HOST) throw new Error('Rode com os emuladores: npm run test:rules');
const [address, port] = HOST.split(':');
const RULES = readFileSync(new URL('./database.rules.json', import.meta.url), 'utf8');
const OWNER = { Authorization: 'Bearer owner' };

const base64 = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');
/** Um token sem assinatura, que só o emulador aceita. */
function tokenOf(uid: string): string {
  const now = Math.floor(Date.now() / 1000);
  return `${base64({ alg: 'none', type: 'JWT' })}.${base64({ iss: 'https://securetoken.google.com/demo-thieves', aud: 'demo-thieves', sub: uid, user_id: uid, iat: now, auth_time: now, exp: now + 3600 })}.`;
}

export class RulesBench {
  readonly host = address;
  readonly port = Number(port);

  private constructor(readonly name: string) {}

  static async open(name: string, rules = RULES): Promise<RulesBench> {
    const bench = new RulesBench(name);
    const response = await fetch(bench.url('.settings/rules'), { method: 'PUT', headers: OWNER, body: rules });
    if (!response.ok) throw new Error(`Regras inválidas: ${await response.text()}`);
    return bench;
  }

  /** Grava sem passar pelas regras, como a API. */
  async put(changes: Changes): Promise<void> {
    const response = await fetch(this.url(''), { method: 'PATCH', headers: OWNER, body: JSON.stringify(changes) });
    if (!response.ok) throw new Error(await response.text());
  }

  async clear(): Promise<void> {
    await fetch(this.url(''), { method: 'DELETE', headers: OWNER });
  }

  async peek(path: string): Promise<Json> {
    return (await fetch(this.url(path), { headers: OWNER })).json() as Promise<Json>;
  }

  /** Se as regras deixam esta conta ler o caminho. `null`: ninguém. */
  async reads(uid: string | null, path: string): Promise<boolean> {
    return this.verdict(await fetch(this.url(path, uid)));
  }

  /** Se as regras deixam esta conta gravar os valores, juntos. */
  async writes(uid: string | null, changes: Changes): Promise<boolean> {
    return this.verdict(await fetch(this.url('', uid), { method: 'PATCH', body: JSON.stringify(changes) }));
  }

  private async verdict(response: Response): Promise<boolean> {
    if (response.ok) return true;
    const text = await response.text();
    if (response.status === 401 && /permission.denied/i.test(text)) return false;
    throw new Error(`${response.status}: ${text}`);
  }

  private url(path: string, uid?: string | null): string {
    return `http://${HOST}/${path}.json?ns=${this.name}${uid ? `&auth=${tokenOf(uid)}` : ''}`;
  }
}
