import { weatherAt } from '../climate/climate';
import type { Vec3 } from '../player/nav';
import { velocityTo } from '../sea/wind';
import type { EffectSprite } from '../textures/effects-art';
import { Rng } from '../textures/pixel-art';
import type { SoilKind } from '../world/soil';

/** De que partículas cada efeito é feito. Lógica pura: o mesmo evento, a mesma semente, o mesmo desenho. */

export interface Particle {
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly birth: number;
  readonly life: number;
  readonly sprite: EffectSprite;
  /** Quadros seguidos no atlas, percorridos durante a vida. */
  readonly frames: number;
  /** Arrasto do ar por segundo, queda (negativa sobe), em m/s², e quanto o vento leva. */
  readonly drag: number;
  readonly gravity: number;
  readonly wind: number;
  /** De 0 (iluminada pelo céu) a 1 (luz própria, que atravessa a névoa e a noite). */
  readonly glow: number;
  /** Largura no começo e no fim, em metros. */
  readonly size: readonly [from: number, to: number];
  readonly tint: readonly [r: number, g: number, b: number];
  /** Só na fumaça de uma coluna. */
  readonly plume?: Plume;
}

/** O que a fumaça de um vulcão guarda dele. */
export interface Plume {
  readonly id: string;
  /** Altura da borda da cratera: até 40 m acima dela, a fumaça recebe o laranja da lava. */
  readonly rim: number;
  /** Até onde se vê a coluna, em metros. */
  readonly reach: number;
  /** Usa o véu do marco, no lugar da névoa. */
  readonly landmark: boolean;
}

/** Quanto se desenha de um efeito, conforme a distância dele à câmera. */
export type Detail = 'full' | 'few' | 'single';
export const FULL_REACH = 60;
export const FEW_REACH = 200;
export const detailAt = (distance: number): Detail => (distance <= FULL_REACH ? 'full' : distance <= FEW_REACH ? 'few' : 'single');

/** Rapidez com que o vento leva a fumaça, em m/s. */
const SMOKE_SPEED = 3;
/** Velocidade que o vento dá à partícula: o do lugar e do instante em que ela nasce, para todo cliente ver a mesma fumaça. */
export const windOn = ({ position: { x, z }, birth, wind }: Particle): { x: number; z: number } =>
  wind === 0 ? { x: 0, z: 0 } : velocityTo(weatherAt(x, z, birth).heading, SMOKE_SPEED * wind);

/** Alcance das palavras, em metros, e quantas aparecem juntas. */
export const WORD_REACH = 120;
export const MAX_WORDS = 3;
export const WORD_TIME = 0.8;

const WHITE = [1, 1, 1] as const;
export const GUNPOWDER = [0.86, 0.84, 0.8] as const;
const SOOT = [0.09, 0.08, 0.08] as const;
const STEAM = [1.15, 1.15, 1.12] as const;
export const SMOKES: readonly EffectSprite[] = ['smoke', 'smokeWide', 'smokeTorn'];
const ZERO: Vec3 = { x: 0, y: 0, z: 0 };

export const mix = (a: Vec3, k: number, b: Vec3, q = 1): Vec3 => ({ x: a.x * k + b.x * q, y: a.y * k + b.y * q, z: a.z * k + b.z * q });
/** Direção sorteada, com comprimento até 1. */
export const anywhere = (rng: Rng): Vec3 => {
  const [a, y, r] = [rng.range(0, Math.PI * 2), rng.range(-1, 1), Math.sqrt(rng.next())];
  const flat = Math.sqrt(1 - y * y) * r;
  return { x: Math.cos(a) * flat, y: y * r, z: Math.sin(a) * flat };
};

export const BASE = { frames: 1, drag: 0, gravity: 0, wind: 0, glow: 0, tint: WHITE, velocity: ZERO };

/** A explosão inteira num só quad, do clarão à fumaça. */
const single = (position: Vec3, size: number, t: number): Particle[] => [
  { ...BASE, position, birth: t, life: 1.1, sprite: 'flash', frames: 4, drag: 1, wind: 1, gravity: -0.6, glow: 1, size: [size * 0.8, size * 1.3] },
];

