import { createRequire } from 'node:module';
import { vi } from 'vitest';
import type { Weather } from '../../../src/viewer/rough-network';

/**
 * O tempo acelerado da simulação. O servidor, os clientes e a API leem a mesma hora, que só anda quando tudo o que se
 * mandou já foi respondido: os prazos valem em segundos de jogo, e não do computador. O emulador não aceita outro
 * relógio, então as regras leem a hora de um nó (`clock`), e a hora do servidor entra nas mensagens que passam aqui.
 */

const CLOCK = 'clock';
/** Quanto a hora anda por vez, em milissegundos. */
export const STEP = 100;
/** Uma mensagem retida atrasa isto, e as seguintes esperam por ela. */
const HOLD_TIME = 1000;
const FRAME_BYTES = 26;
/** Pedidos que são daqui, e não do SDK: as respostas não chegam a ele. */
const OWN_REQUESTS = 1e8;
const STAMP = '{".sv":"timestamp"}';

/** As regras do jogo, com a hora do nó no lugar da do servidor. */
export const acceleratedRules = (file: string): string => {
  const { rules } = JSON.parse(file) as { rules: object };
  const timed = JSON.parse(JSON.stringify(rules), (_, value: unknown) => (typeof value === 'string' ? value.replace(/\bnow\b/g, `root.child('${CLOCK}').val()`) : value)) as object;
  return JSON.stringify({ rules: { ...timed, [CLOCK]: { '.read': true } } });
};

/** O WebSocket que o SDK usa no Node. */
interface RealSocket {
  send(data: string): void;
  close(): void;
  onmessage: ((event: { data: string }) => void) | null;
  onclose: (() => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
}
type SocketMaker = new (url: string, protocols: string[], options: { headers: Record<string, string> }) => RealSocket;
interface Parcel {
  readonly at: number;
  readonly data: string;
}

/** A do SDK do jogo, na raiz, e não a do Admin SDK. */
const require = createRequire(new URL('../../../package.json', import.meta.url));
const library = require('faye-websocket') as { Client: SocketMaker };
const Real = library.Client;
let net: FastNet;

/** Uma conexão do SDK, com atraso, variação e retenção no tempo do jogo. */
class FastSocket {
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  readonly up: Parcel[] = [];
  readonly down: Parcel[] = [];
  /** Quando a conexão se fecha no servidor. */
  closesAt = Infinity;
  /** Já se apresentou. */
  greeted = false;
  private readonly real: RealSocket;
  private readonly client: string;
  private readonly last = { up: 0, down: 0 };
  /** O que o servidor grava com a própria hora quando ela cair. */
  private readonly farewells = new Map<string, string>();
  private readonly waiting = new Map<number, () => void>();
  private closed = false;

  constructor(url: string, protocols: string[], options: { headers: Record<string, string> }) {
    this.client = options.headers['X-Firebase-GMPID'];
    this.real = new Real(url, protocols, options);
    this.real.onmessage = ({ data }) => this.receive(data);
    this.real.onerror = () => undefined;
    this.real.onclose = () => {
      if (!this.closed) net.broken = true;
      net.sockets.delete(this);
      for (const done of this.waiting.values()) done();
      if (!this.closed) this.onclose?.();
      this.closed = true;
    };
    net.sockets.add(this);
  }

  send(data: string): void {
    this.queue('up', data);
  }

  /** O SDK a fecha. Numa queda, o que estava a caminho se perde, e o servidor a nota tarde. */
  close(): void {
    this.closed = true;
    this.down.length = 0;
    if (net.notice === null) this.closesAt = Math.max(this.last.up, net.now);
    else {
      this.up.length = 0;
      this.closesAt = net.now + net.notice;
    }
  }

