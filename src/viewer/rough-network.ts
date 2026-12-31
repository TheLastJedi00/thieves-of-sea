/** Uma rede ruim, para provar o jogo nela. Tempos em milissegundos, só de ida. */
export interface Weather {
  readonly delay: number;
  /** Variação somada ao atraso, sorteada por mensagem. */
  readonly jitter: number;
  /** Fração das mensagens retidas por `HOLD_TIME`. As seguintes esperam por elas, como no TCP. */
  readonly loss: number;
}
export const FAIR: Weather = { delay: 0, jitter: 0, loss: 0 };
const HOLD_TIME = 1000;

type SocketMaker = new (url: string | URL, protocols?: string | string[]) => WebSocket;

/** Um sentido da conexão: entrega tudo, na ordem em que entrou. */
class Lane {
  private readonly queue: (() => void)[] = [];
  private last = 0;

  constructor(private readonly network: RoughNetwork) {}

  push(deliver: () => void): void {
    const { weather, random } = this.network;
    const now = performance.now();
    const at = Math.max(this.last, now + weather.delay + random() * weather.jitter + (random() < weather.loss ? HOLD_TIME : 0));
    if (at <= now && this.queue.length === 0) return deliver();
    this.last = at;
    this.queue.push(deliver);
    // Os tempos nunca diminuem: cada um entrega a mais antiga.
    setTimeout(() => this.queue.shift()!(), at - now);
  }
}

/** Uma conexão que passa pela rede ruim. Aberta com a rede caída, espera por ela. */
class RoughSocket {
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  private real: WebSocket | null = null;
  private closed = false;
  private readonly up: Lane;
  private readonly down: Lane;

  constructor(private readonly network: RoughNetwork, private readonly make: () => WebSocket) {
    this.up = new Lane(network);
    this.down = new Lane(network);
    network.sockets.add(this);
    if (!network.down) this.connect();
  }

  get readyState(): number {
    return this.closed ? 3 : (this.real?.readyState ?? 0);
  }

  connect(): void {
    if (this.real || this.closed) return;
    const real = (this.real = this.make());
    real.onopen = (event) => this.down.push(() => this.closed || this.onopen?.(event));
    real.onmessage = (event) => this.down.push(() => this.closed || this.onmessage?.(event));
    real.onerror = (event) => this.closed || this.onerror?.(event);
    real.onclose = (event) => this.down.push(() => this.end(event));
  }

  send(data: string): void {
    this.up.push(() => {
      if (this.real?.readyState === 1) this.real.send(data);
    });
  }

  close(): void {
    this.up.push(() => this.real?.close());
    this.network.sockets.delete(this);
    this.closed = true;
  }

  /** A rede caiu: nada mais chega, e quem usa a conexão a vê fechar. Uma que ainda esperava segue esperando. */
  cut(): void {
    if (!this.real) return;
    this.real.close();
    this.end(new CloseEvent('close'));
  }

  private end(event: CloseEvent): void {
    if (this.closed) return;
    this.closed = true;
    this.network.sockets.delete(this);
    this.onclose?.(event);
  }
}

/**
 * Põe uma rede ruim no caminho das conexões abertas daqui em diante, com atraso, retenção e queda forçada. Só para o
 * painel de desenvolvimento, e antes de baixar o SDK, que guarda a classe das conexões ao carregar.
 */
export class RoughNetwork {
  weather = FAIR;
  readonly sockets = new Set<RoughSocket>();
  private cut = false;

  constructor(readonly random: () => number = Math.random) {}

  install(scope: { WebSocket: SocketMaker }): void {
    const network = this;
    const Real = scope.WebSocket;
    scope.WebSocket = function (url: string | URL, protocols?: string | string[]) {
      return new RoughSocket(network, () => new Real(url, protocols));
    } as unknown as SocketMaker;
  }

  get down(): boolean {
    return this.cut;
  }

  set down(down: boolean) {
    this.cut = down;
    for (const socket of [...this.sockets]) down ? socket.cut() : socket.connect();
  }
}