export interface Burst {
  readonly position: Vec3;
  /** Velocidade do lugar: o navio de quem atira. */
  readonly carry?: Vec3;
  readonly t: number;
  readonly seed: number;
  readonly detail: Detail;
}

/** Disparo: clarão na boca, língua de fogo, fumaça na direção do tiro e faíscas. */
export function muzzleBlast({ position, carry = ZERO, t, seed, detail }: Burst, direction: Vec3): Particle[] {
  const rng = new Rng(seed);
  const ahead = (d: number) => mix(direction, d, position);
  if (detail === 'single') return single(ahead(1.5), 6, t);
  const full = detail === 'full';
  const blast = (speed: number, spread: number) => mix(anywhere(rng), spread, mix(direction, speed, carry));
  const list: Particle[] = [{ ...BASE, position: ahead(0.6), velocity: carry, birth: t, life: 0.13, sprite: 'flash', glow: 1, size: full ? [1.3, 1.9] : [2.6, 3.4] }];
  for (let i = 0; i < (full ? 3 : 1); i++) list.push({ ...BASE, position: ahead(0.4), velocity: blast(rng.range(6, 14), 1), birth: t, life: rng.range(0.2, 0.32), sprite: 'fire', frames: 2, drag: 6, glow: 1, size: full ? [0.5, 1.1] : [1.6, 2.4] });
  for (let i = 0; i < (full ? 7 : 3); i++) {
    const big = full ? 1 : 1.9;
    list.push({ ...BASE, position: ahead(0.3), velocity: blast(rng.range(3, 14), 1.8), birth: t + rng.range(0, 0.06), life: rng.range(1.3, 2.6), sprite: SMOKES[rng.int(3)], drag: 3, gravity: -0.3, wind: 1, tint: GUNPOWDER, size: [0.5 * big, rng.range(1.4, 2.1) * big] });
  }
  if (full) for (let i = 0; i < 6; i++) list.push({ ...BASE, position: ahead(0.1), velocity: blast(rng.range(8, 20), 5), birth: t, life: rng.range(0.3, 0.7), sprite: 'spark', drag: 1.5, gravity: 9.8, glow: 1, size: [0.14, 0.05] });
  return list;
}

/** Bomba: bola de fogo, fumaça escura, faíscas e estilhaços. */
export function explosion({ position, carry = ZERO, t, seed, detail }: Burst): Particle[] {
  const rng = new Rng(seed);
  if (detail === 'single') return single(position, 13, t);
  const full = detail === 'full';
  const out = (speed: number) => mix(anywhere(rng), speed, carry);
  const list: Particle[] = [{ ...BASE, position, velocity: carry, birth: t, life: 0.16, sprite: 'flash', glow: 1, size: full ? [6, 9] : [9, 12] }];
  for (let i = 0; i < (full ? 8 : 3); i++) list.push({ ...BASE, position, velocity: out(16), birth: t, life: rng.range(0.4, 0.75), sprite: 'fire', frames: 2, drag: 4, gravity: -1, glow: 1, size: full ? [1.8, 4] : [4, 6.5] });
  for (let i = 0; i < (full ? 10 : 4); i++) list.push({ ...BASE, position, velocity: out(13), birth: t + rng.range(0.05, 0.2), life: rng.range(1.5, 3), sprite: SMOKES[rng.int(3)], drag: 2.5, gravity: -0.6, wind: 1, tint: rng.chance(0.5) ? SOOT : GUNPOWDER, size: full ? [1.6, rng.range(3.6, 5.2)] : [3.4, 7.5] });
  if (!full) return list;
  for (let i = 0; i < 10; i++) list.push({ ...BASE, position, velocity: out(24), birth: t, life: rng.range(0.4, 1), sprite: 'spark', drag: 1, gravity: 9.8, glow: 1, size: [0.35, 0.1] });
  for (let i = 0; i < 6; i++) list.push({ ...BASE, position, velocity: out(20), birth: t, life: rng.range(0.6, 1.2), sprite: 'shard', drag: 0.4, gravity: 9.8, size: [0.3, 0.3] });
  return list;
}

