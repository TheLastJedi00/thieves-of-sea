import { clamp } from '../core/math';
import { PLAYER_HEIGHT, STEP_HEIGHT, isFooting, move, overlaps, type NavSpace, type Vec3 } from './nav';
import { EYE_HEIGHT, STEP_TIME, type PlayerInput } from './player';
import type { Body } from './frames';
import { lookDirection } from './targeting';

/** O corpo na água: vau, nado na superfície, mergulho e a subida a uma borda. Alturas em metros. */

/** O que as mãos levam: nada, um item ou uma carga, que se empurra. */
export type Burden = 'free' | 'item' | 'cargo';

export interface WaterInput extends PlayerInput {
  /** Descer. */
  readonly dive?: boolean;
  readonly burden?: Burden;
}

export type WaterAt = (x: number, z: number, t: number) => number;

/** Água até a qual nada muda, e onde o vau é mais lento; e a fração da velocidade que sobra ali. */
export const WADE_FROM = 0.5;
/** Água acima da qual se nada, e abaixo da qual se volta a andar. */
export const SWIM_FROM = 1.2;
export const WALK_FROM = 1;
export const WADE_SPEED = 0.55;

export const SWIM_SPEED = 2.2;
export const DIVE_SPEED = 1.8;
/** Fração do andar com uma carga nos braços. */
export const CARGO_WALK = 0.7;
/** Empurrando uma carga. */
export const CARGO_SWIM_SPEED = 1.2;
/** Subir ou descer com as teclas, somado ao resto, e o que o corpo sobe sozinho. */
export const RISE_SPEED = 1.2;
export const BUOYANCY = 0.3;
/** Olhar mais baixo que isto, em radianos, é querer descer: quem nada assim não boia. */
const HEADING_DOWN = -0.15;
/** Segundos até a velocidade máxima e até parar. */
const SWIM_ACCELERATION_TIME = 0.5;
const SWIM_STOP_TIME = 0.8;
/** Freio da água no que passa da velocidade de nado, por segundo. */
const WATER_DRAG = 3;

/** Olhos acima da água na superfície, e abaixo dela no mergulho mais raso. */
export const EYE_AFLOAT = 0.25;
export const EYE_DIPPED = -0.3;
/** A passagem de um ao outro leva 0,15 s. */
export const PASSAGE_SPEED = (EYE_AFLOAT - EYE_DIPPED) / 0.15;
/** Quanto do corpo fica abaixo dos olhos no mergulho, e o que se guarda acima deles. */
export const DIVE_KEEL = 0.6;
const OVERHEAD = PLAYER_HEIGHT - EYE_HEIGHT;

/** Maior borda a que se sobe da água, acima dela, e a que distância ela pode estar. */
export const LEDGE_HEIGHT = 1;
const LEDGE_REACH = [0.4, 0.6, 0.8, 1];

/** Fração da velocidade com tanta água acima dos pés. */
export const wadeSpeed = (depth: number): number => 1 - (1 - WADE_SPEED) * clamp((depth - WADE_FROM) / (SWIM_FROM - WADE_FROM), 0, 1);

/** Chão debaixo de quem nada, ou `null` no fundo sem fim. */
const bottomOf = (land: NavSpace, x: number, z: number, eye: number) => land.supportAt(x, z, eye - DIVE_KEEL, STEP_HEIGHT);

const approach = (from: number, to: number, step: number): number => from + clamp(to - from, -step, step);

/** Aproxima a velocidade da pedida, com o peso da água; o que passa do máximo se perde depressa. */
function pull(v: Vec3, want: Vec3, max: number, idle: boolean): Vec3 {
  const speed = Math.hypot(v.x, v.y, v.z);
  const kept = speed > max ? (max + (speed - max) * Math.exp(-WATER_DRAG * STEP_TIME)) / speed : 1;
  const [x, y, z] = [v.x * kept, v.y * kept, v.z * kept];
  const [dx, dy, dz] = [want.x - x, want.y - y, want.z - z];
  const change = Math.hypot(dx, dy, dz);
  const step = (max / (idle ? SWIM_STOP_TIME : SWIM_ACCELERATION_TIME)) * STEP_TIME;
  const share = change <= step ? 1 : step / change;
  return { x: x + dx * share, y: y + dy * share, z: z + dz * share };
}

/** Velocidade que a entrada pede: no plano, na superfície; na direção do olhar, no mergulho. */
function wanted({ yaw, pitch }: Body, { moveX, moveY, jump, dive }: WaterInput, diving: boolean, speed: number): Vec3 {
  const scale = speed / Math.max(1, Math.hypot(moveX, moveY));
  const ahead = lookDirection(yaw, diving ? pitch : 0);
  const keys = diving ? (jump ? RISE_SPEED : 0) - (dive ? RISE_SPEED : 0) : 0;
  const idle = moveX === 0 && moveY === 0;
  const steered = ahead.y * moveY * scale;
  // Sem pedir para descer, o corpo boia também nadando: quem pulou do convés não fica debaixo d'água sem saber.
  const floats = !jump && !dive && (idle || pitch > HEADING_DOWN);
  return {
    x: (ahead.x * moveY + Math.cos(yaw) * moveX) * scale,
    y: diving ? (floats ? Math.max(steered, BUOYANCY) : steered + keys) : 0,
    z: (ahead.z * moveY - Math.sin(yaw) * moveX) * scale,
  };
}

/**
 * Por cima de um degrau de areia íngreme demais para os pés, mas que fica todo debaixo d'água: quem boia encolhe as
 * pernas e passa. `from.y`: até onde ele as encolhe. Pedra e peça continuam barrando.
 */
