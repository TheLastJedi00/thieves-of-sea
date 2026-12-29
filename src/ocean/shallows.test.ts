import { describe, expect, it } from 'vitest';
import { regionWeights } from '../climate/regions';
import { REGION_IDS, regionAt } from '../world/map';
import { ISLANDS } from '../world/islands';
import { REGION_WATER, SHALLOWS_GLSL, SHALLOW_STOPS, WATER_BLEND, shallowRamp } from './shallows';
import { createWaterUniforms, updateWaterUniforms } from './water-material';

const luminance = ([r, g, b]: readonly number[]) => 0.3 * r + 0.59 * g + 0.11 * b;

describe('cor do baixio', () => {
  it('vai da beira ao mar aberto sem voltar nem saltar', () => {
    expect([0, ...SHALLOW_STOPS, 40].map(shallowRamp)).toEqual([0, 0, 1, 2, 3, 3]);
    for (let depth = 0; depth < 14; depth += 0.1) {
      const step = shallowRamp(depth + 0.1) - shallowRamp(depth);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(0.05);
    }
  });

  it('é clara na beira e escura no fim, em toda região, e a das Palmeiras é a mais clara', () => {
    for (const id of REGION_IDS) {
      const { shadow, base, light } = REGION_WATER[id].ramp;
      expect(luminance(shadow)).toBeLessThan(luminance(base));
      expect(luminance(base)).toBeLessThan(luminance(light));
      expect(luminance(base)).toBeLessThanOrEqual(luminance(REGION_WATER.palms.ramp.base));
    }
  });

  it('muda de uma região para outra em 300 m, e cada ilha fica com a da sua', () => {
    // A fronteira entre Palmeiras e Brasas é x = 0, ao sul.
    expect(regionWeights(0, 3000, WATER_BLEND)).toMatchObject({ palms: expect.closeTo(0.5, 9), embers: expect.closeTo(0.5, 9) });
    for (const side of [-150, 150]) expect(regionWeights(side, 3000, WATER_BLEND)[regionAt(side, 3000)]).toBeCloseTo(1, 9);
    for (const { name, region, x, z } of ISLANDS) expect(regionWeights(x, z, WATER_BLEND)[region], name).toBeGreaterThan(0.5);
  });

  it('o shader tem uma coluna por região, com os mesmos pontos da rampa', () => {
    for (const tone of ['SHADOWS', 'BASES', 'LIGHTS']) expect(SHALLOWS_GLSL.match(new RegExp(`SHALLOW_${tone} = mat4x3\\(([^)]+)\\)`))![1].split(',')).toHaveLength(12);
    const [from, length] = [...SHALLOWS_GLSL.match(/depth - vec3\(([^)]+)\)\) \/ vec3\(([^)]+)\)/)!].slice(1).map((list) => list.split(',').map(Number));
    expect(from).toEqual(SHALLOW_STOPS.slice(0, 3));
    expect(from.map((at, i) => at + length[i])).toEqual(SHALLOW_STOPS.slice(1));
  });

  it('a água fica opaca aos 8 m nas Palmeiras com mar de Litoral, e antes disso com mar agitado', () => {
    const uniforms = createWaterUniforms();
    const opaque = (mix: { coast: number; open: number; storm: number }, x: number, z: number) => {
      updateWaterUniforms(uniforms, { heading: 0, mix, ash: 0 }, 0, x, z);
      return uniforms.waterOpaqueDepth.value;
    };
    expect(opaque({ coast: 1, open: 0, storm: 0 }, -3464, 2000)).toBeCloseTo(8, 9);
    expect(opaque({ coast: 0, open: 0, storm: 1 }, -3464, 2000)).toBeCloseTo(4.8, 9);
    // Nas outras regiões, como antes da costa.
    for (const [x, z] of [[3464, 2000], [0, -4000]]) {
      expect(opaque({ coast: 1, open: 0, storm: 0 }, x, z)).toBeCloseTo(5, 9);
      expect(opaque({ coast: 0, open: 0, storm: 1 }, x, z)).toBeCloseTo(3, 9);
    }
  });
});
