import { deleteApp, initializeApp } from 'firebase/app';
import { connectDatabaseEmulator, getDatabase, goOffline, goOnline } from 'firebase/database';
import { FUSE_TIME, LOAD_TIME } from '../../../src/combat/cannon';
import { MAX_FLIGHT, toShip, toWorld, type Impact, type World } from '../../../src/combat/flight';
import { Projectiles } from '../../../src/combat/projectiles';
import { helmAt } from '../../../src/controls/ship-controls';
import { EAT_TIME } from '../../../src/items/crew';
import { isAmmo, isLit, isMeat, type Item, type ItemKind } from '../../../src/items/items';
import type { GearOrder, GearReply } from '../../../src/items/orders';
import { FirebaseTransport } from '../../../src/net/firebase-transport';
import { openSession } from '../../../src/net/live-session';
import type { ShipSlot } from '../../../src/net/position';
import { LEASE_TIME, seaTime, type Hand, type Post, type ShotReport } from '../../../src/net/schema';
import type { EndReason, Session, ShipState } from '../../../src/net/session';
import { deckOf, modelOf, OPEN } from '../../../src/net/test-fleet';
import { shotHarms } from '../../../src/player/crossfire';
import { wakesUp } from '../../../src/player/death';
import { changeFrame, createBody, WORLD, type Body } from '../../../src/player/frames';
import type { Vec3 } from '../../../src/player/nav';
import { createVitals, FULL_HEALTH, heal, healthAt, hurtByShot, type Vitals } from '../../../src/player/vitals';
import { LIVE_SEA } from '../../../src/sea/sea-state';
import { courseAt, shipPose, type ShipPose } from '../../../src/sea/ship-motion';
import { waterHeight } from '../../../src/sea/waves';
import type { FastNet } from './fast-net';
import { isSunk, waterAt } from '../../../src/damage/damage';
import { shotBlow } from '../../../src/damage/sources';
import type { Hold } from './ledger';

/** Ajuda da API e do banco a quem joga. */
export interface Game {
  readonly net: FastNet;
  readonly database: { readonly host: string; readonly port: number; readonly name: string };
  readonly random: () => number;
}

/** O transporte do jogo, com o relógio do aparelho errado e a anotação do que as regras recusam. */
class Client extends FirebaseTransport {
  readonly refusals: string[] = [];

  constructor({ database: { host, port, name } }: Game, uid: string, clockError: number) {
    const app = initializeApp({ projectId: 'demo-thieves', appId: uid, databaseURL: `http://${host}:${port}?ns=${name}` }, `${uid}-${Math.random()}`);
    const db = getDatabase(app);
    connectDatabaseEmulator(db, host, port, { mockUserToken: { sub: uid } });
    super(db, () => void deleteApp(app));
    // O SDK mede contra a hora certa do processo: aqui entra o erro deste aparelho.
    let measured = this.serverOffset;
    Object.defineProperty(this, 'serverOffset', { get: () => measured - clockError, set: (value: number) => (measured = value) });
  }

  drop(): void {
    goOffline(this.db);
  }

  restore(): void {
    goOnline(this.db);
  }

  protected override refused(what: string): void {
    this.refusals.push(what);
  }
}

/** Um corpo no espaço em que estava, num instante certo. */
interface Track extends Readonly<Vec3> {
  readonly at: number;
  readonly ship: ShipSlot | null;
}

