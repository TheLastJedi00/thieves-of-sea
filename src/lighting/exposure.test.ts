import { describe, expect, it } from 'vitest';
import { adaptExposure } from './exposure';

const settle = (from: number, indoors: boolean, night: number, fps: number, seconds = 1, lit = false) => {
  for (let i = 0; i < fps * seconds; i++) from = adaptExposure(from, Number(indoors), night, lit, 1 / fps);
  return from;
};

describe('adaptação da exposição', () => {
  it('clareia nos cômodos, mais à noite, e volta a 1 no convés', () => {
    const day = settle(1, true, 0, 60, 4);
    expect(day).toBeGreaterThan(1.4);
    expect(settle(1, true, 1, 60, 4)).toBeGreaterThan(day);
    expect(settle(2, false, 1, 60, 4)).toBeCloseTo(1, 3);
  });

  it('com luz acesa, clareia bem menos, para não estourar', () => {
    expect(settle(1, true, 1, 60, 4, true)).toBeLessThan(settle(1, true, 0, 60, 4));
    expect(settle(1, false, 1, 60, 4, true)).toBeCloseTo(1, 3);
  });

  it('na boca de uma gruta, adapta-se em parte', () => {
    let half = 1;
    for (let i = 0; i < 240; i++) half = adaptExposure(half, 0.5, 0, false, 1 / 60);
    expect(half).toBeCloseTo((1 + settle(1, true, 0, 60, 4)) / 2, 3);
  });

  it('não depende da taxa de quadros', () => {
    expect(settle(1, true, 0, 30)).toBeCloseTo(settle(1, true, 0, 144), 6);
  });
});
