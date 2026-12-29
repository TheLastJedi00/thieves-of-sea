import type { IslandData } from '../islands';
import { PALM_LARGE } from './palms/large';
import { PALM_MEDIUM } from './palms/medium';
import { PALM_OUTPOSTS } from './palms/outposts';
import { PALM_SMALL } from './palms/small';

/** Ilhas do Mar das Palmeiras: colinas suaves, praias largas e costa recortada. */
export const PALMS: readonly IslandData[] = [...PALM_OUTPOSTS, ...PALM_LARGE, ...PALM_MEDIUM, ...PALM_SMALL];
