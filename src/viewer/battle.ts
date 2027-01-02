import { Vector3, type Camera, type Object3D, type Scene } from 'three';
import type { Atmosphere } from '../atmosphere/atmosphere';
import { FUSE_TIME, fuseEnd, LOAD_TIME, type Outcome } from '../combat/cannon';
import { launchFrom, MUZZLE_SPEED, toShip, turnToShip, type World } from '../combat/flight';
import { Projectiles, type Airborne, type Landing, type Source } from '../combat/projectiles';
import type { Grounding } from '../controls/grounding';
import { Effects } from '../effects/effects';
import { cookingSmoke, detailAt, explosion, fuseSpark, groundBurst, muzzleBlast, splinters, trail, word, WORD_REACH, type Burst } from '../effects/recipes';
import { settleShocks, shakeAt, shockFrom, type Shock } from '../effects/shake';
import type { Gear } from '../items/crew';
import { donenessOf, roasting } from '../items/galley';
import { isAmmo, isLit, type Item } from '../items/items';
import type { ShotReport } from '../net/schema';
import type { Spray } from '../ocean/spray';
import { LATE_HARM, shotHarms, type Blow } from '../player/crossfire';
import { blastHarm, type Victim } from '../player/damage';
import { WORLD } from '../player/frames';
import type { Vec3 } from '../player/nav';
import type { ShipPose } from '../sea/ship-motion';
import type { ShipUserData } from '../ships/build-ship';
import { barrelAxis, BREECH, MUZZLE, muzzleOf } from '../ships/cannon-geometry';
import type { RoomId } from '../ships/layout';
import { FALL_TIME, TOPPLE_END, type RigLook } from '../ships/mast-fall';
import { groundHit } from '../world/ground-hit';
import { MAX_SHOTS } from './item-view';
import { shipKey } from './vessel';

/** Um navio, como o combate o vê. */
export interface FightingShip {
  readonly key: string;
  readonly object: Object3D;
  readonly data: ShipUserData;
  readonly gear: Gear;
  readonly damage?: RigLook | null;
  /** Quando a água apagou o fogão. */
  readonly fireOutAt?: number;
  poseAt(t: number): ShipPose;
}

/** De onde sai o que voa, e o quê. */
type Flown = Pick<ShotReport, 't' | 'position' | 'velocity' | 'item'>;

/** Duração do clarão que ilumina o navio, em segundos. */
const FLASH_TIME = 0.15;
/** Emissões por segundo. */
const RATES = { fuse: 40, trail: 30, steam: 7, burnt: 14, scorch: 16 } as const;
const STILL: Vec3 = { x: 0, y: 0, z: 0 };
/** Tremor de um toque de leve, e a pancada, em m/s, a partir da qual saltam lascas: a do primeiro furo. */
const LEAST_JOLT = 0.08;
const SPLINTERS = 1;
const UP: Vec3 = { x: 0, y: 1, z: 0 };
/** Depois de uma pausa, só as emissões mais recentes importam. */
const MAX_TICKS = 6;
const seedOf = (t: number, salt = 0): number => (Math.floor(t * 1000) + salt * 7919) % 2 ** 31;

/** Uma bomba que explodiu na mão ou no canhão. */
export interface Blast {
  /** A identidade da explosão, a mesma em todo cliente. */
  readonly id: string;
  readonly t: number;
  /** No mundo. */
  readonly position: Vec3;
  /** O `frame.id` do navio em que foi, ou `null` fora de qualquer um. */
  readonly ship: string | null;
}

