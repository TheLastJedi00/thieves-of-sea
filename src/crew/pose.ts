import { Matrix4, Quaternion, Vector3 } from 'three';
import { clamp, lerp, mod, smoothstep } from '../core/math';
import { STANDOFF } from '../player/ladder';
import { EYE_HEIGHT } from '../player/player';
import type { Posture } from '../net/position';
import { BODY_PARTS, BONES, type BodyPart } from './body';
import { wieldOf, type Held, type Wield } from './wield';

/**
 * Pose de um corpo, sem malha nem relógio próprio: diz-se onde ficam quadril, mãos e pés, no espaço de quem está de pé
 * olhando para -Z, e os braços e pernas se dobram para chegar lá.
 */

export type Triple = readonly [x: number, y: number, z: number];

/** Tudo o que uma pose diz. São só números, para uma pose virar outra aos poucos. */
export interface Figure {
  readonly hip: Triple;
  /** Quanto o tronco se inclina para a frente, para a direita e gira para a esquerda. */
  readonly lean: number;
  readonly roll: number;
  readonly twist: number;
  /** Para onde a cabeça olha, sem depender do tronco. */
  readonly headYaw: number;
  readonly headPitch: number;
  /** Meio da palma e sola sob o tornozelo. */
  readonly handR: Triple;
  readonly handL: Triple;
  readonly footR: Triple;
  readonly footL: Triple;
  /** De 0 a 1: quanto a sola se apoia. Apoiada, nenhuma parte da bota desce abaixo do ponto do pé. */
  readonly planted: number;
}

/** Um trabalho de mãos, já no espaço do corpo. */
export interface Grasp {
  readonly kind: 'helm' | 'rope' | 'capstan' | 'cannon' | 'table' | 'mend';
  readonly handR: Triple;
  readonly handL: Triple;
}

export interface Stance {
  readonly posture: Posture;
  /** Velocidade no espaço do corpo: para a direita, para cima e para a frente. */
  readonly right: number;
  readonly up: number;
  readonly ahead: number;
  /** Metros já andados: dão o passo. */
  readonly stride: number;
  /** Olhar em relação ao corpo. */
  readonly lookYaw: number;
  readonly pitch: number;
  readonly work: Grasp | null;
  readonly item: boolean;
  /** A arma na mão. */
  readonly arm?: Wield | null;
  /** Relógio do mar, com a fase de cada um, para não respirarem juntos. */
  readonly t: number;
  /** Altura dos pés na escada: as mãos trocam de travessa com ela. */
  readonly height: number;
  /** Segundos desde o último arremesso. */
  readonly thrown: number;
}

/** Quanto dura o gesto do arremesso. */
export const THROW_TIME = 0.45;
const TURN = 2 * Math.PI;
/** Quadril de quem está de pé, com os joelhos soltos. */
const STANDING = BONES.hip - 0.005;
const ARM_REACH = BONES.arm + BONES.fore;

const mix3 = (a: Triple, b: Triple, k: number): Triple => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

/** Uma pose a caminho de outra. */
export function blend(a: Figure, b: Figure, k: number): Figure {
  if (k >= 1) return b;
  const n = (key: 'lean' | 'roll' | 'twist' | 'headYaw' | 'headPitch' | 'planted') => lerp(a[key], b[key], k);
  const p = (key: 'hip' | 'handR' | 'handL' | 'footR' | 'footL') => mix3(a[key], b[key], k);
  return { hip: p('hip'), lean: n('lean'), roll: n('roll'), twist: n('twist'), headYaw: n('headYaw'), headPitch: n('headPitch'), handR: p('handR'), handL: p('handL'), footR: p('footR'), footL: p('footL'), planted: n('planted') };
}

/** O passo a esta velocidade: metros por ciclo, fração dele com o pé no chão, e quanto o pé sobe. */
export function gaitOf(speed: number): { readonly cycle: number; readonly duty: number; readonly lift: number } {
  const run = smoothstep(3.2, 4.8, speed);
  return { cycle: 0.8 + 0.4 * Math.min(speed, 5), duty: lerp(0.37, 0.26, run), lift: lerp(0.1, 0.26, run) };
}

/** Lugar de um pé no passo, ao longo do caminho e acima do chão. Apoiado, ele recua tanto quanto o corpo avança. */
function step(phase: number, { cycle, duty, lift }: ReturnType<typeof gaitOf>): { along: number; high: number } {
  const half = (cycle * duty) / 2;
  if (phase < duty) return { along: half - phase * cycle, high: 0 };
  const u = (phase - duty) / (1 - duty);
  return { along: lerp(-half, half, u * u * (3 - 2 * u)), high: lift * Math.sin(Math.PI * u) };
}

