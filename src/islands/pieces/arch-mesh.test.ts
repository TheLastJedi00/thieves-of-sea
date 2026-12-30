import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { archPieces, FOOT_ARCH, SHIP_ARCH } from '../../world/pieces/arch';
import { cliffPieces } from '../../world/pieces/cliff';
import { landWith } from '../../world/land';
import { CRAG_ISLE } from '../../world/sample-crags';
import { finish } from '../../world/work-queue';
import { drawnPiece } from './drawn-piece';
import { packPiece } from './packed-mesh';
import { PIECE_LEVELS } from './piece';
import { expectSolid, expectSound, meshOf, rayOn, trianglesOf } from './piece-suite';

const [ship, foot] = archPieces({ ...CRAG_ISLE, arches: [...CRAG_ISLE.arches!, { from: [0, 0], to: [9, 3], depth: 3, spring: 22, clear: 24.2, top: 26 }] });
const pieces = [ship, foot];

describe('arcos desenhados', () => {
  it.each(PIECE_LEVELS)('nível %i: malha sã, onde a colisão está, no orçamento', (level) => {
    const cost = pieces.map((piece) => {
      const geometry = meshOf(piece, level);
      expectSound(geometry);
      // As cordas do vão passam por fora da elipse, e a beirada sobe um pouco ao longe.
      expectSolid(piece, geometry, 0.4);
      return trianglesOf(geometry);
    });
    console.info(`Arcos, nível ${level}: ${cost.join(' e ')} triângulos, o de navio e o a pé`);
    expect(Math.max(...cost)).toBeLessThanOrEqual([1200, 600, 300][level]);
  });

  it.each(PIECE_LEVELS)('nível %i: o vão inteiro está livre na malha pronta', (level) => {
    for (const piece of pieces) {
      const { half, depth, spring, soffit } = piece.rock;
      const ray = rayOn(meshOf(piece, level));
      for (let u = -half + 0.02; u < half; u += half / 40) {
        for (const v of [-0.49, -0.25, 0, 0.25, 0.49]) {
          const from = new Vector3(v * depth, spring - 20 - piece.y, -u);
          const roof = spring - 20 + ray(from, from.clone().setY(from.y + 1));
          expect(roof, `${piece.id} a ${u.toFixed(1)} m do meio`).toBeGreaterThan(soffit(u) - 1e-3);
        }
        // Nada atravessa a passagem de um lado a outro.
        for (let y = spring - 5; y < soffit(u); y += 1.7) expect(ray(new Vector3(-30, y - piece.y, -u), new Vector3(30, y - piece.y, -u))).toBe(Infinity);
      }
    }
  });

  it('as medidas mínimas valem na malha: o Galeão passa sob um, e uma pessoa sob o outro', () => {
    for (const level of PIECE_LEVELS) {
      const width = (piece: typeof ship, y: number): number => {
        const ray = rayOn(meshOf(piece, level));
        const middle = new Vector3(0, y - piece.y, 0);
        return Math.min(2 * piece.rock.length, ray(middle, middle.clone().setZ(1)) + ray(middle, middle.clone().setZ(-1)));
      };
      expect(width(ship, SHIP_ARCH.spring + 0.01)).toBeGreaterThan(SHIP_ARCH.width - 0.01);
      expect(width(foot, 23)).toBeGreaterThan(FOOT_ARCH.width);
      const above = rayOn(meshOf(ship, level));
      expect(ship.y + above(new Vector3(0, 0, 0).setY(-ship.y), new Vector3(0, 0, 0))).toBeGreaterThan(ship.y);
    }
  });

  it('a ponte é inteira, na altura em que se anda, e o contorno não muda com o nível', () => {
    for (const piece of pieces) {
      const { length, depth, top, soffit } = piece.rock;
      const rays = PIECE_LEVELS.map((level) => rayOn(meshOf(piece, level)));
      for (let u = -length / 2 + 0.05; u < length / 2; u += length / 31) {
        for (const x of [-0.36, 0, 0.36]) {
          for (const ray of rays) expect(Math.abs(10 - ray(new Vector3(x * depth, top + 10 - piece.y, -u), new Vector3(x * depth, 0, -u)))).toBeLessThan(0.36);
        }
        const roofs = rays.map((ray) => ray(new Vector3(0, -50, -u), new Vector3(0, 0, -u)));
        for (const roof of roofs) expect(roof).toBeCloseTo(roofs[0], 6);
        // Os flancos fecham do vão ao topo.
        for (const side of [-1, 1]) for (let y = soffit(u) + 1; y < top - 0.1; y += 1.3) for (const ray of rays) expect(ray(new Vector3(side * 30, y - piece.y, -u), new Vector3(0, y - piece.y, -u))).toBeLessThan(30 - depth / 2 + 1.6);
      }
    }
  });

  it('o de navio fica à vista até onde a ilha aparece, com os maciços que o sustentam', () => {
    expect(pieces.map((piece) => drawnPiece(piece)!.skyline)).toEqual([true, false]);
    const pillars = cliffPieces(CRAG_ISLE, landWith([CRAG_ISLE])).filter(({ rock }) => rock.pillar);
    // Os dois maciços de 56 m, inteiros, e nada do terraço.
    expect(new Set(pillars.map(({ rock }) => rock.line.mass)).size).toBe(2);
    for (const pillar of pillars) {
      expect(pillar.rock.line.mass.height).toBe(56);
      expect(drawnPiece(pillar)!.skyline).toBe(true);
    }
  });

  it('cabem no buffer', () => {
    for (const piece of pieces) {
      expect(finish(packPiece(drawnPiece(piece)!)).vertices).toBeGreaterThan(0);
    }
  });
});
