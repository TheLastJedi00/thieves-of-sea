import { describe, expect, it } from 'vitest';
import { atRest, isMoving, setRate, workAt, type WorkSpec } from './work';

const SAIL: WorkSpec = { min: 0, max: 1, stops: [0.5], pause: 0.5 };

describe('trabalho contínuo', () => {
  it('anda no ritmo dado e para no limite', () => {
    const work = setRate(atRest(0.6), SAIL, 0.1, 10);
    expect(workAt(work, SAIL, 11)).toBeCloseTo(0.7);
    expect(workAt(work, SAIL, 100)).toBe(1);
    expect(workAt(work, SAIL, 9)).toBe(0.6);
  });

  it('faz uma pausa na posição marcada, nos dois sentidos', () => {
    for (const [start, rate] of [[0, 0.25], [1, -0.25]]) {
      const work = setRate(atRest(start), SAIL, rate, 0);
      expect(workAt(work, SAIL, 2)).toBe(0.5);
      expect(workAt(work, SAIL, 2.4)).toBe(0.5);
      expect(workAt(work, SAIL, 2.5 + 1)).toBeCloseTo(0.5 + rate);
      expect(workAt(work, SAIL, 4.5)).toBeCloseTo(1 - start);
    }
  });

  it('partindo da posição marcada não há pausa', () => {
    expect(workAt(setRate(atRest(0.5), SAIL, 0.25, 0), SAIL, 1)).toBeCloseTo(0.75);
  });

  it('trocar o ritmo no meio conserva o progresso', () => {
    let work = setRate(atRest(0), SAIL, 0.1, 0);
    work = setRate(work, SAIL, 0.2, 2);
    expect(workAt(work, SAIL, 3)).toBeCloseTo(0.4);
    work = setRate(work, SAIL, 0, 3);
    expect(workAt(work, SAIL, 1e6)).toBeCloseTo(0.4);
  });

  it('diz se ainda se move', () => {
    const work = setRate(atRest(0), SAIL, 0.25, 0);
    expect([1, 2.2, 4.4, 5].map((t) => isMoving(work, SAIL, t))).toEqual([true, true, true, false]);
    expect(isMoving(atRest(0.3), SAIL, 5)).toBe(false);
  });
});