const side = (k: number): 1 | -1 => (k === 0 ? 1 : -1);

function standing({ t, item }: Stance): Figure {
  const breath = Math.sin(t * 1.7);
  const hang = (s: number): Triple => [s * 0.265, 0.85 + 0.004 * breath, -0.05];
  return {
    hip: [0.012 * Math.sin(t * 0.5), STANDING, 0],
    lean: 0.02,
    roll: 0.012 * Math.sin(t * 0.5),
    twist: 0,
    headYaw: 0,
    headPitch: 0,
    handR: item ? [0.23, 1.13 + 0.006 * breath, -0.36] : hang(1),
    handL: hang(-1),
    footR: [0.12, 0, 0.03],
    footL: [-0.12, 0, -0.03],
    planted: 1,
  };
}

function walking(stance: Stance, still: Figure): Figure {
  const { right, ahead, stride, item } = stance;
  const speed = Math.hypot(right, ahead);
  const moving = smoothstep(0.05, 0.7, speed);
  if (moving === 0) return still;
  const run = smoothstep(3.2, 4.8, speed);
  const gait = gaitOf(speed);
  const [dx, dz] = [right / speed, -ahead / speed];
  const phase = mod(stride / gait.cycle, 1);
  const foot = (k: number): Triple => {
    const { along, high } = step(mod(phase + k / 2, 1), gait);
    return [side(k) * lerp(0.1, 0.07, run) + dx * along, high, dz * along + 0.02];
  };
  const low = BONES.sole + Math.sqrt((BONES.thigh + BONES.shin) ** 2 - ((gait.cycle * gait.duty) / 2) ** 2);
  const swing = Math.sin(TURN * (phase + 0.08));
  const forward = ahead / speed;
  const arm = (s: number): Triple => {
    const swung = s * swing * forward;
    return mix3([s * 0.27, 0.87 + 0.05 * Math.abs(swung), -0.06 + 0.26 * swung], [s * (0.22 - 0.04 * swung), 1.13 - 0.12 * swung, -0.2 + 0.24 * swung], run);
  };
  const figure: Figure = {
    // O quadril desce até o pé alcançar as pontas da passada, e sobe no meio dela, duas vezes por ciclo.
    hip: [0, Math.min(low + 0.03, STANDING - 0.027) - lerp(0.02, 0.03, run) * Math.cos(2 * TURN * (phase - 0.02)), 0],
    lean: forward * lerp(0.06, 0.24, run),
    roll: -0.05 * dx * run,
    twist: 0.12 * swing * forward,
    headYaw: 0,
    headPitch: 0,
    handR: item ? [0.23, 1.13 + 0.02 * Math.cos(2 * TURN * phase), -0.36] : arm(1),
    handL: arm(-1),
    footR: foot(0),
    footL: foot(1),
    planted: 1,
  };
  return blend(still, figure, moving);
}

function airborne({ up, t, item }: Stance): Figure {
  // Subindo, os joelhos se encolhem; numa queda longa, braços e pernas se debatem.
  const fall = smoothstep(2, 7, -up);
  const flail = (offset: number) => 0.14 * fall * Math.sin(t * 13 + offset);
  return {
    hip: [0, 0.95, 0.03],
    lean: lerp(0.16, -0.08, fall),
    roll: 0,
    twist: 0,
    headYaw: 0,
    headPitch: 0,
    handR: item ? [0.26, 1.16, -0.36] : [lerp(0.4, 0.56, fall), lerp(1.15, 1.62, fall) + flail(0), -0.18 + flail(1)],
    handL: [-lerp(0.4, 0.56, fall), lerp(1.15, 1.62, fall) + flail(2), -0.18 + flail(3)],
    footR: [0.12, lerp(0.3, 0.14, fall), lerp(-0.2, -0.12, fall) + flail(4)],
    footL: [-0.12, lerp(0.16, 0.1, fall), 0.2 - flail(4)],
    planted: 0,
  };
}

/** Ponto dito a partir do quadril de um tronco inclinado. */
const along = (hip: Triple, lean: number, [x, y, z]: Triple): Triple => [hip[0] + x, hip[1] + y * Math.cos(lean) + z * Math.sin(lean), hip[2] - y * Math.sin(lean) + z * Math.cos(lean)];