/** Projéteis no ar e tudo o que se vê de um combate: pavios, disparos, explosões, clarões e tremor. */
export class Battle {
  readonly projectiles = new Projectiles();
  readonly effects: Effects;
  /** Quem pode se ferir, posto a cada quadro, e o que o feriu desde a última leitura. */
  victim: Victim | null = null;
  /** Os voos que acabaram neste quadro: deles saem os golpes nos navios. */
  landings: readonly Landing[] = [];
  /** Chamado a cada disparo, fim de bala e explosão, com o lugar e o instante: é o que assusta os vendedores. */
  onBang: ((position: Vec3, t: number) => void) | null = null;
  /** Chamado a cada tiro de canhão e a cada explosão: é de onde sai o som. */
  onBoom: ((kind: 'shot' | 'explosion', position: Vec3, t: number) => void) | null = null;
  private blasts: Blast[] = [];
  private harms: Blow[] = [];
  private shocks: readonly Shock[] = [];
  private flashes = new Map<string, { spot: { room: RoomId | null; position: Vector3 }; until: number }>();
  private last: number;
  /** O quadro antes de `last`: o que se emite depois de `update` conta dele. */
  private before: number;
  private count = 0;
  private readonly eye = new Vector3();
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(scene: Scene, private readonly spray: Spray, start: number) {
    this.effects = new Effects(start);
    this.last = this.before = start;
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
    // Só se desenham alguns: os mais próximos.
    if (shots.length > MAX_SHOTS) shots.sort((a, b) => this.distance(a.position) - this.distance(b.position)).splice(MAX_SHOTS);
    return shots;
  }

  /** O que sai de um canhão que só este cliente muda: o tiro, ou a bomba que explode dentro dele. */
  fire(ship: FightingShip, gun: number, { kind, t, ammo }: Outcome, room: RoomId | null): void {
    if (kind === 'burst') return this.burst(ship, gun, t, room);
    const { position, direction } = muzzleOf(ship.data.guns[gun], ship.data.parts.gunPose(ship.gear.cannons[gun], t));
    this.shoot(ship, `${ship.key}-${this.count++}`, { ...launchFrom((at) => ship.poseAt(at), position, direction, MUZZLE_SPEED, t), item: ammo });
  }

  /** Um tiro de canhão de `ship`: o voo e o clarão na boca. `id` é o dele em todo cliente, e `by`, quem atirou. */
  shoot(ship: FightingShip, id: string, shot: Flown, by: number | null = null): void {
    const { position, velocity, t } = shot;
    this.fly(id, shot, { from: ship.key, crew: ship.key, by, thrown: false });
    const pose = ship.poseAt(t);
    const muzzle = toShip(pose, position);
    // A bala leva a velocidade do navio na boca do canhão: sem ela, sobra o rumo do cano.
    const { velocity: carry } = launchFrom((at) => ship.poseAt(at), muzzle, STILL, 0, t);
    const out = new Vector3(velocity.x - carry.x, velocity.y - carry.y, velocity.z - carry.z).normalize();
    const distance = this.distance(position);
    const burst: Burst = { position, carry, t, seed: seedOf(t), detail: detailAt(distance) };
    this.effects.emit(muzzleBlast(burst, out));
    this.say('bam', burst, distance);
    this.onBoom?.('shot', position, t);
    this.onBang?.(position, t);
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
    this.blast(`${ship.key}-burst-${gun}`, place.position, ship, data.roomAt(data.guns[gun].post), t, null);
  }

  /**
   * Um arremesso, deste jogador ou de outro. O que explode ao sair não voa: é a bomba que acabou o pavio na mão, e fere
   * a todos. `ship` e `room`: onde está quem o fez.
   */
  toss(id: string, shot: ShotReport, source: Source, ship: FightingShip | null, room: RoomId | null): void {
    const { t, position, velocity, explodesAt, from } = shot;
    if (explodesAt === null || explodesAt > t) return this.fly(id, shot, { ...source, from: from === null ? WORLD.id : shipKey(from), thrown: true });
    this.explode(position, velocity, t, ship ? 'cabum' : 'bum', ship, room);
    this.blast(id, position, ship, room, t, source.by);
  }

