import { describe, expect, it } from 'vitest';
import { v3 } from '../../core/mesh-builder';
import { landWith } from '../../world/land';
import { CHAMBER, type TowerPiece } from '../../world/pieces/tower';
import { LANDMARK_ISLE } from '../../world/sample-landmarks';
import { solidsOf } from '../../world/solids';
import { reliefOf } from '../../world/terrain';
import type { GrottoPiece } from '../../world/pieces/grotto';
import { drawnPiece } from './drawn-piece';
import { expectSolid, expectSound, meshOf, trianglesOf } from './piece-suite';

const land = landWith([LANDMARK_ISLE]);
const pieces = solidsOf(reliefOf([LANDMARK_ISLE]), land).piecesOf(LANDMARK_ISLE);
const towers = pieces.filter((piece) => (piece as TowerPiece).plan?.kind === 'tower') as TowerPiece[];

describe.each(towers.map((piece) => [piece.id, piece] as const))('desenho de %s', (_, piece) => {
  it('cabe no orçamento, com a textura a 64 px/m, e o que se vê é o que se toca', () => {
    const triangles = ([0, 1, 2] as const).map((level) => trianglesOf(meshOf(piece, level)));
    console.info(`${piece.id}: ${triangles.join(', ')} triângulos por nível`);
    expect(triangles[0]).toBeLessThanOrEqual(piece.plan.fire ? 1800 : 700);
    expect(triangles[1]).toBeLessThanOrEqual(triangles[0]);
    expect(triangles[2]).toBeLessThanOrEqual(triangles[1]);
    expectSound(meshOf(piece, 0));
    expectSolid(piece, meshOf(piece, 0));
  });

  it('é escura no fundo, clara no alto, e continua à vista ao longe', () => {
    const { sky, skyline } = drawnPiece(piece)!;
    expect(skyline).toBe(true);
    expect(sky!(v3(0, 0.2, 0), v3(0, 1, 0))).toBeLessThan(0.5);
    expect(sky!(v3(0, 6, -9), v3(0, 0, -1))).toBe(1);
  });

  it('só a câmara do fogo tem clarão', () => {
    const { heat } = drawnPiece(piece)!;
    if (!piece.plan.fire) return expect(heat).toBeUndefined();
    expect(heat!(v3(0, CHAMBER + 0.8, 0))).toBeCloseTo(0.4, 2);
    expect(heat!(v3(2.9, CHAMBER + 1, 2.9))).toBeGreaterThan(0.25);
    expect(heat!(v3(0, 5, 0))).toBe(0);
    expect(heat!(v3(4, CHAMBER + 1, 0))).toBe(0);
  });
});

describe('grutas e naufrágios dos Rochedos', () => {
  const kits = pieces.filter((piece) => ['grotto', 'wreck'].includes((piece as GrottoPiece).plan?.kind));

  it.each(kits.map((piece) => [piece.id, piece] as const))('%s cabe no orçamento, sem face defeituosa', (_, piece) => {
    const near = meshOf(piece, 0);
    console.info(`${piece.id}: ${trianglesOf(near)} triângulos`);
    expect(trianglesOf(near)).toBeLessThanOrEqual(piece.kind === 'grotto' ? 1500 : 1200);
    expectSound(near, piece.kind === 'grotto' ? 1.65 : 1.3);
  });
});
