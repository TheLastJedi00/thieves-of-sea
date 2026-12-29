import { describe, expect, it } from 'vitest';
import { REGION_LOOKS } from '../islands/soil-looks';
import { CLIFF_BEDS } from './crag-art';
import { CRAG_DECALS, CRAG_SURFACES } from './crag-surfaces';
import { CUTOUT, coverage, cutAlpha, cutoutLevels } from './foliage-art';
import { ISLAND_DECALS, ISLAND_SURFACES } from './island-surfaces';
import { IslandTextures, islandLayer } from './island-textures';
import type { PixelArt, Rect } from './pixel-art';
import { arrayTextureBytes, generateSurfaceData } from './surface-textures';
import { LAYER_SIZE, drawSurface } from './surfaces';

const WHOLE: Rect = { x: 0, y: 0, w: LAYER_SIZE, h: LAYER_SIZE };
const arts = Object.fromEntries(CRAG_SURFACES.map((s) => [s.name, drawSurface(s)])) as Record<(typeof CRAG_SURFACES)[number]['name'], PixelArt>;
const GROUNDS = ['cliffRock', 'rockTop', 'heath'] as const;
const mean = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;

/** FNV-1a, para comparar imagens sem guardá-las. */
const hash = (bytes: Uint8Array): string => {
  let h = 0x811c9dc5;
  for (const byte of bytes) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
  return h.toString(16);
};

/** Diferença média de cor entre a linha (ou coluna) k do recorte e a seguinte, dando a volta nele. */
const step = (art: PixelArt, cut: Rect, k: number, alongU: boolean): number => {
  const at = (along: number, i: number) => (alongU ? art.getColor(cut.x + (along % cut.w), cut.y + i) : art.getColor(cut.x + i, cut.y + (along % cut.h)));
  return mean(Array.from({ length: alongU ? cut.h : cut.w }, (_, i) => at(k, i).reduce((sum, c, channel) => sum + Math.abs(c - at(k + 1, i)[channel]), 0)));
};

/** A emenda não muda mais que a maior troca de dentro do desenho. */
const expectSeamless = (art: PixelArt, cut: Rect, name: string, slack: number): void => {
  for (const alongU of [true, false]) {
    const last = (alongU ? cut.w : cut.h) - 1;
    const inner = Array.from({ length: last }, (_, k) => step(art, cut, k, alongU));
    expect(step(art, cut, last, alongU), `${name} em ${alongU ? 'u' : 'v'}`).toBeLessThanOrEqual(Math.max(...inner) * slack);
  }
};

