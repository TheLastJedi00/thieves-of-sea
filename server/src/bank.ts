import type { Json } from '../../src/net/codec';
import type { NodeRef } from '../../src/net/schema';
import type { Changes } from '../../src/net/transport';
import { Refusal } from './errors';

/** Quantas vezes se tenta mudar um nó disputado, e a espera sorteada entre elas, em milissegundos. */
const ATTEMPTS = 5;
const [LEAST_WAIT, MOST_WAIT] = [50, 250];
const TIMEOUT = 10_000;
/** Cota do plano esgotada, e banco desligado. */
const EXHAUSTED = [402, 423];

export interface Outcome<T> {
  /** O que ficou no nó. */
  readonly value: T | null;
  /** Falso se `change` desistiu. */
  readonly changed: boolean;
}

/**
 * O RTDB por REST: não gasta conexão. Nada aqui passa pelas regras. Muda um nó disputado com ETag: se outro gravou
 * antes, lê de novo e recomeça.
 */
export class Bank {
  constructor(
    /** Endereço de um caminho. */
    private readonly urlOf: (path: string, query: string) => string,
    private readonly token: () => Promise<string>,
    private readonly random: () => number = Math.random,
  ) {}

  /** `query`: sem o `?`. */
  async get(path: string, query = ''): Promise<Json> {
    return (await this.ask('GET', path, { query })).json() as Promise<Json>;
  }

  async read<T>(node: Pick<NodeRef<T>, 'path' | 'read'>): Promise<T | null> {
    return node.read(await this.get(node.path));
  }

  /** Grava vários caminhos juntos, sem condição. */
  async patch(changes: Changes): Promise<void> {
    if (Object.keys(changes).length > 0) await this.ask('PATCH', '', { body: changes, query: 'print=silent' });
  }

  /** Muda um nó a partir do que há nele. `change` desiste com `undefined`, e apaga com `null`. */
  async transact<T>(node: NodeRef<T>, change: (value: T | null) => T | null | undefined | Promise<T | null | undefined>): Promise<Outcome<T>> {
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, LEAST_WAIT + this.random() * (MOST_WAIT - LEAST_WAIT)));
      const response = await this.ask('GET', node.path, { headers: { 'X-Firebase-ETag': 'true' } });
      const etag = response.headers.get('etag')!;
      const raw = (await response.json()) as Json;
      const value = node.read(raw);
      // Um dado estranho não vale como vazio: gravar por cima o perderia.
      if (value === null && raw !== null) throw new Error(`Dado que não se lê em ${node.path}`);
      const next = await change(value);
      if (next === undefined) return { value, changed: false };
      const { status } = await this.ask('PUT', node.path, { body: next === null ? null : node.write(next), headers: { 'if-match': etag }, expected: [412] });
      if (status !== 412) return { value: next, changed: true };
    }
    throw new Refusal('busy', 1);
  }

  private async ask(method: string, path: string, { query = '', body, headers = {}, expected = [] }: { query?: string; body?: Json | Changes; headers?: Record<string, string>; expected?: readonly number[] }): Promise<Response> {
    const response = await fetch(this.urlOf(path, query), {
      method,
      headers: { Authorization: `Bearer ${await this.token()}`, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (response.ok || expected.includes(response.status)) return response;
    if (EXHAUSTED.includes(response.status)) throw new Refusal('sea-closed');
    if (response.status === 429 || response.status === 503) throw new Refusal('busy', 5);
    throw new Error(`RTDB, ${method} ${path}: ${response.status} ${await response.text()}`);
  }
}
