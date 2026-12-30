import { describe, expect, it } from 'vitest';
import { Rng } from '../../textures/pixel-art';
import { v3 } from '../../core/mesh-builder';
import { landWith } from '../../world/land';
import type { RuinPiece } from '../../world/pieces/ruin';
import { PIECES_ISLE } from '../../world/pieces/sample-pieces';
import { LANDMARK_ISLE } from '../../world/sample-landmarks';
import { placed, solidsOf } from '../../world/solids';
import { reliefOf } from '../../world/terrain';
import { finish } from '../../world/work-queue';
import { drawnPiece } from './drawn-piece';
import { expectSolid, expectSound, meshOf, trianglesOf } from './piece-suite';

const ruins = [PIECES_ISLE, LANDMARK_ISLE].flatMap((isle) => {
  const land = landWith([isle]);
  land.keep(finish(land.build(isle, 257)));
  return solidsOf(reliefOf([isle]), land).piecesOf(isle).filter((piece) => (piece as RuinPiece).plan?.kind === 'ruin') as RuinPiece[];
});

describe.each(ruins.map((piece) => [piece.id, piece] as const))('desenho de %s', (_, piece) => {
  it('cabe no orçamento, com a textura a 64 px/m', () => {
    const triangles = ([0, 1, 2] as const).map((level) => trianglesOf(meshOf(piece, level)));
    console.info(`${piece.id}: ${triangles.join(', ')} triângulos por nível`);
    expect(triangles[0]).toBeLessThanOrEqual(1200);
    expect(triangles[1]).toBeLessThanOrEqual(triangles[0]);
    expectSound(meshOf(piece, 0));
  });

  it('desenho e colisão são a mesma pedra', () => expectSolid(piece, meshOf(piece, 0)));

  it('as faces olham para fora', () => {
    const { x0, x1, z0, z1 } = placed(piece).area;
    const geometry = meshOf(piece, 0);
    const [position, normal] = [geometry.getAttribute('position'), geometry.getAttribute('normal')];
    const rng = new Rng(3);
    // Quem anda pouco pela normal sai da pedra: nenhum bloco contém o ponto, menos onde duas pedras se encostam.
    let inside = 0;
    for (let i = 0; i < 600; i++) {
      const t = 3 * Math.floor(rng.next() * (position.count / 3));
      const mid = v3(0, 0, 0);
      for (let k = 0; k < 3; k++) mid.add(v3(position.getX(t + k), position.getY(t + k), position.getZ(t + k)));
      mid.divideScalar(3).addScaledVector(v3(normal.getX(t), normal.getY(t), normal.getZ(t)), 0.05);
      // O bloco do sino é a caixa em volta dele.
      if (piece.plan.bells.some(({ x, z, top }) => Math.hypot(mid.x - x, mid.z - z) < 0.7 && mid.y < top)) continue;
      if (piece.nav.blocks.some((b) => mid.x > b.x0 && mid.x < b.x1 && mid.z > b.z0 && mid.z < b.z1 && mid.y > b.y0 && mid.y < b.y1)) inside++;
    }
    expect(inside).toBeLessThan(120);
    expect(x1 - x0 + z1 - z0).toBeGreaterThan(0);
  });

  it('escurece no pé e debaixo da verga', () => {
    const sky = drawnPiece(piece)!.sky!;
    expect(sky(v3(0, 2.5, 0), v3(0, -1, 0))).toBeLessThan(0.5);
    expect(sky(v3(0, 60, 0), v3(0, 1, 0))).toBe(1);
  });
});
