import { describe, expect, it } from 'vitest';
import { flashAt, flashesBetween } from '../climate/lightning';
import { isDue, marksCrossed, surfLeadAt, whoOf } from './cues';

describe('quando um som toca', () => {
  it('conta cada marca uma vez, nos dois sentidos', () => {
    expect(marksCrossed(0.1, 0.35, 0.1)).toBe(2);
    expect(marksCrossed(0.35, 0.1, 0.1)).toBe(2);
    expect(marksCrossed(0.31, 0.35, 0.1)).toBe(0);
  });

  it('o som de vez em quando toca uma vez por período, em qualquer taxa de quadros', () => {
    for (const fps of [7, 30, 144]) {
      let heard = 0;
      for (let k = 0; k < 600 * fps; k++) if (isDue(30_000_000 + k / fps, 30_000_000 + (k + 1) / fps, 6, whoOf('gaivota'))) heard++;
      expect(Math.abs(heard - 100)).toBeLessThanOrEqual(1);
    }
  });

  it('nenhum relâmpago se perde, se repete ou aparece sem clarão', () => {
    const [from, to, step] = [30_000_000, 30_000_600, 1 / 30];
    const seen: number[] = [];
    for (let t = from; t < to; t += step) if (flashAt(7, t).strength === 0 && flashAt(7, t + step).strength > 0) seen.push(t);
    const all = flashesBetween(7, from, to);
    expect(all).toHaveLength(seen.length);
    all.forEach(({ t }, i) => expect(Math.abs(t - seen[i])).toBeLessThan(0.05));
    const pieces: number[] = [];
    for (let t = from; t < to; t += 1) pieces.push(...flashesBetween(7, t, t + 1).map((it) => it.t));
    expect(pieces).toEqual(all.map(({ t }) => t));
  });

  it('o adiantamento da vaga fica entre 0 e 1', () => {
    for (let x = -5000; x <= 5000; x += 137) {
      const lead = surfLeadAt(x, x * 0.7);
      expect(lead).toBeGreaterThanOrEqual(0);
      expect(lead).toBeLessThan(1);
    }
  });
});
