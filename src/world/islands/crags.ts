import type { IslandData } from '../islands';
import { CRAG_LARGE } from './crags/large';
import { CRAG_MEDIUM } from './crags/medium';
import { CRAG_OUTPOSTS } from './crags/outposts';
import { CRAG_SMALL } from './crags/small';

/** Ilhas do Mar dos Rochedos: platôs e cristas a pique sobre uma costa angulosa. */
export const CRAGS: readonly IslandData[] = [...CRAG_OUTPOSTS, ...CRAG_LARGE, ...CRAG_MEDIUM, ...CRAG_SMALL];
