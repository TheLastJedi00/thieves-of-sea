import { isKitPiece } from '../../world/pieces';
import type { GrottoPiece } from '../../world/pieces/grotto';
import type { RuinPiece } from '../../world/pieces/ruin';
import type { WreckPiece } from '../../world/pieces/wreck';
import { isLavaPiece } from '../../world/lava';
import type { SolidPiece } from '../../world/solids';
import { drawnGrotto } from './grotto-mesh';
import { drawnLava } from './lava-mesh';
import type { IslandPiece } from './piece';
import { drawnRuin } from './ruin-mesh';
import { drawnWreck } from './wreck-mesh';

/** O desenho de uma peça: o que ela já traz ou o do kit de que saiu. `null` se não há o que desenhar. */
export function drawnPiece(piece: SolidPiece): IslandPiece | null {
  if ('build' in piece) return piece as IslandPiece;
  if (isLavaPiece(piece)) return drawnLava(piece);
  if (!isKitPiece(piece)) return null;
  switch (piece.plan.kind) {
    case 'grotto':
      return drawnGrotto(piece as GrottoPiece);
    case 'ruin':
      return drawnRuin(piece as RuinPiece);
    case 'wreck':
      return drawnWreck(piece as WreckPiece);
  }
}
