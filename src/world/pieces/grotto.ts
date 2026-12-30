import { lerp } from '../../core/math';
import type { NavBlock, NavFloor, NavRamp, NavRect, NavWall } from '../../player/nav';
import type { Island } from '../islands';
import type { Land } from '../land';
import type { LavaRun, Point } from '../islands';
import { lavaSoil } from '../lava';
import type { RegionId } from '../map';
import type { SoilKind } from '../soil';
import type { HoleBox, Obstacle, SolidPiece } from '../solids';
import { jitterOf } from './jitter';

/** Um ponto do caminho da gruta. Entre dois, tudo muda aos poucos. */
export interface GrottoStation {
  /** Metros em linha reta da boca para dentro. */
  readonly ahead: number;
  /** Quanto o meio do caminho sai do eixo, para a direita de quem entra: é o que faz as curvas. */
  readonly side?: number;
  /** Meia largura do piso. */
  readonly half: number;
  /** Altura livre acima do piso ou, com ele debaixo d'água, acima do mar. */
  readonly roof: number;
  /** Altura do piso, acima do mar; sem ela, a do ponto anterior e, na boca, a do terreno. */
  readonly floor?: number;
}

/** Fio de lava viva junto a uma parede, de tantos a tantos metros da boca. Pede um corredor de 3 m ou mais. */
export interface LavaThread {
  readonly from: number;
  readonly to: number;
  /** -1 na parede da esquerda de quem entra, 1 na da direita. */
  readonly side: -1 | 1;
  /** Sem ela, 1 m. */
  readonly width?: number;
}

/** Claraboia: o meio do teto caiu até a encosta, em `long` metros do comprimento e na metade da largura do piso. */
export interface Skylight {
  /** Meio dela, em metros da boca. */
  readonly ahead: number;
  readonly long: number;
}

/** Gruta, como está escrita nos dados da ilha. Com o piso da boca debaixo d'água, é marinha. */
export interface GrottoData {
  readonly kind: 'grotto';
  /** Vem depois do id da ilha: `gruta`. */
  readonly id: string;
  /** Meio da boca, a partir do centro da ilha. O chão ali precisa ser quase plano, e subir logo depois. */
  readonly x: number;
  readonly z: number;
  /** Rumo de quem entra, em graus de bússola. */
  readonly heading: number;
  /** O primeiro ponto é a boca, com `ahead: 0`. */
  readonly path: readonly GrottoStation[];
  /** O último ponto é outra boca, do outro lado. */
  readonly through?: boolean;
  /** Solo do piso; sem ele, lodo na seca e areia na marinha. */
  readonly soil?: SoilKind;
  /** Cor média da rocha; sem ela, a da região. */
  readonly stone?: string;
  /** Nas paredes, lâminas de vidro vulcânico em vez de dentes de pedra. */
  readonly shards?: boolean;
  readonly thread?: LavaThread;
  readonly skylights?: readonly Skylight[];
}

/** Um corte da gruta, no espaço da peça: alturas a partir do piso da boca. */
export interface GrottoSection {
  readonly z: number;
  readonly center: number;
  readonly half: number;
  readonly floor: number;
  /** Teto junto às paredes e no meio, onde ele é mais alto. */
  readonly roof: number;
  readonly crown: number;
}

/** A gola: o rochedo que envolve uma boca e esconde o recorte do terreno. */
export interface GrottoHood {
  /** Z da boca e para que lado se entra: -1 para o -Z da peça, 1 na saída do outro lado. */
  readonly mouth: number;
  readonly inward: -1 | 1;
  /** Até onde ela entra, da boca para dentro. */
  readonly length: number;
  readonly floor: number;
  readonly center: number;
  /** Meia largura do furo e da rocha por fora. */
  readonly hole: number;
  readonly outer: number;
  /** Altura em que o furo acaba, e a do alto da gola. */
  readonly brow: number;
  readonly top: number;
}

/** O vão de uma claraboia, no espaço da peça: do teto ao terreno. */
export interface GrottoShaft extends NavRect {
  /** Teto da gruta, e o terreno mais baixo e o mais alto em volta. */
  readonly crown: number;
  readonly low: number;
  readonly high: number;
}

