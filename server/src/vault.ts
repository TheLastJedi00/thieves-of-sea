import { Refusal } from './errors';

/**
 * O Firestore por REST. O cliente dele no Admin SDK gasta sozinho mais de 0,3 s de CPU ao carregar, e não se empacota;
 * aqui bastam ler, gravar e criar.
 */
type Value = string | number | boolean | null;
export type Doc = Readonly<Record<string, Value>>;
/** Muda só estes campos do documento, ou o apaga com `null`. */
export interface Edit {
  readonly path: string;
  readonly fields: Doc | null;
}

const TIMEOUT = 10_000;

const encode = (value: Value): object => {
  if (value === null) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  return typeof value === 'boolean' ? { booleanValue: value } : Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
};
const decode = (raw: Record<string, unknown>): Value => ('integerValue' in raw ? Number(raw.integerValue) : 'nullValue' in raw ? null : ((raw.stringValue ?? raw.booleanValue ?? raw.doubleValue ?? null) as Value));

interface Found {
  readonly found?: { readonly fields?: Record<string, Record<string, unknown>> };
}

export class Vault {
  constructor(
    /** Endereço da API e nome do banco: `projects/…/databases/(default)/documents`. */
    private readonly host: string,
    private readonly root: string,
    private readonly token: () => Promise<string>,
  ) {}

  async read(path: string): Promise<Doc | null> {
    const [{ found }] = (await (await this.ask(':batchGet', { documents: [this.nameOf(path)] })).json()) as [Found];
    return found ? Object.fromEntries(Object.entries(found.fields ?? {}).map(([key, raw]) => [key, decode(raw)])) : null;
  }

  /** Grava tudo junto, ou nada. */
  async write(edits: readonly Edit[]): Promise<void> {
    const writes = edits.map(({ path, fields }) => (fields === null ? { delete: this.nameOf(path) } : { ...this.update(path, fields), updateMask: { fieldPaths: Object.keys(fields) } }));
    await this.ask(':commit', { writes });
  }

  /** Falso se o documento já existe. */
  async create(path: string, fields: Doc): Promise<boolean> {
    return (await this.ask(':commit', { writes: [{ ...this.update(path, fields), currentDocument: { exists: false } }] }, [409])).ok;
  }

  private update(path: string, fields: Doc): object {
    return { update: { name: this.nameOf(path), fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, encode(value)])) } };
  }

  private nameOf(path: string): string {
    return `${this.root}/${path}`;
  }

  private async ask(verb: string, body: object, expected: readonly number[] = []): Promise<Response> {
    const response = await fetch(`${this.host}/v1/${this.root}${verb}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await this.token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (response.ok || expected.includes(response.status)) return response;
    // A cota dele é por dia.
    if (response.status === 429) throw new Refusal('sea-closed', undefined, 'O mar fechou por hoje. Volte amanhã.');
    if (response.status === 409 || response.status === 503) throw new Refusal('busy', 1);
    throw new Error(`Firestore, ${verb}: ${response.status} ${await response.text()}`);
  }
}
