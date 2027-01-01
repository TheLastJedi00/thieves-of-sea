import { Color, Vector4, type DataArrayTexture } from 'three';
import { REGIONS, type RegionId } from '../world/map';
import { CRAG_SURFACES } from './crag-surfaces';
import { EMBER_SURFACES } from './ember-surfaces';
import { CUTOUT } from './foliage-art';
import { ISLAND_DECALS, ISLAND_SURFACES, type IslandDecalName } from './island-surfaces';
import type { Rect } from './pixel-art';
import { arrayTextureBytes, createArrayTexture, generateSurfaceData, type SurfaceData } from './surface-textures';
import { LAYER_SIZE, type SurfaceDef } from './surfaces';

/** Camadas que cada região pode somar às comuns. */
export const MAX_REGION_LAYERS = 4;

/** Superfícies só de uma região, na memória apenas com ilha dela por perto. */
export type RegionSurfaces = Readonly<Record<RegionId, readonly SurfaceDef[]>>;

/** Mar do Meio e Palmeiras usam só as comuns; as dos Rochedos entram aqui. */
export const REGION_SURFACES = {
  middle: [],
  palms: [],
  embers: EMBER_SURFACES,
  crags: CRAG_SURFACES,
} as const satisfies RegionSurfaces;

/** Conjunto de uma região: as superfícies comuns e as próprias. */
export const regionSurfaces = (region: RegionId): readonly SurfaceDef[] => [...ISLAND_SURFACES, ...REGION_SURFACES[region]];

export type IslandSurfaceName = (typeof ISLAND_SURFACES)[number]['name'] | (typeof REGION_SURFACES)[RegionId][number]['name'];

const REGION_IDS = Object.keys(REGIONS) as RegionId[];

/** Todas as superfícies, carregadas ou não, na ordem do número que a geometria guarda. */
const catalogOf = (regions: RegionSurfaces): readonly SurfaceDef[] => [...ISLAND_SURFACES, ...REGION_IDS.flatMap((id) => regions[id])];

const NUMBERS = new Map<string, number>(catalogOf(REGION_SURFACES).map((s, i) => [s.name, i]));

/**
 * Número fixo de uma superfície, que solo, peça e planta guardam. Não é a camada da textura: ela
 * muda com as regiões carregadas, e o shader a lê em `islandLayers[número].w`.
 */
export const islandLayer = (name: IslandSurfaceName): number => NUMBERS.get(name)!;

/** Cor média dos pixels desenhados de um recorte, em RGB linear, como a dos mipmaps. */
function meanColor(data: SurfaceData, layer: number, rect: Rect): Color {
  const [sum, texel] = [new Color(0, 0, 0), new Color()];
  let count = 0;
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    for (let x = rect.x; x < rect.x + rect.w; x++) {
      const i = ((layer * data.size + y) * data.size + x) * 4;
      if (data.color[i + 3] < CUTOUT * 255) continue;
      sum.add(texel.setRGB(data.color[i], data.color[i + 1], data.color[i + 2]).multiplyScalar(1 / 255).convertSRGBToLinear());
      count++;
    }
  }
  return sum.multiplyScalar(1 / count);
}

const WHOLE_LAYER: Rect = { x: 0, y: 0, w: LAYER_SIZE, h: LAYER_SIZE };
/** `islandLayers[n].w` de uma superfície fora da memória: o shader usa a cor média. */
export const NOT_LOADED = -1;

export interface IslandUniforms {
  readonly islandColorMap: { value: DataArrayTexture };
  readonly islandNormalMap: { value: DataArrayTexture };
  /** Por número de superfície: cor média linear (xyz) e camada da textura (w), ou `NOT_LOADED`. */
  readonly islandLayers: { value: Vector4[] };
}

/**
 * Texturas das ilhas, com as superfícies comuns e as das regiões por perto. Os materiais guardam
 * `uniforms`, que é sempre o mesmo objeto: trocar de região troca só o que está dentro dele.
 */
export class IslandTextures {
  readonly uniforms: IslandUniforms;
  private readonly catalog: readonly SurfaceDef[];
  /** Pixels de cada superfície, desenhados uma vez: remontar é só copiar. */
  private readonly drawn: readonly SurfaceData[];
  private loaded: readonly number[];

