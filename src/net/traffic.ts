import type { Json } from './codec';
import { messageBytes } from './schema';
import type { Transport } from './transport';

/** O que se baixa, por tipo de nó, pela conta do `context.md` da spec 017. */

/** Bytes da confirmação de cada escrita própria. */
export const ACK_BYTES = 73;
const NAMES: Readonly<Record<string, string>> = {
  p: 'posição', r: 'rota', c: 'controles', e: 'navio', h: 'mãos', i: 'item', v: 'vida', s: 'tiros', l: 'lugar', q: 'responsável', f: 'farol', u: 'jogadores', b: 'navios', off: 'saídas', d: 'dano', g: 'carga', x: 'achados', k: 'missões', a: 'mapa',
};
/** O tipo de um caminho: `m/{mapa}/{tipo}/…` ou `on/…`. */
export function kindOf(path: string): string {
  const [root, , kind] = path.split('/');
  return root === 'on' ? 'presença' : ((root === 'm' && NAMES[kind]) || root);
}

export interface TrafficReport {
  readonly bytes: number;
  /** MB por hora, na média desde o começo. */
  readonly perHour: number;
  /** Mensagens por tipo. */
  readonly messages: Readonly<Record<string, number>>;
}

export class TrafficMeter {
  private bytes = 0;
  private readonly messages: Record<string, number> = {};

  constructor(private startedAt: number) {}

  receive(path: string, value: Json): void {
    this.add(kindOf(path), messageBytes(path, value));
  }

  /** Uma escrita própria, que o servidor confirma. */
  acknowledge(): void {
    this.add('confirmação', ACK_BYTES);
  }

  private add(kind: string, bytes: number): void {
    this.bytes += bytes;
    this.messages[kind] = (this.messages[kind] ?? 0) + 1;
  }

  /** `now`: hora em milissegundos, no mesmo relógio do começo. */
  report(now: number): TrafficReport {
    return { bytes: this.bytes, perHour: this.bytes / 1e6 / Math.max((now - this.startedAt) / 3_600_000, 1e-9), messages: { ...this.messages } };
  }

  /** Conta de novo a partir de agora. */
  reset(now: number): void {
    this.bytes = 0;
    this.startedAt = now;
    for (const kind of Object.keys(this.messages)) delete this.messages[kind];
  }
}

/** O mesmo transporte, com tudo o que ele baixa contado. */
export function metered(transport: Transport, meter: TrafficMeter): Transport {
  transport.onReceive((path, value) => meter.receive(path, value));
  const answered = async <T>(reply: Promise<T>): Promise<T> => {
    const value = await reply;
    meter.acknowledge();
    return value;
  };
  return {
    get status() {
      return transport.status;
    },
    get serverOffset() {
      return transport.serverOffset;
    },
    onStatus: (listener) => transport.onStatus(listener),
    watch: (path, listener) => transport.watch(path, listener),
    read: async (path) => {
      const value = await transport.read(path);
      meter.receive(path, value);
      return value;
    },
    write: (changes) => answered(transport.write(changes)),
    transact: (path, change) => answered(transport.transact(path, change)),
    onDisconnect: (changes) => answered(transport.onDisconnect(changes)),
    cancelDisconnect: (paths) => answered(transport.cancelDisconnect(paths)),
    onReceive: (listener) => transport.onReceive(listener),
    close: () => transport.close(),
  };
}
