import { describe, expect, it } from 'vitest';
import { REGIONS, regionAt, type RegionId } from '../world/map';
import { regionWeights } from './regions';

const IDS = Object.keys(REGIONS) as RegionId[];
/** Ponto a `radius` metros do centro, no rumo dado em graus. */
const polar = (radius: number, degrees: number): [number, number] => {
  const a = (degrees * Math.PI) / 180;
  return [radius * Math.sin(a), -radius * Math.cos(a)];
};

describe('peso das regiões', () => {
  it('soma 1 em todo o mapa, e o maior é o da região do ponto', () => {
    for (let x = -6000; x <= 6000; x += 310) {
      for (let z = -6000; z <= 6000; z += 310) {
        const weights = regionWeights(x, z);
        const all = IDS.map((id) => weights[id]);
        expect(Math.min(...all)).toBeGreaterThanOrEqual(0);
        expect(all.reduce((a, b) => a + b)).toBeCloseTo(1, 12);
        // Perto do Mar do Meio, três mares dividem o peso.
        if (Math.hypot(x, z) > 1200) expect(weights[regionAt(x, z)], `${x}, ${z}`).toBe(Math.max(...all));
      }
    }
  });

  it('vale inteiro longe das fronteiras', () => {
    for (const [x, z] of [polar(0, 0), polar(600, 40), polar(600, 200)]) expect(regionWeights(x, z).middle).toBe(1);
    for (const [degrees, id] of [[0, 'crags'], [120, 'embers'], [240, 'palms']] as const) {
      for (const radius of [1200, 3000, 6000]) expect(regionWeights(...polar(radius, degrees))[id], `${id} a ${radius} m`).toBeCloseTo(1, 12);
    }
  });

  it('a transição entre dois mares tem 1.600 m, centrada na fronteira', () => {
    const [bx, bz] = polar(3000, 60);
    // Perpendicular à fronteira entre Rochedos e Brasas.
    const across = (d: number) => regionWeights(bx + d * Math.cos(Math.PI / 3), bz + d * Math.sin(Math.PI / 3));
    expect(across(0).crags).toBeCloseTo(0.5, 12);
    expect(across(-800).crags).toBeCloseTo(1, 9);
    expect(across(800).embers).toBeCloseTo(1, 9);
    expect(across(-700).embers).toBeGreaterThan(0);
  });

  it('não salta em lugar nenhum, nem em volta do Mar do Meio', () => {
    for (let radius = 0; radius <= 5000; radius += 250) {
      const step = 10 / Math.max(radius, 10);
      let last = regionWeights(...polar(radius, 0));
      for (let a = step; a <= 2 * Math.PI; a += step) {
        const here = regionWeights(...polar(radius, (a * 180) / Math.PI));
        for (const id of IDS) expect(Math.abs(here[id] - last[id])).toBeLessThan(0.03);
        last = here;
      }
    }
    for (let degrees = 0; degrees < 360; degrees += 15) {
      let last = regionWeights(0, 0);
      for (let radius = 10; radius <= 6000; radius += 10) {
        const here = regionWeights(...polar(radius, degrees));
        for (const id of IDS) expect(Math.abs(here[id] - last[id])).toBeLessThan(0.03);
        last = here;
      }
    }
  });
});
