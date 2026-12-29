import { describe, expect, it } from 'vitest';
import { v3 } from '../../core/mesh-builder';
import { landWith } from '../../world/land';
import { PIECES_ISLE } from '../../world/pieces/sample-pieces';
import type { WreckPiece } from '../../world/pieces/wreck';
import { solidsOf } from '../../world/solids';
import { reliefOf } from '../../world/terrain';
import { finish } from '../../world/work-queue';
import { drawnPiece } from './drawn-piece';
import { expectSolid, expectSound, meshOf, trianglesOf } from './piece-suite';

const land = landWith([PIECES_ISLE]);
land.keep(finish(land.build(PIECES_ISLE, 257)));
const wrecks = solidsOf(reliefOf([PIECES_ISLE]), land).piecesOf(PIECES_ISLE).filter(({ kind }) => kind === 'wreck') as WreckPiece[];

describe.each(wrecks.map((piece) => [piece.id, piece] as const))('desenho de %s', (_, piece) => {
  it('cabe no orçamento, com a textura a 64 px/m', () => {
    const triangles = ([0, 1, 2] as const).map((level) => trianglesOf(meshOf(piece, level)));
    console.info(`${piece.id}: ${triangles.join(', ')} triângulos por nível`);
    expect(triangles[0]).toBeLessThanOrEqual(1200);
    expect(triangles[1]).toBeLessThanOrEqual(triangles[0]);
    expectSound(meshOf(piece, 0), 1.3);
  });

  it('o que se vê é o que se toca', () => expectSolid(piece, meshOf(piece, 0), 0.4));
});

it('debaixo do casco emborcado escurece para o fundo, e por fora não', () => {
  const shelter = wrecks[1];
  const sky = drawnPiece(shelter)!.sky!;
  const [mouth] = shelter.plan.mouths;
  const [z0, z1] = shelter.plan.roofed!;
  const deep = Math.abs(z0 - mouth) > Math.abs(z1 - mouth) ? z0 : z1;
  const up = v3(0, 1, 0);
  expect(sky(v3(0, 1, mouth + 0.05 * (deep - mouth)), up)).toBeGreaterThan(0.5);
  expect(sky(v3(0, 1, mouth + 0.6 * (deep - mouth)), up)).toBeLessThan(0.25);
  expect(sky(v3(6, 1, 0), up)).toBe(1);
});