  private blast(shot: string, position: Vec3, ship: FightingShip | null, room: RoomId | null, t: number, by: number | null): void {
    this.blasts.push({ id: shot, t, position, ship: ship?.key ?? null });
    if (this.victim && t >= this.last - LATE_HARM) this.harms.push({ ...blastHarm(shot, t, position, { ship: ship?.key ?? null, room }, this.victim, groundHit), by });
  }

  /** As bombas que explodiram na mão ou no canhão desde a última chamada: ferem o navio. */
  takeBlasts(): readonly Blast[] {
    return this.blasts.splice(0);
  }

  /** O que feriu `victim` desde a última chamada. */
  takeHarms(): readonly Blow[] {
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
    const landings = (this.landings = this.projectiles.advance(t, worldOf));
    for (const landing of landings) this.land(landing, ships);
    if (this.victim && flights.length > 0) {
      const roomAt = (key: string, point: Vec3): string | null => {
        const ship = ships.find((ship) => ship.key === key);
        return ship ? ship.data.roomAt(this.inShip(ship, point)) : null;
      };
      this.harms.push(...shotHarms({ flights, landings, from: this.last, to: t }, this.victim, roomAt, groundHit));
    }
    for (const ship of ships) {
      this.smolder(ship, t);
      this.topple(ship, t);
    }
    if (handFuse) this.sparks(own, handFuse, t, 99);
    for (const { position, item, shot } of this.projectiles.at(t)) {
      if (!isAmmo(item)) continue;
      this.ticks(RATES.trail, t, (at) => this.effects.emit(trail(position, at, shot.explodesAt !== null, seedOf(at, 3))));
    }
    for (const { key, data } of ships) {
      const flash = this.flashes.get(key);
      data.parts.lamps.flash(flash && t < flash.until ? flash.spot : null);
    }
    this.shocks = settleShocks(this.shocks, t);
    this.effects.update(t, atmosphere);
    this.before = this.last;
    this.last = t;
  }

  /** O pé na lava viva: fumaça escura e faíscas. Depois de `update`, como `fizz`. */
  scorch(feet: Vec3, t: number): void {
    this.ticks(RATES.scorch, t, (at) => this.effects.emit([...cookingSmoke(feet, STILL, at, seedOf(at, 7), true), ...fuseSpark(feet, STILL, at, seedOf(at, 8))]), this.before);
  }

  /** Pavio aceso na mão de outra pessoa, num ponto do mundo. */
  fizz(point: Vec3, t: number, salt: number): void {
    this.ticks(RATES.fuse, t, (at) => this.effects.emit(fuseSpark(point, STILL, at, seedOf(at, 200 + salt))), this.before);
  }

  /** Uma batida do casco em que se está. `strength` de 0 a 1. */
  jolt(strength: number, t: number): void {
    this.shocks = [...this.shocks, { t, strength }];
  }

  /** O casco de `ship` bate noutro: a câmera de quem está nele treme conforme a pancada, e as lascas saltam do ponto do toque. */
  ram(ship: FightingShip, { t, point, jolt = 0, strength }: Grounding, aboard: boolean): void {
    if (aboard) this.jolt(Math.max(strength, LEAST_JOLT), t);
    if (jolt < SPLINTERS) return;
    // Da borda e para cima: entre os dois cascos, é o único lado livre.
    const { position } = this.moving(ship, { ...point, y: ship.data.profile.top }, t);
    this.effects.emit(splinters({ position, t, seed: seedOf(t), detail: detailAt(this.distance(position)) }, UP));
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
    // Fogo apagado não solta fumaça.
    if (t >= (ship.fireOutAt ?? Infinity)) return;
    const meat = roasting(gear.stove, t);
    const point = donenessOf(meat ?? { kind: 'pork', cooked: 0 });
    if (point !== 'done' && point !== 'burnt') return;
    const spot = data.stations.find(({ kind }) => kind === 'stove')!.position;
    const { position, velocity } = this.moving(ship, { x: spot.x - Math.sign(spot.x) * 0.16, y: spot.y + 0.02, z: spot.z }, t);
    this.ticks(point === 'burnt' ? RATES.burnt : RATES.steam, t, (at) => this.effects.emit(cookingSmoke(position, velocity, at, seedOf(at), point === 'burnt')));
  }

