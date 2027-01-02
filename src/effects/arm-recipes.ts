import type { Vec3 } from '../player/nav';
import { Rng } from '../textures/pixel-art';
import { anywhere, BASE, GUNPOWDER, mix, SMOKES, type Burst, type Particle } from './recipes';

/** As partículas das armas de mão: pequenas, para não se confundirem com as dos canhões. */

/** O tiro: clarão na boca, faíscas e um pouco de fumaça. `size`: 1 no rifle. */
export function armBlast({ position, t, seed, detail }: Burst, direction: Vec3, size: number): Particle[] {
  const rng = new Rng(seed);
  // De longe, menos partículas, e maiores: um tiro no escuro denuncia quem o deu.
  const big = size * { full: 1, few: 2.2, single: 5 }[detail];
  const fly = (speed: number, spread: number): Vec3 => mix(anywhere(rng), spread, direction, speed);
  const list: Particle[] = [{ ...BASE, position, velocity: mix(direction, 1, position, 0), birth: t, life: 0.09, sprite: 'flash', glow: 1, size: [0.34 * big, 0.5 * big] }];
  if (detail === 'single') return list;
  const [smokes, sparks] = detail === 'full' ? [5, 5] : [2, 0];
  for (let i = 0; i < smokes; i++) list.push({ ...BASE, position, velocity: fly(rng.range(1, 5) * size, 0.5), birth: t + rng.range(0, 0.03), life: rng.range(0.7, 1.5), sprite: SMOKES[rng.int(3)], drag: 3.5, gravity: -0.25, wind: 1, tint: GUNPOWDER, size: [0.12 * big, rng.range(0.4, 0.65) * big] });
  for (let i = 0; i < sparks; i++) list.push({ ...BASE, position, velocity: fly(rng.range(5, 12), 2.5), birth: t, life: rng.range(0.12, 0.3), sprite: 'spark', drag: 2, gravity: 9.8, glow: 1, size: [0.06, 0.02] });
  return list;
}

/** A bala que para na madeira: poucas lascas e um sopro de pó, para o lado de onde ela veio. */
export function chips({ position, t, seed, detail }: Burst, back: Vec3): Particle[] {
  const rng = new Rng(seed);
  const big = { full: 1, few: 2, single: 4 }[detail];
  const list: Particle[] = [{ ...BASE, position, velocity: mix(back, 0.8, anywhere(rng), 0.3), birth: t, life: rng.range(0.4, 0.7), sprite: 'puff', drag: 3, wind: 1, tint: [0.72, 0.58, 0.42], size: [0.1 * big, 0.35 * big] }];
  for (let i = 0; i < (detail === 'full' ? 5 : 0); i++) list.push({ ...BASE, position, velocity: mix(anywhere(rng), 1.5, { x: back.x * 2, y: back.y * 2 + 1.5, z: back.z * 2 }), birth: t, life: rng.range(0.4, 0.8), sprite: rng.chance(0.6) ? 'splinter' : 'chip', drag: 0.5, gravity: 9.8, size: [0.1, 0.08] });
  return list;
}
