import { describe, expect, it } from 'vitest';
import { coastDistance } from './coast';
import type { Point } from './islands';

/** Quadrado de 20 m com um recorte até o centro, aberto ao sul. */
const NOTCHED: Point[] = [[-10, -10], [10, -10], [10, 10], [2, 10], [0, 0], [-2, 10], [-10, 10]];

describe('distância à costa', () => {
  it('é positiva em terra, negativa na água e zero na costa', () => {
    expect(coastDistance(NOTCHED, 0, -6)).toBeCloseTo(4);
    expect(coastDistance(NOTCHED, 13, 14)).toBeCloseTo(-5);
    expect(coastDistance(NOTCHED, 10, 3)).toBeCloseTo(0);
  });

  it('conta como água o que está dentro de uma enseada', () => {
    expect(coastDistance(NOTCHED, 0, 8)).toBeLessThan(0);
    expect(coastDistance(NOTCHED, 5, 8)).toBeCloseTo(2);
  });
});
