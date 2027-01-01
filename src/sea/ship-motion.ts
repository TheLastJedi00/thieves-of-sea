import { clamp, lerp } from '../core/math';
import type { SeaState } from './sea-state';
import { seaMoment, surfaceAt } from './waves';

/**
 * Movimento do navio como função pura do relógio: nada é acumulado entre quadros, então todos
 * os clientes chegam à mesma pose só com a rota do navio e o estado do mar.
 *
 * Convenções: no espaço do navio, a proa fica em -Z, estibordo em +X e o topo em +Y. O rumo é
 * de bússola, em radianos: 0 aponta para -Z e cresce para estibordo (90° = +X).
 */

/** Limite da arfagem e da rolagem, em radianos. */
export const MAX_TILT = (20 * Math.PI) / 180;
/** Até aqui a inclinação segue a água sem alteração; dali em diante, acomoda-se até `MAX_TILT`. */
const FREE_TILT = (14 * Math.PI) / 180;
/** Tempo que o navio leva para mudar de velocidade, em segundos. */
const SPEED_CHANGE = 4;
/** Pontos de amostra da água sob o casco, em frações do comprimento e da boca. */
const FORE_SAMPLES = [-0.45, -0.225, 0, 0.225, 0.45];
const SIDE_SAMPLES = [-0.4, 0, 0.4];

/** O que o mar precisa saber do casco. */
export interface FloatingHull {
  readonly length: number;
  readonly beam: number;
  /** Atraso da resposta à água, em segundos: maior nos navios pesados. */
  readonly lag: number;
}

/** Posição e rumo no mapa. */
export interface ShipPlace {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
}

/** Posição completa. Rotação: rumo, depois arfagem (proa para cima), depois rolagem (estibordo para cima). */
export interface ShipPose extends ShipPlace {
  readonly y: number;
  readonly pitch: number;
  readonly roll: number;
}

/**
 * Rota compartilhável como JSON. Velocidade e giro mudam em rampas independentes: cada um vai do
 * valor `from…` ao pedido em `SPEED_CHANGE` segundos, a partir do instante `…At`. Sem giro, é uma reta.
 */
export interface ShipCourse extends ShipPlace {
  /** Velocidades em m/s. */
  readonly fromSpeed: number;
  readonly speed: number;
  /** Instante, no relógio do mar, em que o navio estava em (x, z), com o rumo `heading`. */
  readonly startedAt: number;
  /** Início da rampa de velocidade; sem ele, `startedAt`. */
  readonly speedAt?: number;
  /** Giro em rad/s, positivo para estibordo. */
  readonly fromTurn?: number;
  readonly turn?: number;
  readonly turnAt?: number;
  /** Deslocamento constante somado à marcha, em m/s: deriva, arrasto, recuo e maré. */
  readonly driftX?: number;
  readonly driftZ?: number;
}

/** Passo máximo da integração durante as rampas, em segundos. */
const INTEGRATION_STEP = 0.25;

/** Uma grandeza que vai de `from` a `to` em linha reta, a partir de `at`. */
interface Ramp {
  readonly from: number;
  readonly to: number;
  readonly at: number;
}

const speedRamp = ({ fromSpeed, speed, startedAt, speedAt = startedAt }: ShipCourse): Ramp => ({ from: fromSpeed, to: speed, at: speedAt });
const turnRamp = ({ fromTurn = 0, turn = 0, startedAt, turnAt = startedAt }: ShipCourse): Ramp => ({ from: fromTurn, to: turn, at: turnAt });
const rampAt = ({ from, to, at }: Ramp, t: number): number => lerp(from, to, clamp((t - at) / SPEED_CHANGE, 0, 1));

/** Velocidade da marcha em `t`, sem a deriva. */
export const paceAt = (course: ShipCourse, t: number): number => rampAt(speedRamp(course), t);

/** Integral da rampa do seu início até `t`, com sinal. */
function rampSum({ from, to, at }: Ramp, t: number): number {
  const elapsed = t - at;
  const inside = clamp(elapsed, 0, SPEED_CHANGE);
  return from * (Math.min(elapsed, 0) + inside) + ((to - from) * inside * inside) / (2 * SPEED_CHANGE) + to * Math.max(elapsed - SPEED_CHANGE, 0);
}

/** Anda `dt` segundos com velocidade e giro constantes: reta ou arco de círculo. */
function glide({ x, z, heading }: ShipPlace, speed: number, turn: number, dt: number): ShipPlace {
  const half = (turn * dt) / 2;
  // Corda do arco, na direção do meio do giro.
  const chord = speed * dt * (Math.abs(half) < 1e-6 ? 1 : Math.sin(half) / half);
  return { x: x + Math.sin(heading + half) * chord, z: z - Math.cos(heading + half) * chord, heading: heading + turn * dt };
}

