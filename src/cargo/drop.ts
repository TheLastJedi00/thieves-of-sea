import { clamp } from '../core/math';
import { toShip, toWorld } from '../combat/flight';
import { WORLD, type Body, type Frame } from '../player/frames';
import { move, STEP_HEIGHT, type NavSpace, type Vec3 } from '../player/nav';
import { lookDirection } from '../player/targeting';
import type { WaterAt } from '../player/water';
import { depthOf, goneAt, isTaken, type Cargo, type Resting } from './cargo';

/** Onde um volume fica ao sair das mãos, e onde ele está a cada instante. Puro. */

/** Lugar de um volume num navio: o centro da base, no espaço dele. */
export interface CargoSpot {
  readonly position: Readonly<Vec3>;
  /** Cômodo, ou `null` a céu aberto. */
  readonly room: string | null;
}

/** O que a carga precisa saber de um navio. */
export interface CargoShip {
  readonly frame: Frame;
  readonly spots: readonly CargoSpot[];
  readonly beam: number;
  /** Se o ponto está dentro da borda. */
  holds(x: number, y: number, z: number): boolean;
}

export interface Surroundings {
  readonly ships: readonly CargoShip[];
  readonly land: NavSpace;
  readonly waterAt: WaterAt;
}

/** Até onde se larga num lugar do navio, em metros no plano, e a diferença de altura para o piso de quem larga. */
export const DROP_REACH = 2;
const SAME_FLOOR = 1;
/** Quanto à frente do corpo o volume fica no chão ou na água, e a que distância da borda se lança ao mar, em metros. */
const AHEAD = 0.8;
/** Do lado de fora da borda até o centro do volume que se lança. */
const CLEAR = 0.7;
/** Água a partir da qual um volume boia, e quanto dele fica dentro d'água, em metros. */
const AFLOAT_FROM = 0.35;
export const DRAUGHT = 0.36;
/** Quando o volume começa a afundar antes de sumir, em segundos, e quanto, em metros. */
export const SINK_TIME = 30;
const SINK_DEPTH = 0.14;
/** Do costado ao centro do que boia junto dele, em metros. */
const BESIDE = 0.5;

/** Se quem está no convés tem a borda diante de si, olhando para fora. */
export function facesSea({ x, y, z, yaw }: Pick<Body, 'x' | 'y' | 'z' | 'yaw'>, ship: Pick<CargoShip, 'holds'>): boolean {
  const look = lookDirection(yaw, 0);
  return !ship.holds(x + look.x * AHEAD, y, z + look.z * AHEAD);
}

/**
 * Onde fica o volume que se larga em `t`, ou `null` num convés sem lugar. `forced`: quem morre, cai da rede ou é levado
 * de volta não escolhe, e o volume sempre acha onde ficar.
 */
export function dropPlace(body: Body, room: string | null, list: readonly Cargo[], around: Surroundings, t: number, forced: boolean): Resting | null {
  const ship = around.ships.find(({ frame }) => frame.id === body.frame);
  if (!ship) return body.mode === 'ladder' || body.mode === 'air' ? loose(body, around, t) : ahead(body, around, t);
  if (body.mode === 'ladder') return loose(toWorld(ship.frame.poseAt(t), body), around, t);
  if (room === null && facesSea(body, ship)) return overboard(body, ship, around, t);
  const spot = freeSpot(body, room, list, ship, forced);
  if (spot !== null) return { in: 'ship', ship: ship.frame.id, spot };
  return forced ? overboard({ ...body, yaw: body.x >= 0 ? -Math.PI / 2 : Math.PI / 2 }, ship, around, t) : null;
}

/** O lugar livre mais próximo, ou `null`. `anywhere`: em qualquer distância e cômodo. */
function freeSpot({ x, y, z }: Vec3, room: string | null, list: readonly Cargo[], { frame, spots }: CargoShip, anywhere: boolean): number | null {
  let [best, closest] = [null as number | null, Infinity];
  spots.forEach(({ position: p, room: where }, i) => {
    const near = where === room && Math.abs(p.y - y) < SAME_FLOOR;
    const away = Math.hypot(p.x - x, p.z - z) + (near ? 0 : anywhere ? 1000 : Infinity);
    if (away >= closest || (!anywhere && away > DROP_REACH) || isTaken(list, frame.id, i)) return;
    [best, closest] = [i, away];
  });
  return best;
}

