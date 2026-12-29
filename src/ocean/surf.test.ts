import { describe, expect, it } from 'vitest';
import { SURF_DEPTH, SURF_PERIOD, surfFoam, surfPhase, surfSurge } from './surf';

const NOW = 31_000_000;
/** Profundidades em que há espuma fora da beira, da frente para trás, juntas por vaga. */
const fronts = (phase: number): number[] => {
  const found: number[] = [];
  for (let depth = 0.36; depth < 3; depth += 0.01) if (surfFoam(depth, phase) > 0.05 && surfFoam(depth - 0.01, phase) <= 0.05) found.push(depth);
  return found;
};

describe('espuma da praia', () => {
  it('a beira tem sempre espuma, com menos de 0,35 m de água, e ela some em terra', () => {
    for (let phase = 0; phase < 1; phase += 0.05) {
      expect(surfFoam(0.01, phase)).toBeGreaterThan(0.9);
      expect(surfFoam(-0.31, phase)).toBe(0);
      expect(surfFoam(SURF_DEPTH + 0.01, phase)).toBe(0);
    }
  });

  it('duas vagas a cada 7 s correm do fundo para a beira, sem nunca recuar', () => {
    let last = fronts(0.3);
    expect(last.length).toBeLessThanOrEqual(2);
    let [births, most] = [0, 0];
    for (let phase = 0.305; phase < 1.3; phase += 0.005) {
      const now = fronts(phase % 1);
      most = Math.max(most, now.length);
      if (now.length > last.length) births++;
      // A vaga da frente, enquanto existe, só fica mais rasa.
      if (now.length === last.length) now.forEach((depth, i) => expect(depth).toBeLessThanOrEqual(last[i] + 1e-9));
      last = now;
    }
    expect(births).toBe(2);
    expect(most).toBe(2);
  });

  it('não pisca: nem na volta do período, nem com o relógio alto', () => {
    for (const depth of [0.1, 0.3]) {
      for (let t = NOW; t < NOW + 2 * SURF_PERIOD; t += 1 / 60) {
        expect(Math.abs(surfFoam(depth, surfPhase(t + 1 / 60)) - surfFoam(depth, surfPhase(t)))).toBeLessThan(0.08);
      }
    }
    expect(surfPhase(NOW + SURF_PERIOD)).toBeCloseTo(surfPhase(NOW), 9);
  });

  it('a beira avança quando a vaga chega', () => {
    // Uma vaga acaba quando a fase dá a volta.
    expect(surfSurge(0)).toBe(1);
    expect(surfSurge(0.25)).toBeCloseTo(-1, 9);
    expect(surfFoam(0.25, 0)).toBeGreaterThan(surfFoam(0.25, 0.25));
  });
});
