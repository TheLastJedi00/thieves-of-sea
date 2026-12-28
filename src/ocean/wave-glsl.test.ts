import { describe, expect, it } from 'vitest';
import { WAVES } from '../sea/waves';
import { WAVES_GLSL } from './wave-glsl';

describe('GLSL das ondas', () => {
  it('traz a direção e o número de onda de cada onda da lógica', () => {
    const rows = [...WAVES_GLSL.matchAll(/^ {2}vec4\(([^)]+)\)/gm)].map((m) => m[1].split(',').map(Number));
    expect(rows).toHaveLength(WAVES.length);
    rows.forEach(([x, z, k], i) => {
      expect(x).toBeCloseTo(WAVES[i].dirX, 7);
      expect(z).toBeCloseTo(WAVES[i].dirZ, 7);
      expect(k).toBeCloseTo(WAVES[i].k, 7);
    });
  });

  it('só usa literais de ponto flutuante válidos', () => {
    const literals = WAVES_GLSL.match(/vec4\(([^)]+)\)/g)!.join(' ').match(/-?[\d.]+(e[+-]?\d+)?/g)!;
    for (const literal of literals.filter((l) => l !== '4')) expect(literal).toMatch(/\.|e/);
  });
});
