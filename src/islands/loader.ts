import type { Island } from '../world/islands';
import type { Land } from '../world/land';
import type { Sheet, SheetSize } from '../world/sheet';
import { WorkQueue, type Work } from '../world/work-queue';
import { groundOf, type Ground } from './ground';
import { RANGES } from './levels';
import { reachOf } from './sight';

/** Formas de uma ilha, da mais fina à mais grossa, e quantas de cada cabem na memória. */
export const FORMS = [
  { nodes: 257, slots: 5 },
  { nodes: 33, slots: 24 },
  { nodes: 17, slots: 48 },
] as const satisfies readonly { nodes: SheetSize; slots: number }[];

/** Quanto uma forma distante passa do alcance antes de sair da memória, para não ficar alternando. */
const SLACK = 1.05;
/** As formas mais simples vêm antes: são rápidas e nunca deixam um buraco. */
const URGENCY = [1, 0.5, 0.25] as const;

/** Uma forma na memória ou a caminho dela. */
export interface Form {
  /** Lugar dela na textura do seu tamanho. */
  readonly slot: number;
  /** Nulo enquanto não fica pronta. */
  ground: Ground | null;
}

/** Uma ilha, vista do olho. */
export interface Seen {
  readonly island: Island;
  /** Distância do olho à costa, em metros; zero sobre a ilha. */
  away: number;
  /** Na ordem de `FORMS`. */
  readonly forms: (Form | null)[];
}

/** Guarda na placa de vídeo o que sai da fila. */
export interface SheetStore {
  put(size: number, slot: number, sheet: Sheet): void;
}

/** Trabalhos da fila: a ilha e a forma. */
interface Job {
  readonly seen: Seen;
  readonly size: number;
}

function* prepare(work: Work<Sheet>): Work<{ sheet: Sheet; ground: Ground }> {
  const sheet = yield* work;
  yield;
  return { sheet, ground: groundOf(sheet) };
}

/**
 * Traz e larga as formas das ilhas conforme o olho anda. As de perto têm a folha inteira; todas as que
 * podem ser vistas têm também as formas distantes, que servem enquanto a mais fina não chega. Os lugares
 * na memória são fixos: ir e voltar não a aumenta.
 */
export class IslandLoader {
  readonly seen: readonly Seen[];
  private readonly free = FORMS.map(({ slots }) => Array.from({ length: slots }, (_, i) => slots - 1 - i));
  private readonly queue: WorkQueue<Job>;
  private readonly jobs = new Map<Seen, readonly Job[]>();

  constructor(
    islands: readonly Island[],
    private readonly land: Pick<Land, 'build' | 'keep' | 'drop'>,
    private readonly store: SheetStore,
    now: () => number,
  ) {
    this.queue = new WorkQueue(now);
    this.seen = islands.map((island) => ({ island, away: Infinity, forms: [null, null, null] }));
    for (const seen of this.seen) this.jobs.set(seen, FORMS.map((_, size) => ({ seen, size })));
  }

  /** Trabalhos na fila. */
  get pending(): number {
    return this.queue.size;
  }

  /** Quantas formas de um tamanho estão na memória ou a caminho dela. */
  held(size: number): number {
    return FORMS[size].slots - this.free[size].length;
  }

  /** Mede as distâncias a partir do olho, pede o que falta e larga o que sobra. */
  look(x: number, z: number): void {
    for (const seen of this.seen) {
      const { island } = seen;
      seen.away = Math.max(0, Math.hypot(x - island.x, z - island.z) - island.radius);
      const reach = reachOf(island);
      this.want(seen, 0, seen.away < RANGES.sheet, seen.away > RANGES.drop);
      this.want(seen, 1, seen.away < Math.min(RANGES.second, reach), seen.away > SLACK * Math.min(RANGES.second, reach));
      this.want(seen, 2, seen.away < reach, seen.away > SLACK * reach);
    }
  }

  /** Trabalha na fila por até `budget` milissegundos. */
  run(budget: number): void {
    this.queue.run(budget);
  }

  /** Monta já a ilha mais próxima: no começo e nos saltos, quando se chega ao lado dela. */
  settle(): void {
    const nearest = this.seen.reduce((a, b) => (b.away < a.away ? b : a));
    for (const job of this.jobs.get(nearest)!) this.queue.finish(job);
  }

  private want(seen: Seen, size: number, wanted: boolean, spare: boolean): void {
    if (seen.forms[size]) {
      if (spare) this.release(seen, size);
      else if (!seen.forms[size].ground) this.queue.prioritize(this.jobOf(seen, size), seen.away * URGENCY[size]);
      return;
    }
    if (!wanted) return;
    if (this.free[size].length === 0 && !this.makeRoom(size, seen.away)) return;
    const form: Form = { slot: this.free[size].pop()!, ground: null };
    seen.forms[size] = form;
    this.queue.add(this.jobOf(seen, size), prepare(this.land.build(seen.island, FORMS[size].nodes)), seen.away * URGENCY[size], ({ sheet, ground }) => {
      this.store.put(size, form.slot, sheet);
      if (size === 0) this.land.keep(sheet);
      form.ground = ground;
    });
  }

  private jobOf(seen: Seen, size: number): Job {
    return this.jobs.get(seen)![size];
  }

  /** Larga a forma mais distante, se ela estiver além de `away`. */
  private makeRoom(size: number, away: number): boolean {
    let farthest: Seen | null = null;
    for (const seen of this.seen) if (seen.forms[size] && seen.away > (farthest?.away ?? away)) farthest = seen;
    if (!farthest) return false;
    this.release(farthest, size);
    return true;
  }

  private release(seen: Seen, size: number): void {
    const form = seen.forms[size]!;
    this.queue.cancel(this.jobOf(seen, size));
    if (size === 0 && form.ground) this.land.drop(seen.island);
    this.free[size].push(form.slot);
    seen.forms[size] = null;
  }
}
