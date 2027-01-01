import { overlaps, type Vec3 } from '../player/nav';
import type { Seabed } from '../controls/grounding';
import type { ShipPlace } from '../sea/ship-motion';
import type { HullProfile } from '../ships/hull-profile';
import { FIXTURES } from './beacon-post';
import { ISLANDS, type Island } from './islands';
import { terrainAt } from './land';
import { landSpace } from './land-space';

/** Lugares que o painel de desenvolvimento procura a partir do navio. */

type Spot = Pick<Vec3, 'x' | 'z'>;

/** As ilhas, da mais próxima à mais distante, contada da beira. */
const byDistance = ({ x, z }: Spot): Island[] => {
  const away = (island: Island): number => Math.hypot(island.x - x, island.z - z) - island.radius;
  return [...ISLANDS].sort((a, b) => away(a) - away(b));
};

/** Altura em que se está na areia seca, e a encosta mais íngreme de uma praia. */
const DRY = [0.4, 1.2] as const;
const GENTLE = Math.tan((15 * Math.PI) / 180);
const BEARINGS = 48;

/** Se nada sólido barra a linha reta da água, `OFF` metros ao largo, até a praia. */
function isOpen({ x, z }: Spot, toward: number): boolean {
  const land = landSpace();
  const at = (away: number): Vec3 => {
    const [px, pz] = [x + Math.sin(toward) * away, z - Math.cos(toward) * away];
    return { x: px, y: Math.max(terrainAt(px, pz), -1.2), z: pz };
  };
  for (let away = OFF; away > 0; away -= 0.25) {
    const [from, to] = [at(away), at(away - 0.25)];
    if (overlaps(land, to.x, to.z, to.y) || land.crosses(from, to)) return false;
  }
  return true;
}
const OFF = 20;

/** A praia mais próxima, e a direção do mar nela: um ponto seco, de areia suave, com água à frente. */
export function nearestBeach(from: Spot): { readonly at: Vec3; readonly seaward: number } | null {
  for (const island of byDistance(from)) {
    let best: { at: Vec3; seaward: number; away: number } | null = null;
    for (let k = 0; k < BEARINGS; k++) {
      const toward = (2 * Math.PI * k) / BEARINGS;
      const [dx, dz] = [Math.sin(toward), -Math.cos(toward)];
      for (let r = island.radius + island.shoal; r > 0; r--) {
        const [x, z] = [island.x + dx * r, island.z + dz * r];
        const y = terrainAt(x, z);
        if (y < DRY[0]) continue;
        const support = landSpace().supportAt(x, z, y, 0.3);
        const away = Math.hypot(x - from.x, z - from.z);
        if (y <= DRY[1] && support?.kind === 'terrain' && (support.slope ?? 0) <= GENTLE && (!best || away < best.away) && isOpen({ x, z }, toward)) best = { at: { x, y: support.y, z }, seaward: toward, away };
        break;
      }
    }
    if (best) return best;
  }
  return null;
}

/** A ponta do cais mais próximo, de frente para a terra. */
export function nearestPier(from: Spot): { readonly at: Vec3; readonly heading: number } {
  const away = ({ landing }: (typeof FIXTURES.ladders)[number]): number => Math.hypot(landing.x - from.x, landing.z - from.z);
  const { landing, out } = FIXTURES.ladders.filter(({ id }) => id.endsWith('.cais.1')).reduce((best, ladder) => (away(ladder) < away(best) ? ladder : best));
  return { at: landing, heading: Math.atan2(-out.x, out.z) };
}

/** Rapidez com que o navio levado a um raso chega nele, em m/s: mesmo com as velas recolhidas, bate. */
export const SHOAL_SPEED = 5;

/** Diante do raso mais próximo, de proa para ele, a `run` metros de encalhar. */
export function beforeShoal(from: Spot, hull: HullProfile, seabed: Seabed, run = 6): ShipPlace {
  const [{ x, z, radius, shoal }] = byDistance(from);
  const heading = Math.atan2(x - from.x, -(z - from.z));
  const at = (away: number): ShipPlace => ({ x: x - Math.sin(heading) * away, z: z + Math.cos(heading) * away, heading });
  let away = radius + shoal + hull.radius + 20;
  while (away > 0 && seabed.isFree(hull, at(away - 1))) away--;
  return at(away + run);
}
