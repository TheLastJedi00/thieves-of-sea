import { Color, type ColorRepresentation } from 'three';
import type { Paint } from '../core/mesh-builder';
import { surfaceLayer, type SurfaceName } from '../textures/surfaces';

/** Pintura de uma face: superfície do catálogo e tinta opcional (branco = cor da textura). */
export const paint = (surface: SurfaceName, tint: ColorRepresentation = '#ffffff'): Paint => ({
  layer: surfaceLayer(surface),
  tint: new Color(tint),
});

/** Paleta comum a todos os navios; cores específicas de cada um ficam em `ShipConfig.colors`. */
export const PALETTE = {
  hullBottom: paint('hullTar'),
  hullDark: paint('darkWood'),
  hullWood: paint('hullPlanks'),
  hullLight: paint('trim'),
  deck: paint('deck'),
  deckDark: paint('darkWood'),
  mast: paint('mastWood'),
  sail: paint('canvas'),
  flag: paint('cloth', '#7a1c1c'),
  iron: paint('iron'),
  grating: paint('grating'),
  opening: paint('darkWood', '#3a3a3a'),
} as const;

/** Cor do cordame (linhas, sem textura). */
export const ROPE_COLOR = new Color('#2a1d14');
