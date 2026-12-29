import { drawBasalt, drawCinder } from './ember-art';
import type { SurfaceDef } from './surfaces';

const surface = <N extends string>(name: N, seed: number, normalStrength: number, draw: SurfaceDef['draw']) =>
  ({ name, seed, normalStrength, draw }) as const;

/** Superfícies do Mar das Brasas, na memória só com ilha dele por perto. */
export const EMBER_SURFACES = [
  surface('basalt', 311, 1.3, drawBasalt),
  /** Clara e neutra: a tinta faz as quatro cores de `CinderColor`. */
  surface('cinder', 313, 0.8, drawCinder),
] as const satisfies readonly SurfaceDef[];
