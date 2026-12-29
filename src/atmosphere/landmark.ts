/**
 * O véu do Monte Trovão, o marco do mapa: um contraste mínimo contra o céu, que toma o lugar da névoa comum onde
 * ela encobriria mais. Lógica pura.
 */
import { STORM_RADIUS, type Storm } from '../climate/storms';
import type { Weather } from '../climate/climate';
import { clamp, invLerp, lerp, smoothstep } from '../core/math';
import { fogAt, type Atmosphere } from './atmosphere';
import { coverAlong, WALL_HEIGHT, wallsAround } from './storm-wall';

/** Contraste mínimo de dia, por distância em metros. */
export const FLOOR: readonly (readonly [distance: number, contrast: number])[] = [
  [2000, 0.45],
  [3000, 0.42],
  [4000, 0.38],
  [5000, 0.35],
  [8000, 0.25],
  [11000, 0.15],
];
/** Quanto sobra dele à noite, e quanto a cinza cheia tira. */
const NIGHT_SHARE = 0.5;
const ASH_VEIL = 0.2;
/** Os metros de baixo se dissolvem no horizonte. */
export const FOOT = 40;
/** Entre estas distâncias, em metros, a ilha real dá lugar à silhueta. */
export const LANDMARK_SWAP = [4500, 5000] as const;

/** Contraste mínimo em tempo limpo, de dia. Além da tabela, continua caindo no mesmo passo. */
export function landmarkFloor(distance: number): number {
  if (distance <= FLOOR[0][0]) return FLOOR[0][1];
  const next = FLOOR.findIndex(([end]) => distance <= end);
  const [[from, a], [to, b]] = next < 0 ? FLOOR.slice(-2) : [FLOOR[next - 1], FLOOR[next]];
  return Math.max(0, lerp(a, b, (distance - from) / (to - from)));
}

/** O que há em volta de quem olha. */
export interface LandmarkView {
  readonly atmosphere: Pick<Atmosphere, 'fogDensity' | 'fogHeight' | 'fogStart' | 'fogEnd' | 'night'>;
  /** Clima no lugar do olho. */
  readonly weather: Pick<Weather, 'mix' | 'ash'>;
  /** De `borderAt`. */
  readonly border: number;
  /** De `coverTo`: tempestades no caminho do olhar. */
  readonly cover: number;
  readonly eyeY: number;
}

/** Quanto o clima do lugar deixa do contraste mínimo, de 0 a 1. */
export const landmarkClarity = ({ atmosphere: { night }, weather: { mix, ash }, border, cover }: Omit<LandmarkView, 'eyeY'>): number =>
  lerp(1, NIGHT_SHARE, night) * (1 - mix.storm) ** 2 * (1 - ASH_VEIL * ash) * (1 - border) * (1 - cover);

/** Contraste do marco contra o céu, de 0 a 1, na altura `y` e a `distance` metros: o maior entre o mínimo e o que a névoa deixa. */
export function landmarkContrast(view: LandmarkView, distance: number, y: number): number {
  const fogged = (1 - fogAt(view.atmosphere, distance, view.eyeY, y)) * (1 - view.cover);
  return Math.max(fogged, landmarkFloor(distance) * landmarkClarity(view) * smoothstep(0, FOOT, y));
}

interface Spot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Quanto as tempestades entre o olho e o alvo o encobrem, de 0 a 1. `share` é quanto do mar vem do clima do lugar. */
export function coverTo(storms: readonly Storm[], eye: Spot, target: Spot, share = 1): number {
  const [dx, dy, dz] = [target.x - eye.x, target.y - eye.y, target.z - eye.z];
  const distance = Math.max(Math.hypot(dx, dy, dz), 1);
  const dir = { x: dx / distance, y: dy / distance, z: dz / distance };
  return clamp(coverAlong(wallsAround(storms, eye.x, eye.z, share), dir, (WALL_HEIGHT - eye.y) / STORM_RADIUS, distance / STORM_RADIUS), 0, 1);
}

/** Parte da silhueta na troca com a ilha real, de 0 a 1: a ilha fica com o resto do pontilhado. */
export const silhouetteShare = (distance: number): number => invLerp(...LANDMARK_SWAP, distance);
