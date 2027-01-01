import type { Json } from './codec';
import { DeniedError, LostError, type Changes, type LinkStatus, type Transacted, type Transport, type Unsubscribe } from './transport';
import { overlaps, sameTree, splitPath, toJson, toTree, treeAt, withTree, type Tree } from './tree';

/**
 * O banco em memória, com tempo próprio: só anda em `advance()`. Serve aos testes e, em `local-transport.ts`, ao modo sozinho. Imita do RTDB o que o jogo usa: valores normalizados,
 * escrita local antes da confirmação, ordem por conexão, transação, `onDisconnect` e hora do servidor.
 */

/** Como é a rede de um cliente. Tempos em milissegundos, só de ida. */
export interface Network {
  readonly delay: number;
  /** Variação somada ao atraso, sorteada por mensagem. */
  readonly jitter: number;
  /** Fração das mensagens retidas, e por quanto tempo. As seguintes esperam por elas, como no TCP. */
  readonly holdRate: number;
  readonly holdTime: number;
  /** Quanto o relógio do aparelho está adiantado. */
  readonly clockError: number;
  /** Quanto o servidor leva para notar que a conexão caiu. */
  readonly noticeTime: number;
}
const PERFECT: Network = { delay: 0, jitter: 0, holdRate: 0, holdTime: 1000, clockError: 0, noticeTime: 0 };

/** Se um cliente pode gravar. `before` e `after` são o valor do caminho; `changes`, a gravação inteira. */
export type Guard = (write: { readonly client: string; readonly path: string; readonly before: Json; readonly after: Json; readonly now: number; readonly changes: Changes }) => boolean;

interface Job {
  readonly at: number;
  readonly order: number;
  run(): void;
}

/** Voltas da fila de promessas entre dois eventos, para quem espera uma resposta agir no mesmo instante. */
const SETTLE = 20;
const SV = '.sv';

const isServerTime = (value: Json): boolean => typeof value === 'object' && value !== null && SV in value;
/** Troca a marca da hora do servidor por `now`. */
const stamped = (value: Json, now: number): Json => {
  if (isServerTime(value)) return Math.round(now);
  if (Array.isArray(value)) return value.map((item) => stamped(item, now));
  return typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, stamped(item, now)])) : value;
};
const apply = (tree: Tree, changes: Changes, now: number): Tree => Object.entries(changes).reduce((at, [path, value]) => withTree(at, splitPath(path), toTree(stamped(value, now))), tree);

/** Recusa na hora o que o banco não aceitaria. */
function check(changes: Changes): void {
  apply(null, changes, 0);
  const paths = Object.keys(changes).map(splitPath);
  paths.forEach((a, i) => {
    if (paths.some((b, k) => k > i && (overlaps(a, b) || overlaps(b, a)))) throw new Error('Um caminho contém o outro na mesma gravação');
  });
}

export class MemoryServer {
  /** Hora do servidor, em milissegundos. */
  now: number;
  guard: Guard = () => true;
  private tree: Tree = null;
  private jobs: Job[] = [];
  private order = 0;
  private seed: number;
  private readonly links = new Set<Link>();

  constructor(now = Date.UTC(2027, 0, 1), seed = 1) {
    this.now = now;
    this.seed = seed;
  }

  /** O que há no caminho. */
  peek(path: string): Json {
    return toJson(treeAt(this.tree, splitPath(path)));
  }

  /** Grava como a API, sem passar pelas regras. */
  put(changes: Changes): void {
    check(changes);
    this.commit(apply(this.tree, changes, this.now), Object.keys(changes));
  }

  get connections(): number {
    return this.links.size;
  }

  connect(id: string, network: Partial<Network> = {}): MemoryTransport {
    return new MemoryTransport(this, id, { ...PERFECT, ...network });
  }

  /** Leva o tempo adiante, um evento por vez. */
  async advance(ms: number): Promise<void> {
    const until = this.now + ms;
    for (;;) {
      for (let i = 0; i < SETTLE; i++) await Promise.resolve();
      const next = this.jobs.reduce<Job | null>((best, job) => (!best || job.at < best.at || (job.at === best.at && job.order < best.order) ? job : best), null);
      if (!next || next.at > until) break;
      this.jobs.splice(this.jobs.indexOf(next), 1);
      this.now = Math.max(this.now, next.at);
      next.run();
    }
    this.now = until;
  }

