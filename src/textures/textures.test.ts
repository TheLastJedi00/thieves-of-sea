import { ShaderLib } from 'three';
import { describe, expect, it } from 'vitest';
import { EMBLEM_LAYER } from './emblem-art';
import { FOLK } from './folk-art';
import { heightToNormals } from './normal-map';
import { PixelArt, Rng, hex, organicField, shiftRGB, type Material } from './pixel-art';
import { createSurfaceMaterial } from './surface-material';
import { arrayTextureBytes, generateSurfaceData, getSurfaceTextures, repaint } from './surface-textures';
import { WARES } from './wares-art';
import { DECALS, LAYER_SIZE, SURFACES, TEXELS_PER_METER, decalSize, drawSurface, surfaceLayer } from './surfaces';

/** Orçamento de memória das texturas (spec 004): cor + normais, com mipmaps. */
const TEXTURE_BUDGET = 4 * 1024 * 1024;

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

describe('primitivas pictóricas', () => {
  const oak: Material = { shadow: hex('#231712'), base: hex('#744729'), light: hex('#b88052') };
  /** Relação azul/vermelho: sobe quando a cor perde saturação rumo ao pergaminho. */
  const blueRatio = ([r, , b]: readonly number[]) => b / r;

  it('shiftRGB interpola até os extremos da rampa e muda o matiz, não só o brilho', () => {
    expect(shiftRGB(oak.base, 0, oak)).toEqual(oak.base);
    expect(shiftRGB(oak.base, 1, oak)).toEqual(oak.light);
    expect(shiftRGB(oak.base, -1, oak)).toEqual(oak.shadow);
    expect(shiftRGB(oak.base, 3, oak)).toEqual(oak.light);
    expect(blueRatio(shiftRGB(oak.base, 0.5, oak))).toBeGreaterThan(blueRatio(oak.base) + 0.03);
    expect(blueRatio(shiftRGB(oak.base, -0.9, oak))).toBeGreaterThan(blueRatio(oak.base) + 0.03);
  });

  it('o campo orgânico repete sem emenda e varia aos poucos', () => {
    const field = organicField(new Rng(5), 128, 24, 4);
    let largestStep = 0;
    for (let y = 0; y < 128; y += 3) {
      for (let x = 0; x < 128; x++) {
        expect(field(x + 128, y - 128)).toBeCloseTo(field(x, y));
        expect(Math.abs(field(x, y))).toBeLessThanOrEqual(1);
        largestStep = Math.max(largestStep, Math.abs(field(x + 1, y) - field(x, y)));
      }
    }
    expect(largestStep).toBeLessThan(0.2);
  });

  it('veios e manchas respeitam o recorte', () => {
    const art = new PixelArt(32);
    art.fill({ color: oak.base });
    const clip = { x: 8, y: 8, w: 12, h: 6 };
    const rng = new Rng(9);
    art.vein(rng, { x: 0, y: 10, length: 32, vertical: false, sway: 6 }, -0.5, oak, clip);
    art.cluster(rng, 10, 9, 8, 8, 0.5, oak, clip);
    let changed = 0;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const same = art.getColor(x, y).every((c, i) => c === oak.base[i]);
        if (x < 8 || x >= 20 || y < 8 || y >= 14) expect(same).toBe(true);
        else if (!same) changed++;
      }
    }
    expect(changed).toBeGreaterThan(10);
  });

  it('o chanfro sobe em degraus para dentro, com luz em cima e sombra embaixo', () => {
    const art = new PixelArt(16);
    art.fill({ color: oak.base });
    art.bevel(2, 2, 10, 8, [0.3, 0.7, 1], oak);
    expect([2, 3, 4, 7].map((x) => art.getHeight(x, 6))).toEqual([0.3, 0.7, 1, 1].map(Math.fround));
    expect(art.getColor(6, 9)[0]).toBeGreaterThan(oak.base[0]);
    expect(art.getColor(6, 2)[0]).toBeLessThan(oak.base[0]);
  });

  it('a oclusão escurece mais junto à borda, sem tocar o retângulo por fora', () => {
    const art = new PixelArt(16);
    art.fill({ color: oak.base });
    art.ao(5, 5, 5, 5, [-0.6, -0.3], oak);
    expect(art.getColor(5, 7)).toEqual(oak.base);
    expect(art.getColor(4, 7)[0]).toBeLessThan(art.getColor(3, 7)[0]);
    expect(art.getColor(3, 7)[0]).toBeLessThan(oak.base[0]);
    expect(art.getColor(2, 7)).toEqual(oak.base);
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

/** O catálogo com as camadas das pessoas e dos postos já pintadas. */
const PAINTED = SURFACES.map((def) => [FOLK, WARES, EMBLEM_LAYER].find(({ name }) => name === def.name) ?? def);
const ATLASES_APART = new Set<string>([FOLK.name, WARES.name, EMBLEM_LAYER.name]);

describe('catálogo de superfícies', () => {
  const data = generateSurfaceData();

  it('tem uma camada 128 × 128 por superfície, com nomes únicos', () => {
    expect(LAYER_SIZE).toBe(128);
    expect(data.size).toBe(LAYER_SIZE);
    expect(data.layers).toBe(SURFACES.length);
    expect(data.color.length).toBe(LAYER_SIZE * LAYER_SIZE * 4 * SURFACES.length);
    expect(data.normal.length).toBe(data.color.length);
    expect(new Set(SURFACES.map((s) => s.name)).size).toBe(SURFACES.length);
    SURFACES.forEach((s, i) => expect(surfaceLayer(s.name)).toBe(i));
  });

  it('usa 64 texels por metro (camada de 2 m)', () => {
    expect(TEXELS_PER_METER).toBe(64);
    expect(LAYER_SIZE / TEXELS_PER_METER).toBe(2);
  });

  it('gera normais normalizadas e voltadas para fora', () => {
    const wrong: number[] = [];
    for (let i = 0; i < data.normal.length; i += 4) {
      const x = data.normal[i] / 127.5 - 1;
      const y = data.normal[i + 1] / 127.5 - 1;
      const z = data.normal[i + 2] / 127.5 - 1;
      if (!(Math.abs(Math.hypot(x, y, z) - 1) < 0.02 && z > 0)) wrong.push(i / 4);
    }
    // Um só `expect`: são quase 300 mil pixels.
    expect(wrong).toEqual([]);
  });

  it('a camada das pessoas nasce lisa e é pintada por cima, sem tocar nas outras', () => {
    const { color, normal } = getSurfaceTextures();
    const pixels = color.image.data as Uint8Array;
    const at = surfaceLayer('folk') * LAYER_SIZE ** 2 * 4;
    const end = at + LAYER_SIZE ** 2 * 4;
    const versions = [color.version, normal.version];
    expect(pixels.every((value, i) => value === data.color[i])).toBe(true);
    repaint(FOLK);
    const painted = generateSurfaceData([FOLK]).color;
    expect(pixels.every((value, i) => value === (i < at || i >= end ? data.color[i] : painted[i - at]))).toBe(true);
    expect([color.version, normal.version]).toEqual(versions.map((version) => version + 1));
  });

  it('é determinístico', () => {
    const again = generateSurfaceData();
    expect(again.color).toEqual(data.color);
    expect(again.normal).toEqual(data.normal);
  });

  it('cada superfície tem relevo e alguma variação de cor', () => {
    for (const def of PAINTED) {
      const art = drawSurface(def);
      const heights = new Set(art.height);
      const colors = new Set<number>();
      for (let i = 0; i < art.color.length; i += 4) colors.add((art.color[i] << 16) | (art.color[i + 1] << 8) | art.color[i + 2]);
      expect(heights.size, def.name).toBeGreaterThan(1);
      expect(colors.size, def.name).toBeGreaterThan(4);
    }
  });

  it('camadas tingidas pelo vértice são claras e neutro-quentes', () => {
    for (const name of ['hullPaint', 'trim', 'cloth', 'ornament'] as const) {
      const { color } = drawSurface(SURFACES[surfaceLayer(name)]);
      const mean = [0, 1, 2].map((channel) => {
        let sum = 0;
        for (let i = channel; i < color.length; i += 4) sum += color[i];
        return sum / (color.length / 4);
      });
      expect(mean[2], name).toBeGreaterThan(150);
      expect(mean[0], name).toBeGreaterThanOrEqual(mean[1]);
      expect(mean[1], name).toBeGreaterThanOrEqual(mean[2]);
      expect(mean[0] - mean[2], name).toBeLessThan(40);
    }
  });

  it('só o vidro é translúcido: até 35% de opacidade, em grade de chumbo opaca', () => {
    for (const def of SURFACES) {
      const { color } = drawSurface(def);
      const alphas = Array.from({ length: color.length / 4 }, (_, i) => color[i * 4 + 3]);
      const clear = alphas.filter((a) => a < 255);
      if (def.name !== 'glass') {
        expect(clear.length, def.name).toBe(0);
        continue;
      }
      expect(Math.max(...clear)).toBeLessThanOrEqual(0.35 * 255);
      expect(clear.length / alphas.length).toBeGreaterThan(0.6);
      expect(clear.length / alphas.length).toBeLessThan(0.9);
    }
  });

  it('todo decalque tem desenho e relevo próprios', () => {
    for (const [name, decal] of Object.entries(DECALS)) {
      const art = drawSurface(PAINTED[surfaceLayer(decal.surface)]);
      const colors = new Set<string>();
      const heights = new Set<number>();
      for (let y = decal.y; y < decal.y + decal.h; y++) {
        for (let x = decal.x; x < decal.x + decal.w; x++) {
          colors.add(art.getColor(x, y).join());
          heights.add(art.getHeight(x, y));
        }
      }
      expect(colors.size, name).toBeGreaterThan(8);
      expect(heights.size, name).toBeGreaterThan(2);
    }
  });

  it('as frestas do costado caem a cada 0,25 m, com a borda de baixo da tábua sobressaindo', () => {
    const plank = 0.25 * TEXELS_PER_METER;
    for (const name of ['hullPlanks', 'hullPaint', 'hullTar'] as const) {
      const art = drawSurface(SURFACES[surfaceLayer(name)]);
      const rowHeight = Array.from({ length: LAYER_SIZE }, (_, y) => {
        let sum = 0;
        for (let x = 0; x < LAYER_SIZE; x++) sum += art.getHeight(x, y);
        return sum / LAYER_SIZE;
      });
      for (let y = 0; y < LAYER_SIZE; y += plank) {
        const rows = rowHeight.slice(y, y + plank);
        expect(rows.indexOf(Math.min(...rows)), name).toBe(plank - 1);
        expect(rows.indexOf(Math.max(...rows)), name).toBeLessThanOrEqual(2);
      }
    }
  });

  it('as camadas repetidas não têm emenda visível', () => {
    const atlases = new Set<string>([...Object.values(DECALS).map((d) => d.surface), ...ATLASES_APART]);
    for (const def of SURFACES.filter((s) => !atlases.has(s.name))) {
      const art = drawSurface(def);
      /** Diferença média de cor entre a linha (ou coluna) k e a seguinte. */
      const step = (k: number, alongU: boolean) => {
        let sum = 0;
        for (let i = 0; i < LAYER_SIZE; i++) {
          const a = alongU ? art.getColor(k, i) : art.getColor(i, k);
          const b = alongU ? art.getColor(k + 1, i) : art.getColor(i, k + 1);
          sum += Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
        }
        return sum / LAYER_SIZE;
      };
      for (const alongU of [true, false]) {
        const inner = Array.from({ length: LAYER_SIZE - 1 }, (_, k) => step(k, alongU));
        expect(step(LAYER_SIZE - 1, alongU), `${def.name} em ${alongU ? 'u' : 'v'}`).toBeLessThanOrEqual(Math.max(...inner) * 1.25);
      }
    }
  });

  it('decalques cabem na camada e têm tamanho pela densidade', () => {
    for (const [name, decal] of Object.entries(DECALS)) {
      expect(decal.x + decal.w, name).toBeLessThanOrEqual(LAYER_SIZE);
      expect(decal.y + decal.h, name).toBeLessThanOrEqual(LAYER_SIZE);
      expect(surfaceLayer(decal.surface)).toBeGreaterThanOrEqual(0);
    }
    expect(decalSize(DECALS.bunkTop)).toEqual({ width: 0.75, height: 1.875 });
    expect(decalSize(DECALS.barrelTop)).toEqual({ width: 0.5, height: 0.5 });
  });

  it('decalques da mesma camada não se sobrepõem', () => {
    const decals = Object.entries(DECALS);
    for (const [i, [nameA, a]] of decals.entries()) {
      for (const [nameB, b] of decals.slice(i + 1)) {
        if (a.surface !== b.surface) continue;
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        expect(apart, `${nameA} × ${nameB}`).toBe(true);
      }
    }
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
