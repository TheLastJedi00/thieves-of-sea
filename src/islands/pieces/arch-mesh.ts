import { v3, type MeshBuilder } from '../../core/mesh-builder';
import { JUT } from '../../world/cliffs';
import type { ArchPiece } from '../../world/pieces/arch';
import { jitterOf } from '../../world/pieces/jitter';
import { cragPaints, RAISE, WALL_REACH } from './cliff-mesh';
import type { IslandPiece, PieceLevel } from './piece';
import { BASE, gullyAt, rockFace, STEADY, topFace, type FaceColumn } from './rock-face';

/** Trechos retos do vão: os mesmos nos três níveis, para o contorno não mudar. */
const SEGMENTS = 12;
/** Parte da largura da ponte que o relevo de cada flanco pode tomar. */
const SHARE = 0.12;

/** Arco de pedra: vão, flancos em camadas e ponte, sempre por fora do gabarito que a colisão guarda. */
export function drawnArch(piece: ArchPiece): IslandPiece {
  const { rock: plan } = piece;
  const { length, half, depth, spring, clear, top } = plan;
  const jitter = jitterOf(piece.id);
  const paints = cragPaints(plan.region);
  const [sin, cos] = [Math.sin(piece.heading), Math.cos(piece.heading)];
  const relief = Math.min(1, (SHARE * depth) / JUT);

  // As cordas tangenciam a elipse por fora: nenhuma desce do teto pedido.
  const swell = 1 / Math.cos(Math.PI / SEGMENTS / 2);
  const knots = Array.from({ length: SEGMENTS + 1 }, (_, k): readonly [u: number, y: number] => {
    const angle = Math.PI * (1 - k / SEGMENTS);
    return [half * swell * Math.cos(angle), spring + (clear - spring) * swell * Math.sin(angle)];
  });
  const line = [[-length / 2, spring] as const, ...knots.filter(([u]) => Math.abs(u) < length / 2 - 0.05), [length / 2, spring] as const];

  const flank = (side: 1 | -1): FaceColumn[] =>
    line.map(([u, bottom], i): FaceColumn => {
      const [x, z] = [(side * depth) / 2, -u];
      return {
        ...(i === 0 || i === line.length - 1 ? STEADY : gullyAt(u + 200 * side, jitter)),
        x: piece.x + x * cos - z * sin, z: piece.z + x * sin + z * cos, bottom, top, u: u + 200 * side,
        place: (y, out) => v3(x - side * relief * (JUT - out), y - piece.y, z),
      };
    });
  const [near, far] = [flank(1), flank(-1)];

  const build = (b: MeshBuilder, level: PieceLevel): void => {
    const options = { level, paint: paints.face, jitter, cap: true };
    rockFace(b, near, options);
    rockFace(b, [...far].reverse(), options);
    const inner = depth / 2 - relief * (JUT - BASE);
    let arc = 0;
    for (let i = 1; i < line.length; i++) {
      const [[u0, y0], [u1, y1]] = [line[i - 1], line[i]];
      const next = arc + Math.hypot(u1 - u0, y1 - y0);
      b.quad(v3(inner, y0 - piece.y, -u0), v3(-inner, y0 - piece.y, -u0), v3(-inner, y1 - piece.y, -u1), v3(inner, y1 - piece.y, -u1), paints.face, { uvs: [[inner, arc], [-inner, arc], [-inner, next], [inner, next]] });
      arc = next;
      const wide = (column: FaceColumn): number => Math.abs(column.place(top, column.edge).x);
      topFace(b, piece, [[-wide(far[i - 1]), -u0], [wide(near[i - 1]), -u0], [wide(near[i]), -u1], [-wide(far[i]), -u1]], top + RAISE[level], paints.top);
    }
  };
  // Longe das paredes, um arco a pé ficaria solto no ar; as do de navio o acompanham.
  return { ...piece, build, reach: WALL_REACH, skyline: plan.ship };
}
