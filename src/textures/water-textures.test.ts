import { describe, expect, it } from 'vitest';
import { SEA_STATES } from '../sea/waves';
import { SEA_RAMPS } from './palette';
import { RIPPLE_MEAN, WATER_LAYERS, WATER_SIZE, WATER_TEXTURE_BYTES, generateWaterData } from './water-textures';

/** Orçamento da textura da água (spec 005), com mipmaps. */
const WATER_TEXTURE_BUDGET = 1024 * 1024;

const data = generateWaterData();
const layerBytes = WATER_SIZE * WATER_SIZE * 4;
const texel = (layer: number, x: number, y: number, channel: number) => data[layer * layerBytes + (y * WATER_SIZE + x) * 4 + channel];

describe('textura da água', () => {
  it('cabe no orçamento de 1 MiB', () => {
    expect(data.length).toBe(layerBytes * WATER_LAYERS.length);
    expect(WATER_TEXTURE_BYTES).toBeLessThanOrEqual(WATER_TEXTURE_BUDGET);
  });

  it('a camada da esteira não mexeu no desenho das marolas nem no da espuma', () => {
    let hash = 0x811c9dc5;
    for (let i = 0; i < 2 * layerBytes; i++) if (i % 4 !== 3) hash = Math.imul(hash ^ data[i], 0x01000193);
    expect(hash >>> 0).toBe(467144010);
  });

  it('o alfa é a rugosidade: marolas lisas por igual, espuma fosca e cristas da esteira ásperas', () => {
    const roughness = (layer: number) => Array.from({ length: WATER_SIZE ** 2 }, (_, i) => data[layer * layerBytes + i * 4 + 3] / 255);
    const [ripples, foam, wake] = [0, 1, 2].map(roughness);
    expect(new Set(ripples).size).toBe(1);
    expect(foam.every((value) => value > 2 * ripples[0])).toBe(true);
    expect(wake.reduce((a, b) => a + b) / wake.length).toBeGreaterThan(1.3 * ripples[0]);
  });

  it('é determinística', () => {
    expect(generateWaterData()).toEqual(data);
  });

  it('as normais cabem no círculo unitário e apontam para fora', () => {
    for (let i = 0; i < data.length; i += 4) {
      expect(Math.hypot(data[i] / 127.5 - 1, data[i + 1] / 127.5 - 1)).toBeLessThan(0.95);
    }
  });

  it.each(WATER_LAYERS.map(({ name }, layer) => ({ name, layer })))('$name repete sem emenda', ({ layer }) => {
    const step = (k: number, alongU: boolean) => {
      let sum = 0;
      for (let i = 0; i < WATER_SIZE; i++) {
        const next = (k + 1) % WATER_SIZE;
        sum += alongU ? Math.abs(texel(layer, k, i, 2) - texel(layer, next, i, 2)) : Math.abs(texel(layer, i, k, 2) - texel(layer, i, next, 2));
      }
      return sum / WATER_SIZE;
    };
    for (const alongU of [true, false]) {
      const inner = Array.from({ length: WATER_SIZE - 1 }, (_, k) => step(k, alongU));
      expect(step(WATER_SIZE - 1, alongU)).toBeLessThanOrEqual(Math.max(...inner) * 1.1);
    }
  });

  it('o limiar da espuma é uniforme: a cobertura é igual à quantidade pedida', () => {
    for (const amount of [0.1, 0.35, 0.8]) {
      let covered = 0;
      for (let y = 0; y < WATER_SIZE; y++) for (let x = 0; x < WATER_SIZE; x++) if (texel(1, x, y, 2) >= (1 - amount) * 255) covered++;
      expect(covered / WATER_SIZE ** 2).toBeCloseTo(amount, 1);
    }
  });

  it('as marolas têm a altura média descontada no shader', () => {
    let sum = 0;
    for (let i = 2; i < layerBytes; i += 4) sum += data[i];
    expect(sum / WATER_SIZE ** 2 / 255).toBeCloseTo(RIPPLE_MEAN, 2);
  });

  it('cada estado de mar tem a sua rampa, do vale escuro à crista clara', () => {
    const luma = ([r, g, b]: readonly number[]) => 0.3 * r + 0.6 * g + 0.1 * b;
    for (const { id } of SEA_STATES) {
      const ramp = SEA_RAMPS[id];
      expect(luma(ramp.shadow), id).toBeLessThan(luma(ramp.base));
      expect(luma(ramp.base), id).toBeLessThan(luma(ramp.light));
    }
    expect(luma(SEA_RAMPS.coast.base)).toBeGreaterThan(luma(SEA_RAMPS.open.base));
    expect(luma(SEA_RAMPS.open.base)).toBeGreaterThan(luma(SEA_RAMPS.storm.base));
  });
});