function swimming({ posture, right, up, ahead, t, pitch }: Stance): Figure {
  const under = posture === 'dive';
  const speed = Math.hypot(right, up, ahead);
  const go = smoothstep(0.2, 1, under ? speed : Math.hypot(right, ahead));
  // À tona, a cabeça fica de fora; no mergulho, o corpo segue o olhar.
  const lean = lerp(under ? 0.7 : 0.25, under ? clamp(Math.PI / 2 - pitch, 0.3, 2.6) : 1.2, go);
  const spine = BONES.neck + 0.17;
  const eye = EYE_HEIGHT - 0.02;
  const hip: Triple = [0, eye - spine * Math.cos(lean), -0.06 + spine * Math.sin(lean)];
  const beat = mod(t * lerp(0.55, 0.85, go), 1);
  // Braçada de peito: estica, abre e recolhe. As pernas batem no fim dela.
  const reach = beat < 0.35 ? smoothstep(0, 0.35, beat) : 1 - smoothstep(0.55, 1, beat);
  const open = Math.sin(Math.PI * smoothstep(0.35, 0.95, beat));
  const stroke = (s: number): Triple => along(hip, lean, [s * (0.12 + 0.42 * open), 0.42 + 0.5 * reach, -0.22 - 0.05 * open]);
  const tread = (s: number): Triple => [s * (0.45 + 0.1 * Math.sin(TURN * beat)), 1.28 + 0.07 * Math.cos(2 * TURN * beat), -0.32];
  const kick = 0.13 * Math.sin(t * 9);
  const pedal = TURN * beat;
  const leg = (s: number): Triple => {
    const float: Triple = [s * 0.16, 0.24 + 0.1 * Math.sin(pedal + (s * Math.PI) / 2), 0.14 + 0.16 * Math.cos(pedal + (s * Math.PI) / 2)];
    return mix3(float, along(hip, lean, [s * 0.1, -0.88, s * kick]), go);
  };
  return { hip, lean, roll: 0.05 * Math.sin(TURN * beat), twist: 0, headYaw: 0, headPitch: 0, handR: mix3(tread(1), stroke(1), go), handL: mix3(tread(-1), stroke(-1), go), footR: leg(1), footL: leg(-1), planted: 0 };
}

/** Distância entre duas travessas da mesma mão, e a altura em que ela pega. */
const RUNGS = 0.6;
const GRAB = 1.6;

function climbing({ height }: Stance): Figure {
  // Cada mão fica parada numa travessa enquanto o corpo sobe, e pula para a de cima no fim do ciclo.
  const hold = (offset: number, top: number): { y: number; free: number } => {
    const phase = mod(height / RUNGS + offset, 1);
    if (phase < 0.65) return { y: top - RUNGS * phase, free: 0 };
    const u = (phase - 0.65) / 0.35;
    return { y: top - RUNGS * phase + RUNGS * smoothstep(0, 1, u), free: Math.sin(Math.PI * u) };
  };
  const hand = (s: number): Triple => {
    const { y, free } = hold(s > 0 ? 0 : 0.5, GRAB);
    return [s * 0.15, y, -STANDOFF + 0.02 + 0.06 * free];
  };
  const foot = (s: number): Triple => {
    const { y, free } = hold(s > 0 ? 0.5 : 0, 0.5);
    return [s * 0.12, y, -STANDOFF + 0.22 + 0.08 * free];
  };
  return { hip: [0, STANDING + 0.06, 0.06], lean: 0.12, roll: 0, twist: 0, headYaw: 0, headPitch: 0, handR: hand(1), handL: hand(-1), footR: foot(1), footL: foot(-1), planted: 0 };
}

/** Caído de costas, com os braços abertos. */
const FALLEN: Figure = { hip: [0, 0.13, 0.1], lean: -1.5, roll: 0, twist: 0.12, headYaw: 0.35, headPitch: 1.35, handR: [0.62, 0.07, 0.42], handL: [-0.42, 0.07, 0.95], footR: [0.2, 0.1, -0.76], footL: [-0.26, 0.1, -0.7], planted: 0 };

const WORKING: Readonly<Record<Grasp['kind'], { readonly hip: Triple; readonly lean: number }>> = {
  helm: { hip: [0, STANDING - 0.02, 0.02], lean: 0.08 },
  rope: { hip: [0, STANDING - 0.05, 0.05], lean: -0.05 },
  capstan: { hip: [0, STANDING - 0.1, 0.06], lean: 0.5 },
  cannon: { hip: [0, STANDING - 0.12, 0.12], lean: 0.5 },
  table: { hip: [0, STANDING - 0.02, 0.1], lean: 0.38 },
  mend: { hip: [0, STANDING - 0.16, 0.08], lean: 0.35 },
};

