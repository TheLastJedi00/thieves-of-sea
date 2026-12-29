import { expect, it } from 'vitest';
import { CAVE_UNIFORMS, mouthLight, setCaves } from './cave-shade';

it('a luz da boca cai com a distância, e nada escurece fora das grutas', () => {
  expect(mouthLight(4, -1)).toBe(1);
  expect(mouthLight(4, 0)).toBe(1);
  expect(mouthLight(4, 20)).toBeLessThan(0.06);
  setCaves([{ x: 10, z: 20, heading: Math.PI / 2, length: 30, half: 4, size: 5, through: true }]);
  const { caveMouths, caveSpans } = CAVE_UNIFORMS;
  expect(caveMouths.value[0].x).toBe(10);
  // Rumo leste: para dentro é +X.
  expect(caveMouths.value[0].z).toBeCloseTo(1);
  expect(caveSpans.value[0].toArray()).toEqual([30, 4, 5, 1]);
  expect(caveSpans.value[1].x).toBe(0);
  setCaves([]);
  expect(caveSpans.value[0].x).toBe(0);
});
