import { drawBasalt, drawCinder, drawLavaFlow } from './ember-art';
import type { SurfaceDef } from './surfaces';

const surface = <N extends string>(name: N, seed: number, normalStrength: number, draw: SurfaceDef['draw']) =>
  ({ name, seed, normalStrength, draw }) as const;

/** Superfícies do Mar das Brasas, na memória só com ilha dele por perto. */
export const EMBER_SURFACES = [
  surface('basalt', 311, 1.3, drawBasalt),
  /** Derrame frio e lava viva: a única com brilho, no alfa do normal map. */
  surface('lavaFlow', 317, 1.1, drawLavaFlow),
  /** Clara e neutra: a tinta faz as quatro cores de `CinderColor`. */
  surface('cinder', 313, 0.8, drawCinder),
] as const satisfies readonly SurfaceDef[];
