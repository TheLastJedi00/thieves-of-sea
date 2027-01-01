import { describe, expect, it } from 'vitest';
import { finish } from '../world/work-queue';
import { expectSeamless, hash, mean } from './art-suite';
import { OUTPOST_SURFACES, OUTPOST_TEXTURE_BYTES, OutpostTextures } from './outpost-surfaces';
import { arrayTextureBytes, generateSurfaceData } from './surface-textures';
import { LAYER_SIZE, SURFACES, drawSurface } from './surfaces';
import { WARES, WARES_DECALS, WARES_RESERVED } from './wares-art';

describe('texturas dos postos', () => {
  it('cabem em 0,5 MiB, e o catálogo dos navios, em 24 camadas e 4 MiB', () => {
    expect(OUTPOST_SURFACES.map(({ name }) => name)).toEqual(['thatch', 'outpostWall', 'roofTile']);
    expect(OUTPOST_TEXTURE_BYTES).toBeLessThanOrEqual(512 * 1024);
    expect(SURFACES.length).toBeLessThanOrEqual(24);
    expect(arrayTextureBytes(LAYER_SIZE, SURFACES.length) * 2).toBeLessThanOrEqual(4 * 1024 * 1024);
  });

  it('têm nome próprio, relevo e variação de cor, e não mudam de uma vez para a outra', () => {
    expect(SURFACES.map(({ name }) => name as string)).not.toEqual(expect.arrayContaining(OUTPOST_SURFACES.map(({ name }) => name)));
    for (const def of [...OUTPOST_SURFACES, WARES]) {
      const [a, b] = [drawSurface(def), drawSurface(def)];
      expect(hash(a.color), def.name).toBe(hash(b.color));
      expect(new Set(a.height).size, def.name).toBeGreaterThan(8);
      expect(a.height.every(Number.isFinite), def.name).toBe(true);
    }
  });

  it('repetem sem emenda e são claras, para a tinta fazer as quatro regiões', () => {
    for (const def of OUTPOST_SURFACES) {
      const art = drawSurface(def);
      expectSeamless(art, { x: 0, y: 0, w: LAYER_SIZE, h: LAYER_SIZE }, def.name);
      const [r, g, b] = [0, 1, 2].map((channel) => mean(Array.from({ length: LAYER_SIZE ** 2 }, (_, i) => art.color[4 * i + channel])));
      expect(r, def.name).toBeGreaterThan(140);
      expect(r, def.name).toBeGreaterThanOrEqual(g);
      expect(g, def.name).toBeGreaterThanOrEqual(b);
    }
  });

  it('o desenho em fatias dá os mesmos pixels, com uma superfície por fatia', () => {
    const textures = new OutpostTextures();
    const work = textures.draw();
    let slices = 0;
    while (!work.next().done) slices++;
    expect(slices).toBe(OUTPOST_SURFACES.length);
    const { color, normal } = generateSurfaceData(OUTPOST_SURFACES);
    expect(hash(textures.color.image.data as Uint8Array)).toBe(hash(color));
    expect(hash(textures.normal.image.data as Uint8Array)).toBe(hash(normal));
    finish(textures.draw());
  });
});

describe('placas e mercadorias', () => {
  const art = drawSurface(WARES);
  const cuts = Object.entries(WARES_DECALS);

  it('cabem na camada, sem se sobrepor nem entrar no lugar reservado aos tesouros', () => {
    const taken = new Uint8Array(LAYER_SIZE ** 2);
    for (const [name, { x, y, w, h }] of [...cuts, ['reservado', WARES_RESERVED] as const]) {
      for (let j = y; j < y + h; j++) {
        for (let i = x; i < x + w; i++) {
          expect(i < LAYER_SIZE && j < LAYER_SIZE && taken[j * LAYER_SIZE + i] === 0, name).toBe(true);
          taken[j * LAYER_SIZE + i] = 1;
        }
      }
    }
    const { x, y, w, h } = WARES_RESERVED;
    const empty = art.getColor(x, y).join();
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) expect(art.getColor(i, j).join()).toBe(empty);
  });

  it('cada recorte tem desenho e relevo próprios', () => {
    for (const [name, { x, y, w, h }] of cuts) {
      const [colors, heights] = [new Set<string>(), new Set<number>()];
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) [colors.add(art.getColor(i, j).join()), heights.add(art.getHeight(i, j))];
      expect(colors.size, name).toBeGreaterThan(12);
      expect(heights.size, name).toBeGreaterThan(5);
    }
  });
});
