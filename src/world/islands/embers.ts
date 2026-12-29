import type { IslandData } from '../islands';
import { EMBER_LARGE } from './embers/large';
import { EMBER_MEDIUM } from './embers/medium';
import { EMBER_OUTPOSTS } from './embers/outposts';
import { EMBER_PLACES } from './embers/places';
import { EMBER_SMALL } from './embers/small';

/** Ilhas do Mar das Brasas: cones íngremes, costa redonda e baixio estreito. */
export const EMBERS: readonly IslandData[] = [...EMBER_OUTPOSTS, ...EMBER_LARGE, ...EMBER_MEDIUM, ...EMBER_SMALL].map((island) => {
  const { hotMouths = [], ...places } = EMBER_PLACES[island.id] ?? {};
  return { ...island, ...places, ...(hotMouths.length > 0 && { vents: [...(island.vents ?? []), ...hotMouths] }) };
});
