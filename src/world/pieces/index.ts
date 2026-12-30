import type { Island } from '../islands';
import type { Land } from '../land';
import type { SolidPiece } from '../solids';
import { grottoPiece, grottoProblems, type GrottoData, type GrottoPiece } from './grotto';
import { ruinPiece, ruinProblems, type RuinData, type RuinPiece } from './ruin';
import { towerPiece, towerProblems, type TowerData, type TowerPiece } from './tower';
import { wreckPiece, wreckProblems, type WreckData, type WreckPiece } from './wreck';

/** Uma peça dos kits, como está escrita nos dados da ilha. */
export type PieceData = GrottoData | RuinData | TowerData | WreckData;

/** Uma peça dos kits, posta no terreno. O desenho sai de `plan`, com as mesmas medidas da colisão. */
export type KitPiece = GrottoPiece | RuinPiece | TowerPiece | WreckPiece;

export const isKitPiece = (piece: SolidPiece): piece is KitPiece => 'plan' in piece;

export function kitPiece(data: PieceData, island: Island, land: Pick<Land, 'terrainAt' | 'soilAt'>): KitPiece {
  switch (data.kind) {
    case 'grotto':
      return grottoPiece(data, island, land);
    case 'ruin':
    case 'landmark':
      return ruinPiece(data, island, land);
    case 'tower':
      return towerPiece(data, island, land);
    case 'wreck':
      return wreckPiece(data, island, land);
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
    case 'ruin':
      return ruinProblems(piece as RuinPiece, land);
    case 'tower':
      return towerProblems(piece as TowerPiece, land);
    case 'wreck':
      return wreckProblems(piece as WreckPiece, land);
  }
}