  /** O que se vê em volta de um mastro que cai: as lascas do estalo e a coluna de água do tope, com outra logo atrás. */
  private topple(ship: FightingShip, t: number): void {
    ship.damage?.masts.forEach(({ fell }, mast) => {
      if (!fell || this.last > fell.at + FALL_TIME) return;
      const { at, side } = fell;
      const now = (fall: number): boolean => at + fall > this.last && at + fall <= t;
      const point = (fall: number, along: number): Vec3 => this.moving(ship, ship.data.parts.mastPoint(mast, side, fall, along), at + fall).position;
      const [foot, down] = [point(0, 0), point(TOPPLE_END, 1)];
      const flat = Math.hypot(down.x - foot.x, down.z - foot.z) || 1;
      const outward = { x: (down.x - foot.x) / flat, y: 0, z: (down.z - foot.z) / flat };
      if (now(0)) {
        const distance = this.distance(foot);
        this.effects.emit(splinters({ position: foot, t: at, seed: seedOf(at), detail: detailAt(distance) }, outward));
        this.shake(distance, at);
      }
      for (const [fall, along] of [[TOPPLE_END, 1], [TOPPLE_END + 0.35, 0.6]]) {
        if (!now(fall)) continue;
        const { x, z } = point(fall, along);
        this.spray.burst({ origin: new Vector3(x, ship.poseAt(at + fall).y, z), outward: new Vector3(outward.x, 0, outward.z), carry: new Vector3(), strength: 1, size: 1.4 * along, seed: seedOf(at, 1 + along), time: at + fall });
      }
    });
  }

  private sparks(ship: FightingShip, point: Vec3, t: number, salt: number): void {
    const { position, velocity } = this.moving(ship, point, t);
    this.ticks(RATES.fuse, t, (at) => this.effects.emit(fuseSpark(position, velocity, at, seedOf(at, salt))));
  }

  /** Ponto do navio no mundo, com a velocidade dele. */
  private moving = (ship: FightingShip, point: Vec3, t: number) => launchFrom((at) => ship.poseAt(at), point, { x: 0, y: 0, z: 0 }, 0, t);

  private ticks(rate: number, t: number, emit: (t: number) => void, since = this.last): void {
    const to = Math.floor(t * rate);
    for (let k = Math.max(Math.floor(since * rate) + 1, to - MAX_TICKS); k <= to; k++) emit(k / rate);
  }

  private fly(id: string, { item, t, position, velocity }: Flown, from: Omit<Airborne, 'flight' | 'item'>): void {
    this.projectiles.launch({ id, ammo: isAmmo(item) ? item.kind : 'ball', t, position, velocity, explodesAt: fuseEnd(item) }, item, from);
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
    if (!thrown && !explodes) this.onBang?.(position, t);
    if (kind === 'hull' && !thrown) this.effects.emit(splinters(burst, back));
    if (soil) this.effects.emit(groundBurst(burst, back, soil, thrown ? 0.3 : 1));
    if (explodes) this.explode({ ...position, y: position.y + (kind === 'water' ? 1 : 0) }, { x: 0, y: 0, z: 0 }, t, kind === 'hull' ? 'cabum' : 'bum', struck, struck && struck.data.roomAt(this.inShip(struck, position)));
  }

  private explode(position: Vec3, carry: Vec3, t: number, name: 'bum' | 'cabum', struck: FightingShip | null, room: RoomId | null): void {
    const distance = this.distance(position);
    const burst: Burst = { position, carry, t, seed: seedOf(t), detail: detailAt(distance) };
    this.effects.emit(explosion(burst));
    this.say(name, burst, distance);
    this.onBoom?.('explosion', position, t);
    this.onBang?.(position, t);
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
