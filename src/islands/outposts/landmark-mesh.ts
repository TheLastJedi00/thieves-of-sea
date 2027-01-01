import { blocksOf, type LandmarkKind, type Part } from '../../outposts/parts';
import { slab } from './brush';
import type { Canvas } from './kit-mesh';

const KINDS: ReadonlySet<Part['kind']> = new Set<LandmarkKind>(['bellTower', 'thatchLookout', 'carvedHeron', 'stiltRow', 'forge', 'crookedChimneys', 'pigmentMill', 'greatCrane', 'shipRibs']);
export const isLandmark = (kind: Part['kind']): kind is LandmarkKind => KINDS.has(kind);

/** O marco do posto, com a frente em -Z: por ora, só as caixas dele. */
export function drawLandmark({ b, look }: Canvas, part: Part): void {
  for (const { x0, x1, y0, y1, z0, z1 } of blocksOf({ ...part, x: 0, y: 0, z: 0, turn: 0 })) slab(b, [x0, x1], [y0, y1], [z0, z1], look.wall, 'xXYzZ');
}
