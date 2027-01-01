import { clamp, lerp, smoothstep } from '../core/math';
import type { Figure, Triple } from '../crew/pose';
import type { Shop } from './outposts';

/**
 * O que um vendedor faz, tirado só do relógio e dos instantes do que aconteceu: todo cliente o vê igual, sem nada na rede.
 * O espaço é o dele: de pé na origem, de frente para -Z, com o balcão adiante.
 */

/** Até onde ele repara em alguém, em metros, e quanto vira a cabeça. */
export const NOTICE_REACH = 5;
export const NOTICE_TURN = Math.PI / 3;
/** Um tiro ou uma explosão a até tantos metros o faz se abaixar por tantos segundos. */
export const ALARM_REACH = 30;
export const HIDE_TIME = 6;
/** Segundos para se abaixar e para se levantar, e o que dura o gesto de quem vendeu. */
const DUCK = 0.3;
const RISE = 0.7;
export const SELL_TIME = 1.6;

/** Alguém por perto: para a direita do vendedor, acima dos olhos dele e para trás, em metros. */
export interface Nearby {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface VendorMoment {
  readonly t: number;
  /** Qual dos trinta: eles não respiram juntos. */
  readonly seed: number;
  readonly people: readonly Nearby[];
  /** Instantes dos tiros e explosões que ele ouviu, e o da última venda. */
  readonly alarms: readonly number[];
  readonly soldAt: number | null;
}

/** O corpo e o que as mãos seguram: lugar, inclinação para a frente e para o lado. */
export interface VendorPose {
  readonly figure: Figure;
  readonly prop: { readonly at: Triple; readonly tilt: number; readonly roll: number };
}

/** Quanto ele está abaixado, de 0 a 1. Outro tiro no meio do susto só o prolonga. */
export function hiding(alarms: readonly number[], t: number): number {
  let most = 0;
  for (const at of alarms) if (t >= at) most = Math.max(most, smoothstep(0, DUCK, t - at) * (1 - smoothstep(HIDE_TIME, HIDE_TIME + RISE, t - at)));
  return most;
}

/** O que ainda o assusta: o resto se esquece. */
export const freshAlarms = (alarms: readonly number[], t: number): readonly number[] => (alarms.every((at) => t < at + HIDE_TIME + RISE) ? alarms : alarms.filter((at) => t < at + HIDE_TIME + RISE));

/** Para onde a cabeça se vira, e com que atenção, de 0 a 1. Com mais de um por perto, fica entre eles, mais para o que está mais perto. */
export function gazeAt(people: readonly Nearby[]): { readonly yaw: number; readonly pitch: number; readonly heed: number } {
  let [yaw, pitch, sum, heed] = [0, 0, 0, 0];
  for (const { x, y, z } of people) {
    const flat = Math.hypot(x, z);
    const turn = Math.atan2(-x, -z);
    // Quem chega por trás não o faz girar de um lado ao outro.
    const weight = (1 - smoothstep(NOTICE_REACH - 1, NOTICE_REACH, Math.hypot(flat, y))) * (1 - smoothstep(1.9, 2.6, Math.abs(turn)));
    if (weight === 0) continue;
    const share = weight / (0.3 + flat ** 2);
    yaw += share * clamp(turn, -NOTICE_TURN, NOTICE_TURN);
    pitch += share * clamp(Math.atan2(y, Math.max(flat, 0.3)), -0.6, 0.5);
    sum += share;
    heed = Math.max(heed, weight);
  }
  return sum === 0 ? { yaw: 0, pitch: 0, heed: 0 } : { yaw: yaw / sum, pitch: pitch / sum, heed };
}

const mix = (a: Triple, b: Triple, k: number): Triple => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

interface Hands {
  readonly handR: Triple;
  readonly handL: Triple;
  /** Inclinação do tronco e da cabeça. */
  readonly lean: number;
  readonly nod: number;
  readonly prop: VendorPose['prop'];
}

/** À espera de fregueses, cada um com o seu ofício. `w`: respiração, de -1 a 1. */
const IDLE: Readonly<Record<Shop, (t: number, w: number) => Hands>> = {
  // Escreve no livro, para e pensa.
  buyer: (t, w) => {
    const busy = smoothstep(-0.2, 0.3, Math.sin(t * 0.45));
    const y = 1.16 + 0.006 * w;
    return { handL: [-0.17, y, -0.37], handR: [0.1 + busy * 0.02 * Math.sin(t * 7), y + 0.1 + busy * 0.01 * Math.sin(t * 11), -0.38 - 0.05 * (1 - busy)], lean: 0.05, nod: -0.5 * busy, prop: { at: [-0.04, y + 0.03, -0.42], tilt: 0.3, roll: 0 } };
  },
  // Segura o balaio pelas bordas.
  grocer: (t, w) => {
    const y = 1.13 + 0.008 * w;
    const sway = 0.015 * Math.sin(t * 0.8);
    return { handR: [0.2 + sway, y, -0.36], handL: [-0.2 + sway, y, -0.36], lean: -0.03, nod: 0, prop: { at: [sway, y, -0.36], tilt: 0, roll: 0.03 * Math.sin(t * 0.8) } };
  },
  // O rolo de pano encostado no ombro; na outra mão, o pincel.
  dyer: (t, w) => {
    const dab = smoothstep(0.3, 0.8, Math.sin(t * 0.38));
    const y = 1.2 + 0.006 * w;
    return { handL: [-0.25, y, -0.24], handR: mix([0.27, 1.12 + 0.005 * w, -0.24], [0.16, 1.32 + 0.03 * Math.sin(t * 5), -0.36], dab), lean: 0, nod: 0, prop: { at: [-0.25, y + 0.1, -0.22], tilt: -0.2, roll: 0.16 } };
  },
};

/** O auge do gesto de quem vendeu. `u`: de 0 a 1, ao longo dele. */
const SOLD: Readonly<Record<Shop, (u: number) => Hands>> = {
  // Carimba o livro com duas batidas.
  buyer: (u) => {
    const tap = Math.abs(Math.sin(2 * Math.PI * smoothstep(0.2, 0.8, u)));
    return { handL: [-0.17, 1.16, -0.42], handR: [0.08, 1.24 + 0.22 * tap, -0.46], lean: 0.14, nod: -0.45, prop: { at: [-0.04, 1.19, -0.47], tilt: 0.2, roll: 0 } };
  },
  // Estende o balaio por cima do balcão.
  grocer: () => ({ handR: [0.2, 1.2, -0.55], handL: [-0.2, 1.2, -0.55], lean: 0.2, nod: -0.1, prop: { at: [0, 1.2, -0.55], tilt: 0.25, roll: 0 } }),
  // Um floreio com o pincel, e a reverência.
  dyer: (u) => {
    const sweep = smoothstep(0.1, 0.7, u);
    return { handL: [-0.27, 1.2, -0.22], handR: [lerp(0.1, 0.5, sweep), 1.25 + 0.4 * Math.sin(Math.PI * sweep), lerp(-0.5, -0.3, sweep)], lean: 0.22, nod: -0.25, prop: { at: [-0.27, 1.3, -0.24], tilt: 0.05, roll: 0.16 } };
  },
};

/** Encolhido atrás do balcão, com as mãos na cabeça e o que segurava junto do peito. */
const HIDDEN: Hands & { readonly hip: Triple } = { hip: [0, 0.3, 0.1], lean: 1, nod: -0.5, handR: [0.16, 0.82, -0.42], handL: [-0.16, 0.82, -0.42], prop: { at: [0, 0.27, -0.5], tilt: 0, roll: 0 } };

export function vendorPose(shop: Shop, { t, seed, people, alarms, soldAt }: VendorMoment): VendorPose {
  const own = t + seed * 7.3;
  const breath = Math.sin(own * 1.7);
  const gaze = gazeAt(people);
  const u = soldAt === null ? 1 : clamp((t - soldAt) / SELL_TIME, 0, 1);
  const selling = smoothstep(0, 0.22, u) * (1 - smoothstep(0.72, 1, u));
  const down = hiding(alarms, t);
  const tremble = down * 0.006 * Math.sin(t * 31 + seed);

  const [idle, sold] = [IDLE[shop](own, breath), SOLD[shop](u)];
  const blend = (pick: (hands: Hands) => number): number => lerp(lerp(pick(idle), pick(sold), selling), pick(HIDDEN), down);
  const place = (pick: (hands: Hands) => Triple): Triple => mix(mix(pick(idle), pick(sold), selling), pick(HIDDEN), down);
  const sway = 0.014 * Math.sin(own * 0.5);
  // Sem ninguém, olha em volta devagar; com alguém, para ele, mesmo no meio de uma conta.
  const wander = 0.35 * Math.sin(own * 0.23) * (1 - gaze.heed);
  const yaw = (gaze.yaw * gaze.heed + wander) * (1 - down);
  const nod = lerp(blend(({ nod }) => nod), gaze.pitch, gaze.heed * (1 - down) * (1 - 0.5 * selling));
  return {
    figure: {
      hip: mix([sway, 0.925, 0], HIDDEN.hip, down),
      lean: blend(({ lean }) => lean) + 0.008 * breath,
      roll: 0.8 * sway * (1 - down),
      twist: 0.18 * yaw,
      headYaw: clamp(yaw, -NOTICE_TURN, NOTICE_TURN) + tremble,
      headPitch: nod,
      handR: place(({ handR }) => handR),
      handL: place(({ handL }) => handL),
      footR: [0.13, 0, lerp(0.02, 0.1, down)],
      footL: [-0.13, 0, lerp(-0.02, 0.04, down)],
      planted: 1,
    },
    prop: { at: place(({ prop }) => prop.at), tilt: blend(({ prop }) => prop.tilt), roll: blend(({ prop }) => prop.roll) },
  };
}