/** Lascas de madeira saindo do costado, para o lado de onde veio a bala. */
export function splinters({ position, t, seed, detail }: Burst, back: Vec3): Particle[] {
  const rng = new Rng(seed);
  const big = detail === 'full' ? 1 : detail === 'few' ? 2 : 4;
  const list: Particle[] = [];
  const counts = { full: [14, 3], few: [4, 1], single: [0, 1] }[detail];
  for (let i = 0; i < counts[0]; i++) {
    const up = { x: 0, y: rng.range(1, 6), z: 0 };
    list.push({ ...BASE, position, velocity: mix(anywhere(rng), 4, mix(back, rng.range(1, 6), up)), birth: t, life: rng.range(0.7, 1.4), sprite: rng.chance(0.6) ? 'splinter' : 'chip', drag: 0.5, gravity: 9.8, size: [0.32 * big, 0.28 * big] });
  }
  for (let i = 0; i < counts[1]; i++) list.push({ ...BASE, position, velocity: mix(back, 2, anywhere(rng)), birth: t, life: rng.range(0.7, 1.1), sprite: 'puff', drag: 3, wind: 1, tint: [0.72, 0.58, 0.42], size: [0.5 * big, 1.3 * big] });
  return list;
}

/** O que um tiro levanta de cada solo: a poeira, o que voa junto e se saem faíscas. */
interface Debris {
  readonly dust: Particle['tint'];
  readonly bits: EffectSprite;
  readonly tint: Particle['tint'];
  readonly sparks?: boolean;
}
const STONE: Debris = { dust: [0.74, 0.71, 0.66], bits: 'shard', tint: [1.15, 1.1, 1], sparks: true };
const EARTH: Debris = { dust: [0.5, 0.4, 0.28], bits: 'chip', tint: [0.7, 0.62, 0.5] };
const DEBRIS: Readonly<Record<SoilKind, Debris>> = {
  sand: { dust: [0.98, 0.86, 0.62], bits: 'puff', tint: [0.95, 0.8, 0.54] },
  grass: { ...EARTH, dust: [0.56, 0.5, 0.33] },
  forest: EARTH,
  heath: { ...EARTH, dust: [0.52, 0.44, 0.38] },
  mud: { dust: [0.34, 0.3, 0.24], bits: 'puff', tint: [0.28, 0.24, 0.18] },
  rock: STONE,
  cliff: STONE,
  slab: STONE,
  basalt: { ...STONE, dust: [0.4, 0.38, 0.38], tint: [0.6, 0.58, 0.6] },
  cinder: { dust: [0.3, 0.28, 0.28], bits: 'puff', tint: [0.2, 0.18, 0.18] },
  lava: { dust: SOOT, bits: 'fire', tint: WHITE, sparks: true },
};

/** Poeira, areia, terra ou lascas de rocha que saltam do chão, mais para o lado de onde veio a bala. `scale` é menor num arremesso. */
export function groundBurst({ position, t, seed, detail }: Burst, back: Vec3, soil: SoilKind, scale = 1): Particle[] {
  const rng = new Rng(seed);
  const { dust, bits, tint, sparks } = DEBRIS[soil];
  const big = scale * (detail === 'full' ? 1 : detail === 'few' ? 2 : 4);
  const [clouds, pieces] = { full: [6, 12], few: [2, 3], single: [1, 0] }[detail];
  const toss = (spread: number, out: number, up: number): Vec3 => mix(mix(anywhere(rng), spread, mix(back, out, { x: 0, y: up, z: 0 })), scale, ZERO);
  const list: Particle[] = [];
  for (let i = 0; i < clouds; i++) list.push({ ...BASE, position, velocity: toss(1.6, rng.range(0, 1.5), rng.range(1.5, 5)), birth: t, life: rng.range(0.8, 1.7), sprite: detail === 'full' ? 'puff' : 'smokeWide', drag: 3, gravity: 0.4, wind: 1, tint: dust, size: [0.5 * big, rng.range(1.3, 2) * big] });
  const glow = soil === 'lava' ? 1 : 0;
  for (let i = 0; i < pieces; i++) list.push({ ...BASE, position, velocity: toss(3, rng.range(0, 3), rng.range(3, 7)), birth: t, life: rng.range(0.6, 1.2), sprite: bits, drag: 0.4, gravity: 9.8, glow, tint, size: [0.26 * big, 0.2 * big] });
  if (sparks && detail === 'full') for (let i = 0; i < 4; i++) list.push({ ...BASE, position, velocity: toss(5, 3, 3), birth: t, life: rng.range(0.2, 0.5), sprite: 'spark', drag: 1.5, gravity: 9.8, glow: 1, size: [0.12 * scale, 0.05 * scale] });
  return list;
}

