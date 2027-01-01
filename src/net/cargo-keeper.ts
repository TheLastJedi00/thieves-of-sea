import { fulfil, goneAt, isTaken, settle, type Cargo, type CargoOrder, type Resting } from '../cargo/cargo';
import type { CargoDesk } from '../cargo/desk';
import { spill, type Spilling } from '../cargo/spill';
import type { Sample, ShipSlot } from './position';
import { shipFrameId, type MapNodes } from './schema';
import type { Transport } from './transport';
import { Topic, type Wire } from './wire';

/** Segundos entre duas tentativas de mexer no mesmo volume, e até se dar por caído quem o levava. */
const RETRY = 1;
const MISSED = 2;

export interface CargoKeeperOptions {
  readonly seat: number;
  readonly slot: ShipSlot;
  /** Lugares de carga do navio deste jogador. */
  readonly spots: number;
  online(): boolean;
  /** Se este jogador responde pelo navio dele. */
  responsible(): boolean;
  /** Os lugares de quem está no mapa agora. */
  present(): ReadonlySet<number>;
}

/**
 * A carga do mapa, na rede. Cada pedido é uma transação num volume só: a lista inteira num nó gastaria tráfego e faria
 * dois pedidos que nada têm em comum disputarem. O resto da lista entra na conta como este cliente a vê.
 */
export class CargoKeeper implements CargoDesk {
  readonly me: string;
  readonly topic: Topic<readonly Cargo[]>;
  private known: { readonly list: readonly Cargo[] | null; readonly all: readonly Cargo[] } = { list: null, all: [] };
  private readonly tried = new Map<string, number>();
  /** Desde quando quem leva cada volume está fora do mapa. */
  private readonly missed = new Map<string, number>();

  constructor(private readonly wire: Wire, private readonly transport: Transport, private readonly nodes: MapNodes, private readonly options: CargoKeeperOptions) {
    this.me = String(options.seat);
    this.topic = new Topic(wire, nodes.cargoes);
  }

  get all(): readonly Cargo[] {
    const list = this.topic.value;
    // O que venceu some da lista já tirada, e dela só se tira.
    return (this.known = { list, all: settle(list === this.known.list ? this.known.all : (list ?? []), this.wire.now()) }).all;
  }

  async ask(order: CargoOrder): Promise<boolean> {
    const id = order.kind === 'put' ? this.all.find(({ at }) => at.in === 'hands' && at.player === order.player)?.id : order.id;
    return id !== undefined && this.change(id, (list, t) => fulfil(list, order, t));
  }

  /** O que está nas próprias mãos, cada um solta. O que o navio guardava, só o responsável por ele. */
  spill(wreck: Spilling): void {
    const mine = { ...wreck, aboard: wreck.aboard.filter((it) => it === this.me) };
    const own = wreck.ship === shipFrameId(this.options.slot) && this.options.responsible();
    const all = this.all;
    const after = spill(all, mine, this.wire.now());
    if (after === all) return;
    for (const cargo of all) {
      const { at } = after.find(({ id }) => id === cargo.id) ?? cargo;
      if (at === cargo.at || (cargo.at.in !== 'hands' && !own)) continue;
      // O lugar na água é o que se vê agora, com todos os outros já soltos.
      this.retry(cargo.id, (list) => list.map((it) => (it.id === cargo.id && it.at.in === cargo.at.in ? { ...it, at } : it)));
    }
  }

  /** O que ninguém pediu: volumes vencidos, dois no mesmo lugar e o que levava quem caiu. Chamar a cada quadro. */
  tend(dropped: (from: Sample, list: readonly Cargo[]) => Resting | null): void {
    const { topic, options, wire, all } = this;
    if (!options.online() || !topic.value) return;
    const t = wire.now();
    const present = options.present();
    /** A vez deste jogador: se o primeiro não fizer, o seguinte faz. */
    const turn = [...present].filter((seat) => seat < options.seat).length;
    for (const { id, at } of topic.value) if (t >= goneAt(at) + MISSED * (1 + turn)) this.retry(id, (list) => list.filter((it) => it.id !== id));
    const home = shipFrameId(options.slot);
    for (const { id, at } of all) {
      if (at.in === 'ship' && at.ship === home && options.responsible() && all.some((other) => other.id < id && other.at.in === 'ship' && other.at.ship === home && other.at.spot === at.spot)) {
        const free = Array.from({ length: options.spots }, (_, i) => i).find((i) => !isTaken(all, home, i));
        if (free !== undefined) this.retry(id, (list) => list.map((it) => (it.id === id && it.at.in === 'ship' ? { ...it, at: { ...it.at, spot: free } } : it)));
      }
      if (at.in !== 'hands' || present.has(Number(at.player))) {
        this.missed.delete(id);
        continue;
      }
      const since = this.missed.get(id) ?? t;
      this.missed.set(id, since);
      if (t < since + MISSED * (1 + turn) || !this.due(id)) continue;
      const { path, read } = this.nodes.position(Number(at.player), wire.now);
      void this.transport.read(path).then((raw) => {
        const from = read(raw);
        const to = from && dropped(from, this.all);
        if (to) void this.change(id, (list, now) => fulfil(list, { kind: 'put', player: at.player, at: to }, now));
      }).catch(() => undefined);
    }
  }

  private due(id: string): boolean {
    const t = this.wire.now();
    if (t < (this.tried.get(id) ?? -Infinity) + RETRY) return false;
    this.tried.set(id, t);
    return true;
  }

  private retry(id: string, next: (list: readonly Cargo[]) => readonly Cargo[]): void {
    if (this.due(id)) void this.change(id, next);
  }

  /** Muda um volume, a partir de como o banco o tem. `null`, ou nada mudado: não deu. */
  private async change(id: string, next: (list: readonly Cargo[], t: number) => readonly Cargo[] | null): Promise<boolean> {
    if (!this.options.online()) return false;
    const node = this.nodes.cargo(id);
    try {
      const { committed } = await this.transport.transact(node.path, (raw) => {
        const cargo = node.read(raw);
        if (!cargo) return undefined;
        const list = [...this.all.filter((it) => it.id !== id), cargo];
        const after = next(list, this.wire.now());
        const now = after?.find((it) => it.id === id);
        if (!after || now === cargo) return undefined;
        return now ? node.write(now) : null;
      });
      return committed;
    } catch {
      return false;
    }
  }
}
