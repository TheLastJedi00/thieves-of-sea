import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SURFACE_UV_ATTRIBUTE } from '../../core/mesh-builder';
import { HEAT } from '../../world/heat';
import { ISLANDS, type Island } from '../../world/islands';
import { LAND } from '../../world/land';
import { isLavaPiece, lavaEdge, lavaPieces, type LavaPiece } from '../../world/lava';
import { placed } from '../../world/solids';
import { finish } from '../../world/work-queue';
import { drawnPiece } from './drawn-piece';
import { drawnLava } from './lava-mesh';
import { packPiece } from './packed-mesh';
import { expectSound, meshOf, trianglesOf } from './piece-suite';

const BUDGET = 500;
const lit = ISLANDS.filter(({ lava = [] }) => lava.length > 0);
const mountain = ISLANDS.find(({ id }) => id === 'monte-trovao')!;
/** Uma língua torta, um lago e uma fenda de 1 m, num morro. */
const sample: Island = { ...mountain, lava: [{ points: [[0, -22]], width: 36 }, { points: [[120, 40], [150, 60], [152, 100], [180, 120]], width: 6 }, { points: [[-73, 177], [-86, 213]], width: 1 }] };

/** Triângulos da malha no plano, em metros a partir do centro da ilha, com a altura no mundo. */
function facesOf(island: Island, piece: LavaPiece): { x: number; y: number; z: number }[][] {
  const { worldX, worldZ } = placed(piece);
  const position = meshOf(piece, 0).getAttribute('position');
  const corners = Array.from({ length: position.count }, (_, i) => ({ x: worldX(position.getX(i), position.getZ(i)) - island.x, y: position.getY(i) + piece.y, z: worldZ(position.getX(i), position.getZ(i)) - island.z }));
  return Array.from({ length: corners.length / 3 }, (_, i) => corners.slice(3 * i, 3 * i + 3));
}
const areaOf = ([a, b, c]: { x: number; z: number }[]): number => ((b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z)) / 2;

describe.each([...lit, sample].map((island, i) => ({ name: i < lit.length ? island.name : 'ilha de exemplo', island })))('lava viva: $name', ({ island }) => {
  const pieces = lavaPieces(island, LAND);

  it('gasta até 500 triângulos na ilha inteira', () => {
    const costs = pieces.map((piece) => trianglesOf(meshOf(piece, 0)));
    const total = costs.reduce((sum, count) => sum + count, 0);
    if (island !== sample) expect(total).toBeLessThanOrEqual(BUDGET);
    pieces.forEach((piece, i) => expect(trianglesOf(meshOf(piece, 1))).toBeLessThanOrEqual(costs[i]));
  });

  it('o que se vê é o que fere: a mesma beira, a menos de 10 cm, sem trecho em dobro', () => {
    for (const run of new Set(pieces.map((piece) => piece.run))) {
      const faces = pieces.filter((piece) => piece.run === run).flatMap((piece) => facesOf(island, piece));
      for (const face of faces) {
        expect(areaOf(face)).toBeGreaterThan(0);
        for (const { x, z } of face) expect(lavaEdge([run], x, z)).toBeLessThan(0.02);
      }
      // A área de tudo o que fere, contada numa grade fina, é a da malha: nada sobra, falta nem se repete.
      const [xs, zs] = [0, 1].map((axis) => run.points.map((point) => point[axis]));
      const [step, reach] = [Math.min(0.5, run.width / 12), run.width / 2 + 1];
      let hot = 0;
      for (let x = Math.min(...xs) - reach + 0.37 * step; x < Math.max(...xs) + reach; x += step) for (let z = Math.min(...zs) - reach + 0.41 * step; z < Math.max(...zs) + reach; z += step) if (lavaEdge([run], x, z) <= 0) hot += step * step;
      expect(faces.reduce((sum, face) => sum + areaOf(face), 0) / hot).toBeCloseTo(1, 1);
    }
  });

  it('segue o terreno, pouco acima dele', () => {
    for (const piece of pieces) {
      for (const face of facesOf(island, piece)) {
        for (const [a, b, c] of [[1, 0, 0], [1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0]]) {
          const [x, y, z] = (['x', 'y', 'z'] as const).map((axis) => a * face[0][axis] + b * face[1][axis] + c * face[2][axis]);
          expect(Math.abs(y - 0.05 - LAND.terrainAt(island.x + x, island.z + z))).toBeLessThan(0.3);
        }
      }
    }
  });

  it('acende inteira, mais no meio, e a malha é sã', () => {
    for (const piece of pieces) {
      const drawn = drawnPiece(piece)!;
      expect(isLavaPiece(piece)).toBe(true);
      const { tint, vertices } = finish(packPiece(drawn));
      const heats = Array.from({ length: vertices }, (_, i) => tint[4 * i + 3] / 255);
      expect(Math.min(...heats)).toBeGreaterThanOrEqual(HEAT.live - 0.01);
      expect(Math.max(...heats)).toBeCloseTo(1, 2);
      expectSound(meshOf(piece, 0), 2.2, 0.75);
    }
  });
});

describe('textura e chão da lava', () => {
  it('a textura não salta de um trecho a outro', () => {
    const pieces = lavaPieces(sample, LAND).filter(({ run }) => run === sample.lava![1]);
    for (const piece of pieces) {
      const uv = meshOf(piece, 0).getAttribute(SURFACE_UV_ATTRIBUTE);
      facesOf(sample, piece).flat().forEach(({ x, z }, i) => {
        for (const off of [uv.getX(i) - x, uv.getY(i) - z]) expect(Math.abs(off / 2 - Math.round(off / 2))).toBeLessThan(1e-3);
      });
    }
  });

  it('num terreno plano, um lago tem uma face por fatia', () => {
    const land = { ...LAND, terrainAt: () => 3 };
    const [lake] = lavaPieces(sample, land);
    const drawn = drawnLava(lake, land);
    expect(drawn.heat!(new Vector3())).toBe(1);
    expect(trianglesOf(meshOf(drawn, 0))).toBeLessThan(60);
  });
});
