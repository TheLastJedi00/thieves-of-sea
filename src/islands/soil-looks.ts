import { Color, Vector4 } from 'three';
import type { RegionId } from '../world/map';
import { SOIL_KINDS, type SoilKind } from '../world/soil';
import { islandLayer, type IslandSurfaceName } from '../textures/island-textures';

/** Ordem das regiões no shader. */
export const REGION_ORDER: readonly RegionId[] = ['middle', 'palms', 'embers', 'crags'];
/** Classes de solo por região: três bits. */
export const KINDS_PER_REGION = 8;

/** Cor média de um solo e a superfície que lhe dá o desenho. */
interface SoilLook {
  readonly color: string;
  readonly surface: IslandSurfaceName;
}

interface RegionLook {
  readonly soils: Partial<Record<SoilKind, SoilLook>>;
  /** Copas vistas de longe, quando já fazem parte do terreno. */
  readonly canopy: string;
}

const look = (surface: IslandSurfaceName, color: string): SoilLook => ({ surface, color });

const TROPICAL: RegionLook = {
  soils: {
    sand: look('sand', '#d9c198'),
    grass: look('grass', '#678a42'),
    forest: look('forestFloor', '#6f6a3e'),
    rock: look('islandRock', '#8b8070'),
    mud: look('forestFloor', '#574a38'),
  },
  canopy: '#3b6b38',
};

/**
 * Cores do terreno de cada mar: a textura dá o desenho, e a cor média dela passa a ser esta. As das
 * Brasas são provisórias, até a spec 014.
 */
export const REGION_LOOKS: Readonly<Record<RegionId, RegionLook>> = {
  middle: TROPICAL,
  palms: TROPICAL,
  embers: {
    soils: {
      sand: look('sand', '#5d5450'),
      grass: look('grass', '#625f3a'),
      forest: look('forestFloor', '#5a4a38'),
      rock: look('islandRock', '#57504e'),
      mud: look('forestFloor', '#453a33'),
      basalt: look('islandRock', '#3d393f'),
      lava: look('islandRock', '#33211e'),
      cinder: look('sand', '#726661'),
    },
    canopy: '#4d5a30',
  },
  crags: {
    soils: {
      sand: look('sand', '#9a958a'),
      grass: look('grass', '#6c7d48'),
      forest: look('forestFloor', '#5c5b40'),
      rock: look('islandRock', '#8d8e8c'),
      mud: look('forestFloor', '#4c4439'),
      cliff: look('cliffRock', '#6f7474'),
      slab: look('rockTop', '#908f86'),
      heath: look('heath', '#69625d'),
    },
    canopy: '#2f4a3c',
  },
};

/** Por região e classe: cor média linear (xyz) e número da superfície (w), na ordem em que o nó as guarda. */
export const soilLooks = (): Vector4[] =>
  REGION_ORDER.flatMap((region) =>
    Array.from({ length: KINDS_PER_REGION }, (_, i) => {
      const { color, surface } = REGION_LOOKS[region].soils[SOIL_KINDS[region][i] ?? 'sand']!;
      const { r, g, b } = new Color(color);
      return new Vector4(r, g, b, islandLayer(surface));
    }),
  );

export const canopyLooks = (): Color[] => REGION_ORDER.map((region) => new Color(REGION_LOOKS[region].canopy));

/** Classe da região em que os cinco bits baixos são o calor, e não a sombra das copas. */
export const LAVA_CODE = REGION_ORDER.indexOf('embers') * KINDS_PER_REGION + SOIL_KINDS.embers.indexOf('lava');
/** Rocha íngreme dos Rochedos. */
export const CLIFF_CODE = REGION_ORDER.indexOf('crags') * KINDS_PER_REGION + SOIL_KINDS.crags.indexOf('cliff');
/** A areia é a mesma classe em toda região: vai até a altura da praia e se molha. */
export const SAND_CODE = SOIL_KINDS.middle.indexOf('sand');
