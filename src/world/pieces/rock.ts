import type { Island } from '../islands';
import type { Land } from '../land';
import { cliffPieces, type CliffPiece } from './cliff';

/** Uma peça do relevo rochoso. O desenho sai de `rock`, com as mesmas medidas da colisão. */
export type RockPiece = CliffPiece;

/** As peças que saem do relevo de uma ilha. Sem maciços, nenhuma. */
export const rockPieces = (island: Island, land: Pick<Land, 'terrainAt'>): readonly RockPiece[] => cliffPieces(island, land);
