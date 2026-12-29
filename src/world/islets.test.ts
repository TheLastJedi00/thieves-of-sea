import { describe, expect, it } from 'vitest';
import type { Island } from './islands';
import { landWith } from './land';
import { SAMPLE } from './sample-island';
import { shoreOf } from './shore';
import { reliefOf } from './terrain';

/** Um rochedo a leste da ilha de exemplo, com a praia e o chão dele. */
const ISLE: Island = {
  ...SAMPLE, radius: 230,
  islets: [{ coast: [[205, -20], [225, -5], [205, 15], [195, 0]], forms: [{ kind: 'plateau', x: 208, z: -2, radius: 9, top: 0.5, height: 10 }], rise: 3, ground: 1 }],
};
const [relief, plain] = [reliefOf([ISLE]), reliefOf([{ ...ISLE, islets: undefined }])];
const at = (dx: number, dz: number) => relief.heightAt(ISLE.x + dx, ISLE.z + dz);

describe('contornos extras no relevo', () => {
  it('vale a maior altura entre eles, e longe do contorno extra nada muda', () => {
    expect(at(208, -2)).toBeGreaterThan(9);
    expect(at(205, -20)).toBeCloseTo(0, 9);
    for (let dx = -230; dx <= 230; dx += 9) {
      for (let dz = -230; dz <= 230; dz += 9) {
        const before = plain.heightAt(ISLE.x + dx, ISLE.z + dz);
        expect(at(dx, dz)).toBeGreaterThanOrEqual(before);
        if (before >= 0) expect(at(dx, dz)).toBe(before);
      }
    }
  });

  it('a distância à costa e a folha contam com ele', () => {
    const land = landWith([ISLE]);
    const shore = shoreOf([ISLE], relief, land);
    expect(shore.shoreDistance(ISLE.x + 208, ISLE.z)).toBeLessThan(-5);
    expect(shore.shoreDistance(ISLE.x + 187, ISLE.z)).toBeGreaterThan(0);
    expect(shore.shoreDistance(ISLE.x + 187, ISLE.z)).toBeLessThan(10);
    expect(land.terrainAt(ISLE.x + 208, ISLE.z - 2)).toBeGreaterThan(9);
  });
});
