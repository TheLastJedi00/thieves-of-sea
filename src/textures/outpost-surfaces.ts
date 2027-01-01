import type { DataArrayTexture } from 'three';
import type { Work } from '../world/work-queue';
import { drawOutpostWall, drawRoofTile, drawThatch } from './outpost-art';
import { arrayTextureBytes, createArrayTexture, generateSurfaceData, type SurfaceData } from './surface-textures';
import { LAYER_SIZE, type SurfaceDef } from './surfaces';

const surface = <N extends string>(name: N, seed: number, normalStrength: number, draw: SurfaceDef['draw']) => ({ name, seed, normalStrength, draw }) as const;

/** Catálogo dos postos avançados, na memória de vídeo só com um deles por perto. */
export const OUTPOST_SURFACES = [
  surface('thatch', 401, 1.2, drawThatch),
  surface('outpostWall', 409, 1.2, drawOutpostWall),
  surface('roofTile', 419, 1.3, drawRoofTile),
] as const satisfies readonly SurfaceDef[];

export type OutpostSurfaceName = (typeof OUTPOST_SURFACES)[number]['name'];

export const outpostLayer = (name: OutpostSurfaceName): number => OUTPOST_SURFACES.findIndex((s) => s.name === name);

/** Memória de vídeo do catálogo, com mipmaps. */
export const OUTPOST_TEXTURE_BYTES = arrayTextureBytes(LAYER_SIZE, OUTPOST_SURFACES.length) * 2;

/** As duas texturas do catálogo. Os pixels ficam na memória comum; na de vídeo, só entre `load` e `unload`. */
export class OutpostTextures {
  private readonly size = LAYER_SIZE;
  readonly color = createArrayTexture(new Uint8Array(4 * LAYER_SIZE ** 2 * OUTPOST_SURFACES.length), LAYER_SIZE, OUTPOST_SURFACES.length, true);
  readonly normal = createArrayTexture(new Uint8Array(4 * LAYER_SIZE ** 2 * OUTPOST_SURFACES.length), LAYER_SIZE, OUTPOST_SURFACES.length, false);

  /** Desenha as superfícies, uma por fatia. */
  *draw(): Work<void> {
    for (const [layer, def] of OUTPOST_SURFACES.entries()) {
      this.put(layer, generateSurfaceData([def]));
      yield;
    }
    this.color.needsUpdate = this.normal.needsUpdate = true;
  }

  /** Larga a memória de vídeo: quem as usar de novo as manda outra vez. */
  unload(): void {
    this.color.dispose();
    this.normal.dispose();
  }

  private put(layer: number, { color, normal }: SurfaceData): void {
    const bytes = 4 * this.size ** 2;
    (this.color.image.data as Uint8Array).set(color, layer * bytes);
    (this.normal.image.data as Uint8Array).set(normal, layer * bytes);
  }
}

export type OutpostMaps = { readonly color: DataArrayTexture; readonly normal: DataArrayTexture };