  constructor(private readonly regions: RegionSurfaces = REGION_SURFACES) {
    this.catalog = catalogOf(regions);
    this.drawn = this.catalog.map((def) => generateSurfaceData([def]));
    this.loaded = this.wanted([]);
    this.uniforms = {
      islandColorMap: { value: this.build('color') },
      islandNormalMap: { value: this.build('normal') },
      islandLayers: {
        value: this.drawn.map((data) => {
          const { r, g, b } = meanColor(data, 0, WHOLE_LAYER);
          return new Vector4(r, g, b, NOT_LOADED);
        }),
      },
    };
    this.placeLayers();
  }

  /** Superfícies na memória, na ordem das camadas. */
  get surfaces(): readonly string[] {
    return this.loaded.map((n) => this.catalog[n].name);
  }

  /** Memória de GPU das duas texturas, com mipmaps. */
  get bytes(): number {
    return arrayTextureBytes(LAYER_SIZE, this.loaded.length) * 2;
  }

  /**
   * Regiões com ilha por perto. Remonta as texturas e libera as antigas só se o conjunto de
   * superfícies mudar; diz se mudou.
   */
  setRegions(regions: Iterable<RegionId>): boolean {
    const wanted = this.wanted(regions);
    if (wanted.length === this.loaded.length && wanted.every((n, i) => n === this.loaded[i])) return false;
    this.dispose();
    this.loaded = wanted;
    this.uniforms.islandColorMap.value = this.build('color');
    this.uniforms.islandNormalMap.value = this.build('normal');
    this.placeLayers();
    return true;
  }

  /** Cor média linear de um recorte: a copa vista de longe, por exemplo. */
  decalMean(name: IslandDecalName): Color {
    const decal = ISLAND_DECALS[name];
    return meanColor(this.drawn[islandLayer(decal.surface)], 0, decal);
  }

  dispose(): void {
    this.uniforms.islandColorMap.value.dispose();
    this.uniforms.islandNormalMap.value.dispose();
  }

  /** Números das superfícies comuns e das regiões pedidas, em ordem crescente. */
  private wanted(regions: Iterable<RegionId>): number[] {
    const names = new Set([...ISLAND_SURFACES, ...[...regions].flatMap((id) => this.regions[id])].map((s) => s.name));
    return Array.from(this.catalog.keys()).filter((n) => names.has(this.catalog[n].name));
  }

  private build(kind: 'color' | 'normal'): DataArrayTexture {
    const layerBytes = LAYER_SIZE * LAYER_SIZE * 4;
    const data = new Uint8Array(layerBytes * this.loaded.length);
    this.loaded.forEach((n, layer) => data.set(this.drawn[n][kind], layer * layerBytes));
    return createArrayTexture(data, LAYER_SIZE, this.loaded.length, kind === 'color');
  }

  private placeLayers(): void {
    this.uniforms.islandLayers.value.forEach((entry, n) => (entry.w = this.loaded.indexOf(n)));
  }
}

/** Memória das texturas de dados das ilhas, em bytes: alturas, solo, janela da costa e modelos. */
export const ISLAND_DATA_BYTES = {
  /** 5 folhas: 257 × 257 alturas de 16 bits e 129 × 129 solos de 8 bits. */
  sheets: 5 * (257 ** 2 * 2 + 129 ** 2),
  /** 24 formas de 33 × 33 e 48 de 17 × 17, com um solo a cada dois nós, em fila numa textura de 256 de largura. */
  distant: 256 * (2 * Math.ceil((24 * 33 ** 2 + 48 * 17 ** 2) / 256) + Math.ceil((24 * 17 ** 2 + 48 * 9 ** 2) / 256)),
  /** Janela da costa: profundidade em 16 bits, distância em 128 × 128 e abrigo em 64 × 64, de 8 bits. */
  shore: 256 ** 2 * 2 + 128 ** 2 + 64 ** 2,
  /** Vértices dos modelos instanciados. */
  models: 60 * 1024,
} as const;

/** Teto das texturas comuns e de dados. As camadas de cada região têm o próprio, de 768 KiB. */
export const ISLAND_TEXTURE_BUDGET = 2 * 1024 * 1024;
