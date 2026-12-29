import { clamp, lerp, smoothstep } from '../core/math';
import { footing, graded, massifsOf, seabedBy, shelfOf, withMasses, type Massif } from './cliffs';
import { coastDistance } from './coast';
import { ISLANDS, type Channel, type Form, type Island, type Islet, type Plaza, type Point, type Trail } from './islands';
import { MAP_HALF } from './map';
import { withNeedles } from './needles';
import { pathDistance } from './path';
import { stepOf } from './sheet';

/** Profundidade no fim do baixio, em metros. */
const SHOAL_DEPTH = 3;
/** Dali em diante, o fundo desce 1 m a cada tantos. */
const SLOPE_RUN = 5;
/** Fundo do mar aberto. */
export const SEA_FLOOR = -40;

/** Por onde se sai da água escavada, da costa para fora: 24° nos primeiros metros. */
const EXIT_WIDTH = 3;
const EXIT_SLOPE = 0.45;
/** Quanto o corte e o aterro da esplanada sobem ou descem por metro: 22°, menos que os 25° da rampa do cais. */
const PLAZA_BANK = 0.4;
/** Rampa que uma escavação vinda do mar deixa em terra, da água até esta altura. */
const RAMP_SLOPE = 0.4;
const RAMP_HEIGHT = 2;

/** Ondulação do chão: parte da altura da ilha e limite, em metros. */
const ROUGHNESS = 0.02;
const MAX_ROUGHNESS = 1;
/** Da beira da trilha até onde a ondulação volta inteira. */
const TRAIL_EDGE = 6;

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

/** Uma escavação pronta para a conta. */
interface Dig extends Channel {
  /** Se algum ponto dela fica no mar. */
  readonly fromSea: boolean;
}

/** Uma ilha pronta para a conta, ou um dos contornos extras dela. */
interface Terrain {
  readonly island: Island;
  readonly coast: readonly Point[];
  readonly rise: number;
  readonly ground: number;
  readonly massif: Massif;
  readonly step: number;
  /** Os contornos extras. */
  readonly islets: readonly Terrain[];
  readonly raised: readonly Shape[];
  readonly dug: readonly Shape[];
  readonly plaza: Plaza | undefined;
  /** Seno e cosseno do rumo da esplanada. */
  readonly facing: readonly [sin: number, cos: number];
  readonly channels: readonly Dig[];
  readonly trails: readonly Trail[];
  readonly roughness: number;
  /** Até onde ela muda o fundo do mar, a partir do centro. */
  readonly reach: number;
}

function shapeOf(form: Form): Shape {
  const { radius, across = radius, turn = 0, top = 0 } = form;
  const [sin, cos] = [Math.sin((turn * Math.PI) / 180), Math.cos((turn * Math.PI) / 180)];
  return { form, top, alongX: sin / radius, alongZ: -cos / radius, sideX: cos / across, sideZ: sin / across };
}

const isDug = ({ kind }: Form): boolean => kind === 'crater' || kind === 'lagoon';

const terrainOf = (island: Island, islet: Islet = island): Terrain => {
  const { plaza, channels = [], climbs = [], height, radius, shoal } = island;
  const trails = [...(island.trails ?? []), ...climbs.map(({ path }): Trail => ({ path, width: 3 }))];
  const { coast, forms = [], rise = island.rise, ground = island.ground } = islet;
  const facing = ((plaza?.turn ?? 0) * Math.PI) / 180;
  return {
    island,
    coast,
    rise,
    ground,
    massif: massifsOf(island)[islet === island ? 0 : island.islets!.indexOf(islet) + 1],
    step: stepOf(island),
    islets: islet === island ? (island.islets ?? []).map((extra) => terrainOf(island, extra)) : [],
    raised: forms.filter((form) => !isDug(form)).map(shapeOf),
    dug: forms.filter(isDug).map(shapeOf),
    plaza,
    facing: [Math.sin(facing), Math.cos(facing)],
    channels: channels.map((channel) => ({ ...channel, fromSea: channel.path.some(([x, z]) => coastDistance(coast, x, z) <= 0) })),
    trails,
    roughness: Math.min(ROUGHNESS * height, MAX_ROUGHNESS),
    reach: radius + shoal + (-SEA_FLOOR - SHOAL_DEPTH) * SLOPE_RUN,
  };
};

