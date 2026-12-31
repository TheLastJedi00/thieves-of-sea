import { serverTimeOf } from './schema';
import { SERVER_TIME, type Transport } from './transport';

/**
 * A hora do servidor, medida pela ida e volta das próprias gravações. O erro é no máximo metade da ida e volta mais
 * curta. Tudo em milissegundos, e puro: a hora do aparelho vem de fora.
 */

/** Amostras ao entrar e intervalo entre as seguintes. */
const FIRST_SAMPLES = 5;
export const RESAMPLE_TIME = 5 * 60_000;
/** Correção por segundo, e a partir de quanto ela é de uma vez: o mar não pode saltar. */
export const SLEW = 5;
export const JUMP_FROM = 1000;

/** Uma medida: a diferença entre a hora do servidor e a do aparelho está entre `low` e `high`. */
interface Bounds {
  readonly low: number;
  readonly high: number;
}
const middle = ({ low, high }: Bounds): number => (low + high) / 2;

export class ClockSync {
  /** A diferença era `base` em `at` e caminha até `target`. */
  private base: number;
  private target: number;
  private at: number;
  private sampledAt: number;
  private busy = false;

  /** `path`: onde este cliente pode gravar a hora do servidor. */
  constructor(
    private readonly transport: Pick<Transport, 'read' | 'write' | 'serverOffset'>,
    private readonly path: () => string,
    private readonly deviceNow: () => number,
  ) {
    this.at = this.sampledAt = deviceNow();
    this.base = this.target = transport.serverOffset;
  }

  /** Quanto somar à hora do aparelho agora. */
  get offset(): number {
    const most = (SLEW * Math.max(this.deviceNow() - this.at, 0)) / 1000;
    return this.base + Math.min(Math.max(this.target - this.base, -most), most);
  }

  get serverNow(): number {
    return this.deviceNow() + this.offset;
  }

  /** As primeiras amostras: fica a de ida e volta mais curta, de uma vez, porque ninguém está vendo o mar ainda. */
  async start(): Promise<void> {
    const samples = await this.sample(FIRST_SAMPLES);
    this.set(middle(samples.reduce((best, it) => (it.high - it.low < best.high - best.low ? it : best))));
  }

  /** Chame de tempos em tempos: repete a medida quando é hora. */
  poll(): void {
    if (this.deviceNow() - this.sampledAt >= RESAMPLE_TIME) void this.refresh();
  }

  /** Mede de novo: ao voltar de aba escondida ou de uma queda. Só corrige o que a medida desmente. */
  async refresh(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.sampledAt = this.deviceNow();
    try {
      const [bounds] = await this.sample(1);
      // Uma volta demorada cabe em muitas horas: a que já se tem é melhor que o meio dela.
      if (this.target < bounds.low || this.target > bounds.high) this.aim(middle(bounds));
    } catch {
      // A conexão caiu no meio: mede-se quando ela voltar.
    } finally {
      this.busy = false;
    }
  }

  private async sample(count: number): Promise<Bounds[]> {
    const path = this.path();
    const samples: Promise<Bounds>[] = [];
    for (let i = 0; i < count; i++) {
      const sent = this.deviceNow();
      await this.transport.write({ [path]: SERVER_TIME });
      const back = this.deviceNow();
      // A leitura não conta no tempo: a hora foi gravada antes da confirmação.
      samples.push(this.transport.read(path).then((raw) => {
        const stamp = serverTimeOf(raw);
        if (stamp === null) throw new Error('A hora do servidor não voltou');
        return { low: stamp - back, high: stamp - sent };
      }));
    }
    const all = await Promise.all(samples);
    this.sampledAt = this.deviceNow();
    void this.transport.write({ [path]: null }).catch(() => undefined);
    return all;
  }

  private aim(target: number): void {
    const { offset } = this;
    if (Math.abs(target - offset) > JUMP_FROM) return this.set(target);
    [this.base, this.target, this.at] = [offset, target, this.deviceNow()];
  }

  private set(offset: number): void {
    [this.base, this.target, this.at] = [offset, offset, this.deviceNow()];
  }
}
