import { Vector3, type Camera, type Object3D, type Scene } from 'three';
import type { Atmosphere } from '../atmosphere/atmosphere';
import { BOMB_FUSE, FUSE_TIME, LOAD_TIME, type Outcome } from '../combat/cannon';
import { launchFrom, MUZZLE_SPEED, toShip, turnToShip, type Shot, type World } from '../combat/flight';
import { Projectiles, type Airborne, type Landing } from '../combat/projectiles';
import { Effects } from '../effects/effects';
import { cookingSmoke, detailAt, explosion, fuseSpark, groundBurst, muzzleBlast, splinters, trail, word, WORD_REACH, type Burst } from '../effects/recipes';
import { settleShocks, shakeAt, shockFrom, type Shock } from '../effects/shake';
import type { Gear } from '../items/crew';
import { donenessOf, roasting } from '../items/galley';
import { isLit, isMeat, type Item } from '../items/items';
import type { Spray } from '../ocean/spray';
import { shotHarms } from '../player/crossfire';
import { blastHarm, type ShotHarm, type Victim } from '../player/damage';
import type { Vec3 } from '../player/nav';
import type { ShipPose } from '../sea/ship-motion';
import type { ShipUserData } from '../ships/build-ship';
import { barrelAxis, BREECH, MUZZLE, muzzleOf } from '../ships/cannon-geometry';
import type { RoomId } from '../ships/layout';
import { groundHit } from '../world/ground-hit';

/** Um navio, como o combate o vê. */
export interface FightingShip {
  readonly key: string;
  readonly object: Object3D;
  readonly data: ShipUserData;
  readonly gear: Gear;
  poseAt(t: number): ShipPose;
}

/** De onde sai um arremesso: um navio ou, com a pose parada na origem, o mundo. */
export type Origin = Pick<FightingShip, 'key' | 'poseAt'>;

/** De onde sai o que voa, e o quê. */
type Flown = Pick<Shot, 't' | 'position' | 'velocity'> & { readonly item: Item };

/** Rapidez de um arremesso, em m/s. */
const THROW_SPEED = 9;
/** Duração do clarão que ilumina o navio, em segundos. */
const FLASH_TIME = 0.15;
/** Emissões por segundo. */
const RATES = { fuse: 40, trail: 30, steam: 7, burnt: 14, scorch: 16 } as const;
const STILL: Vec3 = { x: 0, y: 0, z: 0 };
/** Depois de uma pausa, só as emissões mais recentes importam. */
const MAX_TICKS = 6;
const seedOf = (t: number, salt = 0): number => (Math.floor(t * 1000) + salt * 7919) % 2 ** 31;

/** Projéteis no ar e tudo o que se vê de um combate: pavios, disparos, explosões, clarões e tremor. */
export class Battle {
  readonly projectiles = new Projectiles();
  readonly effects: Effects;
  /** Quem pode se ferir, posto a cada quadro, e o que o feriu desde a última leitura. */
  victim: Victim | null = null;
  private harms: ShotHarm[] = [];
  private shocks: readonly Shock[] = [];
  private flashes = new Map<string, { spot: { room: RoomId | null; position: Vector3 }; until: number }>();
  private last: number;
  private count = 0;
  private readonly eye = new Vector3();
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(scene: Scene, private readonly spray: Spray, start: number) {
    this.effects = new Effects(start);
    this.last = start;
    scene.add(this.effects);
  }

  /** O que voa e a munição que entra nos canhões de `ship`, no mundo. */
  flying(ship: FightingShip, t: number): { position: Vec3; spin: number; item: Item }[] {
    const shots = this.projectiles.at(t).map(({ position, age, item }) => ({ position, spin: age * 9, item }));
    ship.gear.cannons.forEach(({ load }, i) => {
      const age = load ? (t - load.since) / LOAD_TIME : 1;
      if (!load || age >= 1) return;
      const along = MUZZLE + 0.4 - 0.8 * Math.min(age / 0.7, 1);
      const { position } = barrelAxis(ship.data.guns[i], ship.data.parts.gunPose(ship.gear.cannons[i], t), along);
      shots.push({ position: ship.object.localToWorld(position), spin: 0, item: load.ammo });
    });
    return shots;
  }

