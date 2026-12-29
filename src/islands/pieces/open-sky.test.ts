import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { landWith } from '../../world/land';
import { cliffPieces } from '../../world/pieces/cliff';
import { CRAG_ISLE } from '../../world/sample-crags';
import { finish } from '../../world/work-queue';
import { drawnPiece } from './drawn-piece';
import { openSky } from './open-sky';
import { packPiece } from './packed-mesh';

const UP = new Vector3(0, 1, 0);
const DOWN = new Vector3(0, -1, 0);
const EAST = new Vector3(1, 0, 0);
/** Desfiladeiro de 20 m de largura entre dois blocos de 100 m, ao longo de Z. */
const canyon = openSky({ ...CRAG_ISLE, arches: [] }, { terrainAt: (x) => (Math.abs(x) < 10 ? 0 : 100) });
const open = openSky({ ...CRAG_ISLE, arches: [] }, { terrainAt: () => 0 });

describe('céu do relevo rochoso', () => {
  it('campo aberto e parede livre têm o céu inteiro; o pé dela escurece um pouco', () => {
    expect(open(0, 0, 0, UP)).toBeCloseTo(1, 6);
    expect(open(0, 20, 0, EAST)).toBeCloseTo(1, 6);
    const foot = open(0, 0.2, 0, EAST);
    expect(foot).toBeGreaterThan(0.6);
    expect(foot).toBeLessThan(0.8);
  });

  it('no desfiladeiro, o fundo recebe perto de metade da luz, e a parede clareia para cima', () => {
    const floor = canyon(0, 0, 0, UP);
    expect(floor).toBeGreaterThan(0.35);
    expect(floor).toBeLessThan(0.65);
    const heights = [5, 30, 60, 90].map((y) => canyon(-9, y, 0, EAST));
    heights.slice(1).forEach((sky, i) => expect(sky).toBeGreaterThan(heights[i]));
    expect(heights[3]).toBeGreaterThan(0.7);
  });

  it('o arco escurece o vão e nada do que está por cima dele', () => {
    const land = landWith([CRAG_ISLE]);
    const [arched, bare] = [openSky(CRAG_ISLE, land), openSky({ ...CRAG_ISLE, arches: [] }, land)];
    const [x, z] = [CRAG_ISLE.x + 62, CRAG_ISLE.z - 20];
    expect(arched(x, 25, z, EAST)).toBeLessThan(0.92 * bare(x, 25, z, EAST));
    expect(arched(x, 5, z, EAST)).toBeLessThan(bare(x, 5, z, EAST));
    expect(arched(x + 20, 56.1, z, UP)).toBeCloseTo(bare(x + 20, 56.1, z, UP), 6);
    // O teto só recebe a luz de baixo.
    expect(arched(x + 27, 46, z, DOWN)).toBeLessThan(0.56);
  });

  it('chega aos vértices das peças, e uma parede de frente para o mar continua clara', () => {
    const land = landWith([CRAG_ISLE]);
    const walls = cliffPieces(CRAG_ISLE, land);
    const sky = openSky(CRAG_ISLE, land);
    const seen = walls.map((wall) => {
      const { look, vertices } = finish(packPiece(drawnPiece(wall, sky)!));
      return Array.from({ length: vertices }, (_, i) => look[4 * i + 1] / 255);
    });
    const all = seen.flat();
    expect(Math.min(...all)).toBeLessThan(0.45);
    const mean = all.reduce((sum, value) => sum + value, 0) / all.length;
    expect(mean).toBeGreaterThan(0.7);
  });
});