function overStep(land: NavSpace, from: Vec3, feet: number, x: number, z: number): Vec3 | null {
  if (from.y <= feet) return null;
  const next = move(land, from, x, z, false);
  return next && next.x === x && next.z === z && land.supportAt(x, z, from.y, STEP_HEIGHT)?.kind === 'terrain' ? next : null;
}

/**
 * Avança um passo de quem nada, até o instante `t`. Na superfície, os olhos seguem a onda; no raso, os pés tocam o
 * fundo e o corpo se ergue aos poucos, e assim passar a andar não muda a altura dos olhos.
 */
export function stepSwim(body: Body, input: WaterInput, land: NavSpace, waterAt: WaterAt, t: number): Body {
  const cargo = input.burden === 'cargo';
  const starts = body.mode === 'swim' && input.dive === true && !cargo;
  const diving = (body.mode === 'dive' || starts) && !cargo;
  const max = cargo ? CARGO_SWIM_SPEED : diving ? DIVE_SPEED : SWIM_SPEED;
  const v = pull({ x: body.vx, y: diving ? body.vy : 0, z: body.vz }, wanted(body, input, diving, max), max, input.moveX === 0 && input.moveY === 0);
  let vy = starts ? -PASSAGE_SPEED : v.y;
  let eye = body.y + EYE_HEIGHT;

  // No plano, com os pés no fundo onde é raso. A colisão é a de quem anda, sem descer junto com o chão.
  let { x, z } = body;
  const keel = diving ? DIVE_KEEL : EYE_HEIGHT;
  const afloat = (body.surface ?? waterAt(x, z, t)) - WADE_FROM;
  const parts = Math.max(1, Math.ceil((Math.hypot(v.x, v.z) * STEP_TIME) / 0.05 - 1e-9));
  for (let i = 0; i < parts; i++) {
    const feet = Math.max(eye - keel, bottomOf(land, x, z, eye)?.y ?? -Infinity);
    const [toX, toZ] = [x + (v.x * STEP_TIME) / parts, z + (v.z * STEP_TIME) / parts];
    const straight = move(land, { x, y: feet, z }, toX, toZ, false);
    const next = straight?.x === toX && straight.z === toZ ? straight : ((!diving && overStep(land, { x, y: afloat, z }, feet, toX, toZ)) || straight);
    if (!next) break;
    ({ x, z } = next);
  }
  const [vx, vz] = [(x - body.x) / STEP_TIME, (z - body.z) / STEP_TIME];

  const surface = waterAt(x, z, t);
  const bottom = bottomOf(land, x, z, eye);
  const ground = bottom?.y ?? -Infinity;
  const depth = surface - ground;
  const ceiling = land.ceilingAt(x, z, Math.max(eye - keel, ground), STEP_HEIGHT) - OVERHEAD;
  const done = (mode: Body['mode'], height: number, speed: number): Body => ({ ...body, x, y: height - EYE_HEIGHT, z, vx, vy: speed, vz, mode, grounded: false, running: false, grace: 0, asked: 0, drift: null, surface });

  if (diving && depth >= WALK_FROM) {
    const top = surface + EYE_DIPPED;
    if (eye > top && vy <= 0) {
      // A passagem: até ficar toda debaixo d'água, a cabeça desce depressa.
      const sunk = Math.max(eye - PASSAGE_SPEED * STEP_TIME, Math.min(top, eye));
      const fallen = eye + vy * STEP_TIME;
      if (fallen > sunk || vy >= -PASSAGE_SPEED) vy = sunk <= top + 1e-9 ? 0 : -PASSAGE_SPEED;
      eye = Math.min(sunk, fallen);
    } else {
      eye += vy * STEP_TIME;
      if (eye > top && vy > 0) return done('swim', Math.min(eye, ceiling), vy);
    }
    const lowest = ground + DIVE_KEEL;
    if (eye < lowest) [eye, vy] = [lowest, 0];
    if (eye > ceiling) [eye, vy] = [ceiling, 0];
    return done('dive', eye, vy);
  }

  const target = Math.min(surface + Math.max(EYE_AFLOAT, EYE_HEIGHT - depth), ceiling);
  // A onda leva os olhos na hora; só a distância até ela muda aos poucos.
  const height = approach(eye + surface - (body.surface ?? surface), target, PASSAGE_SPEED * STEP_TIME);
  if (bottom && isFooting(bottom) && depth < WALK_FROM && height - EYE_HEIGHT >= ground - 0.05) {
    return { ...done('walk', ground + EYE_HEIGHT, 0), grounded: true, firm: { x, y: ground, z } };
  }
  return done('swim', height, (height - eye) / STEP_TIME);
}

/** Lugar em cima da pedra, laje ou cais diante de quem nada, se ele alcança a borda e o corpo cabe ali. */
export function ledgeAhead({ x, y, z, yaw }: Body, land: NavSpace, surface: number): Vec3 | null {
  const look = lookDirection(yaw, 0);
  const room = land.ceilingAt(x, z, y, STEP_HEIGHT) - PLAYER_HEIGHT;
  for (const reach of LEDGE_REACH) {
    const [px, pz] = [x + look.x * reach, z + look.z * reach];
    const top = land.supportAt(px, pz, surface + LEDGE_HEIGHT, 0);
    if (!top || top.y < surface - WADE_FROM || top.y > room || !isFooting(top)) continue;
    const spot = { x: px, y: top.y, z: pz };
    if (overlaps(land, px, pz, top.y) || land.ceilingAt(px, pz, top.y, STEP_HEIGHT) < top.y + PLAYER_HEIGHT || land.crosses({ x, y: top.y, z }, spot)) continue;
    return spot;
  }
  return null;
}
