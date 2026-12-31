import {
  DataArrayTexture,
  NearestFilter,
  NearestMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
} from 'three';
import { heightToNormals } from './normal-map';
import { LAYER_SIZE, SURFACES, drawSurface, surfaceLayer, type SurfaceDef, type SurfaceName } from './surfaces';

export interface SurfaceData {
  /** RGBA sRGB, camadas em sequência. */
  color: Uint8Array;
  /** RGBA, normal de espaço tangente. O alfa diz quanto o pixel não brilha com o calor: 255 na superfície comum. */
  normal: Uint8Array;
  size: number;
  layers: number;
}

export interface SurfaceTextures {
  color: DataArrayTexture;
  normal: DataArrayTexture;
  /** Memória de GPU das duas texturas, incluindo a cadeia de mipmaps. */
  bytes: number;
}

/** Gera os pixels de todas as camadas, sem WebGL (roda no Node). */
export function generateSurfaceData(defs: readonly SurfaceDef[] = SURFACES): SurfaceData {
  const size = LAYER_SIZE;
  const layerBytes = size * size * 4;
  const color = new Uint8Array(layerBytes * defs.length);
  const normal = new Uint8Array(layerBytes * defs.length);
  defs.forEach((def, i) => {
    const art = drawSurface(def);
    color.set(art.color, i * layerBytes);
    const own = normal.subarray(i * layerBytes, (i + 1) * layerBytes);
    heightToNormals(art.height, size, def.normalStrength, own);
    art.glow?.forEach((glow, k) => (own[4 * k + 3] = 255 - Math.round(255 * glow)));
  });
  return { color, normal, size, layers: defs.length };
}

/** Bytes de uma texture array RGBA8 quadrada com mipmaps completos. */
export function arrayTextureBytes(size: number, layers: number): number {
  let texels = 0;
  for (let s = size; s >= 1; s = Math.floor(s / 2)) texels += s * s;
  return texels * 4 * layers;
}

/** Texture array de pixel art, nítida de perto e com mipmaps ao longe. */
export function createArrayTexture(data: Uint8Array, size: number, layers: number, srgb: boolean): DataArrayTexture {
  const texture = new DataArrayTexture(data, size, size, layers);
  texture.format = RGBAFormat;
  texture.type = UnsignedByteType;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  // De perto, cada texel é um pixel nítido; de longe, os mipmaps evitam a cintilação.
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

let shared: SurfaceTextures | null = null;

/** Texturas do catálogo, geradas uma vez e compartilhadas por todos os materiais. */
export function getSurfaceTextures(): SurfaceTextures {
  if (!shared) {
    const data = generateSurfaceData();
    shared = {
      color: createArrayTexture(data.color, data.size, data.layers, true),
      normal: createArrayTexture(data.normal, data.size, data.layers, false),
      bytes: arrayTextureBytes(data.size, data.layers) * 2,
    };
  }
  return shared;
}

/** Troca o desenho de uma camada já em uso. A textura inteira sobe de novo: faça-o numa espera. */
export function repaint(def: SurfaceDef): void {
  const textures = getSurfaceTextures();
  const data = generateSurfaceData([def]);
  for (const key of ['color', 'normal'] as const) {
    (textures[key].image.data as Uint8Array).set(data[key], surfaceLayer(def.name as SurfaceName) * data[key].length);
    textures[key].needsUpdate = true;
  }
}
