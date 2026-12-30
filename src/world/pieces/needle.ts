import type { Island } from '../islands';
import type { Land } from '../land';
import type { RegionId } from '../map';
import { needleFoot, needleObstacles, type Needle } from '../needles';
import type { SolidPiece } from '../solids';

/** O que o desenho lê de uma agulha. A origem fica a meia altura, no eixo dela. */
export interface NeedlePlan {
  readonly kind: 'needle';
  readonly region: RegionId;
  readonly needle: Needle;
  /** Chão mais baixo em volta do pé, no mundo. */
  readonly foot: number;
}

export interface NeedlePiece extends SolidPiece {
  readonly rock: NeedlePlan;
}

export function needlePieces(island: Island, land: Pick<Land, 'terrainAt'>): NeedlePiece[] {
  return (island.needles ?? []).map((needle, i): NeedlePiece => {
    const foot = needleFoot(needle, island, land);
    return {
      id: `${island.id}.agulha.${i + 1}`, island: island.id, kind: 'rock', heading: 0,
      x: island.x + needle.x, y: (needle.height + foot) / 2, z: island.z + needle.z,
      nav: { floors: [], ramps: [], walls: [], blocks: [] },
      obstacles: needleObstacles({ ...island, needles: [needle] }, land), holes: [],
      rock: { kind: 'needle', region: island.region, needle, foot },
    };
  });
}