/** Onde o navio está no instante `t`. O custo não cresce com o tempo: depois das rampas, é um arco só, e a deriva, uma reta. */
export function courseAt(course: ShipCourse, t: number): ShipPlace {
  const { driftX = 0, driftZ = 0, startedAt } = course;
  const place = marchAt(course, t);
  return driftX === 0 && driftZ === 0 ? place : { x: place.x + driftX * (t - startedAt), z: place.z + driftZ * (t - startedAt), heading: place.heading };
}

/** Onde só a marcha levaria o navio. */
function marchAt(course: ShipCourse, t: number): ShipPlace {
  const { startedAt } = course;
  const start: ShipPlace = { x: course.x, z: course.z, heading: course.heading };
  const [speed, turn] = [speedRamp(course), turnRamp(course)];
  if (t <= startedAt) return glide(start, rampAt(speed, startedAt), rampAt(turn, startedAt), t - startedAt);

  const ends = [speed, turn].filter((r) => r.from !== r.to).map((r) => r.at + SPEED_CHANGE);
  const settled = Math.max(startedAt, ...ends);
  const turned = rampSum(turn, startedAt);
  const headingAt = (time: number): number => start.heading + rampSum(turn, time) - turned;

  let place = start;
  let from = startedAt;
  // Cada trecho entre quinas das rampas é suave, e a regra de Simpson o integra com folga.
  const corners = [speed.at, turn.at, ...ends, settled].filter((c) => c > startedAt && c <= settled).sort((a, b) => a - b);
  for (const corner of corners) {
    const to = Math.min(corner, t);
    if (to <= from) continue;
    const steps = Math.ceil((to - from) / INTEGRATION_STEP);
    const h = (to - from) / steps;
    let { x, z } = place;
    for (let i = 0; i < steps; i++) {
      for (const [offset, weight] of [[0, 1], [0.5, 4], [1, 1]]) {
        const time = from + (i + offset) * h;
        const distance = (rampAt(speed, time) * weight * h) / 6;
        x += Math.sin(headingAt(time)) * distance;
        z -= Math.cos(headingAt(time)) * distance;
      }
    }
    place = { x, z, heading: headingAt(to) };
    from = to;
  }
  return t > settled ? glide(place, speed.to, turn.to, t - settled) : place;
}

/** Muda a velocidade a partir de `t`, sem salto de posição nem de velocidade. */
export const changeSpeed = (course: ShipCourse, speed: number, t: number): ShipCourse => ({
  ...rebase(course, t),
  fromSpeed: rampAt(speedRamp(course), t),
  speed,
  speedAt: t,
});

/** Muda o giro a partir de `t`, sem salto de rumo nem de giro. */
export const changeTurn = (course: ShipCourse, turn: number, t: number): ShipCourse => ({
  ...rebase(course, t),
  fromTurn: rampAt(turnRamp(course), t),
  turn,
  turnAt: t,
});

/** Muda a deriva a partir de `t`, em m/s, sem salto de posição. */
export const changeDrift = (course: ShipCourse, driftX: number, driftZ: number, t: number): ShipCourse => ({ ...rebase(course, t), driftX, driftZ });

/** Para o navio em `t`, sem a rampa: marcha, giro e deriva vão a zero no mesmo instante. */
export const haltAt = (course: ShipCourse, t: number): ShipCourse => pushAt(course, { x: 0, z: 0, turn: 0 }, t);

/** Leva o navio sem marcha, a partir de `t`, com deslocamento em m/s e giro em rad/s constantes desde o começo. */
export function pushAt(course: ShipCourse, { x: driftX, z: driftZ, turn }: { readonly x: number; readonly z: number; readonly turn: number }, t: number): ShipCourse {
  return { ...courseAt(course, t), fromSpeed: 0, speed: 0, startedAt: t, speedAt: t, fromTurn: turn, turn, turnAt: t, driftX, driftZ };
}

/** Velocidade de um ponto a (`dx`, `dz`) metros do navio, no mundo, em m/s. */
export function velocityAt(course: ShipCourse, t: number, dx = 0, dz = 0): { x: number; z: number } {
  const { heading } = courseAt(course, t);
  const [speed, turn] = [rampAt(speedRamp(course), t), rampAt(turnRamp(course), t)];
  return { x: Math.sin(heading) * speed + (course.driftX ?? 0) - dz * turn, z: -Math.cos(heading) * speed + (course.driftZ ?? 0) + dx * turn };
}

