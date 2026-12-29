import { describe, expect, it } from 'vitest';
import { expectSeamless, hash, mean } from './art-suite';
import { EMBER_SURFACES } from './ember-surfaces';
import { ISLAND_SURFACES } from './island-surfaces';
import { generateSurfaceData } from './surface-textures';
import { LAYER_SIZE, SURFACES, drawSurface, type SurfaceDef } from './surfaces';

type EmberName = (typeof EMBER_SURFACES)[number]['name'];
const surfaceNamed = (name: EmberName): SurfaceDef => EMBER_SURFACES.find((s) => s.name === name)!;
const WHOLE = { x: 0, y: 0, w: LAYER_SIZE, h: LAYER_SIZE };
/** Camadas que se repetem no chão. */
const GROUNDS: readonly EmberName[] = ['basalt', 'lavaFlow', 'cinder'];

describe('camadas das ilhas comuns', () => {
  it('continuam idênticas, byte a byte', () => {
    // Mudou o desenho de uma delas de propósito? Atualize os dois valores.
    const { color, normal } = generateSurfaceData(ISLAND_SURFACES);
    expect([hash(color), hash(normal)]).toEqual(['495174f', '150483ba']);
  });
});

describe('superfícies das Brasas', () => {
  it('são determinísticas, com relevo e variação de cor', () => {
    for (const def of EMBER_SURFACES) {
      const [a, b] = [drawSurface(def), drawSurface(def)];
      expect(hash(a.color), def.name).toBe(hash(b.color));
      expect(new Set(a.height).size, def.name).toBeGreaterThan(8);
      expect(a.height.every(Number.isFinite), def.name).toBe(true);
    }
  });

  it('os solos são opacos, sem emenda e sem lado claro nem escuro', () => {
    for (const name of GROUNDS) {
      const art = drawSurface(surfaceNamed(name));
      for (let i = 3; i < art.color.length; i += 4) if (art.color[i] !== 255) throw new Error(`${name} tem pixel transparente`);
      expectSeamless(art, WHOLE, name);
      const blocks: number[] = [];
      for (let y = 0; y < LAYER_SIZE; y += 32) {
        for (let x = 0; x < LAYER_SIZE; x += 32) blocks.push(mean(Array.from({ length: 32 * 32 }, (_, i) => mean(art.getColor(x + (i % 32), y + Math.floor(i / 32))))));
      }
      for (const block of blocks) expect(Math.abs(block / mean(blocks) - 1), name).toBeLessThan(0.12);
    }
  });

  it('a cinza é clara e neutra, para aceitar as quatro tintas', () => {
    const art = drawSurface(surfaceNamed('cinder'));
    const [r, g, b] = [0, 1, 2].map((channel) => mean(Array.from({ length: LAYER_SIZE ** 2 }, (_, i) => art.color[i * 4 + channel])));
    expect(b).toBeGreaterThan(170);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(20);
  });
});

describe('máscara de brilho', () => {
  /** Quanto cada pixel de uma camada não brilha. */
  const dullness = (def: SurfaceDef): Uint8Array => generateSurfaceData([def]).normal.filter((_, i) => i % 4 === 3);

  it('só existe em lavaFlow: nas outras camadas, o alfa do normal map é 255', () => {
    for (const def of [...SURFACES, ...ISLAND_SURFACES, ...EMBER_SURFACES] as SurfaceDef[]) {
      if (def.name !== 'lavaFlow') expect(dullness(def).every((a) => a === 255), def.name).toBe(true);
    }
  });

  it('acende o fundo das pregas e das fendas, e nunca o alto delas', () => {
    const def = surfaceNamed('lavaFlow');
    const [art, dull] = [drawSurface(def), dullness(def)];
    const lit = Array.from(dull.keys()).filter((i) => dull[i] < 255);
    // Crosta escura com linhas acesas: nem apagada nem uma chapa laranja.
    expect(lit.length / dull.length).toBeGreaterThan(0.2);
    expect(lit.length / dull.length).toBeLessThan(0.5);
    expect(Math.min(...dull)).toBe(0);
    const heights = Array.from(art.height);
    const crest = mean(heights.filter((_, i) => dull[i] === 255));
    expect(mean(lit.map((i) => heights[i]))).toBeLessThan(crest * 0.65);
    for (const i of lit) if (dull[i] < 128) expect(heights[i]).toBeLessThan(crest * 0.5);
  });
});