/** Lado da célula do índice, em metros. */
const CELL = 250;
const SIDE = (2 * MAP_HALF) / CELL;
/** Folga do alcance no índice: célula sem ilha não tem uma nem a um nó de distância. */
const INDEX_MARGIN = 10;

/** O relevo de um conjunto de ilhas. O do jogo é `heightAt`; os testes montam os seus. */
export interface Relief {
  /** Altura do terreno em metros: positiva em terra, zero na costa e negativa no fundo do mar e das lagoas. */
  heightAt(x: number, z: number): number;
  /** A altura do terreno desenhado, sem as agulhas, como se só esta ilha existisse. */
  heightOf(island: Island, x: number, z: number): number;
  /** Ilhas cujo fundo pode chegar ao ponto: quase sempre uma ou nenhuma. */
  around(x: number, z: number): readonly Island[];
}

const NONE: readonly never[] = [];

export function reliefOf(islands: readonly Island[]): Relief {
  const terrains = islands.map((island) => terrainOf(island));
  /** Ilhas que alcançam cada célula. */
  const index = Array.from({ length: SIDE * SIDE }, (_, i) => {
    const west = (i % SIDE) * CELL - MAP_HALF;
    const north = Math.floor(i / SIDE) * CELL - MAP_HALF;
    return terrains.filter(({ island: { x, z }, reach }) => Math.hypot(x - clamp(x, west, west + CELL), z - clamp(z, north, north + CELL)) < reach + INDEX_MARGIN);
  });
  const owners = index.map((cell) => cell.map(({ island }) => island));
  // Nenhuma ilha alcança a borda.
  const cellAt = (x: number, z: number): number =>
    Math.abs(x) >= MAP_HALF || Math.abs(z) >= MAP_HALF ? -1 : Math.floor((z + MAP_HALF) / CELL) * SIDE + Math.floor((x + MAP_HALF) / CELL);

  const terrainFor = new Map(terrains.map((terrain) => [terrain.island, terrain]));

  return {
    heightAt(x, z) {
      const cell = cellAt(x, z);
      let height = SEA_FLOOR;
      if (cell >= 0) for (const terrain of index[cell]) height = Math.max(height, withNeedles(terrain.island, x - terrain.island.x, z - terrain.island.z, islandHeight(terrain, x, z)));
      return height;
    },
    heightOf: (island, x, z) => islandHeight(terrainFor.get(island)!, x, z),
    around(x, z) {
      const cell = cellAt(x, z);
      return cell < 0 ? NONE : owners[cell];
    },
  };
}

/** O relevo do mapa. */
export const RELIEF = reliefOf(ISLANDS);

/** Altura do terreno em metros: positiva em terra, zero na costa e negativa no fundo do mar e das lagoas. */
export const heightAt = RELIEF.heightAt;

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

function islandHeight(terrain: Terrain, x: number, z: number): number {
  const { island, reach } = terrain;
  const dx = x - island.x;
  const dz = z - island.z;
  if (dx * dx + dz * dz >= reach * reach) return SEA_FLOOR;
  let height = Math.max(SEA_FLOOR, contourHeight(terrain, dx, dz));
  for (const islet of terrain.islets) height = Math.max(height, contourHeight(islet, dx, dz));
  return height;
}

/** Altura como se só este contorno existisse, a partir do centro da ilha. */
function contourHeight(terrain: Terrain, x: number, z: number): number {
  const shore = coastDistance(terrain.coast, x, z);
  if (shore >= 0) return landHeight(terrain, x, z, shore);
  const { massif, step, island } = terrain;
  return carved(terrain, seabedBy(massif, shelfOf(step), x, z, -shore, seabed(island.shoal, -shore)), x, z, -shore, false);
}

/** Fundo a `away` metros da costa, mar adentro. */
const seabed = (shoal: number, away: number): number => (away < shoal ? (-SHOAL_DEPTH * away) / shoal : -SHOAL_DEPTH - (away - shoal) / SLOPE_RUN);

