import type { Cargo } from '../../src/cargo/cargo';
import type { CrewReply } from '../../src/net/api';
import { mapNodes, seaTime, type MapNodes, type ShipId } from '../../src/net/schema';
import type { ShipSlot } from '../../src/net/position';
import { buyerOf } from '../../src/outposts/outposts';
import { ISLANDS } from '../../src/world/islands';
import { player, type Account, type ApiBench } from './bench';

/** Uma tripulação no mar, para os testes da economia: o que os jogos dela gravariam no mapa. */
let count = 0;
export const newKey = (): string => `pedido-${Date.now()}-${count++}`;
export const counterOf = (post: string) => buyerOf(ISLANDS.find(({ id }) => id === post)!)!.counter;

export class Voyagers {
  private constructor(private readonly bench: ApiBench, readonly accounts: readonly Account[], readonly code: string, readonly crew: string, readonly map: string, readonly slot: ShipSlot, readonly seats: readonly number[]) {}

  static async sail(bench: ApiBench, ship: ShipId, size = 1): Promise<Voyagers> {
    const accounts = await Promise.all(Array.from({ length: size }, () => player(bench, `Maruja ${++count}`)));
    let reply: CrewReply = (await bench.call('POST', 'crews', accounts[0], { ship })).body;
    for (const mate of accounts.slice(1)) reply = (await bench.call('POST', `crews/${reply.code}/join`, mate)).body;
    const { crew, code, sailing } = (await bench.call('POST', `crews/${reply.code}/sail`, accounts[0])).body as CrewReply;
    const { map, slot } = sailing!;
    const players = (await bench.services.bank.read(mapNodes(map).players))!;
    const party = new Voyagers(bench, accounts, code, crew, map, slot, accounts.map(({ uid }) => players[uid].seat));
    await party.connect(accounts.map((_, i) => i));
    return party;
  }

  get m(): MapNodes {
    return mapNodes(this.map);
  }
  private get t(): number {
    return seaTime(Date.now() + this.bench.ahead);
  }

  async connect(who: readonly number[], on = true): Promise<void> {
    await this.bench.services.bank.patch(Object.fromEntries(who.map((i) => [this.m.presence(this.seats[i], 'aba').path, on ? Date.now() : null])));
  }

  /** Põe alguém de pé a `away` metros do balcão da Feitoria. `ship`: as coordenadas são de um navio. */
  async stand(who: number, post: string, away = 1, ship: ShipSlot | null = null): Promise<void> {
    const { x, y, z } = counterOf(post);
    const node = this.m.position(this.seats[who], () => this.t);
    await this.bench.services.bank.patch({ [node.path]: node.write({ t: this.t, ship, posture: 'walk', x: x + away, y, z, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0 }) });
  }

  async put(...list: readonly Cargo[]): Promise<void> {
    await this.bench.services.bank.patch(Object.fromEntries(list.map((it) => [this.m.cargo(it.id).path, this.m.cargo(it.id).write(it)])));
  }
  async hold(who: number, id: string): Promise<void> {
    await this.put({ id, kind: 'contract', at: { in: 'hands', player: String(this.seats[who]) } });
  }
  async cargo(): Promise<readonly Cargo[]> {
    return this.m.cargoes.read(await this.bench.services.bank.get(this.m.cargoes.path));
  }
}
