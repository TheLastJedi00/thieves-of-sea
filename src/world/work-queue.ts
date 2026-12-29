/** Trabalho em fatias: cada `yield` é um lugar onde ele pode parar e continuar no quadro seguinte. */
export type Work<T> = Generator<void, T, void>;

/** Faz o trabalho inteiro de uma vez. */
export function finish<T>(work: Work<T>): T {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

interface Job {
  readonly work: Work<unknown>;
  readonly done: (result: never) => void;
  priority: number;
}

/**
 * Fila de trabalhos longos, feitos aos poucos: a cada quadro, `run` avança o de menor prioridade até o
 * tempo acabar. A chave diz de que trabalho se fala; `now` dá a hora em milissegundos.
 */
export class WorkQueue<K> {
  private readonly jobs = new Map<K, Job>();
  private readonly now: () => number;

  constructor(now: () => number) {
    this.now = now;
  }

  get size(): number {
    return this.jobs.size;
  }

  has(key: K): boolean {
    return this.jobs.has(key);
  }

  /** Põe um trabalho na fila, no lugar do que houver com a mesma chave. Os de menor `priority` vêm antes. */
  add<T>(key: K, work: Work<T>, priority: number, done: (result: T) => void): void {
    this.cancel(key);
    this.jobs.set(key, { work, done, priority });
  }

  /** Muda a vez de um trabalho, que continua de onde parou. */
  prioritize(key: K, priority: number): void {
    const job = this.jobs.get(key);
    if (job) job.priority = priority;
  }

  /** Desiste de um trabalho: `done` não é chamado. */
  cancel(key: K): void {
    const job = this.jobs.get(key);
    if (!job) return;
    this.jobs.delete(key);
    job.work.return(undefined);
  }

  /**
   * Trabalha por até `budget` milissegundos. Para antes, se a fatia seguinte, igual à mais longa deste
   * quadro, não coubesse; mas sempre faz ao menos uma, para a fila andar em qualquer aparelho.
   */
  run(budget: number): void {
    if (this.jobs.size === 0) return;
    const start = this.now();
    let at = start;
    let longest = 0;
    do {
      this.advance(this.next());
      const after = this.now();
      longest = Math.max(longest, after - at);
      at = after;
    } while (this.jobs.size > 0 && at - start < budget && at - start + longest <= budget);
  }

  /** Termina já um trabalho, se ele estiver na fila. */
  finish(key: K): void {
    while (this.jobs.has(key)) this.advance(key);
  }

  private next(): K {
    let first: K | undefined;
    let lowest = Infinity;
    for (const [key, { priority }] of this.jobs) {
      if (first !== undefined && priority >= lowest) continue;
      [first, lowest] = [key, priority];
    }
    return first!;
  }

  private advance(key: K): void {
    const { work, done } = this.jobs.get(key)!;
    const step = work.next();
    if (!step.done) return;
    this.jobs.delete(key);
    done(step.value as never);
  }
}
