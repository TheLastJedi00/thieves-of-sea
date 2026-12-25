import { describe, expect, it } from 'vitest';
import { MAX_WAVE_HEIGHT, oceanHeight } from './ocean';

describe('oceanHeight', () => {
  it('fica dentro da amplitude máxima', () => {
    for (let i = 0; i < 500; i++) {
      const h = oceanHeight(Math.sin(i) * 300, Math.cos(i * 1.7) * 300, i * 0.37);
      expect(Math.abs(h)).toBeLessThanOrEqual(MAX_WAVE_HEIGHT);
    }
  });

  it('varia com o tempo', () => {
    expect(oceanHeight(10, 5, 0)).not.toBeCloseTo(oceanHeight(10, 5, 1.5));
  });
});