  /** O que sai de um canhão que só este cliente muda: o tiro, ou a bomba que explode dentro dele. */
  fire(ship: FightingShip, gun: number, { kind, t, ammo }: Outcome, room: RoomId | null): void {
    if (kind === 'burst') return this.burst(ship, gun, t, room);
    const { position, direction } = muzzleOf(ship.data.guns[gun], ship.data.parts.gunPose(ship.gear.cannons[gun], t));
    this.shoot(ship, `${ship.key}-${this.count++}`, { ...launchFrom((at) => ship.poseAt(at), position, direction, MUZZLE_SPEED, t), item: ammo });
  }

  /** Um tiro de canhão de `ship`: o voo e o clarão na boca. `id` é o dele em todo cliente. */
  shoot(ship: FightingShip, id: string, { item, ...start }: Flown): void {
    const { position, velocity, t } = start;
    this.launch(ship, id, item, start, false);
    const pose = ship.poseAt(t);
    const muzzle = toShip(pose, position);
    // A bala leva a velocidade do navio na boca do canhão: sem ela, sobra o rumo do cano.
    const { velocity: carry } = launchFrom((at) => ship.poseAt(at), muzzle, STILL, 0, t);
    const out = new Vector3(velocity.x - carry.x, velocity.y - carry.y, velocity.z - carry.z).normalize();
    const distance = this.distance(position);
    const burst: Burst = { position, carry, t, seed: seedOf(t), detail: detailAt(distance) };
    this.effects.emit(muzzleBlast(burst, out));
    this.say('bam', burst, distance);
    this.shake(distance, t);
    const inShip = turnToShip(pose, out);
    this.flash(ship, new Vector3(muzzle.x + inShip.x / 2, muzzle.y + inShip.y / 2, muzzle.z + inShip.z / 2), null, t);
  }

  /** A bomba acesa explode dentro do canhão. */
  burst(ship: FightingShip, gun: number, t: number, room: RoomId | null): void {
    const { data } = ship;
    const { position, direction } = muzzleOf(data.guns[gun], data.parts.gunPose(ship.gear.cannons[gun], t));
    const place = launchFrom((at) => ship.poseAt(at), position, direction, 0, t);
    this.explode(place.position, place.velocity, t, 'cabum', ship, room);
    this.blast(`${ship.key}-burst-${gun}`, place.position, ship, data.roomAt(data.guns[gun].post), t);
  }

  /** Arremessa um item na direção do olhar. */
  toss(ship: Origin, item: Item, { eye, look }: { eye: Vec3; look: Vec3 }, t: number): void {
    const from = { x: eye.x + look.x * 0.4, y: eye.y - 0.15 + look.y * 0.4, z: eye.z + look.z * 0.4 };
    this.launch(ship, `${ship.key}-${this.count++}`, item, launchFrom((at) => ship.poseAt(at), from, look, THROW_SPEED, t), true);
  }

  /** Um item que cai da mão de quem morreu, sem impulso. */
  drop(ship: Origin, item: Item, eye: Vec3, t: number): void {
    this.launch(ship, `${ship.key}-${this.count++}`, item, launchFrom((at) => ship.poseAt(at), { ...eye, y: eye.y - 0.4 }, { x: 0, y: -1, z: 0 }, 0, t), true);
  }

  /** A bomba acabou o pavio na mão. `ship` é o navio em que se está, se houver. */
  burstInHand(from: Origin, ship: FightingShip | null, { eye, look }: { eye: Vec3; look: Vec3 }, room: RoomId | null, t: number): void {
    const at = { x: eye.x + look.x * 0.9, y: eye.y - 0.1 + look.y * 0.9, z: eye.z + look.z * 0.9 };
    const { position, velocity } = launchFrom((when) => from.poseAt(when), at, look, 0, t);
    this.explode(position, velocity, t, ship ? 'cabum' : 'bum', ship, room);
    this.blast('hand', position, ship, room, t);
  }

  private blast(shot: string, position: Vec3, ship: FightingShip | null, room: RoomId | null, t: number): void {
    if (this.victim) this.harms.push(blastHarm(`${shot}-${t}`, t, position, { ship: ship?.key ?? null, room }, this.victim, groundHit));
  }

  /** O que feriu `victim` desde a última chamada. */
  takeHarms(): readonly ShotHarm[] {
    const { harms } = this;
    this.harms = [];
    return harms;
  }

