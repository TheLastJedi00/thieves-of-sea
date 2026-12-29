import { isKitPiece } from '../../world/pieces';
import type { ArchPiece } from '../../world/pieces/arch';
import { isRockPiece, type RockPiece } from '../../world/pieces/rock';
import type { CliffPiece } from '../../world/pieces/cliff';
import type { GrottoPiece } from '../../world/pieces/grotto';
import type { NeedlePiece } from '../../world/pieces/needle';
import type { WalkwayPiece } from '../../world/pieces/walkway';
import type { RuinPiece } from '../../world/pieces/ruin';
import type { WreckPiece } from '../../world/pieces/wreck';
import type { SolidPiece } from '../../world/solids';
import { drawnArch } from './arch-mesh';
import { drawnCliff } from './cliff-mesh';
import { drawnGrotto } from './grotto-mesh';
import type { IslandPiece } from './piece';
import { drawnNeedle } from './needle-mesh';
import { drawnRuin } from './ruin-mesh';
import { drawnWalkway } from './walkway-mesh';
import { drawnWreck } from './wreck-mesh';

/** O desenho de uma peça: o que ela já traz ou o do kit de que saiu. `null` se não há o que desenhar. */
export function drawnPiece(piece: SolidPiece): IslandPiece | null {
  if ('build' in piece) return piece as IslandPiece;
  if (isRockPiece(piece)) return drawnRock(piece);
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

/** Paredão, passagem, arco ou agulha. */
function drawnRock(piece: RockPiece): IslandPiece {
  switch (piece.rock.kind) {
    case 'cliff':
      return drawnCliff(piece as CliffPiece);
    case 'walkway':
      return drawnWalkway(piece as WalkwayPiece);
    case 'needle':
      return drawnNeedle(piece as NeedlePiece);
    case 'arch':
      return drawnArch(piece as ArchPiece);
  }
}
