import { describe, expect, it } from 'vitest';
import { blowholeProblems } from './cliff-suite';
import { JUT, wallsOf } from './cliffs';
import { landDistance } from './coast';
import { ISLANDS, type Point } from './islands';
import { landWith } from './land';
import { CRAG_ISLE } from './sample-crags';
import { SURF_SPACING, surfShoreOf } from './surf-points';

const { x, z, points } = surfShoreOf(CRAG_ISLE);
const land = landWith([CRAG_ISLE]);

describe('pontos de arrebentação', () => {
  it('há um a cada 12 m de paredão do mar, à frente da rocha', () => {
    const walls = points.filter(({ blowhole }) => !blowhole);
    const length = wallsOf(CRAG_ISLE).filter(({ sea }) => sea).reduce((sum, { a, b }) => sum + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
    expect(Math.abs(walls.length - length / SURF_SPACING)).toBeLessThan(4);
    for (const point of walls) {
      expect(Math.hypot(point.outX, point.outZ)).toBeCloseTo(1, 9);
      const out = -landDistance(CRAG_ISLE, point.x - x, point.z - z);
      expect(out).toBeGreaterThan(JUT);
      expect(out).toBeLessThan(JUT + 1);
    }
  });

  it('as ondas são medidas além da sapata, em mais de 4 m de água, e quase sempre em 8 m', () => {
    const depths = points.map(({ probeX, probeZ }) => -land.terrainAt(probeX, probeZ));
    expect(Math.min(...depths)).toBeGreaterThan(4);
    expect(depths.filter((depth) => depth > 6).length).toBeGreaterThan(0.8 * depths.length);
  });

  it('o sopro sai por cima da rocha, e a onda dele é a da costa mais próxima', () => {
    const [hole] = points.filter(({ blowhole }) => blowhole);
    expect([hole.x - x, hole.z - z]).toEqual([54, 5]);
    expect(land.terrainAt(hole.x, hole.z)).toBeGreaterThan(5);
    expect(hole.outX).toBeCloseTo(1, 6);
    expect(hole.probeX).toBeGreaterThan(x + 60);
  });

  it('a suíte recusa o sopro longe da água, baixo ou no lado abrigado', () => {
    const problems = (mouth: Point): string[] => blowholeProblems({ ...CRAG_ISLE, blowholes: [mouth] }, land);
    expect(problems([54, 5])).toEqual([]);
    expect(problems([20, -40])).toEqual([expect.stringContaining('da costa')]);
    expect(problems([-20, 77])).toContainEqual(expect.stringContaining('de altura'));
    expect(problems([-133, -50])).toContainEqual(expect.stringContaining('abrigado'));
  });

  it('nenhuma ilha de praia tem arrebentação', () => {
    for (const island of ISLANDS.filter(({ region }) => region === 'palms')) expect(surfShoreOf(island).points).toEqual([]);
  });

  it('cada ponto tem a própria identidade', () => {
    expect(new Set(points.map(({ key }) => key)).size).toBe(points.length);
  });
});
