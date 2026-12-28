import { describe, expect, it } from 'vitest';
import { raysVisibility } from './sun-rays';

describe('raios crepusculares', () => {
  it('somem sem salto quando o astro sai da tela', () => {
    expect(raysVisibility({ x: 0, y: 0 }, true)).toBe(1);
    expect(raysVisibility({ x: 1.4, y: 0 }, true)).toBe(0);
    let previous = 1;
    for (let x = 0; x < 2; x += 0.01) {
      const now = raysVisibility({ x, y: 0.2 }, true);
      expect(now).toBeLessThanOrEqual(previous);
      expect(previous - now).toBeLessThan(0.05);
      previous = now;
    }
  });

  it('não existem com o astro atrás da câmera', () => {
    expect(raysVisibility({ x: 0, y: 0 }, false)).toBe(0);
  });
});
