import type { NavFloor, NavWall } from '../../player/nav';
import { coastDistance } from '../coast';
import { isOver, JUT, ledgeOf, LIFT, wallsOf, type Mass, type WallLine } from '../cliffs';
import type { Island } from '../islands';
import type { Land } from '../land';
import type { RegionId } from '../map';
import { stepOf } from '../sheet';
import type { SolidPiece } from '../solids';
import type { Arch } from './arch';
import type { GrottoData } from './grotto';

/** Vão na face da parede, do pé até `top` metros acima do mar: a boca de uma gruta, que a gola dela contorna. */
export interface CliffOpening {
  /** Ao longo da parede, a partir da ponta `a`. */
  readonly from: number;
  readonly to: number;
  readonly top: number;
}

/**
 * O que o desenho lê da parede. Ao longo dela, os metros contam da ponta `a` da linha; para dentro da rocha, da
 * linha. No espaço da peça, `x` é a distância para dentro, e `z`, `length / 2 - along`.
 */
export interface CliffPlan {
  readonly kind: 'cliff';
  readonly region: RegionId;
  readonly line: WallLine;
  readonly length: number;
  /** Alturas no mundo: a da beirada, a do pé à vista mais baixo e a da base, já enterrada ou debaixo d'água. */
  readonly top: number;
  readonly foot: number;
  readonly bottom: number;
  readonly openings: readonly CliffOpening[];
  /** Parede de um maciço que sustenta um arco de navio: vista de tão longe quanto ele. */
  readonly pillar: boolean;
  /** Pontos em que a largura da beirada muda de rumo, com as pontas que fecham as quinas. */
  readonly stations: readonly number[];
  /** Largura da beirada, da linha para dentro. Para fora, ela tem sempre `JUT`. Com `reach`, a do topo inteiro, até ali. */
  depthAt(along: number, reach?: number): number;
}

export interface CliffPiece extends SolidPiece {
  readonly rock: CliffPlan;
}

/** Quanto a base passa do pé, em terra, e o fundo mínimo dela no mar. */
const ROOT = 2;
const SEA_ROOT = -6;
/** Passo em que o pé é medido, em metros. */
const PROBE = 4;
/** Recuo das medidas junto às quinas, para não cair bem em cima delas. */
const NUDGE = 1e-3;
/** Folga do vão em volta da gruta: mais que o furo do terreno e menos que a gola. */
const MOUTH = { side: 1.2, over: 0.7, reach: 4 };

/** As paredes de uma ilha, uma peça por trecho reto: a face é uma parede e a beirada, um piso. */
export function* eachCliff(island: Island, land: Pick<Land, 'terrainAt'>): Generator<CliffPiece, void> {
  for (const [i, line] of wallsOf(island).entries()) yield cliffPiece(line, `${island.id}.parede.${i + 1}`, island, land);
}
export const cliffPieces = (island: Island, land: Pick<Land, 'terrainAt'>): CliffPiece[] => [...eachCliff(island, land)];

function cliffPiece(line: WallLine, id: string, island: Island, { terrainAt }: Pick<Land, 'terrainAt'>): CliffPiece {
  const { a, b, mass, sea } = line;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [ux, uz] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  /** Ponto da parede, a partir do centro da ilha. */
  const point = (along: number, inward: number): [number, number] => [a[0] + ux * along - uz * inward, a[1] + uz * along + ux * inward];

  let foot = Infinity;
  for (let k = 0, parts = Math.ceil(length / PROBE); k <= parts; k++) {
    for (const out of [JUT, 2 * JUT]) {
      const [x, z] = point((length * k) / parts, -out);
      foot = Math.min(foot, terrainAt(island.x + x, island.z + z));
    }
  }
  const bottom = sea || foot < 0 ? Math.min(SEA_ROOT, foot - ROOT) : foot - ROOT;
  const top = mass.height + LIFT;
  // A origem no meio deixa toda a peça ao alcance das posições de 16 bits.
  const y = (top + bottom) / 2;
  const { stations, depthAt } = ledgeAcross(line, length, ledgeOf(stepOf(island)), point);
  const openings = mouthsIn(line, length, island, terrainAt);

  const [start, end] = [stations[0], stations[stations.length - 1]];
  const local = (along: number): number => length / 2 - along;
  const floor: NavFloor = {
    id: 'ledge',
    z0: local(end),
    z1: local(start),
    height: () => top - y,
    halfWidth: (z) => (depthAt(length / 2 - z) + JUT) / 2,
    center: (z) => (depthAt(length / 2 - z) - JUT) / 2,
    holes: [],
  };
  const walls: NavWall[] = [];
  const wall = (from: number, to: number, y0: number): void => {
    if (to > from) walls.push({ ax: -JUT, az: local(from), bx: -JUT, bz: local(to), y0: y0 - y, y1: top - y });
  };
  let from = -line.face[0];
  for (const opening of openings) {
    wall(from, opening.from, bottom);
    wall(opening.from, opening.to, opening.top);
    from = opening.to;
  }
  wall(from, length + line.face[1], bottom);

  const pillar = (island.arches ?? []).some((arch) => arch.ship && bears(mass, arch));
  const [x, z] = point(length / 2, 0);
  const soil = { kind: island.region === 'crags' ? 'slab' : 'rock', heat: 0 } as const;
  return {
    id, island: island.id, kind: 'rock', x: island.x + x, y, z: island.z + z, heading: Math.atan2(ux, -uz),
    nav: { floors: [floor], ramps: [], walls, blocks: [] },
    obstacles: [], holes: [], soil: () => soil,
    deck: { y: top, covers: (px, pz) => pz >= floor.z0 && pz <= floor.z1 && px >= -JUT && px <= depthAt(length / 2 - pz) },
    rock: { kind: 'cliff', region: island.region, line, length, top, foot, bottom, openings, pillar, stations, depthAt },
  };
}

