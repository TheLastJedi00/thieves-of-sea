import { Vector3 } from 'three';
import { isKitPiece } from '../../world/pieces';
import type { ArchPiece } from '../../world/pieces/arch';
import { isRockPiece, type RockPiece } from '../../world/pieces/rock';
import type { CliffPiece } from '../../world/pieces/cliff';
import type { GrottoPiece } from '../../world/pieces/grotto';
import type { NeedlePiece } from '../../world/pieces/needle';
import type { WalkwayPiece } from '../../world/pieces/walkway';
import type { RuinPiece } from '../../world/pieces/ruin';
import type { TowerPiece } from '../../world/pieces/tower';
import type { WreckPiece } from '../../world/pieces/wreck';
import { isLavaPiece } from '../../world/lava';
import type { SolidPiece } from '../../world/solids';
import { drawnArch } from './arch-mesh';
import { drawnCliff } from './cliff-mesh';
import { drawnGrotto } from './grotto-mesh';
import { drawnLava } from './lava-mesh';
import type { IslandPiece } from './piece';
import type { SkyAt } from './open-sky';
import { drawnNeedle } from './needle-mesh';
import { drawnRuin } from './ruin-mesh';
import { drawnTower } from './tower-mesh';
import { drawnWalkway } from './walkway-mesh';
import { drawnWreck } from './wreck-mesh';

/**
 * O desenho de uma peça: o que ela já traz ou o do kit de que saiu. `null` se não há o que desenhar. `sky` é o céu da
 * ilha dela, que o relevo rochoso usa; sem ele, a rocha fica a céu aberto.
 */
export function drawnPiece(piece: SolidPiece, sky?: SkyAt): IslandPiece | null {
  if ('build' in piece) return piece as IslandPiece;
  if (isRockPiece(piece)) return sky ? under(sky, drawnRock(piece)) : drawnRock(piece);
  if (isLavaPiece(piece)) return drawnLava(piece);
  if (!isKitPiece(piece)) return null;
  switch (piece.plan.kind) {
    case 'grotto':
      return drawnGrotto(piece as GrottoPiece);
    case 'ruin':
      return drawnRuin(piece as RuinPiece);
    case 'tower':
      return drawnTower(piece as TowerPiece);
    case 'wreck':
      return drawnWreck(piece as WreckPiece);
  }
}

/** A peça com o céu do lugar, lido no mundo. */
function under(sky: SkyAt, piece: IslandPiece): IslandPiece {
  const [sin, cos] = [Math.sin(piece.heading), Math.cos(piece.heading)];
  const [at, facing] = [new Vector3(), new Vector3()];
  const toWorld = (from: Vector3, to: Vector3): Vector3 => to.set(from.x * cos - from.z * sin, from.y, from.x * sin + from.z * cos);
  return {
    ...piece,
    closed: true,
    sky: (p, n) => {
      toWorld(p, at);
      return sky(piece.x + at.x, piece.y + at.y, piece.z + at.z, toWorld(n, facing));
    },
  };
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
