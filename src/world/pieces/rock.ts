import type { Island } from '../islands';
import type { Land } from '../land';
import type { SolidPiece } from '../solids';
import { archPieces, type ArchPiece } from './arch';
import { cliffPieces, type CliffPiece } from './cliff';
import { needlePieces, type NeedlePiece } from './needle';
import { walkwayPieces, type WalkwayPiece } from './walkway';

/** Uma peça do relevo rochoso. O desenho sai de `rock`, com as mesmas medidas da colisão. */
export type RockPiece = CliffPiece | WalkwayPiece | ArchPiece | NeedlePiece;

export const isRockPiece = (piece: SolidPiece): piece is RockPiece => 'rock' in piece;

/** As peças que saem do relevo de uma ilha. Sem maciços, passagens, arcos nem agulhas, nenhuma. */
export const rockPieces = (island: Island, land: Pick<Land, 'terrainAt'>): readonly RockPiece[] => [...cliffPieces(island, land), ...walkwayPieces(island, land), ...archPieces(island), ...needlePieces(island, land)];
