import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Island } from '../../world/islands';
import { landWith } from '../../world/land';
import { needleAt } from '../../world/needles';
import { needlePieces } from '../../world/pieces/needle';
import { CRAG_ISLE } from '../../world/sample-crags';
import { finish } from '../../world/work-queue';
import { drawnPiece } from './drawn-piece';
import { packPiece } from './packed-mesh';
import { PIECE_LEVELS } from './piece';
import { expectSolid, expectSound, meshOf, rayOn, trianglesOf } from './piece-suite';

/** Das medidas do catálogo: do Dedo do Capitão ao maior dos Dentes da Baleia. */
const ISLE: Island = {
  ...CRAG_ISLE,
  needles: [...CRAG_ISLE.needles!, { x: -60, z: 85, radius: 11, height: 120, lean: 4, toward: 30 }, { x: -20, z: 60, radius: 7, height: 49, lean: 8, toward: 90 }, { x: 0, z: 70, radius: 8, height: 80 }],
};
const pieces = needlePieces(ISLE, landWith([ISLE]));

describe('agulhas desenhadas', () => {
  it.each(PIECE_LEVELS)('nível %i: malha sã, dentro da colisão e no orçamento', (level) => {
    const cost = pieces.map((piece) => {
      const geometry = meshOf(piece, level);
      // As fileiras afinam com a coluna, e a textura encolhe um pouco com elas.
      expectSound(geometry, 1.3);
      expectSolid(piece, geometry);
      return trianglesOf(geometry);
    });
    console.info(`Agulhas, nível ${level}: ${cost.join(', ')} triângulos`);
    expect(Math.max(...cost)).toBeLessThanOrEqual(level === 2 ? 40 : 260);
  });

  it('fechada em volta e no topo, com a mesma silhueta nos três níveis', () => {
    for (const piece of pieces) {
      const { needle, foot } = piece.rock;
      const rays = PIECE_LEVELS.map((level) => rayOn(meshOf(piece, level)));
      for (let y = foot + 0.5; y < 0.8 * needle.height; y += needle.height / 9) {
        const axis = needleAt(needle, y);
        const middle = new Vector3(axis.x - needle.x, y - piece.y, axis.z - needle.z);
        for (let k = 0; k < 12; k++) {
          const from = middle.clone().add(new Vector3(20 * Math.sin(k / 2), 0, 20 * Math.cos(k / 2)));
          const hits = rays.map((ray) => 20 - ray(from, middle));
          for (const hit of hits) {
            expect(hit, piece.id).toBeGreaterThan(0.45 * axis.radius);
            expect(Math.abs(hit - hits[0]), piece.id).toBeLessThan(0.3 * axis.radius);
          }
        }
      }
      const top = needleAt(needle, needle.height);
      const above = new Vector3(top.x - needle.x, needle.height - piece.y + 5, top.z - needle.z);
      for (const ray of rays) expect(ray(above, above.clone().setY(0))).toBeLessThan(5 + 2 * top.radius);
    }
  });

  it('à vista até onde a ilha aparece, e cabe no buffer', () => {
    for (const piece of pieces) {
      expect(drawnPiece(piece)!.skyline).toBe(true);
      expect(finish(packPiece(drawnPiece(piece)!)).levels[2].length).toBeGreaterThan(0);
    }
  });
});