/** Faísca de pavio. */
export function fuseSpark(position: Vec3, carry: Vec3, t: number, seed: number): Particle[] {
  const rng = new Rng(seed);
  return [
    { ...BASE, position, velocity: mix(anywhere(rng), 1.4, { ...carry, y: carry.y + 0.9 }), birth: t, life: rng.range(0.18, 0.4), sprite: 'spark', gravity: 6, glow: 1, size: [0.09, 0.03] },
    ...(rng.chance(0.3) ? [{ ...BASE, position, velocity: { ...carry, y: carry.y + 0.4 }, birth: t, life: 0.7, sprite: 'puff', drag: 1, tint: GUNPOWDER, size: [0.05, 0.22] } satisfies Particle] : []),
  ];
}

/** Rastro curto de um projétil. */
export const trail = (position: Vec3, t: number, lit: boolean, seed: number): Particle[] =>
  lit ? fuseSpark(position, ZERO, t, seed) : [{ ...BASE, position, birth: t, life: 0.45, sprite: 'puff', tint: GUNPOWDER, size: [0.22, 0.34] }];

/** Vapor claro da carne no ponto, ou fumaça escura da que torra. */
export function cookingSmoke(position: Vec3, carry: Vec3, t: number, seed: number, burnt: boolean): Particle[] {
  const rng = new Rng(seed);
  const at = { x: position.x + rng.range(-0.06, 0.06), y: position.y, z: position.z + rng.range(-0.06, 0.06) };
  return [{ ...BASE, position: at, velocity: { x: carry.x, y: carry.y + rng.range(0.3, 0.5), z: carry.z }, birth: t, life: rng.range(0.9, 1.4), sprite: burnt ? 'smokeWide' : 'puff', tint: burnt ? SOOT : STEAM, size: burnt ? [0.12, 0.42] : [0.07, 0.26] }];
}

/** Chamas de uma fogueira de 1,4 m de lado, com faíscas e, de vez em quando, fumaça. `position` é o meio da lenha. */
export function bonfire(position: Vec3, t: number, seed: number): Particle[] {
  const rng = new Rng(seed);
  const at = (reach: number, up: number): Vec3 => ({ x: position.x + rng.range(-reach, reach), y: position.y + up, z: position.z + rng.range(-reach, reach) });
  const rise = (from: number, to: number): Vec3 => ({ x: rng.range(-0.15, 0.15), y: rng.range(from, to), z: rng.range(-0.15, 0.15) });
  const list: Particle[] = [{ ...BASE, position: at(0.4, -0.1), velocity: rise(0.7, 1.3), birth: t, life: rng.range(0.6, 0.95), sprite: 'fire', frames: 2, glow: 1, size: [1.2, 0.6] }];
  if (rng.chance(0.4)) list.push({ ...BASE, position: at(0.35, 0.1), velocity: rise(1, 1.9), birth: t, life: rng.range(0.6, 1.1), sprite: 'spark', wind: 0.3, glow: 1, size: [0.1, 0.03] });
  if (rng.chance(0.25)) list.push({ ...BASE, position: at(0.3, 0.5), velocity: rise(0.4, 0.6), birth: t, life: 1.4, sprite: 'smokeTorn', wind: 0.4, tint: SOOT, size: [0.4, 0.9] });
  return list;
}

/** Palavra de quadrinho, com altura legível a qualquer distância. */
export function word(sprite: 'bam' | 'bum' | 'cabum', position: Vec3, carry: Vec3, distance: number, t: number): Particle {
  const width = Math.min(Math.max(distance * 0.16, 0.7), 14) * (sprite === 'cabum' ? 1.6 : 1);
  return { ...BASE, position: { ...position, y: position.y + width * 0.35 }, velocity: { ...carry, y: carry.y + width * 0.25 }, birth: t, life: WORD_TIME, sprite, glow: WORD_GLOW, size: [width, width] };
}
/** Marca das palavras no shader: cor cheia, salto de tamanho e sumiço só no fim. */
export const WORD_GLOW = 2;