/** O mais depressa que o navio anda de `t` em diante, em m/s, sem contar o giro: zero se está parado. */
export function topSpeed(course: ShipCourse, t: number): number {
  const { from, to, at } = speedRamp(course);
  return Math.max(Math.abs(to), t < at + SPEED_CHANGE ? Math.abs(rampAt({ from, to, at }, t)) : 0) + Math.hypot(course.driftX ?? 0, course.driftZ ?? 0);
}

/** Se o rumo ainda muda depois de `t`. */
export function isTurning(course: ShipCourse, t: number): boolean {
  const { from, to, at } = turnRamp(course);
  return to !== 0 || (from !== 0 && t < at + SPEED_CHANGE);
}

/** A mesma rota, contada a partir de `t`. As rampas em curso continuam de onde estavam. */
function rebase(course: ShipCourse, t: number): ShipCourse {
  const [speed, turn] = [speedRamp(course), turnRamp(course)];
  return { ...courseAt(course, t), fromSpeed: speed.from, speed: speed.to, speedAt: speed.at, fromTurn: turn.from, turn: turn.to, turnAt: turn.at, driftX: course.driftX ?? 0, driftZ: course.driftZ ?? 0, startedAt: t };
}

/** Altura e inclinações do navio no mar do lugar dele. */
export function shipPose(hull: FloatingHull, place: ShipPlace, sea: SeaState, t: number): ShipPose {
  // Só as ondas andam para trás no tempo: com o clima de agora, trocar o mar no meio de uma
  // transição não faz o navio saltar.
  const water = seaMoment(sea, t, { originX: place.x, originZ: place.z, lag: hull.lag });
  return poseOver((dx, dz) => surfaceAt(water, dx, dz).height, hull, place, t);
}

/**
 * Navio sobre a água de altura `heightAt`, em metros a partir dele: o plano que melhor se ajusta a ela
 * sob o casco (as ondas menores que ele se cancelam), mais uma leve rolagem própria.
 */
export function poseOver(heightAt: (dx: number, dz: number) => number, { length, beam }: Pick<FloatingHull, 'length' | 'beam'>, place: ShipPlace, t: number): ShipPose {
  const sin = Math.sin(place.heading);
  const cos = Math.cos(place.heading);
  let sum = 0;
  let [foreSum, foreSquares] = [0, 0];
  let [sideSum, sideSquares] = [0, 0];
  for (const f of FORE_SAMPLES) {
    for (const s of SIDE_SAMPLES) {
      const fore = f * length;
      const side = s * beam;
      const height = heightAt(side * cos + fore * sin, side * sin - fore * cos);
      sum += height;
      foreSum += height * fore;
      foreSquares += fore * fore;
      sideSum += height * side;
      sideSquares += side * side;
    }
  }
  const pitch = Math.atan(foreSum / foreSquares);
  const roll = Math.atan((sideSum / sideSquares) * Math.cos(pitch));
  const liveliness = Math.sqrt(12 / Math.max(length, 1));
  return {
    ...place,
    y: sum / (FORE_SAMPLES.length * SIDE_SAMPLES.length),
    pitch: softLimit(pitch + Math.sin(t * 0.6 + 1.3) * 0.012 * liveliness),
    roll: softLimit(roll + Math.sin(t * 0.8) * 0.045 * liveliness),
  };
}

/** Leva um ponto do espaço do navio ao mundo. */
export function shipPoint({ x, y, z, heading, pitch, roll }: ShipPose, side: number, up: number, aft: number): { x: number; y: number; z: number } {
  const x1 = side * Math.cos(roll) - up * Math.sin(roll);
  const y1 = side * Math.sin(roll) + up * Math.cos(roll);
  const y2 = y1 * Math.cos(pitch) - aft * Math.sin(pitch);
  const z2 = y1 * Math.sin(pitch) + aft * Math.cos(pitch);
  return {
    x: x + x1 * Math.cos(heading) - z2 * Math.sin(heading),
    y: y + y2,
    z: z + x1 * Math.sin(heading) + z2 * Math.cos(heading),
  };
}

/** Identidade até `FREE_TILT`; dali, aproxima-se de `MAX_TILT` sem quebra na curva. */
function softLimit(angle: number): number {
  const excess = Math.abs(angle) - FREE_TILT;
  if (excess <= 0) return angle;
  const room = MAX_TILT - FREE_TILT;
  return Math.sign(angle) * (FREE_TILT + room * Math.tanh(excess / room));
}
