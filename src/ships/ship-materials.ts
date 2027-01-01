import { LineBasicMaterial, type Material, type Texture, type Vector2 } from 'three';
import { applyAtmosphere } from '../lighting/atmosphere-material';
import { createPosedDepthMaterial, createPosedMaskMaterial, createSurfaceMaterial, ditherMaterial, poseMaterial, type LampUniforms } from '../textures/surface-material';
import type { WetUniforms } from '../textures/wet-surface';
import { ROPE_COLOR } from './paints';

export interface ShipMaterials {
  readonly hull: Material;
  readonly sails: Material;
  readonly glass: Material;
  readonly moving: Material;
  readonly rigging: Material;
  /** Sombra e silhueta das malhas que se deformam. */
  readonly sailsDepth: Material;
  readonly movingDepth: Material;
  readonly sailsMask: Material;
  readonly movingMask: Material;
}

/**
 * Materiais de um navio. Cada navio tem os seus, porque velas e peças móveis são dele; o Three.js
 * compila cada programa uma vez só, e as texturas do catálogo são as mesmas.
 * Dupla face: a amurada e as velas são superfícies sem espessura, vistas dos dois lados.
 */
export const createShipMaterials = (poses: Texture, lamps: LampUniforms, wet: WetUniforms): ShipMaterials => ({
  hull: createSurfaceMaterial({ lamps, wet }),
  sails: createSurfaceMaterial({ normalScale: 0.8, translucency: 0.7, poses, sail: true, lamps }),
  glass: createSurfaceMaterial({ transparent: true, lamps }),
  moving: createSurfaceMaterial({ poses, lamps, wet }),
  rigging: applyAtmosphere(poseMaterial(new LineBasicMaterial({ color: ROPE_COLOR }), poses, 'rope'), { unlit: true }),
  sailsDepth: createPosedDepthMaterial(poses, 'sail'),
  movingDepth: createPosedDepthMaterial(poses),
  sailsMask: createPosedMaskMaterial(poses, 'sail'),
  movingMask: createPosedMaskMaterial(poses),
});

/** Material do navio visto de longe: casco, mastros e velas numa malha só. */
export const createOutlineMaterial = (poses: Texture, lamps: LampUniforms, wet: WetUniforms, sight: { readonly value: Vector2 }): Material =>
  ditherMaterial(createSurfaceMaterial({ normalScale: 0.8, translucency: 0.7, poses, sail: true, mixed: true, lamps, wet }), sight);