/** O que o desenho lê da gruta. */
export interface GrottoPlan {
  readonly kind: 'grotto';
  readonly region: RegionId;
  readonly soil: SoilKind;
  readonly wet: boolean;
  readonly sections: readonly GrottoSection[];
  readonly hoods: readonly GrottoHood[];
  readonly boulders: readonly Obstacle[];
  readonly shafts: readonly GrottoShaft[];
  readonly stone?: string;
  readonly shards: boolean;
  /** O fio de lava viva, no espaço da peça: a mesma linha que fere. */
  readonly lava: LavaRun | null;
  /** Altura do terreno, no espaço da peça. */
  readonly ground: (x: number, z: number) => number;
}

export interface GrottoPiece extends SolidPiece {
  readonly plan: GrottoPlan;
}

/** Quanto o piso e a gola saem da boca, para fora. */
export const LIP = 0.6;
/** Quanto a rocha desenhada pode sair da parede para fora; o furo passa disso. */
export const BULGE = 0.35;
const HOLE_MARGIN = 0.45;
/** Espessura da gola além do furo. Com ela, a gola cobre uma célula do terreno em volta da passagem. */
const HOOD_WIDTH = 1.6;
/** Pé da gola: a rampa de pedra dos lados. Sem uma parede ali, quem cai entre ela e o barranco sobe e sai. */
export const HOOD_FOOT = 1.3;
/** Quanto a gola desce abaixo do piso. */
export const HOOD_ROOT = 1.5;
/** Rocha sobre o teto e o maior comprimento da gola, em metros. */
const COVER = 2;
const MAX_HOOD = 18;
/** Maior distância entre dois cortes. */
const SPACING = 1.7;

/** Altura da gola, por fora, a `across` metros do meio da boca e a partir do piso dela. */
export function hoodHeight({ hole, outer, brow, top }: GrottoHood, across: number): number {
  const [x, edge] = [Math.abs(across), hole + 0.2];
  if (x < edge) return lerp(top, brow + 0.35, x / edge);
  return x < outer ? lerp(brow + 0.35, 0.6 * brow, (x - edge) / (outer - edge)) : lerp(0.6 * brow, -0.2, (x - outer) / HOOD_FOOT);
}

/** Corte da gruta em qualquer ponto do comprimento. */
export function sectionAt(sections: readonly GrottoSection[], z: number): GrottoSection {
  let i = 1;
  while (i < sections.length - 1 && z < sections[i].z) i++;
  const [a, b] = [sections[i - 1], sections[i]];
  const t = Math.min(1, Math.max(0, (z - a.z) / (b.z - a.z)));
  const mix = (key: keyof GrottoSection): number => lerp(a[key], b[key], t);
  return { z, center: mix('center'), half: mix('half'), floor: mix('floor'), roof: mix('roof'), crown: mix('crown') };
}

const crownOf = (roof: number, half: number): number => roof + Math.min(0.3 * half, 0.9);