/** Por cima da borda, na direção do olhar. */
function overboard(body: Body, ship: CargoShip, around: Surroundings, t: number): Resting {
  const look = lookDirection(body.yaw, 0);
  let away = 0;
  while (away < ship.beam * 4 && ship.holds(body.x + look.x * away, body.y, body.z + look.z * away)) away += 0.1;
  away += CLEAR;
  return loose(toWorld(ship.frame.poseAt(t), { x: body.x + look.x * away, y: body.y, z: body.z + look.z * away }), around, t);
}

/** À frente de quem anda ou nada, ou no lugar dele se ali não cabe. */
function ahead(body: Body, around: Surroundings, t: number): Resting {
  const look = lookDirection(body.yaw, 0);
  const to = { x: body.x + look.x * AHEAD, z: body.z + look.z * AHEAD };
  const next = move(around.land, body, to.x, to.z, body.grounded);
  const reached = next && Math.hypot(next.x - to.x, next.z - to.z) < 0.1 && (!body.grounded || next.ground !== null);
  return loose(reached ? { x: to.x, y: Math.max(next.y, body.y - STEP_HEIGHT), z: to.z } : body, around, t);
}

/** Solto num ponto do mundo, o volume cai no chão ou na água. */
function loose({ x, y, z }: Vec3, { land, waterAt }: Surroundings, t: number): Resting {
  const floor = land.supportAt(x, z, y, STEP_HEIGHT)?.y ?? -Infinity;
  return waterAt(x, z, t) - floor > AFLOAT_FROM ? { in: 'water', x, z, depth: 0, since: t } : { in: 'ground', frame: WORLD.id, x, y: floor, z, since: t };
}

/** O centro da base do volume no mundo. */
export interface Lie extends Vec3 {
  /** O navio em que está guardado, e o cômodo. */
  readonly ship: CargoShip | null;
  readonly room: string | null;
}

/** Onde está em `t` um volume fora das mãos. `null` nelas e num navio que não está no mapa. */
export function lie(at: Cargo['at'], around: Surroundings, t: number): Lie | null {
  if (at.in === 'hands') return null;
  if (at.in === 'water') {
    const { x, z } = besideHulls(at, around.ships, t);
    const surface = around.waterAt(x, z, t);
    const sunk = SINK_DEPTH * clamp((t - (goneAt(at) - SINK_TIME)) / 5, 0, 1);
    const bed = around.land.supportAt(x, z, surface, 1)?.y ?? -Infinity;
    return { x, y: Math.max(surface - DRAUGHT - sunk - depthOf(at, t), bed), z, ship: null, room: null };
  }
  const ship = around.ships.find(({ frame }) => frame.id === (at.in === 'ship' ? at.ship : at.frame)) ?? null;
  if (at.in === 'ground') return at.frame === WORLD.id ? { x: at.x, y: at.y, z: at.z, ship: null, room: null } : ship && { ...toWorld(ship.frame.poseAt(t), at), ship, room: null };
  const spot = ship?.spots[at.spot];
  return ship && spot ? { ...toWorld(ship.frame.poseAt(t), spot.position), ship, room: spot.room } : null;
}

/** Um casco que passa por cima do que boia o afasta para o costado. */
function besideHulls(at: { readonly x: number; readonly z: number }, ships: readonly CargoShip[], t: number): { x: number; z: number } {
  let { x, z } = at;
  for (const { frame, beam, holds } of ships) {
    const pose = frame.poseAt(t);
    if (Math.hypot(x - pose.x, z - pose.z) > beam * 5) continue;
    const p = toShip(pose, { x, y: pose.y, z });
    if (!holds(p.x, p.y, p.z)) continue;
    ({ x, z } = toWorld(pose, { ...p, x: (p.x < 0 ? -1 : 1) * (beam / 2 + BESIDE) }));
  }
  return { x, z };
}
