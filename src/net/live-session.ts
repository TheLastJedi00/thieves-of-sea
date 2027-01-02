import { aim } from '../combat/cannon';
import { MAX_FLIGHT, toWorld } from '../combat/flight';
import type { Chart } from '../controls/chart-table';
import { companyOf, type Company, type Neighbour } from '../controls/alongside';
import type { Wounds } from '../controls/ship-controls';
import type { Seabed } from '../controls/grounding';
import { isArm, type Item } from '../items/items';
import { refusal, usesHand, type GearOrder, type GearReply } from '../items/orders';
import { WORLD } from '../player/frames';
import type { WaterAt } from '../player/water';
import { LIVE_SEA, type SeaState } from '../sea/sea-state';
import { courseAt } from '../sea/ship-motion';
import { waterHeight } from '../sea/waves';
import { lighthouseLit, type LitAt } from '../world/lighthouse';
import { quadrantAt } from '../world/map';
import { Captain, idealsOf } from './captain';
import { isSunk, waterAt } from '../damage/damage';
import { CargoKeeper } from './cargo-keeper';
import { SalvageKeeper } from './salvage-keeper';
import { ClockSync } from './clock-sync';
import type { Json } from './codec';
import { isDropped } from './crew-hands';
import { DamageKeeper, inBuckets, type BlowOf, type Crewman } from './damage-keeper';
import { GearDesk } from './gear-desk';
import { quadrantDistance } from './interest';
import { LeaseKeeper } from './lease';
import { MateLink } from './mate-link';
import { MotionSender, sampleOf, type FrameOf } from './motion';
import type { ShipSlot } from './position';
import {
  chestSpot, IDLE_HANDS, mapNodes, reportVitals, restoreVitals, SCHEMA_VERSION, seaTime, settled, SHIP_SLOTS, SHOT_RING, shotId,
  type ActiveContract, type ActiveTreasure, type Hand, type Hands, type MapNodes, type NodeRef, type Player, type Post, type Presences, type ShipId, type ShipInfo, type ShotReport, type Whereabouts,
} from './schema';
import type { DamageOffice, EndReason, MateState, Resumed, SelfReport, Session, SessionEvent, SessionStatus, ShipState } from './session';
import { ShipLink } from './ship-link';
import type { ShipModel } from './ship-model';
import { vanishTime } from './vacancy';
import { metered, TrafficMeter, type TrafficReport } from './traffic';
import { SERVER_TIME, type Transport, type Unsubscribe } from './transport';
import { Topic, Wire } from './wire';

/** Prazos no relógio do aparelho, em milissegundos: queda que se avisa, aba escondida, ninguém nos comandos e o aviso disso. Valem também no cais. */
export const NOTICE_TIME = 2000;
export const HIDDEN_TIME = 5 * 60_000;
export const IDLE_TIME = 15 * 60_000;
export const IDLE_WARNING = 60_000;
/** Por quanto tempo o lugar fica guardado. */
const SEAT_TIME = 10 * 60_000;
/** Em segundos: espera pela ordem de soltar a âncora, e intervalos da vista da mesa, do lugar no mapa e do conserto das mãos. */
const DROP_PATIENCE = 20;
const CHART_INTERVAL = 0.5;
const PLACE_INTERVAL = 1;
const MEND_INTERVAL = 1;
/** Folga entre duas notícias do mesmo acontecimento, em segundos. */
const NEWS_TIME = 1;

export interface SessionOptions {
  readonly transport: Transport;
  readonly map: string;
  readonly uid: string;
  /** Nome desta aba, diferente do de qualquer outra. */
  readonly connection: string;
  /** Hora do aparelho, em milissegundos. */
  deviceNow(): number;
  /** Cada tipo de navio, já construído. */
  modelOf(ship: ShipId): ShipModel;
  /** O mar imposto pelo painel de desenvolvimento. */
  sea?(): SeaState;
  readonly seabed?: Seabed;
  /** Quando a água no porão apagou o fogão do navio deste jogador, em segundos do relógio do mar. */
  fireOutAt?(): number;
  /** Sozinho, os outros navios que o próprio pode tocar. Em rede, a sessão os conhece. */
  company?(): Company | undefined;
  /** O dano do navio deste jogador, como a rota e as mãos o sentem. */
  wounds?(): Wounds | undefined;
  /** Sem rede: um jogador só, sempre responsável, e nada encerra a sessão. */
  readonly alone?: boolean;
}

/** Não dá para entrar no mapa. */
export class EntryError extends Error {
  constructor(readonly reason: EndReason) {
    super(`Sem lugar no mapa: ${reason}`);
  }
}

