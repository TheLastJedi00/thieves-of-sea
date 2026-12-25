import { describe, expect, it } from 'vitest';
import { clamp, invLerp, lerp, smoothstep } from './math';

describe('math', () => {
  it('clamp limita ao intervalo', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-1, 0, 1)).toBe(0);
  });

  it('lerp e invLerp são inversos', () => {
    expect(lerp(2, 6, 0.25)).toBe(3);
    expect(invLerp(2, 6, 3)).toBe(0.25);
    expect(invLerp(1, 1, 3)).toBe(0);
  });

  it('smoothstep vai de 0 a 1', () => {
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(smoothstep(0, 1, 2)).toBe(1);
  });
});