  schedule(at: number, run: () => void): void {
    this.jobs.push({ at, order: this.order++, run });
  }

  /** Número de 0 a 1, sempre o mesmo para a mesma semente. */
  random(): number {
    this.seed = (this.seed * 48_271) % 2_147_483_647;
    return this.seed / 2_147_483_647;
  }

  open(link: Link): void {
    this.links.add(link);
  }

  /** A conexão acabou para o servidor: vale o que ela deixou registrado. */
  hangUp(link: Link): void {
    if (!this.links.delete(link)) return;
    for (const [path, value] of link.parting) this.tryWrite(link.client, { [path]: value });
  }

  /** Grava em nome de um cliente, se as regras deixam. */
  tryWrite(client: string, changes: Changes): boolean {
    const next = apply(this.tree, changes, this.now);
    for (const path of Object.keys(changes)) {
      const keys = splitPath(path);
      if (!this.guard({ client, path, before: toJson(treeAt(this.tree, keys)), after: toJson(treeAt(next, keys)), now: this.now, changes })) return false;
    }
    this.commit(next, Object.keys(changes));
    return true;
  }

  treeOf(keys: readonly string[]): Tree {
    return treeAt(this.tree, keys);
  }

  private commit(next: Tree, changed: readonly string[]): void {
    const before = this.tree;
    this.tree = next;
    const roots = changed.map(splitPath);
    for (const link of this.links) {
      for (const [path, keys] of link.watching) {
        if (!roots.some((root) => overlaps(root, keys))) continue;
        const value = treeAt(next, keys);
        if (!sameTree(treeAt(before, keys), value)) link.tell(path, value);
      }
    }
  }
}

/** Uma conexão, vista do servidor. Cada queda acaba com uma, e cada volta abre outra. */
class Link {
  readonly watching = new Map<string, readonly string[]>();
  readonly parting = new Map<string, Json>();
  /** Falso quando o cliente a perdeu: o que ainda estava a caminho não chega. */
  alive = true;
  private readonly last = { up: 0, down: 0 };

  constructor(private readonly server: MemoryServer, readonly client: string, private readonly network: Network, readonly tell: (path: string, value: Tree) => void) {}

  /** Entrega depois do atraso, na ordem em que saiu. */
  send(way: 'up' | 'down', run: () => void): void {
    const { delay, jitter, holdRate, holdTime } = this.network;
    const lag = delay + jitter * this.server.random() + (this.server.random() < holdRate ? holdTime : 0);
    this.last[way] = Math.max(this.last[way], this.server.now + lag);
    this.server.schedule(this.last[way], () => {
      if (this.alive) run();
    });
  }
}

interface Watch {
  readonly keys: readonly string[];
  readonly listeners: Set<(value: Json) => void>;
  /** O que o servidor disse por último, e se já disse algo. */
  known: Tree;
  heard: boolean;
  /** O que quem escuta viu por último. */
  shown: Tree;
  told: boolean;
}

interface Pending {
  readonly changes: Changes;
  /** Hora que o aparelho estima para o servidor ao gravar. */
  readonly guess: number;
  resolve(): void;
  reject(error: Error): void;
}

export class MemoryTransport implements Transport {
  status: LinkStatus = 'connecting';
  serverOffset = 0;
  network: Network;
  private link: Link | null = null;
  private readonly watches = new Map<string, Watch>();
  /** Gravações sem confirmação, em ordem: seguem depois de uma queda. */
  private readonly pending = new Set<Pending>();
  /** O que falha se a conexão cair, e o que espera por uma. */
  private readonly lost = new Set<(error: Error) => void>();
  private waiting: (() => void)[] = [];
  private readonly statusListeners = new Set<(status: LinkStatus) => void>();
  private readonly receiveListeners = new Set<(path: string, value: Json) => void>();

