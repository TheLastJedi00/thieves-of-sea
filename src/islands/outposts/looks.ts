import { Color, type ColorRepresentation } from 'three';
import type { Paint } from '../../core/mesh-builder';
import { outpostLayer, type OutpostSurfaceName } from '../../textures/outpost-surfaces';
import { surfaceLayer, type SurfaceName } from '../../textures/surfaces';
import type { RegionId } from '../../world/map';

/**
 * O número de superfície que cada vértice guarda: a camada do catálogo dos navios mais o que ela faz, em faixas de 32, ou,
 * de 128 em diante, a camada do catálogo dos postos.
 */
export const KIND_STEP = 32;
/** Vidro de lampião, que acende à noite; brasa, sempre acesa; pano, que o vento agita na conta de `u`. */
export const KINDS = { plain: 0, lamp: 1, ember: 2, cloth: 3 } as const;
export const OUTPOST_CODE = 128;

export const shipPaint = (surface: SurfaceName, tint: ColorRepresentation = '#ffffff', kind: keyof typeof KINDS = 'plain'): Paint => ({ layer: surfaceLayer(surface) + KIND_STEP * KINDS[kind], tint: new Color(tint) });
export const outpostPaint = (surface: OutpostSurfaceName, tint: ColorRepresentation): Paint => ({ layer: OUTPOST_CODE + outpostLayer(surface), tint: new Color(tint) });

/** As cores e os materiais de uma região. */
export interface Look {
  readonly region: RegionId;
  /** Tábuas do piso, madeira serrada e madeira roliça. */
  readonly deck: Paint;
  readonly wood: Paint;
  readonly beam: Paint;
  readonly pole: Paint;
  readonly wall: Paint;
  /** Base, quina e pilar da alvenaria. */
  readonly quoin: Paint;
  readonly cover: Paint;
  readonly ridge: Paint;
  /** Por baixo do telhado. */
  readonly lining: Paint;
  readonly iron: Paint;
  /** As duas cores de pano da região. */
  readonly cloth: readonly [Paint, Paint];
  readonly accent: Paint;
}

const look = (region: RegionId, { deck, wood, beam, wall, quoin, cover, ridge, cloth, accent }: Record<'deck' | 'wood' | 'beam' | 'accent', string> & { wall: Paint; quoin: Paint; cover: Paint; ridge: Paint; cloth: readonly [string, string] }): Look => ({
  region, wall, quoin, cover, ridge,
  deck: shipPaint('deck', deck), wood: shipPaint('hullPaint', wood), beam: shipPaint('trim', beam), pole: shipPaint('trim', beam),
  lining: shipPaint('hullPaint', '#4a3626'), iron: shipPaint('iron', '#ffffff'),
  cloth: [shipPaint('cloth', cloth[0], 'cloth'), shipPaint('cloth', cloth[1], 'cloth')],
  accent: shipPaint('hullPaint', accent),
});

export const LOOKS: Record<RegionId, Look> = {
  /** Madeira clara e palha. */
  palms: look('palms', {
    deck: '#fff0d0', wood: '#c89f68', beam: '#a87a4c', accent: '#2f9c94', cloth: ['#38aaa0', '#fff3d6'],
    wall: shipPaint('hullPaint', '#d3ac74'), quoin: shipPaint('trim', '#a87a4c'), cover: outpostPaint('thatch', '#ffe9b8'), ridge: outpostPaint('thatch', '#c79a5c'),
  }),
  /** Lava escura, chapa de ferro e brasas. */
  embers: look('embers', {
    deck: '#a08878', wood: '#6a4a3a', beam: '#4c3830', accent: '#8a2f22', cloth: ['#a83224', '#3a3036'],
    wall: outpostPaint('outpostWall', '#675d68'), quoin: outpostPaint('outpostWall', '#4a424e'), cover: shipPaint('hullPaint', '#8a5040'), ridge: shipPaint('iron', '#ffffff'),
  }),
  /** Pedra cinza e ardósia. */
  crags: look('crags', {
    deck: '#c4b49c', wood: '#8a6a48', beam: '#6a5038', accent: '#3b5d80', cloth: ['#3f6690', '#efe9da'],
    wall: outpostPaint('outpostWall', '#a8adad'), quoin: outpostPaint('outpostWall', '#888e92'), cover: outpostPaint('roofTile', '#62768c'), ridge: shipPaint('iron', '#ffffff'),
  }),
  /** Cal, telha de barro e uma peça de cada mar. */
  middle: look('middle', {
    deck: '#ecd4ac', wood: '#a87848', beam: '#84583a', accent: '#2f7396', cloth: ['#c8452e', '#fff3d6'],
    wall: outpostPaint('outpostWall', '#fff9ec'), quoin: outpostPaint('outpostWall', '#d9b98c'), cover: outpostPaint('roofTile', '#e08250'), ridge: outpostPaint('roofTile', '#b85c38'),
  }),
};

/** As bandeiras dos três mares: a do Mar do Meio as junta. */
export const SEA_COLORS = { palms: '#38aaa0', embers: '#a83224', crags: '#3f6690', middle: '#e0b040' } as const satisfies Record<RegionId, string>;
