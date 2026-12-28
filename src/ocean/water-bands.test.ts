import { describe, expect, it } from 'vitest';
import { WATER_SIZE } from '../textures/water-textures';
import { FAR_BAND, FAR_DENSITY, WATER_BANDS, waterBand, waterDetail } from './water-bands';
import { WATER_PERIOD } from './water-material';

const densityAt = (distance: number) => WATER_BANDS[waterBand(distance).band]?.density ?? 0;

describe('resolução da água por distância', () => {
  it('vai de 64 px/m junto ao casco à malha lisa ao longe', () => {
    for (const [distance, density] of [[0, 64], [11.9, 64], [12, 32], [29, 32], [40, 16], [90, 8], [150, 0], [5000, 0]]) {
      expect(densityAt(distance), `${distance} m`).toBe(density);
    }
    expect(waterBand(150).band).toBe(FAR_BAND);
  });

  it('um texel de cada faixa cobre 2 × 2 da anterior', () => {
    WATER_BANDS.slice(1).forEach((band, i) => expect(band.density).toBe(WATER_BANDS[i].density / 2));
  });

  it('a troca é contínua: a faixa seguinte vai de 0 a 1 até o limite', () => {
    for (const { until } of WATER_BANDS) {
      expect(waterBand(until * 0.7).share).toBe(0);
      expect(waterBand(until * 0.86).share).toBeCloseTo(0.5, 1);
      expect(waterBand(until - 1e-6).share).toBeCloseTo(1, 5);
      expect(waterBand(until).share).toBe(0);
    }
  });

  it('espuma, reflexo e tom das ondas somem na última faixa', () => {
    expect(waterDetail(70)).toBe(1);
    expect(waterDetail(110)).toBeCloseTo(0.5, 1);
    expect(waterDetail(150)).toBe(0);
  });

  it('as posições e a deriva fecham em um período comum a todas as faixas', () => {
    for (const density of [...WATER_BANDS.map((b) => b.density), FAR_DENSITY]) expect(WATER_PERIOD % (WATER_SIZE / density)).toBe(0);
  });
});
