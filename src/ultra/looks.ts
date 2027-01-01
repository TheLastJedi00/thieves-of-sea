import { Vector2 } from 'three';
import { SURFACES, type SurfaceName } from '../textures/surfaces';

/** Rugosidade de cada superfície, de 0 a 1, e se é metal. */
const ROUGH: Partial<Record<SurfaceName, readonly [rough: number, metal?: number]>> = {
  deck: [0.62],
  hullPlanks: [0.6],
  hullTar: [0.45],
  hullPaint: [0.5],
  mastWood: [0.55],
  canvas: [1],
  cloth: [1],
  glass: [0.1],
  door: [0.55],
  quarters: [0.65],
  grating: [0.65],
  trim: [0.48],
  darkWood: [0.55],
  iron: [0.38, 1],
  hullLining: [0.65],
  cargo: [0.65],
  furniture: [0.6],
  ornament: [0.45],
};
/** O que não está na tabela é fosco. */
const DULL = 0.85;
/** Sem brilho nenhum: pano. */
export const MATTE = 0.99;

/** Por camada do catálogo dos navios: rugosidade e metal. */
export const surfaceRoughness = (): Vector2[] => SURFACES.map(({ name }) => new Vector2(...(ROUGH[name as SurfaceName] ?? [DULL])));

/** Superfícies feitas de tábuas de 0,25 m, ao comprido. */
const PLANKED: readonly SurfaceName[] = ['deck', 'hullPlanks', 'hullTar', 'hullPaint', 'trim', 'darkWood', 'hullLining'];
export const isPlanked = (layer: number): boolean => PLANKED.includes(SURFACES[layer].name as SurfaceName);