  constructor(private readonly server: MemoryServer, readonly id: string, network: Network) {
    this.network = network;
    this.dial();
  }

  /** Hora do aparelho, em milissegundos. */
  deviceNow(): number {
    return this.server.now + this.network.clockError;
  }

  /** A rede cai. O servidor só nota depois de `noticeTime`. */
  drop(): void {
    if (this.status !== 'closed') this.cut('offline', this.network.noticeTime);
  }

  /** A rede volta. */
  restore(): void {
    if (this.status === 'offline') this.dial();
  }

  onStatus(listener: (status: LinkStatus) => void): Unsubscribe {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  onReceive(listener: (path: string, value: Json) => void): Unsubscribe {
    this.receiveListeners.add(listener);
    return () => this.receiveListeners.delete(listener);
  }

  watch(path: string, listener: (value: Json) => void): Unsubscribe {
    const keys = splitPath(path);
    let watch = this.watches.get(path);
    if (!watch) {
      watch = { keys, listeners: new Set(), known: null, heard: false, shown: null, told: false };
      this.watches.set(path, watch);
      this.subscribe(path);
    }
    // Cada chamada é um ouvinte, mesmo com a mesma função.
    const own = (value: Json): void => listener(value);
    watch.listeners.add(own);
    if (watch.told) {
      const { shown } = watch;
      queueMicrotask(() => watch.listeners.has(own) && watch.shown === shown && own(toJson(shown)));
    } else this.show(watch);
    return () => {
      watch.listeners.delete(own);
      if (watch.listeners.size > 0 || this.watches.get(path) !== watch) return;
      this.watches.delete(path);
      const { link } = this;
      link?.send('up', () => link.watching.delete(path));
    };
  }

  read(path: string): Promise<Json> {
    const keys = splitPath(path);
    return this.ask((answer) => {
      const value = this.server.treeOf(keys);
      answer(() => toJson(value));
    });
  }

  write(changes: Changes): Promise<void> {
    if (this.status === 'closed') return Promise.reject(new LostError('Conexão encerrada'));
    try {
      check(changes);
    } catch (error) {
      return Promise.reject(error);
    }
    return new Promise((resolve, reject) => {
      const pending: Pending = { changes, guess: this.deviceNow() + this.serverOffset, resolve, reject };
      this.pending.add(pending);
      this.showAll();
      if (this.status === 'online') this.push(pending);
    });
  }

  async transact(path: string, change: (value: Json) => Json | undefined): Promise<Transacted> {
    const keys = splitPath(path);
    let base = await this.ask<Tree>((answer) => {
      const value = this.server.treeOf(keys);
      answer(() => value);
    });
    for (;;) {
      const wanted = change(toJson(base));
      if (wanted === undefined) return { committed: false, value: toJson(base) };
      check({ [path]: wanted });
      const known = base;
      const reply = await this.ask<{ done: boolean; value: Tree }>((answer) => {
        const now = this.server.treeOf(keys);
        if (!sameTree(now, known)) return answer(() => ({ done: false, value: now }));
        if (!this.server.tryWrite(this.id, { [path]: wanted })) {
          return answer(() => {
            throw new DeniedError(`Recusado: ${path}`);
          });
        }
        const value = this.server.treeOf(keys);
        answer(() => ({ done: true, value }));
      });
      if (reply.done) return { committed: true, value: toJson(reply.value) };
      base = reply.value;
    }
  }

  onDisconnect(changes: Changes): Promise<void> {
    try {
      check(changes);
    } catch (error) {
      return Promise.reject(error);
    }
    return this.ask((answer, link) => {
      for (const [path, value] of Object.entries(changes)) link.parting.set(path, value);
      answer(() => undefined);
    });
  }

  cancelDisconnect(paths: readonly string[]): Promise<void> {
    return this.ask((answer, link) => {
      for (const path of paths) link.parting.delete(path);
      answer(() => undefined);
    });
  }

  close(): void {
    if (this.status === 'closed') return;
    this.cut('closed', 0);
    this.watches.clear();
    const error = new LostError('Conexão encerrada');
    for (const { reject } of this.pending) reject(error);
    this.pending.clear();
    this.waiting = [];
  }

  private dial(): void {
    this.setStatus('connecting');
    const link = new Link(this.server, this.id, this.network, (path, value) => link.send('down', () => this.receive(path, value)));
    this.link = link;
    link.send('up', () => {
      this.server.open(link);
      const { now } = this.server;
      link.send('down', () => {
        this.serverOffset = now - this.deviceNow();
        this.setStatus('online');
        for (const path of this.watches.keys()) this.subscribe(path);
        for (const pending of [...this.pending]) this.push(pending);
        const { waiting } = this;
        this.waiting = [];
        for (const run of waiting) run();
      });
    });
  }

  /** `notice`: quanto o servidor leva para notar. */
  private cut(status: 'offline' | 'closed', notice: number): void {
    const { link, server } = this;
    this.link = null;
    if (link) {
      link.alive = false;
      if (notice > 0) server.schedule(server.now + notice, () => server.hangUp(link));
      else server.hangUp(link);
    }
    this.setStatus(status);
    const error = new LostError('A conexão caiu');
    const { lost } = this;
    for (const fail of [...lost]) fail(error);
    lost.clear();
  }

  private setStatus(status: LinkStatus): void {
    if (status === this.status) return;
    this.status = status;
    for (const listener of [...this.statusListeners]) listener(status);
  }

  /** Um pedido com resposta. `serve` roda no servidor, e o que ela responde, no cliente. Sem conexão, espera por uma. */
  private ask<T>(serve: (answer: (give: () => T) => void, link: Link) => void): Promise<T> {
    if (this.status === 'closed') return Promise.reject(new LostError('Conexão encerrada'));
    return new Promise<T>((resolve, reject) => {
      this.lost.add(reject);
      const start = (): void => {
        const link = this.link!;
        this.lost.add(reject);
        const answer = (give: () => T): void =>
          link.send('down', () => {
            this.lost.delete(reject);
            try {
              resolve(give());
            } catch (error) {
              reject(error);
            }
          });
        link.send('up', () => serve(answer, link));
      };
      if (this.status === 'online') start();
      else {
        // Quem ainda não saiu não se perde numa queda.
        this.lost.delete(reject);
        this.waiting.push(start);
      }
    });
  }

  private subscribe(path: string): void {
    const { link } = this;
    if (this.status !== 'online' || !link) return;
    link.send('up', () => {
      link.watching.set(path, splitPath(path));
      link.tell(path, this.server.treeOf(splitPath(path)));
    });
  }

  private push(pending: Pending): void {
    const link = this.link!;
    link.send('up', () => {
      const allowed = this.server.tryWrite(this.id, pending.changes);
      link.send('down', () => {
        this.pending.delete(pending);
        this.showAll();
        if (allowed) pending.resolve();
        else pending.reject(new DeniedError(`Recusado: ${Object.keys(pending.changes).join(', ')}`));
      });
    });
  }

  private receive(path: string, value: Tree): void {
    const json = toJson(value);
    for (const listener of [...this.receiveListeners]) listener(path, json);
    const watch = this.watches.get(path);
    if (!watch) return;
    watch.known = value;
    watch.heard = true;
    this.show(watch);
  }

  private showAll(): void {
    for (const watch of [...this.watches.values()]) this.show(watch);
  }

  /** Mostra a quem escuta o que o servidor disse com as gravações pendentes por cima, se isso mudou. */
  private show(watch: Watch): void {
    let covered = watch.heard;
    let root = withTree(null, watch.keys, watch.known);
    for (const { changes, guess } of this.pending) {
      root = apply(root, changes, guess);
      // Quem gravou o nó inteiro já sabe o que há nele, antes do servidor.
      covered ||= Object.keys(changes).some((path) => overlaps(watch.keys, splitPath(path)));
    }
    if (!covered) return;
    const value = treeAt(root, watch.keys);
    if (watch.told && sameTree(value, watch.shown)) return;
    watch.shown = value;
    watch.told = true;
    const json = toJson(value);
    for (const listener of [...watch.listeners]) listener(json);
  }
}
