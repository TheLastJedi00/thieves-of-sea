import { clamp, lerp, smoothstep } from '../core/math';
import { coastDistance } from './coast';
import { ISLANDS, type Form, type Island } from './islands';
import { MAP_HALF } from './map';

/** Profundidade no fim do baixio, em metros. */
const SHOAL_DEPTH = 3;
/** Dali em diante, o fundo desce 1 m a cada tantos. */
const SLOPE_RUN = 5;
/** Fundo do mar aberto. */
export const SEA_FLOOR = -40;

/** Uma forma pronta para a conta: o que não depende do ponto já está feito. */
interface Shape {
  readonly form: Form;
  readonly top: number;
  /** Levam o ponto aos eixos da elipse, em que a beira fica a 1 do centro. */
  readonly alongX: number;
  readonly alongZ: number;
  readonly sideX: number;
  readonly sideZ: number;
}

/** Uma ilha pronta para a conta. */
interface Terrain {
  readonly island: Island;
  readonly raised: readonly Shape[];
  readonly dug: readonly Shape[];
  /** Até onde ela muda o fundo do mar, a partir do centro. */
  readonly reach: number;
}

function shapeOf(form: Form): Shape {
  const { radius, across = radius, turn = 0, top = 0 } = form;
  const [sin, cos] = [Math.sin((turn * Math.PI) / 180), Math.cos((turn * Math.PI) / 180)];
  return { form, top, alongX: sin / radius, alongZ: -cos / radius, sideX: cos / across, sideZ: sin / across };
}

const isDug = ({ kind }: Form): boolean => kind === 'crater' || kind === 'lagoon';

const TERRAINS: readonly Terrain[] = ISLANDS.map((island) => ({
  island,
  raised: island.forms.filter((form) => !isDug(form)).map(shapeOf),
  dug: island.forms.filter(isDug).map(shapeOf),
  reach: island.radius + island.shoal + (-SEA_FLOOR - SHOAL_DEPTH) * SLOPE_RUN,
}));

/** Lado da célula do índice, em metros. */
const CELL = 250;
const SIDE = (2 * MAP_HALF) / CELL;
/** Ilhas que alcançam cada célula. */
const INDEX: readonly (readonly Terrain[])[] = Array.from({ length: SIDE * SIDE }, (_, i) => {
  const west = (i % SIDE) * CELL - MAP_HALF;
  const north = Math.floor(i / SIDE) * CELL - MAP_HALF;
  return TERRAINS.filter(({ island: { x, z }, reach }) => Math.hypot(x - clamp(x, west, west + CELL), z - clamp(z, north, north + CELL)) < reach);
});

/** Altura do terreno em metros: positiva em terra, zero na costa e negativa no fundo do mar e das lagoas. */
export function heightAt(x: number, z: number): number {
  // Nenhuma ilha alcança a borda.
  if (Math.abs(x) >= MAP_HALF || Math.abs(z) >= MAP_HALF) return SEA_FLOOR;
  let height = SEA_FLOOR;
  for (const terrain of INDEX[Math.floor((z + MAP_HALF) / CELL) * SIDE + Math.floor((x + MAP_HALF) / CELL)]) {
    const { island, reach } = terrain;
    const dx = x - island.x;
    const dz = z - island.z;
    if (dx * dx + dz * dz >= reach * reach) continue;
    const shore = coastDistance(island.coast, dx, dz);
    if (shore >= 0) return landHeight(terrain, dx, dz, shore);
    height = Math.max(height, seabed(island.shoal, -shore));
  }
  return height;
}

/** Ilha em cujo raio o ponto está, com `margin` metros de folga. Entre duas, a mais próxima. */
export function islandAt(x: number, z: number, margin = 0): Island | null {
  let found: Island | null = null;
  let nearest = margin;
  for (const island of ISLANDS) {
    const away = Math.hypot(x - island.x, z - island.z) - island.radius;
    if (away > nearest) continue;
    nearest = away;
    found = island;
  }
  return found;
}

/** Fundo a `away` metros da costa, mar adentro. */
const seabed = (shoal: number, away: number): number => (away < shoal ? (-SHOAL_DEPTH * away) / shoal : -SHOAL_DEPTH - (away - shoal) / SLOPE_RUN);

/** Altura a `shore` metros da costa, terra adentro. */
function landHeight({ island: { rise, ground }, raised, dug }: Terrain, x: number, z: number, shore: number): number {
  let height = ground;
  for (const shape of raised) height = Math.max(height, shape.form.height * profile(shape, x, z));
  if (shore < rise) height *= 1 - (1 - shore / rise) ** 2;
  for (const shape of dug) height = lerp(height, shape.form.height, profile(shape, x, z));
  return height;
}

/** Quanto da forma há no ponto: 1 no meio e 0 da beira para fora. */
function profile({ form: { kind, x, z }, top, alongX, alongZ, sideX, sideZ }: Shape, px: number, pz: number): number {
  const dx = px - x;
  const dz = pz - z;
  const along = dx * alongX + dz * alongZ;
  const side = dx * sideX + dz * sideZ;
  // Crista viva ao longo do eixo, que desce para as pontas.
  if (kind === 'ridge') return Math.max(0, 1 - Math.sqrt(side * side + along ** 4));
  const squared = along * along + side * side;
  if (squared >= 1) return 0;
  const t = (Math.sqrt(squared) - top) / (1 - top);
  if (t <= 0) return 1;
  switch (kind) {
    case 'hill':
      return (1 - t * t) ** 2;
    // Côncavo: suave no pé e íngreme no alto.
    case 'cone':
      return (1 - t) * Math.sqrt(1 - t);
    case 'spire':
      return 1 - t * t;
    default:
      return 1 - smoothstep(0, 1, t);
  }
}
