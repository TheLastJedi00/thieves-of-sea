import { JUT, shelfOf, wallsOf } from './cliffs';
import type { Island, Point } from './islands';
import { stepOf } from './sheet';

/** Onde as ondas estouram num paredão, ou saem por um sopro. Lugares no mundo, em metros. */
export interface SurfPoint {
  /** Identidade do ponto, parte da semente do jato. */
  readonly key: string;
  /** De onde sai o jato: o pé da rocha ou a boca do sopro. */
  readonly x: number;
  readonly z: number;
  /** Da rocha para o mar, unitário. */
  readonly outX: number;
  readonly outZ: number;
  /** Onde se mede a onda: logo além da sapata. */
  readonly probeX: number;
  readonly probeZ: number;
  readonly blowhole: boolean;
}

/** Os pontos de uma ilha, em volta do centro dela. */
export interface SurfShore {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly points: readonly SurfPoint[];
}

/** Distância entre dois pontos na mesma parede, em metros. */
export const SURF_SPACING = 12;
/** Paredes mais curtas que isto ficam com a espuma. */
const SHORTEST = 4;
/** Do pé da rocha ao jato, em metros. */
const CLEAR = 0.5;
/** Além da sapata, o fundo desce um metro por metro: aqui há 8 m de água. */
const PROBE = 7;

const KNOWN = new WeakMap<Island, SurfShore>();

/** Os pontos de arrebentação de uma ilha: um a cada 12 m de paredão do mar e um por sopro. */
export function surfShoreOf(island: Island): SurfShore {
  let found = KNOWN.get(island);
  if (!found) KNOWN.set(island, (found = { x: island.x, z: island.z, radius: island.radius, points: tracePoints(island) }));
  return found;
}

function tracePoints(island: Island): SurfPoint[] {
  const probe = shelfOf(stepOf(island)) + PROBE;
  /** Ponto que mede a onda diante de `foot`, na linha da costa. */
  const facing = (key: string, foot: Point, [outX, outZ]: Point, mouth: Point, blowhole: boolean): SurfPoint => ({
    key: `${island.id}:${key}`, x: island.x + mouth[0], z: island.z + mouth[1], outX, outZ, probeX: island.x + foot[0] + outX * probe, probeZ: island.z + foot[1] + outZ * probe, blowhole,
  });
  const walls = wallsOf(island).filter(({ sea }) => sea).flatMap(({ a, b }, w) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < SHORTEST) return [];
    const out = outward(a, b);
    const count = Math.max(1, Math.round(length / SURF_SPACING));
    return Array.from({ length: count }, (_, i) => {
      const t = (i + 0.5) / count;
      const foot: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      return facing(`${w}.${i}`, foot, out, [foot[0] + out[0] * (JUT + CLEAR), foot[1] + out[1] * (JUT + CLEAR)], false);
    });
  });
  const holes = (island.blowholes ?? []).map((mouth, i) => {
    const { foot, out } = nearestCoast(island, mouth);
    return facing(`sopro.${i}`, foot, out, mouth, true);
  });
  return [...walls, ...holes];
}

/** Para fora de um lado da costa, que tem a terra à direita. */
function outward(a: Point, b: Point): Point {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [(b[1] - a[1]) / length, (a[0] - b[0]) / length];
}

function nearestCoast({ coast, islets = [] }: Island, [x, z]: Point): { foot: Point; out: Point } {
  let best = { foot: coast[0], out: [0, 0] as Point };
  let nearest = Infinity;
  for (const line of [coast, ...islets.map((islet) => islet.coast)]) {
    line.forEach((a, i) => {
      const b = line[(i + 1) % line.length];
      const [ex, ez] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez)));
      const foot: Point = [a[0] + ex * t, a[1] + ez * t];
      const away = Math.hypot(x - foot[0], z - foot[1]);
      if (away < nearest) [nearest, best] = [away, { foot, out: outward(a, b) }];
    });
  }
  return best;
}