const pick = <T>(random: () => number, list: readonly T[]): T => list[Math.floor(random() * list.length)];
const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Alguém que joga sozinho: anda, puxa cordas, cozinha, atira e pula na água, até a rede ou o diretor o interromper. */
export class Sailor {
  session: Session | null = null;
  body: Body = createBody(WORLD.id, 0, 0, 0);
  ship: ShipSlot | null = null;
  vitals: Vitals = createVitals();
  killedBy: number | null = null;
  item: Item | null = null;
  /** O que se conta do navio dele. */
  hold: Hold | null = null;
  /** Desde quando está ligado sem falta. */
  steadySince = Infinity;
  /** A página parou, ou se fechou. */
  frozen = false;
  endedBy: EndReason | null = null;
  /** O diretor o quer parado, de mãos vazias; e se já está. */
  drafted = false;
  ready = false;
  readonly impacts = new Map<string, Impact>();
  readonly shots = new Map<string, ShotReport>();
  readonly tracks: Track[] = [];
  readonly tally: Record<string, number> = {};
  readonly refusals: string[] = [];
  client: Client | null = null;
  private projectiles = new Projectiles();
  private last = 0;
  /** Muda quando a página recarrega: o que se esperava da outra não vale mais. */
  private page = 0;
  private wounds: string[] = [];

  constructor(readonly game: Game, readonly uid: string, readonly nickname: string, readonly clockError: number) {}

  get online(): boolean {
    return this.session?.status === 'online' && this.client?.status === 'online' && !this.frozen;
  }

  /** Hora do aparelho, e a do mar como este cliente a estima. */
  private deviceNow = (): number => this.game.net.now + this.clockError;
  get t(): number {
    return seaTime(this.deviceNow() + (this.session?.clockOffset ?? 0));
  }

  get own(): ShipState | undefined {
    return this.session?.ships.find(({ own }) => own);
  }

  count(what: string): void {
    this.tally[what] = (this.tally[what] ?? 0) + 1;
  }

  /** Entra no mapa. O que tinha na mão é o que o servidor soube. */
  async open(map: string): Promise<void> {
    const page = ++this.page;
    this.endedBy = null;
    this.client = new Client(this.game, this.uid, this.clockError);
    const session = await openSession({ transport: this.client, map, uid: this.uid, connection: `aba${page}`, deviceNow: this.deviceNow, modelOf });
    this.session = session;
    this.projectiles = new Projectiles();
    this.shots.clear();
    this.impacts.clear();
    this.last = this.t;
    this.steadySince = this.game.net.now;
    this.vitals = session.resumed.vitals ?? createVitals();
    if (this.item && !session.resumed.item) this.hold!.doubt(this.item.kind);
    this.item = session.resumed.item;
    const { x, y, z } = deckOf(this.own!.ship).ladders[0].landing;
    [this.body, this.ship, this.frozen] = [createBody(`ship-${session.slot}`, x, y, z), session.slot, false];
    session.onEvent((event) => {
      if (event.kind === 'ended') this.endedBy = event.reason;
      if (event.kind === 'status' && event.status === 'reconnecting') this.count('reconectando');
      if (event.kind === 'died') this.count(event.seat === session.seat ? 'mortes' : 'mortes vistas');
      if (event.kind === 'shot') this.fly(event.id, event.seat, event.shot);
    });
  }

  /** Fecha a página. O que estava na mão volta com a próxima, se o servidor o soube. */
  shut(): void {
    this.page++;
    this.session?.close();
    this.keepRefusals();
    this.steadySince = Infinity;
    this.session = null;
  }

  private keepRefusals(): void {
    this.refusals.push(...(this.client?.refusals ?? []));
    if (this.client) this.client.refusals.length = 0;
  }

  drop(notice: number): void {
    const { net } = this.game;
    this.steadySince = Infinity;
    net.notice = notice;
    this.client!.drop();
    net.notice = null;
  }

  restore(): void {
    this.client!.restore();
  }

  /** Um quadro. */
  frame(): void {
    const { session, game: { net } } = this;
    if (!session || this.frozen || session.status === 'ended') return;
    if (this.online) this.steadySince = Math.min(this.steadySince, net.now);
    else this.steadySince = Infinity;
    const { t } = this;
    this.walk(t);
    session.update(t, { body: this.body, ship: this.ship, vitals: this.vitals, killedBy: this.killedBy, item: this.item });
    this.fight(t);
    this.tracks.push({ at: net.now, ship: this.ship, x: this.body.x, y: this.body.y, z: this.body.z });
    if (this.tracks.length > 20) this.tracks.shift();
    this.keepRefusals();
  }

