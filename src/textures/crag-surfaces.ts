import { drawCliffRock, drawHeath, drawRockTop } from './crag-art';
import type { SurfaceDef } from './surfaces';

/** Superfícies só do Mar dos Rochedos, na memória com ilha da região por perto. */
export const CRAG_SURFACES = [
  /** Clara e neutra: a tinta faz as camadas, o líquen, o musgo e a faixa molhada. Lâminas ao longo de u. */
  { name: 'cliffRock', seed: 307, normalStrength: 1.1, draw: drawCliffRock },
  { name: 'rockTop', seed: 311, normalStrength: 1.1, draw: drawRockTop },
  { name: 'heath', seed: 313, normalStrength: 0.8, draw: drawHeath },
] as const satisfies readonly SurfaceDef[];
