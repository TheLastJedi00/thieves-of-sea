import { Refusal } from './errors';

/**
 * O Firestore por REST. O cliente dele no Admin SDK gasta sozinho mais de 0,3 s de CPU ao carregar, e não se empacota;
 * aqui bastam ler, gravar, criar, listar e mudar o que se leu.
 */
type Value = string | number | boolean | null;
export type Doc = Readonly<Record<string, Value>>;
/** Muda só estes campos do documento, ou o apaga com `null`. */
export interface Edit {
  readonly path: string;
  readonly fields: Doc | null;
}

const TIMEOUT = 10_000;
/** Quantas vezes se recomeça uma mudança disputada, e a espera sorteada entre elas, em milissegundos. */
const ATTEMPTS = 6;
const [LEAST_WAIT, MOST_WAIT] = [30, 200];
/** O Firestore aceita até 500 gravações juntas. */
export const MAX_WRITES = 500;
/** Como ele diz que um documento já não é o que se leu. */
const OUTRUN = ['FAILED_PRECONDITION', 'ALREADY_EXISTS', 'NOT_FOUND', 'ABORTED'];

const encode = (value: Value): object => {
  if (value === null) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  return typeof value === 'boolean' ? { booleanValue: value } : Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
};
const decode = (raw: Record<string, unknown>): Value => ('integerValue' in raw ? Number(raw.integerValue) : 'nullValue' in raw ? null : ((raw.stringValue ?? raw.booleanValue ?? raw.doubleValue ?? null) as Value));

interface Found {
  readonly found?: { readonly name: string; readonly updateTime: string; readonly fields?: Record<string, Record<string, unknown>> };
}
/** Um documento como se leu, com a hora da última mudança, que diz se ele ainda é o mesmo. */
interface Read {
  readonly doc: Doc | null;
  readonly updateTime: string | null;
}

export class Vault {
  constructor(
    /** Endereço da API e nome do banco: `projects/…/databases/(default)/documents`. */
    private readonly host: string,
    private readonly root: string,
    private readonly token: () => Promise<string>,
  ) {}

  async read(path: string): Promise<Doc | null> {
    return (await this.readAll([path]))[0];
  }

  /** Vários de uma viagem só, na ordem pedida. */
  async readAll(paths: readonly string[]): Promise<(Doc | null)[]> {
    return (await this.fetchAll(paths)).map(({ doc }) => doc);
  }

  /**
   * Muda documentos a partir do que há neles, todos juntos ou nenhum. Os que se leram e se gravam não podem ter mudado
   * no meio: se mudaram, lê de novo e recomeça. São duas viagens, e não as três de uma transação do Firestore.
   */
  async transact<T>(paths: readonly string[], change: (docs: (Doc | null)[]) => { readonly result: T; readonly edits: readonly Edit[] }): Promise<T> {
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, LEAST_WAIT + Math.random() * (MOST_WAIT - LEAST_WAIT)));
      const reads = await this.fetchAll(paths);
      const { result, edits } = change(reads.map(({ doc }) => doc));
      if (edits.length === 0) return result;
      const writes = edits.map((edit) => {
        const read = reads[paths.indexOf(edit.path)];
        return { ...this.writeOf(edit), ...(read && { currentDocument: read.updateTime ? { updateTime: read.updateTime } : { exists: false } }) };
      });
      const response = await this.ask(':commit', { writes }, [400, 404, 409]);
      if (response.ok) return result;
      const text = await response.text();
      if (!OUTRUN.some((status) => text.includes(status))) throw new Error(`Firestore, :commit: ${response.status} ${text}`);
    }
    throw new Refusal('busy', 1);
  }

  /** Os caminhos de tudo o que há numa coleção. */
  async list(collection: string, page = 300): Promise<string[]> {
    const paths: string[] = [];
    let next = '';
    do {
      const reply = (await (await this.ask(`/${collection}?pageSize=${page}&mask.fieldPaths=__name__${next && `&pageToken=${encodeURIComponent(next)}`}`)).json()) as { documents?: { name: string }[]; nextPageToken?: string };
      paths.push(...(reply.documents ?? []).map(({ name }) => name.slice(this.root.length + 1)));
      next = reply.nextPageToken ?? '';
    } while (next);
    return paths;
  }

  /** Grava tudo junto, ou nada. */
  async write(edits: readonly Edit[]): Promise<void> {
    await this.ask(':commit', { writes: edits.map((edit) => this.writeOf(edit)) });
  }

  /** Falso se o documento já existe. */
  async create(path: string, fields: Doc): Promise<boolean> {
    return (await this.ask(':commit', { writes: [{ ...this.update(path, fields), currentDocument: { exists: false } }] }, [409])).ok;
  }

  private async fetchAll(paths: readonly string[]): Promise<Read[]> {
    const names = paths.map((path) => this.nameOf(path));
    const replies = (await (await this.ask(':batchGet', { documents: names })).json()) as Found[];
    // As respostas vêm em qualquer ordem.
    const found = new Map(replies.flatMap(({ found: it }) => (it ? [[it.name, it] as const] : [])));
    return names.map((name) => {
      const it = found.get(name);
      return { doc: it ? Object.fromEntries(Object.entries(it.fields ?? {}).map(([key, raw]) => [key, decode(raw)])) : null, updateTime: it?.updateTime ?? null };
    });
  }

  private writeOf({ path, fields }: Edit): object {
    return fields === null ? { delete: this.nameOf(path) } : { ...this.update(path, fields), updateMask: { fieldPaths: Object.keys(fields) } };
  }

  private update(path: string, fields: Doc): object {
    return { update: { name: this.nameOf(path), fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, encode(value)])) } };
  }

  private nameOf(path: string): string {
    return `${this.root}/${path}`;
  }

  /** Sem corpo, é uma leitura. */
  private async ask(verb: string, body?: object, expected: readonly number[] = []): Promise<Response> {
    const response = await fetch(`${this.host}/v1/${this.root}${verb}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${await this.token()}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (response.ok || expected.includes(response.status)) return response;
    // A cota dele é por dia.
    if (response.status === 429) throw new Refusal('sea-closed', undefined, 'O mar fechou por hoje. Volte amanhã.');
    if (response.status === 409 || response.status === 503) throw new Refusal('busy', 1);
    throw new Error(`Firestore, ${verb}: ${response.status} ${await response.text()}`);
  }
}