  /** Leva tudo até `t`. `handFuse`: ponta do pavio da bomba acesa na mão, no espaço do navio `own`. */
  update(t: number, camera: Camera, atmosphere: Atmosphere, own: FightingShip, ships: readonly FightingShip[], worldOf: (from: Pick<Airborne, 'from' | 'thrown'>) => World, handFuse: Vec3 | null): void {
    this.eye.copy(camera.position);
    this.effects.follow(this.eye);
    this.spray.follow(this.eye);
    const { flights } = this.projectiles;
    const landings = this.projectiles.advance(t, worldOf);
    for (const landing of landings) this.land(landing, ships);
    if (this.victim && flights.length > 0) {
      const roomAt = (key: string, point: Vec3): string | null => {
        const ship = ships.find((ship) => ship.key === key);
        return ship ? ship.data.roomAt(this.inShip(ship, point)) : null;
      };
      this.harms.push(...shotHarms({ flights, landings, from: this.last, to: t }, this.victim, roomAt, groundHit));
    }
    for (const ship of ships) this.smolder(ship, t);
    if (handFuse) this.sparks(own, handFuse, t, 99);
    for (const { position, item, shot } of this.projectiles.at(t)) {
      if (isMeat(item)) continue;
      this.ticks(RATES.trail, t, (at) => this.effects.emit(trail(position, at, shot.explodesAt !== null, seedOf(at, 3))));
    }
    for (const { key, data } of ships) {
      const flash = this.flashes.get(key);
      data.parts.lamps.flash(flash && t < flash.until ? flash.spot : null);
    }
    this.shocks = settleShocks(this.shocks, t);
    this.effects.update(t, atmosphere);
    this.last = t;
  }

  /** O pé na lava viva: fumaça escura e faíscas. */
  scorch(feet: Vec3, t: number): void {
    this.ticks(RATES.scorch, t, (at) => this.effects.emit([...cookingSmoke(feet, STILL, at, seedOf(at, 7), true), ...fuseSpark(feet, STILL, at, seedOf(at, 8))]));
  }

  /** Pavio aceso na mão de outra pessoa, num ponto do mundo. */
  fizz(point: Vec3, t: number, salt: number): void {
    this.ticks(RATES.fuse, t, (at) => this.effects.emit(fuseSpark(point, STILL, at, seedOf(at, 200 + salt))));
  }

  /** Uma batida do casco em que se está. `strength` de 0 a 1. */
  jolt(strength: number, t: number): void {
    this.shocks = [...this.shocks, { t, strength }];
  }

  /** Some com tudo o que voa, brilha ou treme: o navio foi para outro lugar do mapa. */
  reset(): void {
    this.projectiles.reset();
    this.effects.reset();
    this.spray.reset();
    this.shocks = [];
    this.harms = [];
    this.flashes.clear();
  }

  /** Treme a câmera, depois que ela já está nos olhos do jogador. */
  shakeCamera(camera: Camera, t: number): void {
    if (this.calm.matches || this.shocks.length === 0) return;
    const { yaw, pitch, roll } = shakeAt(this.shocks, t);
    camera.rotateY(yaw);
    camera.rotateX(pitch);
    camera.rotateZ(roll);
  }

  /** Pavios dos canhões e o que sai do fogão. */
  private smolder(ship: FightingShip, t: number): void {
    const { data, gear } = ship;
    gear.cannons.forEach((cannon, i) => {
      const gun = data.guns[i];
      if (cannon.fuseAt !== null) {
        // O fogo desce pelo pavio até o ouvido, no alto da culatra.
        const left = 1 - Math.min(Math.max((t - cannon.fuseAt) / FUSE_TIME, 0), 1);
        const { position } = barrelAxis(gun, data.parts.gunPose(cannon, t), BREECH + 0.3);
        this.sparks(ship, position.add(new Vector3(0, (0.17 + 0.14 * left) * gun.scale, 0)), t, i);
      }
      if (cannon.load && isLit(cannon.load.ammo)) this.sparks(ship, muzzleOf(gun, data.parts.gunPose(cannon, t)).position, t, i + 50);
    });
    const meat = roasting(gear.stove, t);
    const point = donenessOf(meat ?? { kind: 'pork', cooked: 0 });
    if (point !== 'done' && point !== 'burnt') return;
    const spot = data.stations.find(({ kind }) => kind === 'stove')!.position;
    const { position, velocity } = this.moving(ship, { x: spot.x - Math.sign(spot.x) * 0.16, y: spot.y + 0.02, z: spot.z }, t);
    this.ticks(point === 'burnt' ? RATES.burnt : RATES.steam, t, (at) => this.effects.emit(cookingSmoke(position, velocity, at, seedOf(at), point === 'burnt')));
  }