  private walk(t: number): void {
    if (this.body.mode === 'swim') {
      const { body } = this;
      this.body = { ...body, x: body.x + body.vx * 0.1, z: body.z + body.vz * 0.1, y: waterHeight(LIVE_SEA, body.x, body.z, t) - 1.4 };
      return;
    }
    const leg = Math.floor(t * 1.5 + this.clockError);
    const turn = ((leg * 7919) % 628) / 100;
    const { body } = this;
    // Sempre de volta ao meio do convés.
    const [vx, vz] = this.vitals.death ? [0, 0] : [1.5 * Math.sin(turn) - body.x * 0.5, 1.5 * Math.cos(turn) - body.z * 0.5];
    this.body = { ...body, x: body.x + vx * 0.1, z: body.z + vz * 0.1, vx, vz, yaw: turn };
  }

  // Combate, como `viewer/battle.ts` o conta, sem tela.

  poseOf({ ship, voyage: { course } }: ShipState, t: number): ShipPose {
    const { length, beam, motion } = modelOf(ship);
    return shipPose({ length, beam, lag: motion.lag }, courseAt(course, t), LIVE_SEA, t);
  }

  /** Outra tripulação ocupou estes lugares, e a conta dos tiros dela recomeça. */
  forget(seats: readonly number[]): void {
    for (const id of [...this.shots.keys()]) if (seats.some((seat) => id.startsWith(`${seat}-`))) for (const known of [this.shots, this.impacts]) known.delete(id);
  }

  private fly(id: string, seat: number, shot: ShotReport): void {
    const { session } = this;
    if (this.shots.has(id)) this.count('tiro repetido');
    this.shots.set(id, shot);
    if (!isAmmo(shot.item)) return;
    const crew = shot.from ?? session!.mates.find((mate) => mate.seat === seat)?.ship ?? session!.slot;
    this.projectiles.launch({ id, ammo: shot.item.kind, t: shot.t, position: shot.position, velocity: shot.velocity, explodesAt: shot.explodesAt }, shot.item, { from: shot.from === null ? WORLD.id : `ship-${shot.from}`, crew: `ship-${crew}`, by: shot.by ?? seat, thrown: shot.thrown });
  }

  private fight(t: number): void {
    const { flights } = this.projectiles;
    const { ships, slot } = this.session!;
    const world = (from: string, thrown: boolean): World => ({
      waterAt: (x, z, at) => waterHeight(LIVE_SEA, x, z, at),
      strikeAt: (_, point, at) => {
        for (const ship of ships) {
          const id = `ship-${ship.slot}`;
          const { x, z } = courseAt(ship.voyage.course, at);
          const data = deckOf(ship.ship);
          if ((id === from && !thrown) || Math.hypot(point.x - x, point.z - z) > data.length) continue;
          const p = toShip(this.poseOf(ship, at), point);
          if (id === from ? data.touch(p) : data.hit(p)) return { ship: id, part: 'hull', index: 0, point: p, toward: 1 };
        }
        return null;
      },
      groundAt: () => null,
    });
    const landings = this.projectiles.advance(t, ({ from, thrown }) => world(from, thrown));
    for (const landing of landings) {
      this.impacts.set(landing.shot.id, landing.impact);
      if (landing.impact.ship === `ship-${slot}`) this.session!.damage.hurt(landing.impact.t, (hull, damage, rig) => shotBlow(hull, damage, rig, landing));
    }
    const aboard = ships.find((ship) => ship.slot === this.ship);
    if (!this.vitals.death && (aboard || this.ship === null)) {
      const feet = aboard ? toWorld(this.poseOf(aboard, t), this.body) : this.body;
      for (const blow of shotHarms({ flights, landings, from: this.last, to: t }, { crew: `ship-${slot}`, feet, place: { ship: this.ship === null ? null : `ship-${this.ship}`, room: null } }, () => null, () => null)) {
        const before = this.vitals;
        this.vitals = hurtByShot(before, blow);
        if (this.vitals === before) continue;
        this.count('feridas');
        if (this.wounds.includes(blow.shot)) this.count('ferida repetida');
        this.wounds.push(blow.shot);
        if (this.vitals.death) this.killedBy = blow.by;
      }
    }
    this.last = t;
    if (!wakesUp(this.vitals, t)) return;
    [this.vitals, this.killedBy] = [createVitals(), null];
  }

