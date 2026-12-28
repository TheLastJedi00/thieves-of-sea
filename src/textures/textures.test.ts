import { ShaderLib } from 'three';
import { describe, expect, it } from 'vitest';
import { heightToNormals } from './normal-map';
import { PixelArt, Rng } from './pixel-art';
import { createSurfaceMaterial } from './surface-material';
import { arrayTextureBytes, generateSurfaceData, getSurfaceTextures } from './surface-textures';
import { DECALS, LAYER_SIZE, SURFACES, TEXELS_PER_METER, decalSize, drawSurface, surfaceLayer } from './surfaces';

/** Orçamento de memória das texturas (spec 002): cor + normais, com mipmaps. */
const TEXTURE_BUDGET = 1024 * 1024;

describe('PixelArt', () => {
  it('dá a volta nas bordas', () => {
    const art = new PixelArt(8);
    art.pixel(-1, 9, { color: [10, 20, 30], height: 0.5 });
    expect(art.getColor(7, 1)).toEqual([10, 20, 30]);
    expect(art.getHeight(7, 1)).toBe(0.5);
  });

  it('é determinístico pela semente', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    expect(Array.from({ length: 5 }, () => a.next())).toEqual(Array.from({ length: 5 }, () => b.next()));
  });
});

describe('heightToNormals', () => {
  it('gera normal para cima em superfície plana e inclina nos degraus', () => {
    const size = 8;
    const height = new Float32Array(size * size);
    const flat = heightToNormals(height, size, 1);
    expect([flat[0], flat[1], flat[2]]).toEqual([128, 128, 255]);

    // Metade direita mais alta: à esquerda do degrau, a normal aponta para -X (afastando-se da subida).
    for (let y = 0; y < size; y++) for (let x = 4; x < size; x++) height[y * size + x] = 1;
    const step = heightToNormals(height, size, 1);
    expect(step[(0 * size + 3) * 4]).toBeLessThan(128);
  });
});

describe('catálogo de superfícies', () => {
  const data = generateSurfaceData();

  it('tem uma camada 64 × 64 por superfície, com nomes únicos', () => {
    expect(data.size).toBe(LAYER_SIZE);
    expect(data.layers).toBe(SURFACES.length);
    expect(data.color.length).toBe(LAYER_SIZE * LAYER_SIZE * 4 * SURFACES.length);
    expect(data.normal.length).toBe(data.color.length);
    expect(new Set(SURFACES.map((s) => s.name)).size).toBe(SURFACES.length);
    SURFACES.forEach((s, i) => expect(surfaceLayer(s.name)).toBe(i));
  });

  it('usa 32 texels por metro (camada de 2 m)', () => {
    expect(TEXELS_PER_METER).toBe(32);
    expect(LAYER_SIZE / TEXELS_PER_METER).toBe(2);
  });

  it('gera normais normalizadas e voltadas para fora', () => {
    for (let i = 0; i < data.normal.length; i += 4) {
      const x = data.normal[i] / 127.5 - 1;
      const y = data.normal[i + 1] / 127.5 - 1;
      const z = data.normal[i + 2] / 127.5 - 1;
      expect(Math.abs(Math.hypot(x, y, z) - 1)).toBeLessThan(0.02);
      expect(z).toBeGreaterThan(0);
    }
  });

  it('é determinístico', () => {
    const again = generateSurfaceData();
    expect(again.color).toEqual(data.color);
    expect(again.normal).toEqual(data.normal);
  });

  it('cada superfície tem relevo e alguma variação de cor', () => {
    for (const def of SURFACES) {
      const art = drawSurface(def);
      const heights = new Set(art.height);
      const colors = new Set<number>();
      for (let i = 0; i < art.color.length; i += 4) colors.add((art.color[i] << 16) | (art.color[i + 1] << 8) | art.color[i + 2]);
      expect(heights.size, def.name).toBeGreaterThan(1);
      expect(colors.size, def.name).toBeGreaterThan(4);
    }
  });

  it('decalques cabem na camada e têm tamanho pela densidade', () => {
    for (const [name, decal] of Object.entries(DECALS)) {
      expect(decal.x + decal.w, name).toBeLessThanOrEqual(LAYER_SIZE);
      expect(decal.y + decal.h, name).toBeLessThanOrEqual(LAYER_SIZE);
      expect(surfaceLayer(decal.surface)).toBeGreaterThanOrEqual(0);
    }
    expect(decalSize(DECALS.galleryWindow)).toEqual({ width: 0.75, height: 1 });
  });
});

describe('texturas e material', () => {
  it(`respeitam o orçamento de ${TEXTURE_BUDGET / 1024} KiB`, () => {
    const textures = getSurfaceTextures();
    expect(textures.bytes).toBe(arrayTextureBytes(LAYER_SIZE, SURFACES.length) * 2);
    expect(textures.bytes).toBeLessThanOrEqual(TEXTURE_BUDGET);
    console.info(`Texturas: ${(textures.bytes / 1024).toFixed(0)} KiB em ${SURFACES.length} camadas`);
  });

  it('são compartilhadas', () => {
    expect(getSurfaceTextures()).toBe(getSurfaceTextures());
  });

  it('o material injeta a texture array e o normal map no shader Lambert', () => {
    const material = createSurfaceMaterial();
    const shader = {
      uniforms: {},
      vertexShader: ShaderLib.lambert.vertexShader,
      fragmentShader: ShaderLib.lambert.fragmentShader,
    };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain('attribute vec2 surfaceUv');
    expect(shader.vertexShader).toContain('vSurfaceLayer = surfaceLayer');
    expect(shader.fragmentShader).toContain('sampler2DArray surfaceColorMap');
    expect(shader.fragmentShader).not.toContain('#include <map_fragment>');
    expect(shader.fragmentShader).not.toContain('#include <normal_fragment_maps>');
    expect(Object.keys(shader.uniforms)).toEqual(
      expect.arrayContaining(['surfaceColorMap', 'surfaceNormalMap', 'surfaceNormalScale', 'surfaceUvScale']),
    );
    expect(material.vertexColors).toBe(true);
    expect(material.flatShading).toBe(false);
  });
});
