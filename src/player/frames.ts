import { toWorld, turnToShip, turnToWorld } from '../combat/flight';
import type { ShipPose } from '../sea/ship-motion';
import type { Vec3 } from './nav';
import { EYE_HEIGHT, STEP_TIME, createPlayer, type PlayerState } from './player';
import { lookDirection } from './targeting';

/**
 * Em que espaço valem as coordenadas do corpo, e a passagem de um a outro. Num navio, elas são as dele: a marcha
 * e o balanço levam o jogador sem mudar o estado. Fora dele, o corpo fica a prumo, no mundo.
 */

/** `world`, a chave de um navio ou um lugar fixo. */
export type FrameId = string;

export interface Frame {
  readonly id: FrameId;
  /** Pose no instante `t`; a de um lugar fixo não muda. */
  poseAt(t: number): ShipPose;
}

/** Espaço de um lugar que não se move. */
export function steadyFrame(id: FrameId, place: Partial<ShipPose>): Frame {
  const pose = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, ...place };
  return { id, poseAt: () => pose };
}
export const WORLD = steadyFrame('world', {});

export type BodyMode = 'walk' | 'air' | 'swim' | 'dive' | 'ladder';

/** O corpo do jogador, em qualquer lugar. Serializável em JSON. */
export interface Body extends PlayerState {
  readonly frame: FrameId;
  readonly mode: BodyMode;
  /** Escada em que está, só no modo `ladder`. */
  readonly ladder: string | null;
  /** Altura das mãos na escada, em metros do pé dela. */
  readonly rung: number;
  /** Inclinação da cabeça para o lado, em radianos, que sobrou do balanço do navio, e os passos até ela sumir. */
  readonly tilt: number;
  readonly tiltSteps: number;
  /** Velocidade no plano que o navio deu a quem saltou dele, até tocar em algo. */
  readonly drift: Readonly<{ x: number; z: number }> | null;
  /** Altura da água no lugar do corpo, no passo anterior, no mundo. `null` num navio e ao chegar de um. */
  readonly surface: number | null;
  /** Borda por cima da qual o corpo passa: onde ele vai ficar em pé e os passos que faltam. */
  readonly vault: (Readonly<Vec3> & { readonly steps: number }) | null;
  /** A tecla de agarrar: solta, apertada, ou apertada desde que largou uma escada, quando não agarra outra. */
  readonly grip: 'up' | 'down' | 'spent';
}

export const createBody = (frame: FrameId, x: number, y: number, z: number, yaw = 0): Body => ({
  ...createPlayer(x, y, z, yaw),
  frame,
  mode: 'walk',
  ladder: null,
  rung: 0,
  tilt: 0,
  tiltSteps: 0,
  drift: null,
  surface: null,
  vault: null,
  grip: 'up',
});

/** Tempo em que a inclinação que sobra se desfaz, em segundos. */
export const TILT_TIME = 0.3;
const TILT_STEPS = Math.round(TILT_TIME / STEP_TIME);
/** Inclinação que não se nota, em radianos. */
const LEVEL = 1e-9;
/** Metade do intervalo em que se mede a velocidade de um ponto do navio, em segundos. */
const HALF_SPAN = 1 / 240;

/** Velocidade, no mundo, de um ponto preso ao espaço: marcha, giro e balanço. */
export function pointVelocity({ poseAt }: Frame, point: Vec3, t: number): Vec3 {
  const [a, b] = [toWorld(poseAt(t - HALF_SPAN), point), toWorld(poseAt(t + HALF_SPAN), point)];
  return { x: (b.x - a.x) / (2 * HALF_SPAN), y: (b.y - a.y) / (2 * HALF_SPAN), z: (b.z - a.z) / (2 * HALF_SPAN) };
}

const eyeOf = ({ x, y, z }: Vec3): Vec3 => ({ x, y: y + EYE_HEIGHT, z });
const feetOf = ({ x, y, z }: Vec3): Vec3 => ({ x, y: y - EYE_HEIGHT, z });

/**
 * Leva o corpo de um espaço a outro no instante `t`. Os olhos ficam onde estavam, com a mesma velocidade e o mesmo
 * olhar: são eles, e não os pés, o ponto que não se move, porque o corpo muda de prumo.
 */
export function changeFrame(body: Body, from: Frame, to: Frame, t: number): Body {
  const [here, there] = [from.poseAt(t), to.poseAt(t)];
  const turned = (v: Vec3): Vec3 => turnToShip(there, turnToWorld(here, v));
  const moved = (p: Vec3): Vec3 => {
    const w = toWorld(here, p);
    return turnToShip(there, { x: w.x - there.x, y: w.y - there.y, z: w.z - there.z });
  };

  const eye = eyeOf(body);
  const eyeThere = moved(eye);
  const [leaving, entering] = [pointVelocity(from, eye, t), pointVelocity(to, eyeThere, t)];
  const own = turnToWorld(here, { x: body.vx, y: body.vy, z: body.vz });
  const v = turnToShip(there, { x: own.x + leaving.x - entering.x, y: own.y + leaving.y - entering.y, z: own.z + leaving.z - entering.z });

  const look = turned(lookDirection(body.yaw, body.pitch));
  const yaw = Math.atan2(-look.x, -look.z);
  const pitch = Math.atan2(look.y, Math.hypot(look.x, look.z));
  // O lado direito da câmera diz quanto ela ficou inclinada em relação ao novo prumo.
  const right = turned(sideways(body.yaw, body.pitch, body.tilt));
  const [level, up] = [sideways(yaw, pitch, 0), sideways(yaw, pitch, Math.PI / 2)];
  const tilt = Math.atan2(dot(right, up), dot(right, level));
  const tilted = Math.abs(tilt) > LEVEL;

  return {
    ...body,
    ...feetOf(eyeThere),
    vx: v.x,
    vy: v.y,
    vz: v.z,
    yaw,
    pitch,
    tilt: tilted ? tilt : 0,
    tiltSteps: tilted ? TILT_STEPS : 0,
    firm: moved(body.firm),
    vault: body.vault && { ...moved(body.vault), steps: body.vault.steps },
    surface: null,
    frame: to.id,
  };
}

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

/** O lado direito de quem olha para (yaw, pitch) com a cabeça inclinada. */
function sideways(yaw: number, pitch: number, tilt: number): Vec3 {
  const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
  return { x: c * Math.cos(yaw) + s * Math.sin(yaw) * Math.sin(pitch), y: s * Math.cos(pitch), z: -c * Math.sin(yaw) + s * Math.cos(yaw) * Math.sin(pitch) };
}

/** Desfaz um passo da inclinação que sobrou. */
export function settleTilt(body: Body): Body {
  if (body.tiltSteps === 0) return body;
  const left = body.tiltSteps - 1;
  return { ...body, tilt: (body.tilt * left) / body.tiltSteps, tiltSteps: left };
}
