import type { Vec3 } from './nav';

/**
 * Um corpo contra um casco: camadas horizontais finas, da quilha à borda, no espaço do navio. Em cada uma, o
 * contorno a estibordo vai da popa à proa; bombordo é o espelho dele. Puro: quem conhece a forma dá as camadas.
 */

/** Ponto do contorno: ao longo do navio e a meia-largura ali. */
export type OutlinePoint = readonly [z: number, half: number];

export interface HullLayer {
  readonly y: number;
  /** Trechos com casco nesta altura, cada um com `z` crescente. */
  readonly outlines: readonly (readonly OutlinePoint[])[];
}

/** O que um corpo encontra de um navio pelo lado de fora. */
export interface HullSolid {
  /** Distância da origem do navio ao ponto mais longe dele, no plano. */
  readonly reach: number;
  readonly bottom: number;
  readonly top: number;
  /** Quanto mover uma esfera, no espaço do navio, para ela só encostar no casco, ou `null` se já não o toca. */
  touch(point: Vec3, radius: number): Vec3 | null;
}

interface Nearest {
  readonly inside: boolean;
  /** Distância ao contorno e o ponto mais próximo nele. */
  readonly away: number;
  readonly x: number;
  readonly z: number;
}

/** Ponto do contorno mais próximo de (x, z), com `x` positivo, entre os que estão a até `limit` metros ao longo dele. */
function nearestOn({ outlines }: HullLayer, x: number, z: number, limit: number): Nearest | null {
  let best: Nearest | null = null;
  for (const line of outlines) {
    const last = line.length - 1;
    if (z < line[0][0] - limit || z > line[last][0] + limit) continue;
    let inside = false;
    let [away, bx, bz] = [Infinity, 0, 0];
    // As pontas se fecham até o eixo. O primeiro trecho que alcança `z`, por bisseção: os contornos têm dezenas deles.
    let [low, high] = [-1, last];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (line[middle + 1][0] + limit < z) low = middle + 1;
      else high = middle;
    }
    for (let i = low; i <= last; i++) {
      const [z0, x0] = i < 0 ? [line[0][0], 0] : line[i];
      const [z1, x1] = i === last ? [line[last][0], 0] : line[i + 1];
      if (z > z1 + limit) continue;
      if (z < z0 - limit) break;
      if (z >= z0 && z <= z1 && z1 > z0 && x <= x0 + ((x1 - x0) * (z - z0)) / (z1 - z0)) inside = true;
      const [dx, dz] = [x1 - x0, z1 - z0];
      const length2 = dx * dx + dz * dz;
      const share = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - x0) * dx + (z - z0) * dz) / length2));
      const [px, pz] = [x0 + dx * share, z0 + dz * share];
      const d = Math.hypot(x - px, z - pz);
      if (d < away) [away, bx, bz] = [d, px, pz];
    }
    if (inside) return { inside, away, x: bx, z: bz };
    if (away < (best?.away ?? Infinity)) best = { inside, away, x: bx, z: bz };
  }
  return best;
}

/** Folga para o centro do corpo cair numa camada só. */
const EPSILON = 1e-6;

/** Casco feito de camadas a cada `step` metros, de baixo para cima. */
export function hullSolidOf(layers: readonly HullLayer[], step: number): HullSolid {
  const bottom = layers[0].y;
  const top = layers[layers.length - 1].y;
  const reach = Math.max(...layers.flatMap(({ outlines }) => outlines.flatMap((line) => line.map(([z, half]) => Math.hypot(z, half)))));
  const holds = (i: number, x: number, z: number): boolean => i >= 0 && i < layers.length && nearestOn(layers[i], x, z, 0)?.inside === true;

  return {
    reach,
    bottom,
    top,
    touch({ x: sx, y, z }, radius) {
      if (y < bottom - radius || y > top + radius) return null;
      const side = sx < 0 ? -1 : 1;
      const x = Math.abs(sx);
      const [low, high] = [Math.max(0, Math.ceil((y - radius - bottom) / step)), Math.min(layers.length - 1, Math.floor((y + radius - bottom) / step))];
      const middle = Math.round((y - bottom) / step);
      let near = Infinity;
      let push: Vec3 | null = null;
      for (let i = low; i <= high; i++) {
        const at = nearestOn(layers[i], x, z, radius);
        if (!at) continue;
        const dy = y - layers[i].y;
        // Dentro do casco: sai pelo lado, por cima ou por baixo, o que for mais perto.
        if (at.inside && i === middle) return escape(i, nearestOn(layers[i], x, z, Infinity)!, { x, y, z }, side, radius);
        const distance = Math.hypot(at.inside ? 0 : at.away, dy);
        if (distance >= Math.min(near, radius)) continue;
        near = distance;
        const scale = (radius - distance) / Math.max(distance, EPSILON);
        push = at.inside ? { x: 0, y: Math.sign(dy) * (radius - distance), z: 0 } : { x: side * (x - at.x) * scale, y: dy * scale, z: (z - at.z) * scale };
      }
      return push;
    },
  };

  function escape(from: number, at: Nearest, { x, y, z }: Vec3, side: number, radius: number): Vec3 {
    let [up, down] = [from, from];
    while (holds(up, x, z)) up++;
    while (holds(down, x, z)) down--;
    const [above, below] = [bottom + (up - 1) * step + radius - y, y - (bottom + (down + 1) * step) + radius];
    const beside = at.away + radius;
    if (beside <= above && beside <= below) {
      const [dx, dz] = at.away > EPSILON ? [(at.x - x) / at.away, (at.z - z) / at.away] : [1, 0];
      return { x: side * dx * beside, y: 0, z: dz * beside };
    }
    return { x: 0, y: above <= below ? above : -below, z: 0 };
  }
}

/** Rodadas de empurrão até o corpo inteiro só encostar no casco. */
const MAX_PUSHES = 12;
/** Folga com que o corpo já está fora. */
const TOUCHING = 1e-4;
/** Parte do empurrão que precisa ser de lado para bastar quando o corpo não pode afundar. */
const SIDEWAYS = 0.3;

/**
 * Quanto mover um corpo, dado por esferas em fila no espaço do navio, para ele sair do casco. Com `flat`, só de
 * lado: é o de quem pisa no fundo ou empurra uma carga. `null` se não toca.
 */
export function pushOut(hull: HullSolid, spheres: readonly Vec3[], radius: number, flat = false): Vec3 | null {
  const total = { x: 0, y: 0, z: 0 };
  for (let round = 0; round < MAX_PUSHES; round++) {
    let most: Vec3 | null = null;
    let depth = TOUCHING;
    for (const { x, y, z } of spheres) {
      const push = hull.touch({ x: x + total.x, y: y + total.y, z: z + total.z }, radius);
      const amount = push ? Math.hypot(push.x, push.y, push.z) : 0;
      if (amount > depth) [most, depth] = [push, amount];
    }
    if (!most) return round === 0 ? null : total;
    if (flat) {
      const across = Math.hypot(most.x, most.z);
      const side = Math.sign(spheres[0].x + total.x) || 1;
      most = across > SIDEWAYS * depth ? { x: (most.x * depth ** 2) / across ** 2, y: 0, z: (most.z * depth ** 2) / across ** 2 } : { x: side * radius, y: 0, z: 0 };
    }
    total.x += most.x;
    total.y += most.y;
    total.z += most.z;
  }
  return total;
}
