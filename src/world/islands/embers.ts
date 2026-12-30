import type { IslandData } from '../islands';
import { EMBER_LARGE } from './embers/large';
import { withLife } from './embers/life';
import { EMBER_MEDIUM } from './embers/medium';
import { EMBER_OUTPOSTS } from './embers/outposts';
import { withPlaces } from './embers/places';
import { EMBER_SMALL } from './embers/small';

/** Ilhas do Mar das Brasas: cones íngremes, costa redonda e baixio estreito. */
export const EMBERS: readonly IslandData[] = [...EMBER_OUTPOSTS, ...EMBER_LARGE, ...EMBER_MEDIUM, ...EMBER_SMALL].map((island) => withLife(withPlaces(island)));