  private sparks(ship: FightingShip, point: Vec3, t: number, salt: number): void {
    const { position, velocity } = this.moving(ship, point, t);
    this.ticks(RATES.fuse, t, (at) => this.effects.emit(fuseSpark(position, velocity, at, seedOf(at, salt))));
  }

  /** Ponto do navio no mundo, com a velocidade dele. */
  private moving = (ship: FightingShip, point: Vec3, t: number) => launchFrom((at) => ship.poseAt(at), point, { x: 0, y: 0, z: 0 }, 0, t);

  private ticks(rate: number, t: number, emit: (t: number) => void): void {
    const to = Math.floor(t * rate);
    for (let k = Math.max(Math.floor(this.last * rate) + 1, to - MAX_TICKS); k <= to; k++) emit(k / rate);
  }

  private launch(ship: Origin, id: string, item: Item, { t, position, velocity }: ReturnType<typeof launchFrom>, thrown: boolean): void {
    const explodesAt = !isMeat(item) && item.litAt !== null ? item.litAt + BOMB_FUSE : null;
    this.projectiles.launch({ id, ammo: isMeat(item) ? 'ball' : item.kind, t, position, velocity, explodesAt }, item, ship.key, thrown);
  }

  /** O fim de um voo. */
  private land({ impact: { kind, position, t, explodes, ship: key, soil }, shot, thrown }: Landing, ships: readonly FightingShip[]): void {
    const { velocity: v } = shot;
    const flat = Math.hypot(v.x, v.z) || 1;
    const struck = ships.find((ship) => ship.key === key) ?? null;
    if (kind === 'water') {
      const [strength, size] = explodes ? [0.8, 1.1] : thrown ? [0.05, 0.14] : [0.45, 0.8];
      this.spray.burst({ origin: new Vector3(position.x, position.y, position.z), outward: new Vector3(v.x / flat, 0, v.z / flat), carry: new Vector3(), strength, size, seed: seedOf(t), time: t });
    }
    const back = { x: -v.x / flat, y: 0, z: -v.z / flat };
    const burst: Burst = { position, t, seed: seedOf(t), detail: detailAt(this.distance(position)) };
    if (kind === 'hull' && !thrown) this.effects.emit(splinters(burst, back));
    if (soil) this.effects.emit(groundBurst(burst, back, soil, thrown ? 0.3 : 1));
    if (explodes) this.explode({ ...position, y: position.y + (kind === 'water' ? 1 : 0) }, { x: 0, y: 0, z: 0 }, t, kind === 'hull' ? 'cabum' : 'bum', struck, struck && struck.data.roomAt(this.inShip(struck, position)));
  }

  private explode(position: Vec3, carry: Vec3, t: number, name: 'bum' | 'cabum', struck: FightingShip | null, room: RoomId | null): void {
    const distance = this.distance(position);
    const burst: Burst = { position, carry, t, seed: seedOf(t), detail: detailAt(distance) };
    this.effects.emit(explosion(burst));
    this.say(name, burst, distance);
    this.shake(distance, t);
    if (struck) this.flash(struck, this.inShip(struck, position), room, t);
  }

  private inShip = ({ object }: FightingShip, { x, y, z }: Readonly<Vec3>): Vector3 => object.worldToLocal(new Vector3(x, y, z));

  private flash({ key }: FightingShip, position: Vector3, room: RoomId | null, t: number): void {
    this.flashes.set(key, { spot: { room, position }, until: t + FLASH_TIME });
  }

  private say(name: 'bam' | 'bum' | 'cabum', { position, carry, t }: Burst, distance: number): void {
    if (distance <= WORD_REACH) this.effects.emit([word(name, position, carry!, distance, t)]);
  }

  private shake(distance: number, t: number): void {
    const shock = shockFrom(distance, t);
    if (shock.strength > 0) this.shocks = [...this.shocks, shock];
  }

  private distance = ({ x, y, z }: Vec3): number => Math.hypot(x - this.eye.x, y - this.eye.y, z - this.eye.z);
}
