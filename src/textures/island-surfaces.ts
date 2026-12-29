import { drawForestFloor, drawGrass, drawIslandRock, drawSand } from './ground-art';
import type { SurfaceDef } from './surfaces';

const surface = <N extends string>(name: N, seed: number, normalStrength: number, draw: SurfaceDef['draw']) =>
  ({ name, seed, normalStrength, draw }) as const;

/** Superfícies de toda ilha, à parte do catálogo dos navios; cada uma vira uma camada, nesta ordem. */
export const ISLAND_SURFACES = [
  /** Clara e neutra: a tinta faz areia dourada, molhada, cinza e seixo. */
  surface('sand', 211, 0.7, drawSand),
  surface('grass', 223, 0.8, drawGrass),
  surface('forestFloor', 227, 0.9, drawForestFloor),
  /** Clara e neutra, como a areia. */
  surface('islandRock', 229, 1.4, drawIslandRock),
] as const satisfies readonly SurfaceDef[];
