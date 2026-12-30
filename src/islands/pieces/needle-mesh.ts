import { Vector3 } from 'three';
import { v3, type MeshBuilder } from '../../core/mesh-builder';
import { JUT } from '../../world/cliffs';
import { needleAt } from '../../world/needles';
import type { NeedlePiece } from '../../world/pieces/needle';
import { jitterOf } from '../../world/pieces/jitter';
import { cragPaints } from './cliff-mesh';
import type { IslandPiece, PieceLevel } from './piece';
import { rockFace, type FaceColumn } from './rock-face';

/** Quanto a coluna entra no chão, e a altura a partir da qual as bancadas perdem a garganta, para caber no orçamento. */
const ROOT = 1;
const TALL = 60;
/** Parte do raio que o relevo das camadas ocupa: a saliência máxima fica no raio da colisão. */
const RELIEF = 0.3;

/** A agulha desenhada: uma coluna de 7 a 9 lados, desiguais, com a ponta quebrada de viés, sempre dentro da colisão. */
export function drawnNeedle(piece: NeedlePiece): IslandPiece {
  const { needle, foot, region } = piece.rock;
  const jitter = jitterOf(piece.id);
  const paints = cragPaints(region);
  const sides = 7 + Math.floor(3 * jitter(1));
  const turn = 2 * Math.PI * jitter(2);
  const tip = needleAt(needle, needle.height).radius;
  const [slant, cut] = [2 * Math.PI * jitter(3), tip * (1.4 + 1.6 * jitter(4))];

  const columns = Array.from({ length: sides + 1 }, (_, i): FaceColumn => {
    const k = i % sides;
    const angle = turn + ((i + 0.8 * (jitter(k, 5) - 0.5)) * 2 * Math.PI) / sides;
    const [dx, dz] = [Math.sin(angle), Math.cos(angle)];
    const full = 1 - 0.3 * jitter(k, 6);
    const at = needleAt(needle, foot);
    return {
      x: piece.x - needle.x + at.x + dx * at.radius, z: piece.z - needle.z + at.z + dz * at.radius,
      bottom: foot - ROOT, top: needle.height - 0.5 * cut * (1 + Math.cos(angle - slant)),
      u: 7 * k, gully: 0.7 * jitter(k, 7), edge: -0.9 * jitter(k, 8), steady: false,
      place: (y, out) => {
        const { x, z, radius } = needleAt(needle, y);
        const reach = radius * full * (1 - (RELIEF * (JUT - out)) / JUT);
        return v3(x - needle.x + dx * reach, y - piece.y, z - needle.z + dz * reach);
      },
    };
  });

  const build = (b: MeshBuilder, level: PieceLevel): void => {
    const rows = level === 2 ? 2 : needle.height - foot > TALL ? 1 : level;
    rockFace(b, columns, { level: rows, paint: paints.face, jitter });
    const rim = columns.slice(0, sides).map(({ top, edge, place }) => place(top, edge));
    const middle = rim.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(sides);
    // Uma ponta fora do meio quebra o corte.
    middle.y = Math.min(needle.height - piece.y, middle.y + 0.6 * tip);
    rim.forEach((p, i) => b.tri(p, rim[(i + 1) % sides], middle, paints.top));
  };
  return { ...piece, build, skyline: true };
}