/** Altura a `shore` metros da costa, terra adentro. */
function landHeight(terrain: Terrain, x: number, z: number, shore: number): number {
  const { island, massif, step, rise, ground, raised, dug, plaza } = terrain;
  let height = ground;
  for (const shape of raised) height = Math.max(height, shape.form.height * profile(shape, x, z));
  if (shore < rise) height *= 1 - (1 - shore / rise) ** 2;
  const bump = roughness(terrain, x, z, shore);
  height = (height + bump) * footing(massif, step, x, z);
  for (const shape of dug) height = lerp(height, shape.form.height, profile(shape, x, z));
  if (plaza) height = levelled(plaza, terrain.facing, height, x, z, shore);
  if (island.valleys) height = graded(island.valleys, step, x, z, height, shore);
  return withMasses(massif, step, x, z, carved(terrain, height, x, z, shore, true), bump);
}

/** Ondulação do chão, em metros: some na costa e nas trilhas. */
function roughness({ rise, trails, roughness }: Terrain, x: number, z: number, shore: number): number {
  let amount = shore < rise ? shore / rise : 1;
  for (const { path, width } of trails) amount = Math.min(amount, Math.max(0, pathDistance(path, x, z) - width / 2) / TRAIL_EDGE);
  if (amount === 0 || roughness === 0) return 0;
  return roughness * amount * (0.7 * noise(x / 32, z / 32) + 0.3 * noise(x / 13, z / 13));
}

/** Ruído suave de -1 a 1, com um valor por ponto inteiro. */
function noise(x: number, z: number): number {
  const [x0, z0] = [Math.floor(x), Math.floor(z)];
  let [u, v] = [x - x0, z - z0];
  u *= u * (3 - 2 * u);
  v *= v * (3 - 2 * v);
  return lerp(lerp(hash(x0, z0), hash(x0 + 1, z0), u), lerp(hash(x0, z0 + 1), hash(x0 + 1, z0 + 1), u), v);
}

function hash(x: number, z: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 0x7fffffff - 1;
}

/** Corta e aterra até o nível da esplanada. Junto à costa, ela desce até a água. */
function levelled({ x, z, width, depth, height: level, bank: cut = PLAZA_BANK }: Plaza, [sin, cos]: readonly [number, number], height: number, px: number, pz: number, shore: number): number {
  const dx = px - x;
  const dz = pz - z;
  const along = Math.max(0, Math.abs(dx * sin - dz * cos) - depth / 2);
  const side = Math.max(0, Math.abs(dx * cos + dz * sin) - width / 2);
  const away = Math.sqrt(along * along + side * side);
  const floor = Math.min(level, PLAZA_BANK * shore);
  return clamp(height, floor - PLAZA_BANK * away, floor + cut * away);
}

/** Altura depois das escavações, a `away` metros da costa, dentro ou fora dela. */
function carved({ channels }: Terrain, height: number, x: number, z: number, away: number, land: boolean): number {
  if (channels.length === 0) return height;
  // Perto da costa, o fundo só desce até onde dá para sair andando.
  const under = -EXIT_SLOPE * Math.min(away, EXIT_WIDTH) - Math.max(0, away - EXIT_WIDTH);
  for (const { path, width, bank = 1, ramp = false, fromSea } of channels) {
    // A que vem do mar não leva água para dentro da costa.
    const deepest = land && fromSea ? Math.min(RAMP_SLOPE * away, RAMP_HEIGHT) : under;
    let from = path[0];
    let nearest = Infinity;
    let floors = 0;
    let weights = 0;
    for (const to of path) {
      const ex = to[0] - from[0];
      const ez = to[1] - from[1];
      const px = x - from[0];
      const pz = z - from[1];
      const length = ex * ex + ez * ez;
      const t = length === 0 ? 0 : clamp((px * ex + pz * ez) / length, 0, 1);
      const squared = (px - ex * t) ** 2 + (pz - ez * t) ** 2;
      const floor = from[2] + (to[2] - from[2]) * t;
      if (ramp) {
        // O trecho mais próximo manda, e perto das curvas os dois se misturam, sem degrau.
        const weight = (squared + 0.01) ** -4;
        floors += weight * floor;
        weights += weight;
        nearest = Math.min(nearest, squared);
      } else height = Math.min(height, Math.max(floor + bank * Math.max(0, Math.sqrt(squared) - width / 2), deepest));
      from = to;
    }
    if (ramp) height = Math.min(height, Math.max(floors / weights + bank * Math.max(0, Math.sqrt(nearest) - width / 2), deepest));
  }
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
