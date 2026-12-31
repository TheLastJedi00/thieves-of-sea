import type { NodeRef } from './schema';
import { isTimely } from './schema';
import type { Changes, Transport } from './transport';

/** A ligação de uma sessão com o banco: grava sem esperar e guarda o que chegou de cada nó. */
export class Wire {
  /** Sobe a cada valor que muda: quem guarda contas feitas sabe quando refazê-las. */
  version = 0;
  /** O que chegou com um instante ainda no futuro. */
  readonly early = new Set<{ settle(): void }>();

  constructor(
    readonly transport: Transport,
    /** Instante no relógio do mar. */
    readonly now: () => number,
  ) {}

  /** Grava sem esperar. Verdadeiro se o servidor aceitou. */
  async write(changes: Changes): Promise<boolean> {
    if (Object.keys(changes).length === 0) return true;
    try {
      await this.transport.write(changes);
      return true;
    } catch {
      // Recusado ou encerrado: quem escuta já voltou a ver o que há no banco.
      return false;
    }
  }

  settle(): void {
    for (const topic of [...this.early]) topic.settle();
  }
}

export interface TopicOptions<T> {
  /** O valor mudou. `first`: é o primeiro desde que se passou a escutar. */
  changed?(value: T | null, before: T | null, first: boolean): void;
  /** O instante do valor: no futuro, ele espera. */
  instantOf?(value: T): number;
}

/** Um nó que se pode escutar ou não. Sem escutar, fica o último valor. */
export class Topic<T> {
  value: T | null = null;
  private stop: (() => void) | null = null;
  private first = true;
  private waiting: T | null = null;
  private arrived: () => void = () => undefined;
  /** Cumpre-se com o primeiro valor. */
  readonly ready = new Promise<void>((resolve) => (this.arrived = resolve));

  constructor(
    private readonly wire: Wire,
    readonly ref: Pick<NodeRef<T>, 'path' | 'read'>,
    private readonly options: TopicOptions<T> = {},
  ) {}

  get listening(): boolean {
    return this.stop !== null;
  }

  listen(on: boolean): void {
    if (on === this.listening) return;
    if (on) {
      this.first = true;
      this.stop = this.wire.transport.watch(this.ref.path, (raw) => this.hear(raw));
    } else {
      this.stop?.();
      this.stop = null;
    }
  }

  settle(): void {
    const { waiting } = this;
    if (waiting === null || !isTimely(this.options.instantOf!(waiting), this.wire.now())) return;
    this.take(waiting);
  }

  private hear(raw: unknown): void {
    const value = this.ref.read(raw);
    // Dado estranho não vale como vazio: fica o que havia.
    if (value !== null || raw === null) {
      if (value !== null && this.options.instantOf && !isTimely(this.options.instantOf(value), this.wire.now())) {
        this.waiting = value;
        this.wire.early.add(this);
      } else this.take(value);
    }
    this.arrived();
  }

  private take(value: T | null): void {
    const [before, first] = [this.value, this.first];
    this.waiting = null;
    this.wire.early.delete(this);
    this.value = value;
    this.first = false;
    this.wire.version++;
    this.options.changed?.(value, before, first);
  }
}
