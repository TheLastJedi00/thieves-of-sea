import { describe, expect, it } from 'vitest';
import { MAP_HALF, quadrantAt, regionAt } from './map';

describe('quadrantes', () => {
  it('vão de A1, a noroeste, a T20, a sudeste', () => {
    expect(quadrantAt(-MAP_HALF, -MAP_HALF)).toBe('A1');
    expect(quadrantAt(MAP_HALF - 1, MAP_HALF - 1)).toBe('T20');
    expect(quadrantAt(0, 0)).toBe('K11');
    expect(quadrantAt(-1, -1)).toBe('J10');
    expect(quadrantAt(3700, 1900)).toBe('R14');
  });

  it('além da borda, valem os da beirada', () => {
    expect(quadrantAt(MAP_HALF, MAP_HALF)).toBe('T20');
    expect(quadrantAt(-9000, 0)).toBe('A11');
    expect(quadrantAt(0, 9000)).toBe('K20');
  });
});

describe('regiões', () => {
  it('são três setores iguais em volta do Mar do Meio', () => {
    const at = (degrees: number) => regionAt(3000 * Math.sin((degrees * Math.PI) / 180), -3000 * Math.cos((degrees * Math.PI) / 180));
    for (const d of [-59, 0, 59]) expect(at(d)).toBe('crags');
    for (const d of [61, 120, 179]) expect(at(d)).toBe('embers');
    for (const d of [181, 240, 299]) expect(at(d)).toBe('palms');
    expect(regionAt(0, 0)).toBe('middle');
    expect(regionAt(0, 400)).toBe('middle');
  });
});
