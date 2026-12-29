import type { SolidPiece } from '../../world/solids';
import type { IslandPiece } from './piece';

/** O desenho de uma peça: o que ela já traz ou o do kit de que saiu. `null` se não há o que desenhar. */
export function drawnPiece(piece: SolidPiece): IslandPiece | null {
  return 'build' in piece ? (piece as IslandPiece) : null;
}
