import type { DataArrayTexture } from 'three';
import { describe, expect, it } from 'vitest';
import type { RegionId } from '../world/map';
import { CRAG_DECALS } from './crag-surfaces';
import { EMBER_DECALS } from './ember-surfaces';
import { ISLAND_DECALS, ISLAND_SURFACES } from './island-surfaces';
import {
  ISLAND_DATA_BYTES,
  ISLAND_TEXTURE_BUDGET,
  IslandTextures,
  MAX_REGION_LAYERS,
  NOT_LOADED,
  REGION_SURFACES,
  islandLayer,
  regionSurfaces,
  type RegionSurfaces,
} from './island-textures';
import { arrayTextureBytes } from './surface-textures';
import { LAYER_SIZE, SURFACES, type SurfaceDef } from './surfaces';

const KIB = 1024;
const REGION_BUDGET = 768 * KIB;

/** Camada de uma cor só, no lugar das que as specs 014 e 015 vão trazer. */
const flat = (name: string, value: number): SurfaceDef => ({
  name,
  seed: 1,
  normalStrength: 1,
  draw: (art) => art.fill({ color: [value, value, value], height: 0.5 }),
});
const FAKE: RegionSurfaces = {
  middle: [],
  palms: [],
  embers: [flat('e0', 10), flat('e1', 20), flat('e2', 30), flat('e3', 40)],
  crags: [flat('c0', 50), flat('c1', 60)],
};
const BASE = ISLAND_SURFACES.length;

/** Primeiro byte de cor de cada camada da textura. */
const firstTexels = (texture: DataArrayTexture): number[] => {
  const { data, depth } = texture.image as { data: Uint8Array; depth: number };
  return Array.from({ length: depth }, (_, layer) => data[layer * LAYER_SIZE * LAYER_SIZE * 4]);
};

describe('conjunto por região', () => {
  it('soma até 4 camadas às comuns, com nomes únicos em todos os catálogos', () => {
    const names: string[] = [...SURFACES, ...ISLAND_SURFACES].map((s) => s.name);
    for (const region of Object.keys(REGION_SURFACES) as RegionId[]) {
      const own: readonly SurfaceDef[] = REGION_SURFACES[region];
      expect(own.length, region).toBeLessThanOrEqual(MAX_REGION_LAYERS);
      expect(regionSurfaces(region).slice(0, BASE)).toEqual([...ISLAND_SURFACES]);
      expect(regionSurfaces(region).slice(BASE)).toEqual([...own]);
      names.push(...own.map((s) => s.name));
    }
    expect(new Set(names).size).toBe(names.length);
    expect(arrayTextureBytes(LAYER_SIZE, MAX_REGION_LAYERS) * 2).toBeLessThanOrEqual(REGION_BUDGET);
  });

  it('o número da superfície segue a ordem do catálogo', () => {
    ISLAND_SURFACES.forEach((s, i) => expect(islandLayer(s.name)).toBe(i));
  });

  it('começa com as comuns e só remonta quando o conjunto muda', () => {
    const textures = new IslandTextures(FAKE);
    const base = textures.uniforms.islandColorMap.value;
    expect(textures.surfaces).toEqual(ISLAND_SURFACES.map((s) => s.name));
    expect(textures.setRegions(['middle', 'palms'])).toBe(false);
    expect(textures.uniforms.islandColorMap.value).toBe(base);

    expect(textures.setRegions(['crags', 'embers'])).toBe(true);
    const both = textures.uniforms.islandColorMap.value;
    expect(both).not.toBe(base);
    // A ordem em que as regiões chegam não importa.
    expect(textures.setRegions(new Set<RegionId>(['embers', 'palms', 'crags']))).toBe(false);
    expect(textures.uniforms.islandColorMap.value).toBe(both);
    expect(firstTexels(both).slice(BASE)).toEqual([10, 20, 30, 40, 50, 60]);
  });

  it('o número fica fixo e aponta para a camada certa, ou para a cor média', () => {
    const textures = new IslandTextures(FAKE);
    const slots = () => textures.uniforms.islandLayers.value.map((entry) => entry.w);
    const common = ISLAND_SURFACES.map((_, i) => i);
    expect(slots()).toEqual([...common, ...Array(6).fill(NOT_LOADED)]);

    textures.setRegions(['crags']);
    expect(slots()).toEqual([...common, ...Array(4).fill(NOT_LOADED), BASE, BASE + 1]);
    expect(firstTexels(textures.uniforms.islandColorMap.value).slice(BASE)).toEqual([50, 60]);
    // Fora da memória, a cor média continua lá.
    expect(textures.uniforms.islandLayers.value[BASE + 3].x).toBeCloseTo(((40 / 255 + 0.055) / 1.055) ** 2.4, 4);
  });

  it('50 idas e voltas não deixam textura para trás', () => {
    const textures = new IslandTextures(FAKE);
    const { uniforms } = textures;
    const alive = new Set<DataArrayTexture>();
    const track = () => {
      for (const texture of [uniforms.islandColorMap.value, uniforms.islandNormalMap.value]) {
        if (alive.has(texture)) continue;
        alive.add(texture);
        texture.addEventListener('dispose', () => alive.delete(texture));
      }
    };
    track();
    const start = textures.bytes;
    for (let k = 0; k < 50; k++) {
      for (const regions of [['embers'], ['embers', 'crags'], ['palms']] as RegionId[][]) {
        expect(textures.setRegions(regions)).toBe(true);
        track();
        expect(alive.size).toBe(2);
      }
    }
    expect(textures.uniforms).toBe(uniforms);
    expect(textures.bytes).toBe(start);
    textures.dispose();
    expect(alive.size).toBe(0);
  });
});

