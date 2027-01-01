import { Color, type ColorRepresentation } from 'three';
import type { Paint } from '../core/mesh-builder';
import { SURFACES, surfaceLayer, type SurfaceName } from '../textures/surfaces';

/** O que a tripulação pode repintar (`livery.ts`): costado, friso, travessas da escada (do friso, mais claras), velas e bandeira. */
export type LiveryPaint = 'hull' | 'trim' | 'rungs' | 'sails' | 'flag';

/** Pintura de uma face: superfície do catálogo e tinta opcional (branco = cor da textura). */
export const paint = (surface: SurfaceName, tint: ColorRepresentation = '#ffffff', part?: LiveryPaint): Paint => ({
  layer: surfaceLayer(surface),
  tint: new Color(tint),
  part,
});

/** Uma pintura sem tinta por superfície do catálogo. Cores de cada navio usam `paint(superfície, cor)`. */
export const PAINTS = Object.fromEntries(SURFACES.map((s) => [s.name, paint(s.name)])) as Record<SurfaceName, Paint>;

/** Pano das velas. */
export const SAILCLOTH = paint('canvas', '#ffffff', 'sails');

/** As travessas da escada são o friso mais claro: cruzam-no, e precisam se distinguir dele de longe e à noite. */
export const rungTint = (trim: ColorRepresentation): Color => new Color(trim).lerp(new Color('#ffe2b0'), 0.6);

/** Cor da bandeira, aplicada sobre o tecido claro. */
export const FLAG_COLOR = '#7a1c1c';
/** A flâmula de quem está em trégua: mais clara que o tecido, para se ver branca também do lado da sombra. */
export const TRUCE_COLOR = new Color(1.6, 1.6, 1.55);

/** Cor do cordame (linhas, sem textura). */
export const ROPE_COLOR = new Color('#2a1d14');