/** Quem trabalha se planta diante do posto: o quadril desce e avança até as mãos chegarem. */
function working({ kind, handR, handL }: Grasp, still: Figure, walk: Figure): Figure {
  const spread = kind === 'helm' || kind === 'table' ? 0.05 : 0.2;
  let { hip, lean } = WORKING[kind];
  // O corpo acompanha a corda que desce.
  if (kind === 'rope') lean += 0.35 * clamp(1.25 - Math.min(handR[1], handL[1]), -0.3, 0.4);
  for (let i = 0; i < 6; i++) {
    const shoulder = along(hip, lean, [0, BONES.shoulder, 0]);
    let [dx, dy, dz] = [0, 0, 0];
    for (const [s, hand] of [[1, handR], [-1, handL]] as const) {
      const [x, y, z] = [hand[0] - shoulder[0] - s * BONES.shoulderHalf, hand[1] - shoulder[1], hand[2] - shoulder[2]];
      const over = 1 - (0.97 * ARM_REACH) / Math.max(Math.hypot(x, y, z), 1e-6);
      if (over > 0) [dx, dy, dz] = [dx + (over * x) / 2, dy + (over * y) / 2, dz + (over * z) / 2];
    }
    if (dx === 0 && dy === 0 && dz === 0) break;
    lean = clamp(lean - 0.9 * dz - 0.5 * dy, -0.2, 1.05);
    hip = [clamp(hip[0] + 0.7 * dx, -0.25, 0.25), clamp(hip[1] + 0.8 * dy, 0.55, STANDING), clamp(hip[2] + 0.6 * dz, -0.25, 0.3)];
  }
  const feet = kind === 'capstan' ? walk : { ...still, footR: [0.13, 0, 0.02 + spread] as Triple, footL: [-0.13, 0, -spread] as Triple };
  return { ...feet, hip, lean, roll: 0, twist: 0, handR, handL };
}

/** O braço que solta o item: vai do alto, atrás da cabeça, para a frente. */
function throwing(figure: Figure, thrown: number): Figure {
  if (thrown < 0 || thrown >= THROW_TIME) return figure;
  const u = thrown / THROW_TIME;
  const go = smoothstep(0, 0.45, u);
  const hand = mix3([0.3, 1.78, 0.02], [0.08, 1.2, -0.56], go);
  const back = smoothstep(0.6, 1, u);
  return { ...figure, handR: mix3(hand, figure.handR, back), twist: figure.twist + lerp(-0.25, 0.4, go) * (1 - back), lean: figure.lean + 0.16 * go * (1 - back) };
}

/** Que família de pose vale: ao mudar de uma a outra, o corpo passa por entre elas. */
export const poseKey = ({ posture, work }: Pick<Stance, 'posture' | 'work'>): string => (posture === 'down' ? posture : work ? work.kind : posture === 'run' ? 'walk' : posture);

/** Como a arma está na mão, ou `null` sem ela ou com as mãos noutra coisa: na água, na escada, num posto. */
export const heldArm = ({ arm, posture, work, lookYaw, pitch }: Pick<Stance, 'arm' | 'posture' | 'work' | 'lookYaw' | 'pitch'>): Held | null =>
  arm && !work && (posture === 'walk' || posture === 'run' || posture === 'air') ? wieldOf(arm, clamp(lookYaw, -1.2, 1.2), clamp(pitch, -1.2, 1.2)) : null;

export function figureOf(stance: Stance): Figure {
  const { posture, work, pitch, lookYaw } = stance;
  if (posture === 'down') return FALLEN;
  const still = standing(stance);
  let figure: Figure;
  if (posture === 'swim' || posture === 'dive') figure = swimming(stance);
  else if (posture === 'ladder') figure = climbing(stance);
  else if (posture === 'air') figure = airborne(stance);
  else {
    const walk = walking(stance, still);
    // O tronco acompanha um pouco o olhar que sobe ou desce.
    figure = work ? working(work, still, walk) : { ...walk, lean: walk.lean - 0.22 * pitch };
  }
  const yaw = clamp(lookYaw, -1.2, 1.2);
  const free = work === null && posture !== 'ladder';
  figure = { ...figure, headYaw: figure.headYaw + yaw, headPitch: work?.kind === 'table' ? Math.min(pitch, -0.6) : clamp(pitch, -1, 1), twist: figure.twist + (free ? 0 : 0.25 * yaw) };
  const held = heldArm(stance);
  if (held) figure = { ...figure, handR: held.handR, handL: held.handL ?? figure.handL, twist: figure.twist + held.twist };
  return throwing(figure, stance.thrown);
}

export type Bones = Readonly<Record<BodyPart, Matrix4>>;
export const createBones = (): Bones => Object.fromEntries(BODY_PARTS.map((part) => [part, new Matrix4()])) as Record<BodyPart, Matrix4>;

