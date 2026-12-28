import { Vector3, type Matrix4 } from 'three';
import { turnAbout } from './part-poses';
import type { MastConfig } from './types';

/**
 * Forma da vela sob o vento: o pano aberto é o plano da vela mais o bojo, que cresce, some e muda de
 * lado, mais a tremulação das bordas soltas. A mesma conta, em GLSL, fica em `SAIL_SHAPE_GLSL`.
 */

/** Atributos de cada vértice: bojo cheio e peso da tremulação; normal do plano da vela e fase. */
export const SAIL_BULGE_ATTRIBUTE = 'sailBulge';
export const SAIL_FLAT_ATTRIBUTE = 'sailFlat';

/** Maior tremulação, em fração do comprimento da borda solta. */
export const FLUTTER = 0.022;
/** Bojo que resta na vela murcha: o pano nunca encosta no mastro. */
export const LIMP_FILL = 0.12;
/** Ondas ao longo do pano (em u e em v), em radianos. */
const RIPPLE = [1.25 * 2 * Math.PI, 0.7 * 2 * Math.PI] as const;

export interface SailVertex {
  /** Deslocamento do bojo cheio. */
  readonly bulge: Vector3;
  /** Normal do plano da vela. */
  readonly flat: Vector3;
  /** Amplitude da tremulação, em metros. */
  readonly flutter: number;
  readonly phase: number;
}

/** Que bordas do pano estão soltas: na redonda, a esteira e as duas testas; nas outras, a esteira (sem retranca) e a valuma. */
export type SailEdges = 'square' | 'boomed' | 'loose';

/** Peso da tremulação: zero nos punhos e nas bordas presas e, na redonda, também diante do mastro. */
export function flutterAt(edges: SailEdges, u: number, v: number): number {
  const leech = Math.sin(Math.PI * v);
  if (edges === 'square') return Math.max(leech * (2 * u - 1) ** 2, (1 - v) * Math.sin(2 * Math.PI * u) ** 2);
  return Math.max(leech * u, edges === 'loose' ? (1 - v) * Math.sin(Math.PI * u) : 0);
}

export const ripplePhase = (u: number, v: number): number => RIPPLE[0] * u + RIPPLE[1] * v;

/** Tremulação em -1…1 na fase dada; `time` é a fase do relógio. */
export const ripple = (phase: number, time: number): number => 0.65 * Math.sin(phase - time) + 0.35 * Math.sin(1.6 * phase - 2 * time + 1);

/** Uma volta completa da fase do relógio: as duas ondas repetem nela. */
export const RIPPLE_PERIOD = 2 * Math.PI;

/**
 * Lugar de um vértice do pano aberto. `built` é o da malha, com o bojo cheio; `fill`, o bojo (negativo
 * para o outro lado); `wave`, a tremulação, de -1 a 1.
 */
export const sailPoint = (built: Vector3, { bulge, flat, flutter }: SailVertex, fill: number, wave: number): Vector3 =>
  built.clone().addScaledVector(bulge, fill - 1).addScaledVector(flat, flutter * wave);

export const SAIL_SHAPE_GLSL = /* glsl */ `
attribute vec4 sailBulge;
attribute vec4 sailFlat;

// O vento na vela: bojo, força da tremulação e fase do relógio.
vec3 sailShape(vec3 built, vec4 wind) {
  float phase = sailFlat.w;
  float wave = 0.65 * sin(phase - wind.z) + 0.35 * sin(1.6 * phase - 2.0 * wind.z + 1.0);
  return built + sailBulge.xyz * (wind.x - 1.0) + sailFlat.xyz * (sailBulge.w * wind.y * wave);
}
`;

/** Maior bojo, com a vela inflada. */
export const MAX_FILL = 1.25;

/**
 * Giro das velas de um mastro em torno dele, com ângulo positivo para estibordo: a redonda se vira
 * para lá, e a retranca das outras abre para lá.
 */
export const yardTurn = ({ sails }: Pick<MastConfig, 'sails'>, z: number, angle: number): Matrix4 => turnAbout({ x: 0, y: 0, z }, 'y', sails[0].type === 'square' ? -angle : angle);
