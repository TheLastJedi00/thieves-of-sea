import type { Island } from '../world/islands';
import { islandAt } from '../world/terrain';
import { metersPerPixel, type ChartView } from './chart';

/** Destino marcado pela tripulação, em metros inteiros no mundo. */
export interface Marker {
  readonly x: number;
  readonly z: number;
}

export const MAX_MARKERS = 8;

/** Distância da mira, em pixels do desenho, em que um marcador ainda é acertado. */
const MARKER_REACH = 5;
/** Folga em volta da ilha, em pixels: em 1×, as menores são só um símbolo. */
const ISLAND_REACH = 1;

export const islandUnderAim = (view: ChartView): Island | null => islandAt(view.x, view.z, ISLAND_REACH * metersPerPixel(view));

/** O marcador na mira: o mais perto dela ou, sobre uma ilha marcada, o da ilha. */
export function markerUnderAim(markers: readonly Marker[], view: ChartView): Marker | null {
  let found: Marker | null = null;
  let nearest = MARKER_REACH * metersPerPixel(view);
  for (const marker of markers) {
    const away = Math.hypot(marker.x - view.x, marker.z - view.z);
    if (away > nearest) continue;
    nearest = away;
    found = marker;
  }
  if (found) return found;
  const island = islandUnderAim(view);
  return (island && markers.find(({ x, z }) => x === island.x && z === island.z)) ?? null;
}

export type MarkerOutcome = 'placed' | 'removed' | 'full';

/** Tira o marcador da mira ou, sem nenhum nela, põe um. Só depende da lista e da vista: serve a uma transação. */
export function toggleMarker(markers: readonly Marker[], view: ChartView): { readonly markers: readonly Marker[]; readonly outcome: MarkerOutcome } {
  const aimed = markerUnderAim(markers, view);
  if (aimed) return { markers: markers.filter((marker) => marker !== aimed), outcome: 'removed' };
  if (markers.length >= MAX_MARKERS) return { markers, outcome: 'full' };
  const { x, z } = islandUnderAim(view) ?? { x: Math.round(view.x), z: Math.round(view.z) };
  return { markers: [...markers, { x, z }], outcome: 'placed' };
}