/** Entra no mapa e espera pelo que já está nele. Falha com `EntryError` se não há lugar, e com `LostError` se a rede cai. */
export async function openSession(options: SessionOptions): Promise<Session> {
  const meter = new TrafficMeter(options.deviceNow());
  const transport = metered(options.transport, meter);
  const nodes = mapNodes(options.map);
  const load = async <T>(node: Pick<NodeRef<T>, 'path' | 'read'>): Promise<T | null> => node.read(await transport.read(node.path));
  try {
    const [info, player] = await Promise.all([load(nodes.info), load(nodes.player(options.uid))]);
    if (info && info.version !== SCHEMA_VERSION) throw new EntryError('outdated');
    const berth = player && (await load(nodes.ship(player.ship)));
    if (!info || !player || !berth) throw new EntryError('expired');
    const { seat } = player;
    const now = (): number => seaTime(options.deviceNow() + transport.serverOffset);
    const [place, item, vitals, ring] = await Promise.all([
      load(nodes.position(seat, now)), load(nodes.item(seat)), load(nodes.vitals(seat)),
      Promise.all(Array.from({ length: SHOT_RING }, (_, i) => load(nodes.shot(seat, i)))),
    ]);
    const resumed: Resumed = { place, item, vitals: vitals && restoreVitals(vitals) };
    const session = new LiveSession(options, { transport, meter, nodes, player, berth, resumed, seed: info.seed, seq: Math.max(-1, ...ring.map((shot) => shot?.seq ?? -1)) + 1 });
    await session.start();
    return session;
  } catch (error) {
    transport.close();
    throw error;
  }
}

interface Entry {
  readonly transport: Transport;
  readonly meter: TrafficMeter;
  readonly nodes: MapNodes;
  readonly player: Player;
  readonly berth: ShipInfo;
  readonly resumed: Resumed;
  readonly seed: number;
  /** Sequência do próximo tiro. */
  readonly seq: number;
}

interface Spot {
  readonly x: number;
  readonly z: number;
}

class LiveSession implements Session {
  status: SessionStatus;
  readonly seat: number;
  readonly slot: ShipSlot;
  readonly map: string;
  readonly resumed: Resumed;
  private readonly alone: boolean;
  private readonly transport: Transport;
  private readonly meter: TrafficMeter;
  private readonly nodes: MapNodes;
  private readonly clock: ClockSync;
  private readonly wire: Wire;
  private readonly desk: GearDesk;
  private readonly lease: LeaseKeeper;
  private readonly captain: Captain;
  private readonly own: ShipLink;
  private readonly keeper: DamageKeeper;
  readonly cargo: CargoKeeper;
  readonly salvage: SalvageKeeper;
  /** Tábuas deste jogador que o navio já deu por pregadas, e as que ele ainda não entregou. */
  private nails = 0;
  private owed = 0;
  private item: Item | null = null;
  private readonly links = new Map<ShipSlot, ShipLink>();
  private readonly crew = new Map<number, MateLink>();
  /** Última saída de cada jogador, também a própria. */
  private readonly exits = new Map<number, Topic<number>>();
  /** Quando se viu cada navio ficar sem ninguém. */
  private readonly emptyAt = new Map<ShipSlot, number>();
  private readonly players: Topic<Readonly<Record<string, Player>>>;
  private readonly presences: Topic<Presences>;
  private readonly beacon: Topic<number>;
  private readonly deal: Topic<ActiveContract>;
  private readonly maps: readonly Topic<ActiveTreasure>[];
  private readonly berths: readonly Topic<ShipInfo>[];
  private readonly ownHands: Topic<Hands>;
  private readonly listeners = new Set<(event: SessionEvent) => void>();
  private readonly stops: Unsubscribe[] = [];
  private readonly motion = new MotionSender();
  private readonly waterAt: WaterAt;
  private readonly frameOf: FrameOf;

  /** Conexões já feitas, a hora da última no servidor e se ela já se registrou. */
  private dials = 0;
  private joinedAt: number | null = null;
  private joined = false;
  private offlineAt: number | null = null;
  private hiddenAt: number | null = null;
  private activeAt: number;
  private warned = false;
  private started = false;
  private vacanciesKnown = false;

  private t = 0;
  private gaze = { yaw: 0, pitch: 0 };
  private hands: Hands = IDLE_HANDS;
  private droppedAt = 0;
  private mendedAt = -Infinity;
  /** O item da mão está a caminho do navio. */
  private giving = false;
  private busy = false;
  private seq: number;
  private died: boolean;
  /** O que se publicou por último em cada nó próprio. */
  private readonly told = new Map<string, string>();
  private movedAt = -Infinity;
  /** A vista da mesa que se segura, quando se publicou, e se falta publicar. */
  private view: Chart['view'] | undefined;
  private viewedAt = -Infinity;
  private viewDue = false;

