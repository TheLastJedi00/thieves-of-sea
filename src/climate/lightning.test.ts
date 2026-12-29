import { describe, expect, it } from 'vitest';
import { FLASH_TIME, flashAt } from './lightning';

const NOW = 600 * 9 * 5741;
const STEP = 1 / 50;

/** Instantes em que um clarão acende, em `minutes` minutos. */
function starts(id: number, minutes: number): number[] {
  const found: number[] = [];
  let lit = false;
  for (let i = 0; i < (minutes * 60) / STEP; i++) {
    const { strength } = flashAt(id, NOW + i * STEP);
    if (strength > 0 && !lit) found.push(NOW + i * STEP);
    lit = strength > 0;
  }
  return found;
}

describe('clarões da tempestade', () => {
  it('vêm no máximo um a cada 4 s, sem compasso, e nunca faltam por muito tempo', () => {
    for (const id of [31, 32, 33]) {
      const times = starts(id, 10);
      const gaps = times.slice(1).map((t, i) => t - times[i]);
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(4 - STEP);
      expect(Math.max(...gaps)).toBeLessThan(17);
      expect(new Set(gaps.map((gap) => Math.round(gap))).size).toBeGreaterThan(3);
    }
  });

  it('acendem uma vez e se apagam, sem piscar', () => {
    const [start] = starts(31, 1);
    const pulse = Array.from({ length: Math.ceil((FLASH_TIME + 0.2) / 0.01) }, (_, i) => flashAt(31, start + i * 0.01).strength);
    const peak = pulse.indexOf(Math.max(...pulse));
    expect(pulse[peak]).toBeGreaterThan(0.6);
    for (let i = 1; i < pulse.length; i++) {
      if (i <= peak) expect(pulse[i]).toBeGreaterThanOrEqual(pulse[i - 1]);
      else expect(pulse[i]).toBeLessThanOrEqual(pulse[i - 1]);
      expect(Math.abs(pulse[i] - pulse[i - 1])).toBeLessThan(0.2);
    }
    expect(pulse.at(-1)).toBe(0);
  });

  it('cada tempestade tem os seus, dentro da nuvem e iguais em qualquer ordem', () => {
    expect(starts(31, 2)).not.toEqual(starts(32, 2));
    const times = Array.from({ length: 200 }, (_, i) => NOW + i * 0.37);
    const forward = times.map((t) => flashAt(31, t));
    expect([...times].reverse().map((t) => flashAt(31, t)).reverse()).toEqual(forward);
    for (const { across, height } of forward) {
      expect(Math.abs(across)).toBeLessThanOrEqual(0.6);
      expect(height).toBeGreaterThanOrEqual(0.25);
      expect(height).toBeLessThanOrEqual(0.75);
    }
  });
});