/** Monta a gruta sobre o terreno da ilha: piso, paredes, teto, furos e gola saem todos dos mesmos cortes. */
export function grottoPiece(data: GrottoData, island: Island, { terrainAt }: Pick<Land, 'terrainAt'>): GrottoPiece {
  const id = `${island.id}.${data.id}`;
  const jitter = jitterOf(id);
  const heading = (data.heading * Math.PI) / 180;
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const [x0, z0] = [island.x + data.x, island.z + data.z];
  const worldX = (x: number, z: number): number => x0 + x * cos - z * sin;
  const worldZ = (x: number, z: number): number => z0 + x * sin + z * cos;
  const ground = (x: number, z: number): number => terrainAt(worldX(x, z), worldZ(x, z));

  const [mouth] = data.path;
  const y = mouth.floor ?? Math.max(...[-1, -0.5, 0, 0.5, 1].map((t) => ground((mouth.side ?? 0) + t * mouth.half, LIP)));
  const wet = y < 0;

  // Alturas a partir do piso da boca, com o teto da parte alagada contado do mar.
  let floor = y;
  const stations = data.path.map((station) => {
    floor = station.floor ?? floor;
    return { z: -station.ahead, center: station.side ?? 0, half: station.half, floor: floor - y, roof: Math.max(floor, 0) + station.roof - y };
  });
  const sections: GrottoSection[] = [];
  stations.forEach((to, i) => {
    const from = stations[i - 1];
    if (from) {
      const parts = Math.max(1, Math.ceil((from.z - to.z) / SPACING));
      for (let k = 1; k < parts; k++) {
        const t = k / parts;
        // A rocha só abre: o que os dados pedem é sempre o mínimo.
        const half = lerp(from.half, to.half, t) + 0.3 * jitter(i, k, 0);
        const roof = lerp(from.roof, to.roof, t) + 0.35 * jitter(i, k, 1);
        const center = lerp(from.center, to.center, t) + (i > 1 || k > 4 ? 0.3 * (jitter(i, k, 2) - 0.5) : 0);
        sections.push({ z: lerp(from.z, to.z, t), center, half, floor: lerp(from.floor, to.floor, t), roof, crown: crownOf(roof, half) });
      }
    }
    sections.push({ ...to, crown: crownOf(to.roof, to.half) });
  });
  for (const { ahead, long } of data.skylights ?? []) {
    // As beiras do vão são cortes, para a rocha acabar nelas.
    for (const z of [-ahead + long / 2, -ahead - long / 2]) {
      const at = sectionAt(sections, z);
      const near = sections.findIndex((section, i) => i > 0 && i < sections.length - 1 && Math.abs(section.z - z) < 0.5);
      if (near >= 0) sections[near] = at;
      else sections.splice(sections.findIndex((section) => section.z < z), 0, at);
    }
  }
  const end = sections[sections.length - 1];
  const shafts = (data.skylights ?? []).map(({ ahead, long }): GrottoShaft => {
    const [z0, z1] = [-ahead - long / 2, -ahead + long / 2];
    const open = sections.filter(({ z }) => z > z0 - 1e-6 && z < z1 + 1e-6);
    const [x0, x1] = [Math.max(...open.map(({ center, half }) => center - half / 2)), Math.min(...open.map(({ center, half }) => center + half / 2))];
    const around = [x0, (x0 + x1) / 2, x1].flatMap((x) => [z0, (z0 + z1) / 2, z1].map((z) => ground(x, z) - y));
    return { x0, x1, z0, z1, crown: Math.max(...open.map(({ crown }) => crown)), low: Math.min(...around), high: Math.max(...around) };
  });

  const hoodAt = (at: GrottoSection, inward: -1 | 1): GrottoHood => {
    // O teto e a largura do trecho coberto por ela, que só se conhecem com o comprimento: três rodadas bastam.
    let length = 6;
    let hood!: GrottoHood;
    for (let round = 0; round < 3; round++) {
      const covered = sections.filter(({ z }) => (z - at.z) * inward >= 0 && (z - at.z) * inward <= length + SPACING);
      const wide = Math.max(...covered.map(({ center, half }) => Math.abs(center - at.center) + half));
      const crown = Math.max(...covered.map((section) => section.crown)) - at.floor;
      const hole = wide + HOLE_MARGIN;
      hood = { mouth: at.z, inward, length, floor: at.floor, center: at.center, hole, outer: hole + HOOD_WIDTH, brow: crown + 0.25, top: crown + 1.15 };
      const buried = (into: number): boolean =>
        [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].every((t) => {
          const across = t * (hood.outer + HOOD_FOOT);
          const rock = ground(at.center + across, at.z + inward * into) - y - at.floor;
          return rock >= hoodHeight(hood, across) + 0.15 && (Math.abs(across) > hole || rock >= crown + COVER);
        });
      length = 1.5;
      while (length < MAX_HOOD && !buried(length)) length += 0.5;
      hood = { ...hood, length };
    }
    return hood;
  };
  const hoods = [hoodAt(sections[0], -1), ...(data.through ? [hoodAt(end, 1)] : [])];

  const boulders = hoods.flatMap((hood, h) =>
    [-1, 1].map((side, k): Obstacle => {
      const radius = (0.6 + 0.2 * jitter(90 + h, k)) * (wet ? 1.7 : 1);
      // Sem passar da gola para o lado: entre a pedra e o barranco, quem escorrega ainda desce.
      const [x, z] = [hood.center + side * (hood.outer - radius - 0.05), hood.mouth - hood.inward * (LIP + 0.25)];
      const foot = ground(x, z);
      return { x: worldX(x, z), z: worldZ(x, z), radius, y0: foot - 0.6, y1: Math.max(foot, y + hood.floor, wet ? 0 : -Infinity) + 1 + 0.8 * jitter(90 + h, k, 1) * (wet ? 1 : 0.5) };
    }),
  );

  const edge = data.through ? end.z - LIP : end.z;
  const floorNav: NavFloor = {
    id: 'grotto',
    z0: edge,
    z1: LIP,
    height: (z) => sectionAt(sections, z).floor,
    halfWidth: (z) => sectionAt(sections, z).half,
    center: (z) => sectionAt(sections, z).center,
    holes: [],
  };

  const walls: NavWall[] = [];
  const ramps: NavRamp[] = [];
  const blocks: NavBlock[] = [];
  const wall = (ax: number, az: number, bx: number, bz: number, y0: number, y1: number): number => walls.push({ ax, az, bx, bz, y0: y0 - 1, y1: y1 + 0.5 });
  for (let i = 1; i < sections.length; i++) {
    const [a, b] = [sections[i - 1], sections[i]];
    const low = Math.min(a.floor, b.floor);
    const crown = Math.max(a.crown, b.crown);
    for (const side of [-1, 1]) wall(a.center + side * a.half, a.z, b.center + side * b.half, b.z, low, crown);
    // Teto: mais alto no meio, sempre na rocha desenhada ou um pouco abaixo dela.
    const hood = hoods.find(({ mouth, inward, length }) => (a.z - mouth) * inward < length && (b.z - mouth) * inward < length + SPACING);
    const [left, right] = [Math.min(a.center - a.half, b.center - b.half) - BULGE, Math.max(a.center + a.half, b.center + b.half) + BULGE];
    const [in0, in1] = [Math.max(a.center - a.half / 2, b.center - b.half / 2), Math.min(a.center + a.half / 2, b.center + b.half / 2)];
    const roof = Math.min(a.roof, b.roof);
    const middle = Math.min(a.roof + a.crown, b.roof + b.crown) / 2;
    const over = (across: number): number => (hood ? hood.floor + hoodHeight(hood, across - hood.center) : crown + 0.5);
    const shaft = shafts.find(({ z0, z1 }) => a.z < z1 + 1e-6 && b.z > z0 - 1e-6);
    const spans = shaft ? [[left, shaft.x0, roof], [shaft.x1, right, roof]] : in0 < in1 ? [[left, in0, roof], [in0, in1, middle], [in1, right, roof]] : [[left, right, roof]];
    for (const [x0, x1, y0] of spans) blocks.push({ x0, x1, z0: b.z, z1: a.z, y0, y1: Math.max(y0 + 0.3, over((x0 + x1) / 2)), ...(hood ? {} : { perch: false }) });
  }
  // Os lados da claraboia, até logo abaixo do terreno: quem cai nela desce reto.
  for (const { x0, x1, z0, z1, crown, low } of shafts) {
    const side = { y0: crown, y1: low - 0.05, perch: false };
    if (side.y1 <= crown) continue;
    blocks.push({ x0: x0 - 0.5, x1: x0, z0, z1, ...side }, { x0: x1, x1: x1 + 0.5, z0, z1, ...side });
    blocks.push({ x0: x0 - 0.5, x1: x1 + 0.5, z0: z0 - 0.5, z1: z0, ...side }, { x0: x0 - 0.5, x1: x1 + 0.5, z0: z1, z1: z1 + 0.5, ...side });
  }
  if (!data.through) wall(end.center - end.half, end.z, end.center + end.half, end.z, end.floor, end.crown);

  // A gola é maciça dos dois lados, também na soleira.
  for (const hood of hoods) {
    const { mouth: at, inward, length, center } = hood;
    const covered = sections.filter(({ z }) => (z - at) * inward >= 0 && (z - at) * inward <= length);
    const inner = Math.max(...covered.map(({ center: c, half }) => Math.abs(c - center) + half));
    const [z0, z1] = [Math.min(at - inward * LIP, at + inward * length), Math.max(at - inward * LIP, at + inward * length)];
    const edge = hood.hole + 0.2;
    for (const side of [-1, 1]) {
      const span = (near: number, far: number): { x0: number; x1: number; z0: number; z1: number } => {
        const [a, b] = [center + side * near, center + side * far];
        return { x0: Math.min(a, b), x1: Math.max(a, b), z0, z1 };
      };
      const y0 = hood.floor - HOOD_ROOT;
      blocks.push({ ...span(inner, edge), y0, y1: hood.floor + hoodHeight(hood, edge) });
      blocks.push({ ...span(edge, hood.outer), y0, y1: hood.floor + hoodHeight(hood, hood.outer) - 0.05 });
      for (const [near, far] of [[edge, hood.outer], [hood.outer, hood.outer + HOOD_FOOT]]) {
        const [a, b] = [near, far].map((across) => hood.floor + hoodHeight(hood, across));
        ramps.push({ id: 'hood', axis: 'x', ...span(near, far), from: side < 0 ? b : a, to: side < 0 ? a : b });
      }
    }
    // Sobre a soleira, o teto da boca. Dos lados dela, a rocha vai até a beira do piso: ali o terreno está furado.
    const first = covered.reduce((a, b) => (Math.abs(b.z - at) < Math.abs(a.z - at) ? b : a));
    const sill = { z0: Math.min(at, at - inward * LIP), z1: Math.max(at, at - inward * LIP), y1: hood.floor + hoodHeight(hood, inner / 2) };
    blocks.push({ x0: center - inner, x1: center + inner, ...sill, y0: first.roof });
    blocks.push({ x0: center - inner, x1: center - first.half, ...sill, y0: hood.floor - HOOD_ROOT }, { x0: center + first.half, x1: center + inner, ...sill, y0: hood.floor - HOOD_ROOT });
  }

  const holes = hoods.map(({ mouth: at, inward, length, floor, center, hole, brow }): HoleBox => {
    // Dois centímetros de piso passam por baixo do terreno: na soleira não sobra fresta.
    const lip = LIP - 0.02;
    const middle = at + (inward * (length - lip)) / 2;
    return { x: worldX(center, middle), z: worldZ(center, middle), heading, width: 2 * hole, depth: length + lip, y0: y + floor - 0.02, y1: y + floor + brow };
  });

  for (const { x0, x1, z0, z1, crown, high } of shafts) {
    const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    holes.push({ x: worldX(cx, cz), z: worldZ(cx, cz), heading, width: x1 - x0, depth: z1 - z0, y0: y + crown, y1: y + high + 1 });
  }

  // Só na água há casco para bater nela.
  const obstacles = [...boulders];
  if (wet) {
    for (const { mouth: at, inward, length, center, hole, outer, floor, brow } of hoods) {
      const radius = (outer - hole) / 2;
      for (const side of [-1, 1]) {
        for (let into = 0; into <= length; into += 1.5) {
          const [x, z] = [center + side * (hole + radius), at + inward * into];
          obstacles.push({ x: worldX(x, z), z: worldZ(x, z), radius, y0: y + floor - HOOD_ROOT, y1: y + floor + 0.6 * brow });
        }
      }
    }
  }

  const kind = data.soil ?? (wet ? 'sand' : 'mud');
  const cold = { kind, heat: 0 } as const;
  const lava = data.thread ? threadOf(data.thread, sections) : null;
  // Os mesmos pontos no mundo, a partir da boca.
  const run = lava && { width: lava.width, points: lava.points.map(([x, z]): Point => [worldX(x, z) - x0, worldZ(x, z) - z0]) };
  return {
    id, island: island.id, kind: 'grotto', x: x0, y, z: z0, heading,
    nav: { floors: [floorNav], ramps, walls, blocks },
    obstacles, holes, soil: run ? lavaSoil([run], { x: x0, z: z0 }, cold) : () => cold,
    plan: { kind: 'grotto', region: island.region, soil: kind, wet, sections, hoods, boulders, shafts, stone: data.stone, shards: data.shards ?? false, lava, ground: (x, z) => ground(x, z) - y },
  };
}

