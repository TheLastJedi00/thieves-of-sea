import type { NavSpace, ShipNav, Vec3 } from '../player/nav';
import { LAND, type Land } from './land';
import { terrainSoil } from './land-space';
import { clearanceAt } from './shore';
import type { SoilKind } from './soil';
import { inHole, SOLIDS, type Obstacle, type PlacedPiece, type Solids } from './solids';

/** Onde um projétil toca o chão, uma peça, um tronco ou uma pedra. */
export interface GroundHit {
  /** Parte do trecho até o toque, de 0 a 1. */
  readonly along: number;
  readonly soil: SoilKind;
}

/** Acha o primeiro toque num trecho reto e curto, ou `null`. */
export type GroundHitFinder = (from: Vec3, to: Vec3) => GroundHit | null;

/** Obstáculo mais fino que isto é tronco, e a poeira é a do chão dele. */
const TRUNK_RADIUS = 0.5;
const NONE = Infinity;

export function groundHitOf(land: Pick<Land, 'terrainAt' | 'soilAt'>, { near }: Pick<Solids, 'near'>, clearance: (x: number, z: number) => number): GroundHitFinder {
  /** Se o ponto está na rocha: abaixo da superfície, fora dos furos e do vão de uma peça. */
  const buried = ({ x, y, z }: Vec3): boolean => {
    const surface = land.terrainAt(x, z);
    if (y > surface) return false;
    const { holes, pieces } = near(x, z);
    return !holes.some((hole) => inHole(hole, x, surface, z)) && !pieces.some((at) => isHollow(at, x, y, z));
  };

  return (from, to) => {
    const [dx, dy, dz] = [to.x - from.x, to.y - from.y, to.z - from.z];
    // Em mar aberto, que é quase sempre, não há mais nada a perguntar.
    if (clearance(from.x, from.z) > Math.hypot(dx, dz)) return null;
    const at = (t: number): Vec3 => ({ x: from.x + dx * t, y: from.y + dy * t, z: from.z + dz * t });
    let along = NONE;
    let soil: SoilKind = 'rock';

    if (buried(from)) along = 0;
    else if (buried(to)) {
      let low = 0;
      along = 1;
      for (let i = 0; i < 8; i++) {
        const middle = (low + along) / 2;
        if (buried(at(middle))) along = middle;
        else low = middle;
      }
    }
    if (along < NONE) {
      const { x, z } = at(along);
      soil = terrainSoil(land, near(x, z).pieces, x, land.terrainAt(x, z), z).kind;
    }

    const { pieces, obstacles } = near(to.x, to.z);
    for (const placed of pieces) {
      const t = strikePiece(placed, from, to);
      if (t >= along) continue;
      along = t;
      const { x, z } = at(t);
      soil = placed.piece.soil?.(x, z)?.kind ?? 'rock';
    }
    for (const obstacle of obstacles) {
      const t = strikeCylinder(obstacle, from, to);
      if (t >= along) continue;
      along = t;
      soil = obstacle.radius > TRUNK_RADIUS ? 'rock' : land.soilAt(obstacle.x, obstacle.z).kind;
    }
    return along === NONE ? null : { along, soil };
  };
}

/** Se o ponto está entre o piso e o teto de uma peça. */
function isHollow({ piece, space, localX, localZ }: PlacedPiece, x: number, y: number, z: number): boolean {
  const [px, pz] = [localX(x, z), localZ(x, z)];
  return space.supportAt(px, pz, y - piece.y, 0) !== null && space.ceilingAt(px, pz, y - piece.y, 0) < Infinity;
}

/** Primeiro toque nas paredes, nos blocos, nos pisos e nas rampas de uma peça. */
function strikePiece({ piece, space, localX, localZ }: PlacedPiece, from: Vec3, to: Vec3): number {
  const local = ({ x, y, z }: Vec3): Vec3 => ({ x: localX(x, z), y: y - piece.y, z: localZ(x, z) });
  return strikeNav(space, piece.nav, local(from), local(to));
}

/** O mesmo num mapa de navegação, no espaço dele: a fração do trecho, ou `Infinity`. */
export function strikeNav(space: NavSpace, nav: ShipNav, a: Vec3, b: Vec3): number {
  let first = Math.min(strikeWalls(nav, a, b), ...nav.blocks.map((block) => strikeBox(block, a, b)));
  // Num trecho curto, piso e rampa são quase planos: basta ver se a altura deles ficou para trás.
  const floor = space.supportAt(b.x, b.z, a.y, 0);
  if (floor && floor.y > b.y) first = Math.min(first, (a.y - floor.y) / (a.y - b.y));
  const ceiling = space.ceilingAt(b.x, b.z, a.y, 0);
  if (ceiling < b.y) first = Math.min(first, (ceiling - a.y) / (b.y - a.y));
  return first < NONE ? Math.max(first, 0) : NONE;
}

function strikeWalls({ walls }: ShipNav, a: Vec3, b: Vec3): number {
  let first = NONE;
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  for (const { ax, az, bx, bz, y0, y1 } of walls) {
    const [wx, wz] = [bx - ax, bz - az];
    const cross = dx * wz - dz * wx;
    if (cross === 0) continue;
    const t = ((ax - a.x) * wz - (az - a.z) * wx) / cross;
    const u = ((ax - a.x) * dz - (az - a.z) * dx) / cross;
    if (t < 0 || t > 1 || u < 0 || u > 1 || t >= first) continue;
    const y = a.y + (b.y - a.y) * t;
    if (y >= y0 && y <= y1) first = t;
  }
  return first;
}

/** Trecho de `t` em que `from + delta * t` fica entre `low` e `high`. */
function within(from: number, delta: number, low: number, high: number): [number, number] {
  if (delta === 0) return from >= low && from <= high ? [-NONE, NONE] : [NONE, -NONE];
  const [a, b] = [(low - from) / delta, (high - from) / delta];
  return a < b ? [a, b] : [b, a];
}

const meet = (spans: readonly [number, number][]): number => {
  const enter = Math.max(0, ...spans.map(([start]) => start));
  return enter <= Math.min(1, ...spans.map(([, end]) => end)) ? enter : NONE;
};

const strikeBox = ({ x0, x1, y0, y1, z0, z1 }: ShipNav['blocks'][number], a: Vec3, b: Vec3): number =>
  meet([within(a.x, b.x - a.x, x0, x1), within(a.y, b.y - a.y, y0, y1), within(a.z, b.z - a.z, z0, z1)]);

function strikeCylinder({ x, z, radius, y0, y1 }: Obstacle, a: Vec3, b: Vec3): number {
  const [px, pz, dx, dz] = [a.x - x, a.z - z, b.x - a.x, b.z - a.z];
  const [square, half, rest] = [dx * dx + dz * dz, px * dx + pz * dz, px * px + pz * pz - radius * radius];
  const height = within(a.y, b.y - a.y, y0, y1);
  if (square === 0) return rest <= 0 ? meet([height]) : NONE;
  const root = half * half - square * rest;
  if (root < 0) return NONE;
  return meet([height, [(-half - Math.sqrt(root)) / square, (-half + Math.sqrt(root)) / square]]);
}

/** O chão do mapa, para as balas. */
export const groundHit = groundHitOf(LAND, SOLIDS, clearanceAt);
