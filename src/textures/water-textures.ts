import {
  DataArrayTexture,
  NearestFilter,
  NearestMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
} from 'three';
import { lerp } from '../core/math';
import { heightToNormals } from './normal-map';
import { PixelArt, Rng } from './pixel-art';
import { arrayTextureBytes } from './surface-textures';
import { drawFoam, drawRipples, drawWake } from './water-art';

/** Lado de cada camada, em pixels: 4 m na faixa mais nítida (64 px/m). */
export const WATER_SIZE = 256;

/** Camadas da textura da água. `rough`: a rugosidade do vale e a da crista, de 0 (espelho) a 1 (fosca). */
export const WATER_LAYERS = [
  { name: 'ripples', seed: 505, normalStrength: 1.1, rough: [0.35, 0.35], draw: drawRipples },
  { name: 'foam', seed: 77, normalStrength: 0.9, rough: [0.75, 1], draw: drawFoam },
  { name: 'wake', seed: 191, normalStrength: 1, rough: [0.35, 0.85], draw: drawWake },
] as const;

/** Altura média das marolas (testada), descontada para elas não mudarem o tom médio do mar. */
export const RIPPLE_MEAN = 0.389;

/** Memória de GPU da textura, com mipmaps. */
export const WATER_TEXTURE_BYTES = arrayTextureBytes(WATER_SIZE, WATER_LAYERS.length);

/**
 * Pixels das camadas, sem WebGL (roda no Node). RGBA: normal em x e y, altura (tom das
 * marolas ou limiar da espuma) e rugosidade. O z da normal é refeito no shader.
 */
export function generateWaterData(): Uint8Array {
  const layerBytes = WATER_SIZE * WATER_SIZE * 4;
  const data = new Uint8Array(layerBytes * WATER_LAYERS.length);
  WATER_LAYERS.forEach(({ seed, normalStrength, rough, draw }, layer) => {
    const art = new PixelArt(WATER_SIZE);
    draw(art, new Rng(seed));
    const out = data.subarray(layer * layerBytes, (layer + 1) * layerBytes);
    heightToNormals(art.height, WATER_SIZE, normalStrength, out);
    art.height.forEach((height, i) => {
      out[i * 4 + 2] = Math.round(height * 255);
      out[i * 4 + 3] = Math.round(lerp(rough[0], rough[1], height) * 255);
    });
  });
  return data;
}

/** Textura da água: cada texel é um pixel nítido de perto, com mipmaps ao longe. */
export function createWaterTexture(): DataArrayTexture {
  const texture = new DataArrayTexture(generateWaterData(), WATER_SIZE, WATER_SIZE, WATER_LAYERS.length);
  texture.format = RGBAFormat;
  texture.type = UnsignedByteType;
  texture.colorSpace = NoColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