  // O que as mãos fazem.

  sleep(seconds: number): Promise<void> {
    return this.game.net.sleep(seconds * 1000);
  }

  /** Um pedido, com a conta do que ele faz ao estoque. */
  async order(order: GearOrder): Promise<GearReply> {
    const { page, hold, session } = this;
    // A página ainda recarrega.
    if (!session) return { done: false, reason: 'lost' };
    const given = 'item' in order && typeof order.item === 'object' ? order.item : null;
    if (given) this.item = null;
    const reply = await session.order(order);
    // A página fechou, ou a rede caiu, no meio: não se sabe se valeu.
    if (page !== this.page || (!reply.done && reply.reason === 'lost')) {
      if (page === this.page) this.count('pedidos perdidos');
      const kind = given?.kind ?? (order.kind === 'take' ? order.item : null);
      if (order.kind !== 'light' && order.kind !== 'lamp') hold!.doubt(kind);
      return { done: false, reason: 'lost' };
    }
    if (reply.done) {
      if (reply.item) this.item = reply.item;
      // O que entra no canhão só sai voando.
      if (order.kind === 'load') hold!.spent(order.item.kind);
    } else {
      if (given && reply.reason === 'busy') this.item = given;
      this.count(`negados: ${order.kind}`);
    }
    return reply;
  }

  private spend(): void {
    if (this.item) this.hold!.spent(this.item.kind);
    this.item = null;
  }

  /** Livra-se do que tem na mão: guarda, come ou joga na água. */
  async emptyHands(): Promise<void> {
    for (let i = 0; this.item && this.canAct && i < 3; i++) {
      const { item } = this;
      if (!isLit(item) && (await this.order({ kind: 'store', item, chest: isMeat(item) ? 'food' : isAmmo(item) ? 'ammo' : 'planks' })).done) return;
      if (this.item && this.canAct) this.toss();
    }
  }

  toss(): void {
    const { item, own, t } = this;
    if (!item || !own) return;
    const pose = this.poseOf(own, t);
    const at = toWorld(pose, { x: this.body.x, y: this.body.y + 1.6, z: this.body.z });
    const turn = this.game.random() * 2 * Math.PI;
    const { id, shot } = this.session!.throwItem({ t, position: at, velocity: { x: 8 * Math.sin(turn), y: 4, z: 8 * Math.cos(turn) }, item, explodesAt: !isAmmo(item) || item.litAt === null ? null : item.litAt + 8, from: this.ship, thrown: true });
    this.spend();
    this.fly(id, this.session!.seat, shot);
    this.count('arremessos');
  }

  /** No navio que afunda, e até a conta dos itens recomeçar com ele, ninguém mexe em nada. */
  get canAct(): boolean {
    const { own } = this;
    return this.online && this.vitals.death === null && own !== undefined && (own.damage?.life ?? 0) === this.hold!.life && !(own.damage && isSunk(own.damage, modelOf(own.ship).hull, this.t));
  }

  /** Prega um furo, com uma tábua da pilha. */
  private async mend(): Promise<void> {
    if (!(await this.order({ kind: 'take', item: 'plank' })).done || this.item?.kind !== 'plank') return;
    await this.sleep(1);
    const slots = this.own?.damage?.holes.map(({ slot }) => slot) ?? [];
    if (slots.length === 0 || !this.canAct) return;
    this.session!.work({ post: 'hole', index: pick(this.game.random, slots), dir: 1 });
    const { session, page } = this;
    for (let i = 0; i < 80 && this.canAct && page === this.page; i++) {
      if (session!.damage.nailed(this.item?.kind === 'plank')) {
        this.spend();
        this.count('tábuas');
        break;
      }
      await this.sleep(0.1);
    }
    if (page === this.page) session!.work(null);
  }