const [_x, _y, _z, _pole, _to, _bend, _root, _tip, _joint] = Array.from({ length: 9 }, () => new Vector3());
const [_torso, _legs, _head] = [new Quaternion(), new Quaternion(), new Quaternion()];
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

/** Orienta uma peça que desce de `from` a `to`, com a frente dela virada para `front`. */
function hang(matrix: Matrix4, from: Vector3, to: Vector3, front: Vector3): void {
  _y.subVectors(from, to).normalize();
  _z.copy(front).negate();
  _x.crossVectors(_y, _z).normalize();
  _z.crossVectors(_x, _y);
  matrix.makeBasis(_x, _y, _z).setPosition(from);
}

/** Dobra duas peças, `a` e `b` metros, de `root` a `tip`, com a junta para o lado de `pole`. `bends`: a frente delas é a da junta. */
function reachFor(upper: Matrix4, lower: Matrix4, root: Vector3, tip: Vector3, a: number, b: number, pole: Vector3, bends: boolean): void {
  _to.subVectors(tip, root);
  const d = clamp(_to.length(), Math.abs(a - b) + 1e-3, a + b - 1e-4);
  _to.normalize();
  const cos = (a * a + d * d - b * b) / (2 * a * d);
  _bend.copy(pole).addScaledVector(_to, -pole.dot(_to));
  if (_bend.lengthSq() < 1e-8) _bend.copy(Z).addScaledVector(_to, -_to.z);
  _bend.normalize();
  _joint.copy(root).addScaledVector(_to, a * cos).addScaledVector(_bend, a * Math.sqrt(Math.max(1 - cos * cos, 0)));
  _tip.copy(root).addScaledVector(_to, d);
  const front = bends ? _bend : _bend.negate();
  hang(upper, root, _joint, front);
  hang(lower, _joint, _tip, front);
}

const { sole: SOLE, toe: TOE, heel: HEEL, shin: SHIN } = BONES;
/** Altura do ponto mais baixo da bota presa à canela `shin`. */
function lowest({ elements: e }: Matrix4): number {
  const at = (z: number) => e[5] * -(SHIN + SOLE) + e[9] * z + e[13];
  return Math.min(at(-TOE), at(HEEL));
}

/** Põe as peças do corpo conforme a pose, no espaço dele. */
export function solve(figure: Figure, bones: Bones): Bones {
  const { hip, lean, roll, twist, headYaw, headPitch, planted } = figure;
  _legs.setFromAxisAngle(Z, -roll).multiply(_head.setFromAxisAngle(X, -lean));
  _torso.copy(_legs).multiply(_head.setFromAxisAngle(Y, twist));
  _root.set(...hip);
  bones.torso.makeRotationFromQuaternion(_torso).setPosition(_root);
  _head.setFromAxisAngle(Y, headYaw).multiply(_legs.clone().setFromAxisAngle(X, headPitch));
  bones.head.makeRotationFromQuaternion(_head).setPosition(_tip.set(0, BONES.neck, 0).applyMatrix4(bones.torso));

  const tip = new Vector3();
  const root = new Vector3();
  for (const s of [1, -1] as const) {
    const [name, hand, foot] = s === 1 ? (['R', figure.handR, figure.footR] as const) : (['L', figure.handL, figure.footL] as const);
    root.set(s * BONES.shoulderHalf, BONES.shoulder, 0).applyMatrix4(bones.torso);
    // Cotovelo para baixo, para fora e para trás.
    _pole.set(s * 0.55, -0.7, 0.55).applyQuaternion(_torso);
    reachFor(bones[`arm${name}`], bones[`fore${name}`], root, tip.set(...hand), BONES.arm, BONES.fore, _pole, false);

    root.set(s * BONES.hipHalf, 0, 0).applyQuaternion(_legs).add(_x.set(...hip));
    _pole.set(s * 0.12, 0, -1).applyQuaternion(_legs);
    if (planted > 0.5) _pole.set(s * 0.12, 0, -1);
    tip.set(foot[0], foot[1] + SOLE, foot[2]);
    const [thigh, shin] = [bones[`thigh${name}`], bones[`shin${name}`]];
    reachFor(thigh, shin, root, tip, BONES.thigh, BONES.shin, _pole, true);
    // A bota é presa à canela: o tornozelo sobe até a ponta ou o calcanhar encostar no chão, sem atravessá-lo.
    for (let i = 0; planted > 0 && i < 8; i++) {
      tip.y += planted * (foot[1] - lowest(shin));
      reachFor(thigh, shin, root, tip, BONES.thigh, BONES.shin, _pole, true);
    }
  }
  return bones;
}
