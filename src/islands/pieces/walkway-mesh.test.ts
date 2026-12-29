import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { landWith } from '../../world/land';
import { walkwayPieces, WALKWAY } from '../../world/pieces/walkway';
import { CRAG_ISLE } from '../../world/sample-crags';
import { shipSpace } from '../../player/nav';
import { PIECE_LEVELS } from './piece';
import { expectSound, meshOf, rayOn, trianglesOf } from './piece-suite';

/** As passagens da ilha de exemplo e uma marquise solta, que não desce até o chão. */
const ISLE = { ...CRAG_ISLE, walkways: [...CRAG_ISLE.walkways!, { path: [[-60, 40, 12], [-60, 52, 6]], thick: 1.2 }] } as const;
const pieces = walkwayPieces(ISLE, landWith([ISLE]));

describe('escadas e bancadas desenhadas', () => {
  it('sabem de que lado está a parede', () => {
    // A subida de fora até a bancada, o trecho do terraço e a marquise ficam soltos.
    expect(pieces.map(({ rock }) => rock.against)).toEqual([1, 1, 0, 1, 0, 0]);
  });

  it.each(PIECE_LEVELS.slice(0, 2))('nível %i: malha sã, e o piso é aquele em que se anda', (level) => {
    const cost: number[] = [];
    for (const piece of pieces) {
      const geometry = meshOf(piece, level);
      cost.push(trianglesOf(geometry));
      expectSound(geometry);
      const { length, width, parts } = piece.rock;
      const ray = rayOn(geometry);
      const space = shipSpace(piece.nav);
      for (let along = parts[0].from + 0.03; along < parts[parts.length - 1].to; along += 0.37) {
        for (const x of [-0.45 * width, 0, 0.45 * width]) {
          const z = length / 2 - along;
          const walked = space.supportAt(x, z, 1000, 0)!.y;
          const seen = 60 - ray(new Vector3(x, 60, z), new Vector3(x, 0, z));
          expect(Math.abs(seen - walked), `${piece.id} a ${along.toFixed(1)} m`).toBeLessThan(WALKWAY.step + 0.01);
        }
      }
    }
    console.info(`Passagens, nível ${level}: ${cost.join(', ')} triângulos`);
    expect(Math.max(...cost)).toBeLessThan(level === 0 ? 650 : 120);
  });

  it('os flancos fecham do chão ao piso, e as pontas também', () => {
    for (const piece of pieces) {
      const { length, width, parts, bottom, thick, against } = piece.rock;
      for (const level of [0, 1] as const) {
        const ray = rayOn(meshOf(piece, level));
        for (const { from, to, y0, y1 } of parts) {
          for (const t of [0.01, 0.31, 0.66, 0.99]) {
            // Na quina, os dois lados recuam.
            const along = Math.min(parts[parts.length - 1].to - 0.45, Math.max(parts[0].from + 0.45, from + t * (to - from)));
            const [z, top] = [length / 2 - along, y0 + ((along - from) / (to - from)) * (y1 - y0) - piece.y];
            const low = thick === null ? bottom + 0.1 - piece.y : top - thick + 0.1;
            for (const side of [-1, 1]) {
              if (side === against) continue;
              for (let y = low; y < top - 0.05; y += 0.9) {
                expect(ray(new Vector3(side * 8, y, z), new Vector3(0, y, z)), `${piece.id}, nível ${level}`).toBeLessThan(8 - width / 2 + 0.41);
              }
            }
          }
        }
      }
    }
  });
});