describe('texturas das ilhas', () => {
  const textures = new IslandTextures();

  it('o alfa do normal map fica livre, em 255', () => {
    const { data } = textures.uniforms.islandNormalMap.value.image as { data: Uint8Array };
    for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) throw new Error(`pixel ${i >> 2}`);
  });

  it('a cor média de cada camada ignora o vazio do recorte', () => {
    const color = (name: 'sand' | 'grass' | 'foliage') => textures.uniforms.islandLayers.value[islandLayer(name)];
    const [sand, grass] = [color('sand'), color('grass')];
    for (const { x, y, z } of textures.uniforms.islandLayers.value) for (const c of [x, y, z]) expect(c > 0 && c < 1).toBe(true);
    expect(sand.x).toBeGreaterThan(grass.x * 2);
    expect(grass.y).toBeGreaterThan(grass.x);
    const crown = textures.decalMean('treeCrown');
    expect(crown.g).toBeGreaterThan(crown.r * 1.5);
    for (const name of Object.keys(ISLAND_DECALS) as (keyof typeof ISLAND_DECALS)[]) expect(Number.isFinite(textures.decalMean(name).r), name).toBe(true);
  });

  it('cabem em 2 MiB, somadas as texturas de dados', () => {
    const data = Object.values(ISLAND_DATA_BYTES).reduce((sum, bytes) => sum + bytes, 0);
    expect(textures.bytes).toBe(arrayTextureBytes(LAYER_SIZE, BASE) * 2);
    expect(textures.bytes + data).toBeLessThanOrEqual(ISLAND_TEXTURE_BUDGET);
    const parts = Object.entries({ camadas: textures.bytes, ...ISLAND_DATA_BYTES }).map(([name, bytes]) => `${name} ${(bytes / KIB).toFixed(1)}`);
    console.info(`Ilhas: ${((textures.bytes + data) / KIB).toFixed(1)} KiB (${parts.join(', ')})`);
  });
});

describe('nomes dos recortes', () => {
  it('nenhuma região repete o de outra: um apagaria o outro', () => {
    const count = Object.keys(EMBER_DECALS).length + Object.keys(CRAG_DECALS).length;
    const regional = Object.values(ISLAND_DECALS).filter(({ surface }) => surface === 'scorched' || surface === 'northAtlas');
    expect(regional).toHaveLength(count);
  });
});