  /**
   * Entrega ao servidor o que já chegou nele, uma mensagem depois da outra: o emulador confere em paralelo as gravações
   * que encontra juntas, com uma lista que não aguenta isso, e às vezes derruba todas as conexões.
   */
  async deliverUp(): Promise<void> {
    while (this.up[0]?.at <= net.now) {
      const { data } = this.up.shift()!;
      const farewell = data.includes('"a":"o"') && data.includes(STAMP) && /"p":"([^"]+)"/.exec(data);
      if (farewell) this.farewells.set(farewell[1], data);
      this.real.send(data.replaceAll(STAMP, String(net.now)));
      await this.settle();
    }
  }

  deliverDown(): void {
    while (this.down[0]?.at <= net.now && !this.closed) this.onmessage?.({ data: this.down.shift()!.data });
  }

  /** Espera o servidor responder a tudo o que recebeu desta conexão, e o que ele já tinha a dizer a ela. */
  settle(): Promise<void> {
    return this.ask((r) => JSON.stringify({ t: 'd', d: { r, a: 'g', b: { p: `/${CLOCK}`, q: {} } } }));
  }

  /** O servidor nota que ela caiu. A saída se registra de novo, com a hora de agora. */
  async hangUp(): Promise<void> {
    await Promise.all([...this.farewells.values()].map((data) => this.ask((r) => data.replaceAll(STAMP, String(net.now)).replace(/"r":\d+/, `"r":${r}`))));
    await new Promise<void>((resolve) => {
      this.waiting.set(-1, resolve);
      this.real.close();
    });
  }

  private ask(message: (r: number) => string): Promise<void> {
    const r = OWN_REQUESTS + net.requests++;
    return new Promise((resolve) => {
      this.waiting.set(r, resolve);
      this.real.send(message(r));
    });
  }

  private receive(data: string): void {
    const own = data.length < 500 ? Number(/"r":(\d+)/.exec(data)?.[1] ?? 0) : 0;
    if (own >= OWN_REQUESTS) {
      this.waiting.get(own)?.();
      this.waiting.delete(own);
      return;
    }
    if (data.startsWith('{"t":"c"')) {
      this.greeted = true;
      data = data.replace(/"ts":\d+/, `"ts":${net.now}`);
    }
    if (this.closed) return;
    net.downloaded.set(this.client, (net.downloaded.get(this.client) ?? 0) + Buffer.byteLength(data) + FRAME_BYTES);
    this.queue('down', data);
  }

  private queue(way: 'up' | 'down', data: string): void {
    const { delay, jitter, loss } = net.weather;
    const at = Math.max(this.last[way], net.now + delay + net.random() * jitter + (net.random() < loss ? HOLD_TIME : 0));
    this.last[way] = at;
    this[way].push({ at, data });
  }
}
library.Client = FastSocket;

/** Deixa rodar o que as respostas soltaram. */
const breathe = async (): Promise<void> => {
  for (let i = 0; i < 2; i++) await new Promise((resolve) => setImmediate(resolve));
};

export class FastNet {
  readonly sockets = new Set<FastSocket>();
  /** Bytes que cada cliente baixou, contados na conexão. */
  readonly downloaded = new Map<string, number>();
  /** Se não é nulo, as conexões que se fecham agora caíram, e o servidor nota depois de tantos milissegundos. */
  notice: number | null = null;
  requests = 0;
  /** O emulador derrubou uma conexão sozinho. */
  broken = false;
  private readonly timers: { readonly at: number; readonly wake: () => void }[] = [];

  /** Chame antes de abrir qualquer conexão: daqui em diante, a hora do processo é a do jogo. */
  constructor(public now: number, readonly weather: Weather, readonly random: () => number, private readonly database: string) {
    net = this;
    vi.useFakeTimers({ toFake: ['Date'], now });
  }

  async begin(): Promise<void> {
    await this.publishClock();
  }

  /** Espera `ms` de jogo. */
  sleep(ms: number): Promise<void> {
    return new Promise((wake) => this.timers.push({ at: this.now + ms, wake }));
  }

  /** Um passo do tempo. O que sai e o que chega nele já foi respondido quando ele acaba. */
  async step(): Promise<void> {
    if (this.broken) throw new Error('O emulador do banco falhou sozinho (veja database-debug.log): rode de novo');
    this.now += STEP;
    vi.setSystemTime(this.now);
    await this.publishClock();
    for (const socket of [...this.sockets]) await socket.deliverUp();
    for (const socket of [...this.sockets]) if (socket.closesAt <= this.now) await socket.hangUp();
    // Só agora todos têm o que os outros gravaram.
    await Promise.all([...this.sockets].filter(({ greeted }) => greeted).map((socket) => socket.settle()));
    for (const socket of this.sockets) socket.deliverDown();
    await breathe();
    for (const timer of this.timers.filter(({ at }) => at <= this.now)) {
      this.timers.splice(this.timers.indexOf(timer), 1);
      timer.wake();
    }
    await breathe();
  }

  end(): void {
    vi.useRealTimers();
    library.Client = Real;
  }

  private async publishClock(): Promise<void> {
    const response = await fetch(this.database.replace('*', CLOCK), { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: String(this.now) });
    await response.arrayBuffer();
  }
}
