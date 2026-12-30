import type { Vec3 } from '../player/nav';
import { Rng } from '../textures/pixel-art';
import type { Particle } from './recipes';

/** Bolhas e pingos de quem está na água, nas partículas de `Effects`. Lógica pura, como `recipes.ts`. */

/** Segundos entre uma respiração e outra. */
export const BREATH = 3;
const BUBBLE = [0.85, 1.25, 1.3] as const;
const DROP = [0.95, 1.2, 1.3] as const;
const BASE = { sprite: 'puff', frames: 1, drag: 0, gravity: 0, wind: 0, glow: 0 } as const;

/** Instantes em que alguém solta bolhas depois de `from` e até `to`, no relógio do mar; depois de uma pausa, só o último. `phase` separa os nadadores. */
export function breathsBetween(from: number, to: number, phase: number): number[] {
  const last = Math.floor((to - phase) / BREATH);
  return last > Math.floor((from - phase) / BREATH) ? [last * BREATH + phase] : [];
}

/** Uma bolha que some ao chegar à superfície, `depth` metros acima do ponto de onde as outras saem. */
function bubble(rng: Rng, position: Vec3, below: number, birth: number, longest: number, size: number): Particle {
  const rise = rng.range(0.45, 0.8);
  return {
    ...BASE,
    position,
    velocity: { x: rng.range(-0.1, 0.1), y: rise, z: rng.range(-0.1, 0.1) },
    birth,
    life: Math.min(rng.range(0.7, 1) * longest, Math.max(below, 0.01) / rise),
    size: [size, size * 1.3],
    tint: BUBBLE,
  };
}

/** Uma respiração: bolhas em fila, saindo de `mouth`, com `depth` metros de água por cima. */
export function breath(mouth: Vec3, depth: number, t: number, seed: number): Particle[] {
  const rng = new Rng(seed);
  return Array.from({ length: 7 }, (_, i) => {
    const drop = rng.range(0, 0.08);
    const at = { x: mouth.x + rng.range(-0.08, 0.08), y: mouth.y - drop, z: mouth.z + rng.range(-0.08, 0.08) };
    return bubble(rng, at, depth + drop, t + 0.09 * i, 3.5, rng.range(0.025, 0.08));
  });
}

/** Diante dos olhos, a `ahead` metros deles, espalhado de lado e de altura. */
function before(rng: Rng, eye: Vec3, look: Vec3, ahead: number, spread: number): Vec3 {
  const flat = Math.hypot(look.x, look.z) || 1;
  const side = rng.range(-spread, spread) * ahead;
  return { x: eye.x + look.x * ahead - (look.z / flat) * side, y: eye.y + look.y * ahead + rng.range(-0.6, 0.35) * ahead, z: eye.z + look.z * ahead + (look.x / flat) * side };
}

/** O ar que o mergulho leva consigo: cobre a passagem da superfície. */
export function bubbleCloud(eye: Vec3, look: Vec3, depth: number, t: number, seed: number): Particle[] {
  const rng = new Rng(seed);
  return Array.from({ length: 16 }, () => {
    const at = before(rng, eye, look, rng.range(0.4, 1.1), 0.9);
    // Nenhuma nasce fora da água.
    const y = Math.min(at.y, eye.y + depth - 0.06);
    return bubble(rng, { ...at, y }, eye.y + depth - y, t + rng.range(0, 0.12), 1.3, rng.range(0.05, 0.14));
  });
}

/** A água que escorre dos olhos de quem sai. */
export function drips(eye: Vec3, look: Vec3, t: number, seed: number): Particle[] {
  const rng = new Rng(seed);
  return Array.from({ length: 12 }, () => {
    const position = before(rng, { ...eye, y: eye.y + 0.12 }, look, rng.range(0.4, 0.8), 0.8);
    const size = rng.range(0.02, 0.05);
    return { ...BASE, position, velocity: { x: 0, y: rng.range(-0.4, 0.5), z: 0 }, birth: t + rng.range(0, 0.15), life: rng.range(0.25, 0.45), gravity: 9.8, size: [size, size * 0.7], tint: DROP };
  });
}
