import type { Company } from '../controls/alongside';
import { startVoyage } from '../controls/voyage';
import { createBody, type Body } from '../player/frames';
import { createVitals, type Vitals } from '../player/vitals';
import type { Item } from '../items/items';
import { SHIPS, buildShip } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { sessionModel } from '../ships/session-model';
import type { ShipPlace } from '../sea/ship-motion';
import { MemoryServer, type MemoryTransport, type Network } from './memory-transport';
import { openSession } from './live-session';
import type { ShipSlot } from './position';
import { CREW_SIZE, mapNodes, SCHEMA_VERSION, seaTime, type ShipId } from './schema';
import type { SelfReport, Session, SessionEvent, ShipState } from './session';
import type { ShipModel } from './ship-model';
import { sessionRules, type Seated } from './test-rules';

/** Vários clientes simulados num mapa, cada um com a sua sessão, a sua rede e o seu relógio. */

export const MAP = 'aB3dE9';
export const nodes = mapNodes(MAP);
const models = new Map<ShipId, ShipModel>();
const decks = new Map<ShipId, ShipUserData>();
export const deckOf = (ship: ShipId): ShipUserData => {
  if (!decks.has(ship)) decks.set(ship, buildShip(SHIPS.find(({ id }) => id === ship)!).userData as ShipUserData);
  return decks.get(ship)!;
};
export const modelOf = (ship: ShipId): ShipModel => {
  if (!models.has(ship)) models.set(ship, sessionModel(deckOf(ship), SHIPS.find(({ id }) => id === ship)!));
  return models.get(ship)!;
};
/** Mar aberto, sem ilha por perto. */
export const OPEN: ShipPlace = { x: 1500, z: 1000, heading: 0 };

export interface Plan {
  readonly ship: ShipId;
  /** Quantos entram agora. */
  readonly crew: number;
  readonly place?: ShipPlace;
}

export class Sailor {
  body: Body;
  /** Navio em que está, ou `null` no mundo. */
  ship: ShipSlot | null;
  vitals: Vitals = createVitals();
  killedBy: number | null = null;
  item: Item | null = null;
  session!: Session;
  readonly events: SessionEvent[] = [];
  link!: MemoryTransport;
  /** Falso com a aba parada: ninguém chama `update`. */
  awake = true;

  constructor(private readonly fleet: Fleet, readonly uid: string, readonly seat: number, readonly slot: ShipSlot, readonly kind: ShipId) {
    this.ship = slot;
    const { x, y, z } = deckOf(kind).ladders[0].landing;
    this.body = createBody(`ship-${slot}`, x, y, z);
  }

  /** Abre a sessão. Chame `fleet.server.advance` para ela chegar ao fim. */
  open(network: Partial<Network> = {}, connection = `c${this.seat}`, company?: () => Company): Promise<Session> {
    this.link = this.fleet.server.connect(this.uid, network);
    const { link } = this;
    return openSession({ transport: link, map: MAP, uid: this.uid, connection, deviceNow: () => link.deviceNow(), modelOf, company }).then((session) => {
      this.session = session;
      session.onEvent((event) => this.events.push(event));
      return session;
    });
  }

  /** O relógio do mar deste cliente. */
  get t(): number {
    return seaTime(this.link.deviceNow() + this.session.clockOffset);
  }

  get report(): SelfReport {
    return { body: this.body, ship: this.ship, vitals: this.vitals, killedBy: this.killedBy, item: this.item };
  }

  step(): void {
    if (this.awake) this.session.update(this.t, this.report);
  }

  shipOf(slot: ShipSlot = this.slot): ShipState {
    return this.session.ships.find((it) => it.slot === slot)!;
  }

  seen<K extends SessionEvent['kind']>(kind: K): Extract<SessionEvent, { kind: K }>[] {
    return this.events.filter((event): event is Extract<SessionEvent, { kind: K }> => event.kind === kind);
  }
}

export class Fleet {
  readonly server: MemoryServer;
  readonly sailors: Sailor[] = [];

  constructor(plans: readonly Plan[], seed = 1) {
    this.server = new MemoryServer(undefined, seed);
    const seats: Record<string, Seated> = {};
    const { now } = this.server;
    let next = 0;
    this.server.put({ [nodes.info.path]: nodes.info.write({ version: SCHEMA_VERSION, seed: 7, createdAt: now }) });
    plans.forEach(({ ship, crew, place }, i) => {
      const slot = i as ShipSlot;
      this.server.put({ [nodes.ship(slot).path]: nodes.ship(slot).write({ ship, crew: `crew0000000${i}`, harbor: 'porto-do-meio' }) });
      if (place) this.server.put({ [nodes.voyage(slot).path]: nodes.voyage(slot).write(startVoyage(place, seaTime(now))), [nodes.anchor(slot).path]: nodes.anchor(slot).write({ value: 0, rate: 0, since: 0 }) });
      for (let j = 0; j < CREW_SIZE[ship]; j++, next++) {
        if (j >= crew) continue;
        const uid = `u${next}`;
        seats[uid] = { seat: next, slot };
        this.sailors.push(new Sailor(this, uid, next, slot, ship));
        const node = nodes.player(uid);
        this.server.put({ [node.path]: node.write({ ship: slot, seat: next, nickname: `Marujo ${next}`, joinedAt: now + next }) });
      }
    });
    this.server.guard = sessionRules(this.server, MAP, seats);
  }

  /** Todos entram, com a rede de cada um. */
  async open(network: (seat: number) => Partial<Network> = () => ({ delay: 60 })): Promise<this> {
    const opening = Promise.all(this.sailors.map((sailor) => sailor.open(network(sailor.seat))));
    await this.wait(opening);
    return this;
  }

  /** Espera um pedido com o tempo e as sessões andando. */
  async wait<T>(promise: Promise<T>, most = 30_000): Promise<T> {
    let result: { value: T } | { error: unknown } | null = null;
    promise.then((value) => (result = { value }), (error: unknown) => (result = { error }));
    for (let past = 0; past < most && !result; past += 50) await this.run(50, 50);
    const got = result as { value: T } | { error: unknown } | null;
    if (!got) throw new Error('A resposta não chegou');
    if ('error' in got) throw got.error;
    return got.value;
  }

  /** Leva o tempo adiante, com um quadro de cada cliente a cada `step`. Para se `until` vale, e devolve o que passou. */
  async run(ms: number, step = 50, until: () => boolean = () => false): Promise<number> {
    for (let past = 0; past < ms; past += step) {
      for (const sailor of this.sailors) if (sailor.session) sailor.step();
      await this.server.advance(step);
      if (until()) return past + step;
    }
    return ms;
  }
}