/** Se uma das pontas do arco assenta no maciço: meio metro além dela já é rocha. */
function bears(mass: Mass, { from, to }: Arch): boolean {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const [ux, uz] = [(to[0] - from[0]) / length / 2, (to[1] - from[1]) / length / 2];
  return isOver(mass, from[0] - ux, from[1] - uz) || isOver(mass, to[0] + ux, to[1] + uz);
}

/** Largura da beirada em cada ponto da parede: a inteira ou, num maciço estreito, até o outro lado dele. */
function ledgeAcross({ mass, ledge }: WallLine, length: number, full: number, point: (along: number, inward: number) => [number, number]): Pick<CliffPlan, 'stations' | 'depthAt'> {
  const [start, end] = [-ledge[0], length + ledge[1]];
  const [[x0, z0], [x1, z1]] = [point(0, 0), point(1, 0)];
  const [ux, uz] = [x1 - x0, z1 - z0];
  const outline = mass.sides.map(({ ax, az }): [number, number] => [ax, az]);
  const across = (along: number): number => {
    const [x, z] = point(along, NUDGE);
    if (coastDistance(outline, x, z) <= 0) return 0;
    let nearest = Infinity;
    for (const { ax, az, bx, bz } of mass.sides) {
      // Raio para dentro: a direção é (-uz, ux).
      const [ex, ez] = [bx - ax, bz - az];
      const cross = -uz * ez - ux * ex;
      if (Math.abs(cross) < 1e-9) continue;
      const t = ((ax - x) * ez - (az - z) * ex) / cross;
      const u = ((ax - x) * ux + (az - z) * uz) / cross;
      if (t > 0 && u >= 0 && u <= 1) nearest = Math.min(nearest, t);
    }
    return nearest + NUDGE;
  };
  const turns = outline.map(([x, z]) => (x - x0) * ux + (z - z0) * uz).filter((along) => along > start + NUDGE && along < end - NUDGE);
  const stations = [...new Set([start, ...turns, end])].sort((p, q) => p - q).filter((at, i, all) => i === 0 || at - all[i - 1] > 4 * NUDGE);
  const spans = stations.slice(1).map((to, i) => [across(stations[i] + NUDGE), across(to - NUDGE)] as const);
  return {
    stations,
    depthAt(along, reach = full) {
      let i = 0;
      while (i < spans.length - 1 && along > stations[i + 1]) i++;
      const [near, far] = spans[i];
      const t = Math.min(1, Math.max(0, (along - stations[i]) / (stations[i + 1] - stations[i])));
      return Math.min(reach, near + (far - near) * t);
    },
  };
}

/** As bocas de gruta que dão nesta parede. */
function mouthsIn({ a, b, mass }: WallLine, length: number, { pieces = [], x: ix, z: iz }: Island, terrainAt: Land['terrainAt']): CliffOpening[] {
  const [ux, uz] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const mouths = pieces.flatMap((piece) => (piece.kind === 'grotto' ? mouthsOf(piece, terrainAt(ix + piece.x, iz + piece.z)) : []));
  return mouths
    .flatMap(({ x, z, half, top }): CliffOpening[] => {
      const along = (x - a[0]) * ux + (z - a[1]) * uz;
      const inward = (z - a[1]) * ux - (x - a[0]) * uz;
      return Math.abs(inward) < MOUTH.reach && along > half && along < length - half && top < mass.height ? [{ from: along - half, to: along + half, top }] : [];
    })
    .sort((p, q) => p.from - q.from);
}

function mouthsOf({ x, z, heading, path, through }: GrottoData, ground: number): { x: number; z: number; half: number; top: number }[] {
  const [sin, cos] = [Math.sin((heading * Math.PI) / 180), Math.cos((heading * Math.PI) / 180)];
  let floor = path[0].floor ?? ground;
  const spots = path.map((station) => {
    floor = station.floor ?? floor;
    const side = station.side ?? 0;
    return { ...station, x: x + sin * station.ahead + cos * side, z: z - cos * station.ahead + sin * side, floor };
  });
  const [first, last] = [spots[0], spots[spots.length - 1]];
  return [first, ...(through ? [last] : [])].map((mouth) => {
    const near = spots.filter(({ ahead }) => Math.abs(ahead - mouth.ahead) <= MOUTH.reach);
    const half = Math.max(...near.map((station) => station.half)) + MOUTH.side;
    const roof = Math.max(...near.map((station) => station.roof + Math.min(0.3 * station.half, 0.9)));
    return { x: mouth.x, z: mouth.z, half, top: Math.max(mouth.floor, 0) + roof + MOUTH.over };
  });
}

/** Se a peça é uma parede. */
export const isCliff = (piece: SolidPiece): piece is CliffPiece => 'rock' in piece && (piece as CliffPiece).rock.kind === 'cliff';