describe('superfícies dos Rochedos', () => {
  it('não mudam as camadas comuns das ilhas, byte a byte', () => {
    // Mudou o desenho de uma camada comum de propósito? Atualize os dois valores.
    const { color, normal } = generateSurfaceData(ISLAND_SURFACES);
    expect([hash(color), hash(normal)]).toEqual(['495174f', '150483ba']);
  });

  it('são quatro, somam até 0,75 MiB e entram e saem com a região', () => {
    expect(CRAG_SURFACES.map((s) => s.name)).toEqual(['cliffRock', 'rockTop', 'heath', 'northAtlas']);
    const textures = new IslandTextures();
    const base = textures.bytes;
    textures.setRegions(['crags']);
    expect(textures.bytes - base).toBe(arrayTextureBytes(LAYER_SIZE, 4) * 2);
    expect(textures.bytes - base).toBeLessThanOrEqual(0.75 * 1024 * 1024);
    for (const { name } of CRAG_SURFACES) expect(textures.surfaces[textures.uniforms.islandLayers.value[islandLayer(name)].w]).toBe(name);
    textures.setRegions(['palms']);
    expect(textures.bytes).toBe(base);
    textures.dispose();
  });

  it('são determinísticas', () => {
    for (const def of CRAG_SURFACES) expect(hash(drawSurface(def).color), def.name).toBe(hash(arts[def.name].color));
  });

  it('dão desenho às três classes de solo da região', () => {
    const { soils } = REGION_LOOKS.crags;
    expect([soils.cliff, soils.slab, soils.heath].map((soil) => soil?.surface)).toEqual(GROUNDS);
  });

  it('as lâminas do paredão têm de 6 a 20 px e fecham a camada', () => {
    expect(CLIFF_BEDS.reduce((sum: number, h) => sum + h, 0)).toBe(LAYER_SIZE);
    expect(Math.min(...CLIFF_BEDS)).toBeGreaterThanOrEqual(6);
    expect(Math.max(...CLIFF_BEDS)).toBeLessThanOrEqual(20);
  });

  it('os solos são opacos, repetem sem emenda e não têm lado claro nem escuro', () => {
    for (const name of GROUNDS) {
      const art = arts[name];
      expect(cutAlpha(art, WHOLE).every((a) => a === 1), name).toBe(true);
      expectSeamless(art, WHOLE, name, 1.1);
      const blocks: number[] = [];
      for (let y = 0; y < LAYER_SIZE; y += 32) {
        for (let x = 0; x < LAYER_SIZE; x += 32) blocks.push(mean(Array.from({ length: 32 * 32 }, (_, i) => mean(art.getColor(x + (i % 32), y + Math.floor(i / 32))))));
      }
      for (const block of blocks) expect(Math.abs(block / mean(blocks) - 1), name).toBeLessThan(0.1);
    }
  });

  it('o paredão é claro e neutro-quente, para aceitar a tinta das camadas, do líquen, do musgo e da água', () => {
    const [r, g, b] = [0, 1, 2].map((channel) => mean(Array.from({ length: LAYER_SIZE ** 2 }, (_, i) => arts.cliffRock.color[i * 4 + channel])));
    expect(b).toBeGreaterThan(135);
    expect(r).toBeGreaterThanOrEqual(g);
    expect(g).toBeGreaterThanOrEqual(b);
    expect(r - b).toBeLessThan(20);
  });
});

describe('recortes do norte', () => {
  const decals = Object.entries(CRAG_DECALS) as [keyof typeof CRAG_DECALS, Rect][];
  const atlas = arts.northAtlas;
  const cutouts = decals.filter(([, d]) => cutAlpha(atlas, d).some((a) => a < 1));

  it('estão em ISLAND_DECALS, em múltiplos de 16 px e sem se sobrepor', () => {
    expect(ISLAND_DECALS).toMatchObject(CRAG_DECALS);
    for (const [i, [nameA, a]] of decals.entries()) {
      for (const side of [a.x, a.y, a.w, a.h]) expect(side % 16, nameA).toBe(0);
      expect(Math.max(a.x + a.w, a.y + a.h), nameA).toBeLessThanOrEqual(LAYER_SIZE);
      for (const [nameB, b] of decals.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${nameA} × ${nameB}`).toBe(true);
    }
  });

  it('plantas, asa e nadadeira são vazadas, com alfa nítido; as peles e a casca, inteiras', () => {
    expect(cutouts.map(([name]) => name).sort()).toEqual(['pineBranch', 'pineCrown', 'pineFar', 'moorHeather', 'heathTuft', 'kelp', 'cormorantWing', 'sealFlipper'].sort());
    for (const [name, d] of cutouts) {
      const alpha = cutAlpha(atlas, d);
      expect(alpha.every((a) => a === 1 || a <= CUTOUT - 0.03), name).toBe(true);
      const shown = coverage(alpha, d.w, d.h, 0);
      expect(shown, name).toBeGreaterThan(0.2);
      expect(shown, name).toBeLessThan(0.9);
    }
  });

  it('nos mipmaps, nada some nem vira um retângulo cheio', () => {
    for (const [name, d] of cutouts) {
      const alpha = cutAlpha(atlas, d);
      for (const level of cutoutLevels(d)) {
        const far = coverage(alpha, d.w, d.h, level) / coverage(alpha, d.w, d.h, 0);
        expect(far, `${name}, nível ${level}`).toBeGreaterThan(0.7);
        expect(far, `${name}, nível ${level}`).toBeLessThan(1.45);
      }
    }
  });

  it('a casca do pinheiro casa na emenda', () => expectSeamless(atlas, CRAG_DECALS.pineBark, 'pineBark', 1.25));
});
