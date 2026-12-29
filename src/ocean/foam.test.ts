import { describe, expect, it } from 'vitest';
import { steadySea } from '../sea/sea-state';
import { SEA_STATES, seaMoment, surfaceAt, type SeaStateId } from '../sea/waves';
import { FOAM_TRAIL, foamAmount, foamLevels } from './foam';

const mixOf = (id: SeaStateId) => ({ coast: 0, open: 0, storm: 0, [id]: 1 });

describe('espuma nas cristas', () => {
  /** Fração média da superfície com espuma, com o rastro. */
  const coverage = (id: SeaStateId) => {
    const levels = foamLevels(mixOf(id));
    const count = 6000;
    let sum = 0;
    for (let i = 0; i < count; i++) {
      const [x, z, t] = [(i * 37.3) % 900, (i * 91.7) % 700, i * 0.37];
      const amounts = [{ age: 0, strength: 1 }, ...FOAM_TRAIL].map(
        ({ age, strength }) => strength * foamAmount(surfaceAt(seaMoment(steadySea(id), t - age), x, z).compression, levels),
      );
      sum += Math.max(...amounts);
    }
    return sum / count;
  };

  it('cresce do Litoral (traços raros) para a Tempestade (cristas brancas)', () => {
    const [coast, open, storm] = SEA_STATES.map(({ id }) => coverage(id));
    expect(coast).toBeGreaterThan(0.001);
    expect(coast).toBeLessThan(0.02);
    expect(open).toBeGreaterThan(coast * 1.5);
    expect(storm).toBeGreaterThan(open * 1.5);
    expect(storm).toBeLessThan(0.25);
  });

  it('água lisa não tem espuma, e a quantidade cresce com a compressão', () => {
    const levels = foamLevels(mixOf('storm'));
    expect(foamAmount(1, levels)).toBe(0);
    expect(foamAmount(0.75, levels)).toBeGreaterThan(0);
    expect(foamAmount(0.65, levels)).toBeGreaterThan(foamAmount(0.75, levels));
    expect(foamAmount(0.4, levels)).toBe(1);
  });

  it('o rastro é mais fraco quanto mais velho', () => {
    let previous = { age: 0, strength: 1 };
    for (const step of FOAM_TRAIL) {
      expect(step.age).toBeGreaterThan(previous.age);
      expect(step.strength).toBeLessThan(previous.strength);
      previous = step;
    }
  });
});