  /** Alguns baldes para fora. */
  private async bail(): Promise<void> {
    for (let i = 0; i < 4 && this.canAct && !this.drafted; i++) {
      if (this.session!.damage.dip(this.t) > 0) this.count('baldes');
      await this.sleep(3);
    }
  }

  /** Joga até `over`. */
  async play(over: () => boolean): Promise<void> {
    const { random } = this.game;
    while (!over()) {
      if (!this.canAct) {
        await this.sleep(0.5);
        continue;
      }
      if (this.drafted) {
        // Pronto, o que lhe vier à mão fica nela até o diretor o soltar.
        if (!this.ready) await this.emptyHands();
        this.ready ||= this.item === null && this.canAct;
        await this.sleep(0.2);
        continue;
      }
      const { page } = this;
      const deed = random();
      const { damage, ship } = this.own!;
      if (this.item) await this.emptyHands();
      else if (damage && damage.holes.length > 0 && random() < 0.7) await this.mend();
      else if (damage && waterAt(damage, modelOf(ship).hull, this.t) > 5 && random() < 0.5) await this.bail();
      else if (deed < 0.4) await this.shoot();
      else if (deed < 0.55) await this.steer();
      else if (deed < 0.75) await this.haul();
      else if (deed < 0.87) await this.roast();
      else if (deed < 0.92) await this.swim();
      else await this.tinker();
      if (page === this.page && !this.drafted) await this.sleep(0.5 + 2 * random());
    }
  }

  private async haul(): Promise<void> {
    const { random } = this.game;
    const { own, t } = this;
    const { masts } = modelOf(own!.ship);
    const mast = Math.floor(random() * masts.length);
    const furled = own!.controls.sails[mast].value < 0.6;
    const hand: Hand = own!.controls.anchor.value > 0 && own!.controls.anchor.rate <= 0 ? { post: 'capstan', index: 0, dir: 1 } : random() < 0.5 ? { post: 'sail', index: mast, dir: furled || random() < 0.7 ? 1 : -1 } : { post: 'brace', index: 2 * mast + (random() < 0.5 ? 1 : 0), dir: 1 };
    if (hand.post === 'sail' && t % 97 < 2) this.session!.dropAnchor();
    this.session!.work(hand);
    this.count('cordas');
    await this.sleep(2 + 5 * random());
    this.session?.work(null);
  }

  /** Mantém o navio em roda do mesmo lugar, para as tripulações se encontrarem. */
  private async steer(): Promise<void> {
    if (!(await this.session!.takePost('helm'))) return this.count('timão ocupado');
    this.count('timão');
    for (let i = 0; i < 25 && this.canAct && !this.drafted; i++) {
      const own = this.own!;
      const { x, z, heading } = courseAt(own.voyage.course, this.t);
      const [dx, dz] = [OPEN.x - x, OPEN.z - z];
      const off = wrap(Math.atan2(dx, -dz) - heading);
      const wanted = Math.hypot(dx, dz) < 120 ? 0.4 : Math.max(-1, Math.min(1, off));
      const gap = wanted - helmAt(own.controls, this.t);
      this.session!.work(Math.abs(gap) < 0.1 ? null : { post: 'helm', index: 0, dir: gap > 0 ? 1 : -1 });
      await this.sleep(0.4);
    }
    this.session?.work(null);
    this.session?.leavePost('helm');
  }

