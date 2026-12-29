import type { Storm } from '../climate/storms';
import { compassPoint, headingLabel } from '../sea/heading';
import type { ShipPlace } from '../sea/ship-motion';
import type { Island, IslandKind } from '../world/islands';
import { quadrantAt, regionAt, REGIONS, type RegionId } from '../world/map';
import type { ChartView } from './chart';
import { islandUnderAim } from './chart-markers';

/** O que se sabe do ponto na mira do mapa. */
export interface AimInfo {
  readonly island: Island | null;
  readonly storm: Storm | null;
  readonly region: RegionId;
  readonly quadrant: string;
  /** Rumo do navio até o ponto, em radianos, e a distância, em metros. */
  readonly bearing: number;
  readonly distance: number;
}

const KINDS: Readonly<Record<IslandKind, string>> = { outpost: 'posto avançado', large: 'ilha grande', medium: 'ilha média', small: 'ilha pequena' };

/** A tempestade sobre o ponto; entre duas, a de centro mais perto. */
function stormUnderAim(storms: readonly Storm[], { x, z }: ChartView): Storm | null {
  const away = (storm: Storm): number => Math.hypot(storm.x - x, storm.z - z);
  return storms.filter((storm) => storm.strength > 0 && away(storm) <= storm.radius).sort((a, b) => away(a) - away(b))[0] ?? null;
}

export function aimInfo(view: ChartView, ship: ShipPlace, storms: readonly Storm[] = []): AimInfo {
  const { x, z } = view;
  const island = islandUnderAim(view);
  return {
    island,
    storm: stormUnderAim(storms, view),
    region: island?.region ?? regionAt(x, z),
    quadrant: quadrantAt(x, z),
    bearing: Math.atan2(x - ship.x, ship.z - z),
    distance: Math.hypot(x - ship.x, z - ship.z),
  };
}

/** "Monte Trovão · ilha grande · Mar das Brasas" ou, no mar aberto, só a região. Uma tempestade em cima vem antes de tudo. */
export function aimTitle({ island, storm, region }: AimInfo): string {
  if (storm) return `Tempestade · indo para ${compassPoint(storm.heading)}${island ? ` · ${island.name}` : ''}`;
  return (island ? `${island.name} · ${KINDS[island.kind]} · ` : '') + REGIONS[region];
}

export function distanceLabel(distance: number): string {
  const meters = Math.round(distance);
  return meters < 1000 ? `${meters} m` : `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}

/** "117° SE · 3,2 km · R14". */
export const routeLabel = ({ bearing, distance, quadrant }: AimInfo): string => `${headingLabel(bearing)} · ${distanceLabel(distance)} · ${quadrant}`;