  constructor(private readonly options: SessionOptions, { transport, meter, nodes, player, berth, resumed, seed, seq }: Entry) {
    const { deviceNow, modelOf, seabed, alone = false } = options;
    const sea = options.sea ?? (() => LIVE_SEA);
    [this.transport, this.meter, this.nodes, this.resumed, this.seq, this.alone] = [transport, meter, nodes, resumed, seq, alone];
    [this.seat, this.slot, this.map] = [player.seat, player.ship, options.map];
    this.status = alone ? 'alone' : 'online';
    // Quem volta já caído não morre de novo.
    this.died = Boolean(resumed.vitals?.death);
    this.activeAt = deviceNow();
    this.clock = new ClockSync(transport, () => nodes.clock(this.seat, this.connection).path, deviceNow);
    this.wire = new Wire(transport, () => seaTime(this.clock.serverNow));
    this.waterAt = (x, z, t) => waterHeight(sea(), x, z, t);
    this.frameOf = (ship) => (ship === null ? WORLD : (this.links.get(ship)?.frame ?? null));
    this.own = this.addShip(this.slot, berth);
    this.keeper = new DamageKeeper(this.own, nodes.damage(this.slot), (id) => {
      const other = this.links.get(Number(id) as ShipSlot);
      return other ? { plan: other.model.profile.plan, damage: other.hurt } : null;
    });
    this.cargo = new CargoKeeper(this.wire, transport, nodes, {
      seat: this.seat,
      slot: this.slot,
      spots: modelOf(berth.ship).spots,
      online: () => this.online,
      responsible: () => this.responsible,
      present: () => new Set(this.presences.value?.keys()),
    });
    this.salvage = new SalvageKeeper(this.wire, transport, nodes, seed, { uid: options.uid, seat: this.seat, online: () => this.online });
    this.item = resumed.item;
    this.desk = new GearDesk(transport, nodes, this.slot, this.seat, modelOf(berth.ship).stores, alone ? options.fireOutAt : () => this.own.flooded?.fireOutAt ?? Infinity);
    this.lease = new LeaseKeeper(transport, nodes.lease(this.slot), this.seat, () => this.clock.serverNow);
    this.captain = new Captain(this.wire, nodes, this.own, {
      seabed,
      company: () => (alone ? options.company?.() : this.companyOf(this.slot)),
      wounds: () => this.wounds,
      others: () => this.neighbours(this.slot).map(({ voyage }) => courseAt(voyage.course, this.t)),
      ...(!alone && {
        keeper: this.keeper,
        hurting: (t: number) => {
          const outAt = this.own.flooded?.fireOutAt ?? Infinity;
          // Com o fogo aceso até agora, a conta do forno já dá certo.
          if (outAt < t && this.own.parts.gear.stove.meat) void this.desk.tend(t, outAt);
        },
      }),
      shoot: (shot) => {
        const { changes, id, report } = this.numbered(shot);
        return { changes, tell: () => this.emit({ kind: 'shot', id, seat: this.seat, shot: report }) };
      },
      grounded: (shock) => this.emit({ kind: 'grounding', shock }),
    });
    this.presences = new Topic(this.wire, nodes.presences, { changed: () => this.muster() });
    this.players = new Topic(this.wire, nodes.players, { changed: () => this.enroll() });
    this.beacon = new Topic(this.wire, nodes.beacon);
    this.deal = new Topic(this.wire, nodes.contract(this.slot));
    this.maps = SHIP_SLOTS.map((slot) => new Topic(this.wire, nodes.treasure(slot)));
    this.berths = SHIP_SLOTS.map((slot) => new Topic(this.wire, nodes.ship(slot), { changed: (info) => this.moor(slot, info) }));
    this.ownHands = new Topic(this.wire, nodes.hands(this.seat));
  }

  /** Registra a presença, acerta o relógio e espera o que já está no mapa. */
  async start(): Promise<void> {
    await this.join();
    // Sozinho, a hora é a do aparelho.
    if (!this.alone) await this.clock.start();
    const topics: readonly Topic<any>[] = [this.presences, this.players, this.beacon, ...this.berths, this.ownHands, ...(this.alone ? [] : [this.cargo.topic, this.salvage.topic, this.deal, ...this.maps])];
    for (const topic of topics) topic.listen(true);
    await Promise.all(topics.map((it) => it.ready));
    await Promise.all([...[...this.links.values(), ...this.crew.values()].map((it) => it.ready()), ...[...this.exits.values()].map((it) => it.ready)]);
    this.stops.push(this.transport.onStatus((status) => this.hearLink(status === 'online')));
    if (this.transport.status !== 'online') this.hearLink(false);
    // As contas com o navio seguem de onde estavam: podem ser as de quem teve este lugar antes.
    this.nails = this.keeper.tallyOf(this.seat).planks;
    // Quem lê antes do primeiro quadro já vê o que há.
    this.t = this.wire.now();
    if (!this.alone) this.checkVacancies();
    for (const link of this.links.values()) link.show(this.t);
    this.started = true;
  }