  private async shoot(): Promise<void> {
    const { random } = this.game;
    const { guns } = deckOf(this.own!.ship);
    const gun = this.bearing(guns.length);
    const post: Post = `gun${gun}`;
    if (!(await this.session!.takePost(post))) return this.count('canhão ocupado');
    const kind: ItemKind = random() < 0.8 ? 'ball' : 'bomb';
    if ((await this.order({ kind: 'take', item: kind })).done && this.item) {
      await this.sleep(1.5);
      const { item } = this;
      if (item && this.canAct && (await this.order({ kind: 'load', gun, item })).done) {
        this.session!.aim(gun, random() < 0.5 ? 1 : -1, random() < 0.6 ? -1 : 0);
        await this.sleep(LOAD_TIME + 0.2);
        this.session?.aim(gun, 0, 0);
      }
    }
    // Também o que outro deixou carregado.
    if (this.canAct && (await this.order({ kind: 'light', gun })).done) {
      this.count('pavios');
      await this.sleep(FUSE_TIME + 0.5);
    }
    this.session?.leavePost(post);
  }

  /** O canhão que mais aponta para um navio inimigo. */
  private bearing(count: number): number {
    const own = this.own!;
    const pose = this.poseOf(own, this.t);
    const enemy = pick(this.game.random, this.session!.ships.filter((it) => !it.own));
    if (!enemy) return Math.floor(this.game.random() * count);
    const at = courseAt(enemy.voyage.course, this.t);
    const p = toShip(pose, { x: at.x, y: pose.y, z: at.z });
    const { guns } = deckOf(own.ship);
    const facing = guns.flatMap((gun, i) => (Math.sign(gun.side) === Math.sign(p.x) ? [i] : []));
    return pick(this.game.random, facing);
  }

  private async roast(): Promise<void> {
    const { random } = this.game;
    if (this.own!.gear.stove.meat && (await this.order({ kind: 'takeRoast' })).done) return void (await this.eat());
    if (!(await this.order({ kind: 'take', item: pick(random, ['pork', 'chicken', 'fish', 'snake'] as const) })).done || !this.item) return;
    await this.sleep(1);
    if (this.item && this.canAct) await this.order({ kind: 'cook', item: this.item });
    if (this.own?.gear.stock.cooked.length && this.canAct && !this.item) await this.order({ kind: 'takeCooked', index: 0 });
  }

  private async eat(): Promise<void> {
    const { page } = this;
    await this.sleep(EAT_TIME);
    if (page !== this.page || !this.item || this.game.random() < 0.5) return;
    if (healthAt(this.vitals, this.t) < FULL_HEALTH) this.vitals = heal(this.vitals, 30, this.t);
    this.spend();
    this.count('refeições');
  }

  /** Um mergulho ao lado do navio, e a volta pela escada. */
  private async swim(): Promise<void> {
    const { own, t, session } = this;
    const frame = { id: this.body.frame, poseAt: (at: number) => this.poseOf(own!, at) };
    const { beam } = modelOf(own!.ship);
    this.body = { ...changeFrame({ ...this.body, x: beam / 2 + 2 }, frame, WORLD, t), mode: 'swim', vx: 1, vy: 0, vz: 0.5 };
    this.ship = null;
    this.count('mergulhos');
    await this.sleep(6);
    if (this.session !== session) return;
    const { x, y, z } = deckOf(own!.ship).ladders[0].landing;
    [this.body, this.ship] = [createBody(`ship-${session!.slot}`, x, y, z), session!.slot];
  }

  private async tinker(): Promise<void> {
    const { random } = this.game;
    if (random() < 0.5) return void (await this.order({ kind: 'lamp', lamp: 0 }));
    if (!(await this.session!.takePost('table'))) return;
    const view = { x: Math.round(random() * 4000), z: Math.round(random() * 4000), zoom: 2 as const };
    this.session?.moveChart(view);
    this.count(`marcador ${await this.session?.toggleMarker(view)}`);
    await this.sleep(1);
    this.session?.leavePost('table');
  }
}

/** Depois disto, quem cai já perdeu a concessão, em segundos, e o que voava já caiu. */
export const QUIET = LEASE_TIME / 1000 + MAX_FLIGHT;
