import type { AmmoKind } from '../items/items';
import type { Vec3 } from '../player/nav';
import type { ShipPose } from '../sea/ship-motion';
import type { GroundHit } from '../world/ground-hit';
import type { SoilKind } from '../world/soil';

export const GRAVITY = 9.81;
/** Arrasto do ar, proporcional à velocidade, por segundo. */
export const DRAG = 0.12;
export const MUZZLE_SPEED = 70;
/** Passo fixo da busca do impacto, em segundos. */
export const FLIGHT_STEP = 1 / 60;
/** Nenhum tiro voa mais que isto. */
export const MAX_FLIGHT = 12;

/** O evento de um tiro ou arremesso: dele saem o voo, o impacto e os efeitos, iguais em todo cliente. */
export interface Shot {
  readonly id: string;
  readonly ammo: AmmoKind;
  readonly t: number;
  readonly position: Vec3;
  readonly velocity: Vec3;
  /** Instante em que a bomba explode, ou `null` se não está acesa. */
  readonly explodesAt: number | null;
}

/** Onde o projétil está em `t`, em fórmula fechada: a velocidade cai para a do ar parado, e ele fica para trás do navio. */
export function flightAt({ t: t0, position: p, velocity: v }: Pick<Shot, 't' | 'position' | 'velocity'>, t: number): Vec3 {
  const age = Math.max(t - t0, 0);
  const reach = (1 - Math.exp(-DRAG * age)) / DRAG;
  return { x: p.x + v.x * reach, y: p.y + (v.y + GRAVITY / DRAG) * reach - (GRAVITY / DRAG) * age, z: p.z + v.z * reach };
}

/** O que o projétil pode encontrar. */
export interface World {
  waterAt(x: number, z: number, t: number): number;
  /** Casco de um navio que não é o de quem atirou, com o ponto dentro dele em `t`; o nome dele, ou `null`. */
  hullAt(point: Vec3, t: number): string | null;
  /** Primeiro toque no terreno, numa peça ou num obstáculo, no trecho reto de um passo, ou `null`. */
  groundAt(from: Vec3, to: Vec3): GroundHit | null;
}

export interface Impact {
  readonly kind: 'water' | 'hull' | 'ground' | 'air';
  readonly t: number;
  readonly position: Vec3;
  /** Se a bomba explode aqui. */
  readonly explodes: boolean;
  /** Navio atingido. */
  readonly ship: string | null;
  /** Solo atingido. */
  readonly soil: SoilKind | null;
}

/** Progresso da busca: quantos passos fixos já foram verificados. */
export interface Flight {
  readonly shot: Shot;
  readonly step: number;
}
export const launch = (shot: Shot): Flight => ({ shot, step: 0 });

/**
 * Procura o impacto até `t`, em passos contados desde o disparo: o resultado não depende da taxa de
 * quadros. No passo em que há contato, a bisseção acha o instante; o do chão vem do trecho reto do passo.
 */
export function advanceFlight({ shot, step }: Flight, t: number, world: World): { flight: Flight; impact: Impact | null } {
  type Hit = Pick<Impact, 'kind' | 'ship' | 'soil'>;
  const touch = (at: number): Hit | null => {
    const p = flightAt(shot, at);
    const ship = world.hullAt(p, at);
    if (ship !== null) return { kind: 'hull', ship, soil: null };
    return p.y <= world.waterAt(p.x, p.z, at) ? { kind: 'water', ship: null, soil: null } : null;
  };
  const end = Math.min(t, shot.t + MAX_FLIGHT);
  while (shot.t + (step + 1) * FLIGHT_STEP <= end) {
    const from = shot.t + step * FLIGHT_STEP;
    const to = from + FLIGHT_STEP;
    let hit = touch(to);
    let [low, high] = [from, to];
    if (hit) {
      for (let i = 0; i < 8; i++) {
        const middle = (low + high) / 2;
        if (touch(middle)) high = middle;
        else low = middle;
      }
    }
    const ground = world.groundAt(flightAt(shot, from), flightAt(shot, to));
    if (ground && (!hit || from + ground.along * FLIGHT_STEP <= high)) {
      hit = { kind: 'ground', ship: null, soil: ground.soil };
      high = from + ground.along * FLIGHT_STEP;
    }
    if (shot.explodesAt !== null && shot.explodesAt <= high) {
      const at = Math.max(shot.explodesAt, shot.t);
      return { flight: { shot, step }, impact: { kind: 'air', t: at, position: flightAt(shot, at), explodes: true, ship: null, soil: null } };
    }
    if (hit) return { flight: { shot, step }, impact: { ...hit, t: high, position: flightAt(shot, high), explodes: shot.explodesAt !== null } };
    step += 1;
  }
  if (t >= shot.t + MAX_FLIGHT) return { flight: { shot, step }, impact: { kind: 'air', t: end, position: flightAt(shot, end), explodes: false, ship: null, soil: null } };
  return { flight: { shot, step }, impact: null };
}

/** Leva um vetor do espaço do navio aos eixos do mundo, com o giro de `placeShip` (YXZ). */
export function turnToWorld({ heading, pitch, roll }: ShipPose, { x, y, z }: Vec3): Vec3 {
  const [cr, sr, cp, sp, ch, sh] = [Math.cos(roll), Math.sin(roll), Math.cos(pitch), Math.sin(pitch), Math.cos(-heading), Math.sin(-heading)];
  const [x1, y1] = [x * cr - y * sr, x * sr + y * cr];
  const [y2, z2] = [y1 * cp - z * sp, y1 * sp + z * cp];
  return { x: x1 * ch + z2 * sh, y: y2, z: -x1 * sh + z2 * ch };
}

export function toWorld(pose: ShipPose, point: Vec3): Vec3 {
  const p = turnToWorld(pose, point);
  return { x: p.x + pose.x, y: p.y + pose.y, z: p.z + pose.z };
}

/** Leva um vetor dos eixos do mundo aos do navio: o inverso de `turnToWorld`. */
export function turnToShip({ heading, pitch, roll }: ShipPose, { x, y, z }: Vec3): Vec3 {
  const [cr, sr, cp, sp, ch, sh] = [Math.cos(roll), Math.sin(roll), Math.cos(pitch), Math.sin(pitch), Math.cos(-heading), Math.sin(-heading)];
  const [x1, z2] = [x * ch - z * sh, x * sh + z * ch];
  const [y1, z1] = [y * cp + z2 * sp, -y * sp + z2 * cp];
  return { x: x1 * cr + y1 * sr, y: -x1 * sr + y1 * cr, z: z1 };
}

/** Ponto do mundo no espaço do navio. */
export const toShip = (pose: ShipPose, point: Vec3): Vec3 => turnToShip(pose, { x: point.x - pose.x, y: point.y - pose.y, z: point.z - pose.z });

/**
 * Lançamento de um ponto do navio: sai com `speed` na direção `dir`, somada à velocidade do ponto,
 * que inclui a marcha, a curva e o balanço. `poseAt` é a pose do navio em qualquer instante.
 */
export function launchFrom(poseAt: (t: number) => ShipPose, point: Vec3, dir: Vec3, speed: number, t: number): Pick<Shot, 't' | 'position' | 'velocity'> {
  const pose = poseAt(t);
  const position = toWorld(pose, point);
  const before = toWorld(poseAt(t - FLIGHT_STEP), point);
  const aim = turnToWorld(pose, dir);
  const along = (key: 'x' | 'y' | 'z') => aim[key] * speed + (position[key] - before[key]) / FLIGHT_STEP;
  return { t, position, velocity: { x: along('x'), y: along('y'), z: along('z') } };
}