  // Leitura.

  get clockOffset(): number {
    return this.clock.offset;
  }

  get traffic(): TrafficReport {
    return this.meter.report(this.options.deviceNow());
  }

  get responsible(): boolean {
    return this.status !== 'ended' && (this.alone || this.lease.held);
  }

  get ships(): readonly ShipState[] {
    return [...this.links.values()].filter(({ gone }) => !gone).map((link) => (link.own ? { ...link.state, posts: this.posts, chart: this.chart, lease: this.lease.lease } : link.state));
  }

  get mates(): readonly MateState[] {
    return [...this.crew.values()].map(({ state }) => state);
  }

  get lighthouse(): LitAt {
    return this.beacon.value === null ? null : seaTime(this.beacon.value);
  }

  get contract(): ActiveContract | null {
    return this.deal.value;
  }

  get treasures(): readonly (ActiveTreasure | null)[] {
    return this.maps.map(({ value }) => (value && this.salvage.takenIn(chestSpot(value.id)) === null ? value : null));
  }

  onEvent(listener: (event: SessionEvent) => void): Unsubscribe {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // Quadro a quadro.

  update(t: number, self: SelfReport): void {
    if (this.status === 'ended') return;
    this.t = t;
    this.item = self.item;
    if (!this.watchOver(self)) return;
    if (!this.alone) this.clock.poll();
    this.wire.settle();
    this.letGo(self);
    if (!this.alone) {
      this.checkVacancies();
      this.lease.update(this.turn());
    }
    if (this.responsible) {
      if (!this.captain.voyage) this.captain.take(t);
      this.captain.run(t, this.crewmen());
    } else this.captain.leave();
    for (const link of this.links.values()) link.show(t, (link.own && this.captain.voyage) || undefined);
    this.approach(self);
    for (const mate of this.crew.values()) mate.show(t, this.waterAt, this.frameOf);
    this.publish(self);
  }

  hide(hidden: boolean): void {
    if (this.alone || hidden === (this.hiddenAt !== null)) return;
    this.hiddenAt = hidden ? this.options.deviceNow() : null;
    if (hidden) {
      // Uma aba oculta para: outro leva o navio, e a tecla que se soltar não chega aqui.
      this.work(null);
      this.lease.release();
    } else {
      this.touch();
      void this.clock.refresh();
    }
  }

  // Pedidos.

  work(hand: Hand | null): void {
    const { work } = this.hands;
    if (hand?.post === work?.post && hand?.index === work?.index && hand?.dir === work?.dir) return;
    if (hand && !this.canWork) return;
    this.setHands({ ...this.hands, work: hand });
  }

  dropAnchor(): void {
    if (!this.canWork) return;
    this.droppedAt = this.t;
    this.setHands({ ...this.hands, dropAnchor: true });
  }

  async takePost(post: Post): Promise<boolean> {
    this.touch();
    return this.online && this.desk.takePost(post);
  }

  leavePost(post: Post): void {
    this.touch();
    if (post === 'table') this.view = undefined;
    this.desk.leavePost(post);
  }

  async order(order: GearOrder): Promise<GearReply> {
    this.touch();
    const hand = usesHand(order);
    // Nada saiu daqui: o que está na mão continua nela.
    if (!this.online || (hand && this.busy)) return { done: false, reason: refusal(order) };
    if (!hand) return this.desk.order(order, [], this.t);
    this.busy = true;
    if ('item' in order && typeof order.item === 'object') {
      // A mão esvazia antes: uma queda no meio perde o item, e nunca o duplica.
      this.giving = true;
      const changes: Record<string, Json> = {};
      this.tell(changes, this.nodes.item(this.seat), null);
      void this.wire.write(changes);
    }
    const reply = await this.desk.order(order, this.own.parts.gear.stock.cooked, this.t);
    this.busy = this.giving = false;
    return reply;
  }

  aim(gun: number, yaw: -1 | 0 | 1, pitch: -1 | 0 | 1): void {
    const cannon = this.own.parts.gear.cannons[gun];
    if (!cannon || !this.online || this.own.parts.posts[`gun${gun}`] !== this.seat) return;
    const next = aim(cannon, this.own.model.traverse, yaw, pitch, this.t);
    if (next === cannon) return;
    this.touch();
    const node = this.nodes.aim(this.slot, gun);
    void this.wire.write({ [node.path]: node.write(next) });
  }

  moveChart(view: Chart['view']): void {
    this.touch();
    this.view = view;
    this.viewDue = true;
  }

  async toggleMarker(view: NonNullable<Chart['view']>): Promise<'placed' | 'removed' | 'full' | 'lost'> {
    this.touch();
    return this.online ? this.desk.toggleMarker(view) : 'lost';
  }

  throwItem(shot: Omit<ShotReport, 'seq' | 'by'>): { readonly id: string; readonly shot: ShotReport } {
    this.touch();
    const { changes, id, report } = this.numbered({ ...shot, by: null });
    // O item sai da mão com o arremesso: uma queda entre os dois o deixaria nos dois lugares. A arma fica nela.
    if (this.online && !this.alone && !isArm(shot.item)) this.tell(changes, this.nodes.item(this.seat), null);
    void this.wire.write(changes);
    return { id, shot: report };
  }

  async lightBeacon(): Promise<boolean> {
    this.touch();
    if (!this.online) return false;
    const { path, read } = this.nodes.beacon;
    try {
      const { committed } = await this.transport.transact(path, (raw) => {
        const at = read(raw);
        return at !== null && lighthouseLit(seaTime(at), this.wire.now()) ? undefined : SERVER_TIME;
      });
      return committed;
    } catch {
      return false;
    }
  }

  close(): void {
    this.end('left');
  }

  // Conexão.

  private get online(): boolean {
    return this.status !== 'ended' && this.joined && this.transport.status === 'online';
  }

  /** Se as mãos ainda operam o navio: numa queda curta, sim. */
  private get canWork(): boolean {
    return this.status === 'online' || this.status === 'alone';
  }

  private get connection(): string {
    return this.nameOf(this.dials);
  }

  /** Cada volta usa outro nome: a conexão antiga, quando o servidor a notar, não apaga a nova. */
  private nameOf(dial: number): string {
    return `${this.options.connection}-${dial}`;
  }

  private async join(): Promise<void> {
    const { transport, nodes, seat } = this;
    const mine = nodes.presences.path + `/${seat}`;
    const timesOf = async (): Promise<Readonly<Record<string, number>>> => nodes.presences.read({ [seat]: await transport.read(mine) }).get(seat) ?? {};
    if (this.joinedAt !== null && this.isElsewhere(await timesOf())) return this.end('elsewhere');
    const dial = ++this.dials;
    /** As anteriores: uma gravação que esperava a rede não pode deixar presença para trás. */
    const old = Object.fromEntries(Array.from({ length: dial - 1 }, (_, i) => [nodes.presence(seat, this.nameOf(i + 1)).path, null]));
    const { path } = nodes.presence(seat, this.connection);
    await transport.onDisconnect({ ...old, [path]: null, [nodes.clock(seat, this.connection).path]: null, [nodes.hands(seat).path]: null, [nodes.leftAt(seat).path]: SERVER_TIME });
    await transport.write({ ...old, [path]: SERVER_TIME });
    this.joinedAt = (await timesOf())[this.connection] ?? this.joinedAt;
    if (dial !== this.dials) return;
    this.joined = true;
    // O servidor pode ter perdido o que se publicou, e apagou as mãos.
    this.told.clear();
    this.motion.reset();
    this.desk.clearLapsed();
  }

  private isElsewhere(times: Readonly<Record<string, number>>): boolean {
    const { joinedAt } = this;
    return joinedAt !== null && Object.entries(times).some(([name, at]) => !name.startsWith(`${this.options.connection}-`) && (at > joinedAt || (at === joinedAt && name > this.connection)));
  }

  private hearLink(online: boolean): void {
    if (this.status === 'ended' || this.alone) return;
    if (online) {
      void this.join().then(() => this.clock.refresh()).catch(() => undefined);
      return;
    }
    this.joined = false;
    this.offlineAt ??= this.options.deviceNow();
    this.lease.lose();
    this.desk.dropPosts();
    this.view = undefined;
  }

  /** Os prazos. Falso se a sessão acabou. */
  private watchOver({ body }: SelfReport): boolean {
    if (this.alone) return true;
    const now = this.options.deviceNow();
    if (this.joined && this.offlineAt !== null) {
      this.offlineAt = null;
      this.setStatus('online');
    } else if (this.offlineAt !== null && now >= this.offlineAt + NOTICE_TIME) this.setStatus('reconnecting');
    if (Math.abs(body.yaw - this.gaze.yaw) + Math.abs(body.pitch - this.gaze.pitch) > 1e-3) {
      this.gaze = { yaw: body.yaw, pitch: body.pitch };
      this.touch();
    }
    if (this.hiddenAt !== null && now >= this.hiddenAt + HIDDEN_TIME) this.end('hidden');
    else if (now >= this.activeAt + IDLE_TIME) this.end('idle');
    else if (!this.warned && now >= this.activeAt + IDLE_TIME - IDLE_WARNING) {
      this.warned = true;
      this.emit({ kind: 'idle', seconds: IDLE_WARNING / 1000 });
    }
    // `end` muda o estado.
    return (this.status as SessionStatus) !== 'ended';
  }

  /** Um comando de quem joga. */
  private touch(): void {
    this.activeAt = this.options.deviceNow();
    this.warned = false;
  }

  private setStatus(status: 'online' | 'reconnecting'): void {
    if (status === this.status) return;
    this.status = status;
    this.emit({ kind: 'status', status });
  }

  private end(reason: EndReason): void {
    if (this.status === 'ended') return;
    this.status = 'ended';
    for (const stop of this.stops) stop();
    this.captain.leave();
    this.lease.close();
    for (const link of [...this.links.values(), ...this.crew.values()]) link.close();
    for (const exit of this.exits.values()) exit.listen(false);
    for (const topic of [this.presences, this.players, this.beacon, this.ownHands, this.cargo.topic, this.salvage.topic, this.deal, ...this.maps, ...this.berths]) topic.listen(false);
    this.transport.close();
    this.emit({ kind: 'status', status: 'ended' });
    this.emit({ kind: 'ended', reason });
  }

  private emit(event: SessionEvent): void {
    if (this.started) for (const listener of [...this.listeners]) listener(event);
  }

  // Quem está no mapa.

  private addShip(slot: ShipSlot, info: ShipInfo): ShipLink {
    const link = new ShipLink(this.wire, this.nodes, slot, info, this.options.modelOf(info.ship), {
      own: slot === this.slot,
      sea: this.options.sea ?? (() => LIVE_SEA),
      seabed: this.options.seabed,
      company: () => this.companyOf(slot),
      burst: (gun, t, ammo) => {
        if (t >= this.wire.now() - MAX_FLIGHT) this.emit({ kind: 'burst', slot, gun, t, ammo });
      },
    });
    this.links.set(slot, link);
    return link;
  }

  /** Os outros navios que estão no mapa e não afundam, para o do lugar `slot`. */
  private neighbours(slot: ShipSlot): Neighbour[] {
    const { t } = this;
    const others = [...this.links.values()].filter((link) => link.slot !== slot && !link.gone && !(link.hurt && isSunk(link.hurt, link.model.hull, t)));
    return others.map(({ slot: other, official: voyage, parts: { controls }, model: { profile } }) => ({ id: String(other), voyage, controls, profile }));
  }

  private companyOf(slot: ShipSlot): Company {
    return companyOf(String(slot), this.neighbours(slot));
  }

  /** Um navio chegou ao mapa ou saiu dele. */
  private moor(slot: ShipSlot, info: ShipInfo | null): void {
    const link = this.links.get(slot);
    if (link && info) link.livery = info.livery ?? null;
    if (slot === this.slot) {
      if (!info) this.end(this.reasonGone('docked'));
      return;
    }
    if (link && info && link.info.crew === info.crew && link.info.ship === info.ship) return;
    link?.close();
    this.links.delete(slot);
    if (info) this.addShip(slot, info);
  }

  /** Quem ficou fora mais do que o lugar espera não foi mandado embora. */
  private reasonGone(reason: EndReason): EndReason {
    return this.offlineAt !== null && this.options.deviceNow() >= this.offlineAt + SEAT_TIME ? 'expired' : reason;
  }

  /** A lista de jogadores mudou. */
  private enroll(): void {
    const players = this.players.value;
    if (!players) return;
    if (!players[this.options.uid]) {
      // O navio sai junto, se a viagem acabou: a notícia dele pode vir logo depois.
      void this.transport.read(this.nodes.ship(this.slot).path).catch(() => null).then((ship) => this.end(ship === null ? this.reasonGone('docked') : 'expired'));
      return;
    }
    const here = new Map(Object.values(players).filter(({ seat }) => seat !== this.seat).map((player) => [player.seat, player]));
    for (const [seat, mate] of this.crew) {
      const player = here.get(seat);
      if (player && player.joinedAt === mate.player.joinedAt && player.nickname === mate.player.nickname && player.ship === mate.player.ship) {
        mate.outfit = player.outfit ?? 0;
        continue;
      }
      mate.close();
      this.crew.delete(seat);
      this.emit({ kind: 'left', seat, nickname: mate.player.nickname });
    }
    for (const [seat, player] of here) {
      if (this.crew.has(seat)) continue;
      this.crew.set(seat, new MateLink(this.wire, this.nodes, player, { crewmate: player.ship === this.slot, away: !this.started, emit: (event) => this.emit(event) }));
      this.emit({ kind: 'joined', seat, nickname: player.nickname });
    }
    const seats = new Set([this.seat, ...here.keys()]);
    for (const [seat, exit] of this.exits) {
      if (seats.has(seat)) continue;
      exit.listen(false);
      this.exits.delete(seat);
    }
    for (const seat of seats) {
      if (this.exits.has(seat)) continue;
      const exit = new Topic(this.wire, this.nodes.leftAt(seat));
      this.exits.set(seat, exit);
      exit.listen(true);
    }
    this.muster();
  }

  /** Que navios estão sem ninguém, e quais já sumiram. */
  private checkVacancies(): void {
    const [players, presences] = [this.players.value, this.presences.value];
    if (!players || !presences) return;
    const { t } = this;
    for (const link of this.links.values()) {
      const { slot } = link;
      const seats = Object.values(players).filter(({ ship }) => ship === slot).map(({ seat }) => seat);
      link.vanishedAt = seats.length === 0 ? null : vanishTime(seats, presences, (seat) => this.exits.get(seat)?.value ?? null);
      const empty = !seats.some((seat) => presences.has(seat));
      if (!empty) this.emptyAt.delete(slot);
      else if (!this.emptyAt.has(slot)) this.emptyAt.set(slot, this.vacanciesKnown ? t : -Infinity);
      // A notícia da saída e a da hora dela chegam separadas.
      link.gone = empty && link.vanishedAt !== null && t >= link.vanishedAt && t >= this.emptyAt.get(slot)! + NEWS_TIME;
    }
    this.vacanciesKnown = true;
  }

  /** Quem está presente mudou. */
  private muster(): void {
    const present = this.presences.value;
    if (!present) return;
    if (this.joined && this.isElsewhere(present.get(this.seat) ?? {})) return this.end('elsewhere');
    for (const [seat, mate] of this.crew) {
      const kind = mate.setPresent(present.has(seat), this.wire.now());
      if (kind) this.emit({ kind, seat, nickname: mate.player.nickname });
    }
  }

  /** A vez deste jogador entre os que podem assumir o navio, pela ordem de entrada. */
  private turn(): number | null {
    if (!this.online || this.hiddenAt !== null) return null;
    const mine = this.players.value?.[this.options.uid];
    if (!mine) return null;
    const before = ({ player: { joinedAt, seat } }: MateLink): boolean => joinedAt < mine.joinedAt || (joinedAt === mine.joinedAt && seat < mine.seat);
    return [...this.crew.values()].filter((mate) => mate.crewmate && mate.present && before(mate)).length;
  }

  // O próprio navio.

  private crewmen(): Crewman[] {
    return [{ seat: this.seat, hands: this.hands, item: this.giving ? null : this.item }, ...[...this.crew.values()].filter(({ crewmate }) => crewmate).map(({ working }) => working)];
  }

  /** O dano do próprio navio: o da rede ou, sozinho, o de quem chama. */
  private get wounds(): Wounds | undefined {
    return this.alone ? this.options.wounds?.() : this.keeper.wounds;
  }

  readonly damage: DamageOffice = {
    hurt: (t: number, blowOf: BlowOf) => this.keeper.hurt(t, blowOf),
    nailed: (holding) => {
      const { planks } = this.keeper.tallyOf(this.seat);
      this.owed += Math.max(planks - this.nails, 0);
      this.nails = planks;
      if (this.owed === 0 || !holding) return false;
      this.owed--;
      return true;
    },
    dip: (t) => {
      const { hurt: damage, model: { hull } } = this.own;
      if (!damage || isSunk(damage, hull, t)) return 0;
      // O que já se tirou e ainda não se descontou não se tira de novo.
      const waiting = this.buckets - this.keeper.tallyOf(this.seat).buckets;
      const water = Math.floor(Math.min(waterAt(damage, hull, t) - waiting, 1) * 1000) / 1000;
      if (water <= 0) return 0;
      this.setHands({ ...this.hands, buckets: inBuckets(this.buckets + water) });
      return water;
    },
    pourBack: (water) => this.setHands({ ...this.hands, buckets: inBuckets(this.buckets - water) }),
  };

  /** O saldo de baldes deste jogador. Até o primeiro balde, o que o navio já contou. */
  private get buckets(): number {
    return this.hands.buckets ?? this.keeper.tallyOf(this.seat).buckets;
  }

  private setHands(hands: Hands): void {
    this.touch();
    this.hands = hands;
    const { own, t } = this;
    if (this.captain.voyage && this.responsible) this.captain.run(t, this.crewmen());
    else {
      const { controls } = own.parts;
      own.rigging.pull(controls, own.model.handling, this.crewmen().flatMap(({ hands }) => hands ?? []), idealsOf(controls, own.model, own.placeAt(t), t), t, this.wounds);
    }
  }

  /** Solta o que não dá mais para segurar. */
  private letGo({ body, ship, vitals }: SelfReport): void {
    const { work, dropAnchor } = this.hands;
    // Só se cava em terra, e o resto é do próprio navio.
    const place = work?.post === 'dig' ? null : this.slot;
    if (work && (body.running || body.mode !== 'walk' || ship !== place || vitals.death || !this.canWork)) this.work(null);
    if (dropAnchor && (this.t >= this.droppedAt + DROP_PATIENCE || isDropped(this.own.parts.controls, this.t))) this.hands = { ...this.hands, dropAnchor: false };
  }

  /** Os postos do navio. Sem rede, os deste jogador já não são dele. */
  private get posts(): ShipState['posts'] {
    const { posts } = this.own.parts;
    return this.online ? posts : (Object.fromEntries(Object.entries(posts).filter(([, seat]) => seat !== this.seat)) as ShipState['posts']);
  }

  private get chart(): Chart {
    const { chart, posts } = this.own.parts;
    return this.view === undefined || posts.table !== this.seat ? chart : { ...chart, view: this.view };
  }

  // Interesse.

  private approach({ body, ship }: SelfReport): void {
    const { t } = this;
    const here = toWorld((this.frameOf(ship) ?? WORLD).poseAt(t), body);
    const toShip = (slot: ShipSlot, from: Spot = here): number => {
      const link = this.links.get(slot);
      if (!link) return Infinity;
      const { x, z } = link.placeAt(t);
      return Math.hypot(x - from.x, z - from.z);
    };
    // Longe do navio dele, o responsável ainda precisa saber que tiros o acertam.
    const home = this.own.placeAt(t);
    for (const link of this.links.values()) link.approach(link.gone ? Infinity : toShip(link.slot));
    for (const mate of this.crew.values()) {
      const base = toShip(mate.player.ship);
      const where = mate.whereabouts.value ?? mate.player.ship;
      const away = (from: Spot): number => (typeof where === 'number' ? toShip(where as ShipSlot, from) : quadrantDistance(from.x, from.z, where));
      const distance = away(here);
      mate.approach(distance, Math.min(distance, base, away(home), toShip(mate.player.ship, home)), t);
    }
  }

  // O que se publica de si.

  /** Acrescenta o valor de um nó próprio às mudanças, se ele não é o que já se disse. */
  private tell<T>(changes: Record<string, Json>, node: NodeRef<T>, value: T | null): void {
    const raw = value === null ? null : node.write(value);
    const text = JSON.stringify(raw);
    if (this.told.get(node.path) === text) return;
    this.told.set(node.path, text);
    changes[node.path] = raw;
  }

  private publish(self: SelfReport): void {
    const { t, nodes, seat } = this;
    const dead = self.vitals.death !== null;
    if (dead && !this.died) this.emit({ kind: 'died', seat, death: { ...self.vitals.death!, by: self.killedBy } });
    this.died = dead;
    // Sozinho, ninguém o lê.
    if (!this.online || this.alone) return;
    const changes: Record<string, Json> = {};
    this.mend();
    this.tell(changes, nodes.hands(seat), this.hands.work || this.hands.dropAnchor || this.hands.buckets !== null ? this.hands : null);
    this.tell(changes, nodes.item(seat), this.giving ? null : self.item);
    this.tell(changes, nodes.vitals(seat), reportVitals(self.vitals, self.killedBy));
    const here: Whereabouts = self.ship ?? quadrantAt(self.body.x, self.body.z);
    if (t >= this.movedAt + PLACE_INTERVAL) {
      const before = Object.keys(changes).length;
      this.tell(changes, nodes.whereabouts(seat), here);
      if (Object.keys(changes).length > before) this.movedAt = t;
    }
    const text = this.motion.next(sampleOf(self.body, self.ship, dead, t), this.waterAt);
    if (text) changes[nodes.position(seat, this.wire.now).path] = text;
    if (this.viewDue && t >= this.viewedAt + CHART_INTERVAL && this.own.parts.posts.table === seat && this.view) {
      const node = nodes.view(this.slot);
      changes[node.path] = node.write(this.view);
      this.viewDue = false;
      this.viewedAt = t;
    }
    void this.wire.write(changes);
  }

  /** O servidor pode apagar as mãos por uma conexão antiga, notada tarde: elas se publicam de novo. */
  private mend(): void {
    const { path, write } = this.nodes.hands(this.seat);
    const said = this.told.get(path);
    const kept = this.ownHands.value && JSON.stringify(write(this.ownHands.value));
    if (!said || said === 'null' || said === kept || this.t < this.mendedAt + MEND_INTERVAL) return;
    this.told.delete(path);
    this.mendedAt = this.t;
  }

  private numbered(shot: Omit<ShotReport, 'seq'>): { readonly changes: Record<string, Json>; readonly id: string; readonly report: ShotReport } {
    const seq = this.seq++;
    const node = this.nodes.shot(this.seat, seq);
    const report = settled(node, { ...shot, seq, by: shot.by === this.seat ? null : shot.by });
    return { changes: { [node.path]: node.write(report) }, id: shotId(this.seat, seq), report };
  }
}
