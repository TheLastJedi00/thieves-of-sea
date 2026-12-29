import type { Island } from '../islands';
import type { Land } from '../land';
import type { SolidPiece } from '../solids';
import { grottoPiece, grottoProblems, type GrottoData, type GrottoPiece } from './grotto';

/** Uma peça dos kits, como está escrita nos dados da ilha. */
export type PieceData = GrottoData;

/** Uma peça dos kits, posta no terreno. O desenho sai de `plan`, com as mesmas medidas da colisão. */
export type KitPiece = GrottoPiece;

export const isKitPiece = (piece: SolidPiece): piece is KitPiece => 'plan' in piece;

export function kitPiece(data: PieceData, island: Island, land: Pick<Land, 'terrainAt'>): KitPiece {
  switch (data.kind) {
    case 'grotto':
      return grottoPiece(data, island, land);
  }
}

/** As peças escritas nos dados de uma ilha. */
export const kitPieces = (island: Island, land: Land): readonly KitPiece[] => (island.pieces ?? []).map((data) => kitPiece(data, island, land));

/** O que há de errado com uma peça dos kits no lugar em que está: medidas, encosta, soleira. */
export function kitProblems(piece: SolidPiece, land: Pick<Land, 'terrainAt'>): string[] {
  if (!isKitPiece(piece)) return [];
  switch (piece.plan.kind) {
    case 'grotto':
      return grottoProblems(piece as GrottoPiece, land);
  }
}