/** A linha do fio de lava, encostada na parede de corte em corte. */
function threadOf({ from, to, side, width = 1 }: LavaThread, sections: readonly GrottoSection[]): LavaRun {
  const spots = [sectionAt(sections, -from), ...sections.filter(({ z }) => z < -from - 0.4 && z > -to + 0.4), sectionAt(sections, -to)];
  return { width, points: spots.map(({ center, half, z }): Point => [center + side * (half - width / 2), z]) };
}

/** Limites da spec: boca, teto dos salões e dos corredores, e comprimento, na seca e na marinha. */
const DRY = { half: 1, mouth: 2.5, hall: 3, corridor: 2.5, longest: 90 };
const WET = { half: 2.5, mouth: 4, hall: 3, corridor: 3, longest: 45 };
/** A partir desta meia largura, é um salão. */
const HALL = 2;
/** Passagem ao lado do fio de lava, e altura de uma claraboia sobre o piso: fora do alcance de um salto. */
const BESIDE_LAVA = 1.5;
const SKYLIGHT = 3;

/** O que há de errado com uma gruta no lugar em que está. */
export function grottoProblems({ x, y, z, heading, plan: { wet, sections, hoods, shafts, lava } }: GrottoPiece, { terrainAt }: Pick<Land, 'terrainAt'>): string[] {
  const problems: string[] = [];
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const ground = (px: number, pz: number): number => terrainAt(x + px * cos - pz * sin, z + px * sin + pz * cos) - y;
  const limits = wet ? WET : DRY;
  const sea = -y;
  const clear = ({ floor, roof }: GrottoSection): number => roof - (wet ? Math.max(floor, sea) : floor);
  const end = sections[sections.length - 1];
  if (-end.z > limits.longest) problems.push(`comprida demais: ${-end.z} m`);

  for (const hood of hoods) {
    const at = sectionAt(sections, hood.mouth);
    if (at.half < limits.half - 1e-6) problems.push(`boca de só ${2 * at.half} m de largura`);
    if (clear(at) < limits.mouth - 1e-6) problems.push(`boca de só ${clear(at).toFixed(1)} m de altura`);
    if (hood.length >= MAX_HOOD) problems.push(`o morro não cobre a gola a ${MAX_HOOD} m da boca: falta encosta`);
    // De fora para a soleira, um degrau que se suba andando.
    if (y + at.floor < 0) continue;
    for (const t of [-1, -0.5, 0, 0.5, 1]) {
      const step = at.floor - ground(at.center + t * at.half, hood.mouth - hood.inward * (LIP + 0.05));
      if (step > 0.28 || step < -0.28) problems.push(`degrau de ${step.toFixed(2)} m na soleira`);
    }
  }
  for (const section of sections) {
    const least = section.half >= HALL ? limits.hall : limits.corridor;
    if (clear(section) < least - 1e-6) problems.push(`teto a ${clear(section).toFixed(1)} m do piso, a ${-section.z} m da boca`);
    if (!wet && y + section.floor < 0.5) problems.push(`piso seco a ${(y + section.floor).toFixed(1)} m do mar`);
    if (hoods.some(({ mouth, inward, length }) => (section.z - mouth) * inward < length)) continue;
    const rock = Math.min(...[-1, 0, 1].map((t) => ground(section.center + t * section.half, section.z))) - section.crown;
    if (rock < COVER) problems.push(`só ${rock.toFixed(1)} m de rocha sobre o teto, a ${-section.z} m da boca`);
  }
  for (const { x0, x1, z0, z1, crown, low } of shafts) {
    const where = `claraboia a ${(-(z0 + z1) / 2).toFixed(1)} m da boca`;
    if (Math.min(x1 - x0, z1 - z0) < 1) problems.push(`${where}: estreita demais`);
    if (crown - Math.max(...[z0, z1].map((z) => sectionAt(sections, z).floor)) < SKYLIGHT) problems.push(`${where}: baixa demais`);
    if (hoods.some(({ mouth, inward, length }) => ((inward < 0 ? z1 : z0) - mouth) * inward < length + 1)) problems.push(`${where}: debaixo da gola`);
    if (low < crown + 0.5) problems.push(`${where}: o terreno não a cobre`);
  }
  if (lava) {
    for (const [, z] of lava.points) {
      const beside = 2 * sectionAt(sections, z).half - lava.width;
      if (beside < BESIDE_LAVA - 1e-6) problems.push(`só ${beside.toFixed(1)} m ao lado da lava, a ${(-z).toFixed(1)} m da boca`);
    }
  }
  if (wet) {
    const deepest = Math.min(...sections.map(({ floor }) => floor)) + y;
    if (deepest < -3 || y > -1.5) problems.push(`água de ${-y} a ${-deepest} m: precisa de 1,5 a 3 m`);
    if (y + end.floor < 0 && hoods.length < 2) problems.push('sem praia no fim nem saída do outro lado');
  }
  return [...new Set(problems)];
}
