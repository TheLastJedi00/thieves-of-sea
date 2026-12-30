import type { NavBlock, NavRamp, NavWall } from '../../player/nav';
import { brigantine } from '../../ships/configs/brigantine';
import { sloop } from '../../ships/configs/sloop';
import { HullShape } from '../../ships/hull-shape';
import type { Island } from '../islands';
import type { Land } from '../land';
import type { RegionId } from '../map';
import type { SoilKind } from '../soil';
import type { Obstacle, SolidPiece } from '../solids';
import { jitterOf } from './jitter';

/** O casco de um naufrágio: um trecho do da Chalupa ou do Bergantim, sem os castelos. */
export interface WreckHull {
  readonly ship: 'sloop' | 'brigantine';
  /** Trecho que sobrou, de 0 (popa) a 1 (proa). Uma ponta em 0 ou 1 está inteira; as outras, rasgadas. */
  readonly from: number;
  readonly to: number;
  /** Quanto dele está debaixo do chão da origem, em metros, do ponto mais baixo para cima. */
  readonly buried: number;
  /** Quanto tomba para estibordo, em graus. Perto de 180, está emborcado. */
  readonly roll?: number;
  /** Quanto a proa se ergue, em graus. */
  readonly pitch?: number;
  /** Trecho em que o convés ainda está no lugar, na mesma medida de `from` e `to`. Na proa, leve-o até 1: diante dele sobraria um poço. */
  readonly deck?: readonly [from: number, to: number];
  /** Entalado entre pedras: pode ficar no ar, contanto que uma das pontas toque o chão. */
  readonly wedged?: boolean;
  /** Tábuas arrancadas do costado, deixando ver as cavernas: quantos rombos. */
  readonly gaps?: number;
}

/** O que está espalhado em volta, no espaço da peça. `turn` em graus: 0 aponta para o -Z. */
export type WreckPart = { readonly at: readonly [x: number, z: number]; readonly turn?: number } & (
  | { /** Mastro, verga ou tronco de jangada caído, com o meio em `at`. */ readonly part: 'spar'; readonly length: number; readonly radius?: number }
  | { /** Pedaço de convés no chão. */ readonly part: 'planks'; readonly width: number; readonly length: number }
  | { readonly part: 'anchor' }
  | { /** Monte da carga derramada; sem cor, carvão. */ readonly part: 'heap'; readonly radius: number; readonly height: number; readonly color?: string }
  | { /** Caixote; `up` o põe sobre outro. */ readonly part: 'crate'; readonly up?: number }
);

/** Naufrágio, como está escrito nos dados da ilha. Um navio partido em dois são duas peças. */
export interface WreckData {
  readonly kind: 'wreck';
  readonly id: string;
  /** A partir do centro da ilha: o meio do trecho de casco. */
  readonly x: number;
  readonly z: number;
  /** Rumo da proa, em graus de bússola. */
  readonly heading: number;
  readonly hull?: WreckHull;
  readonly parts?: readonly WreckPart[];
  /** Tinta sobre a madeira; sem ela, a cinzenta de sol e sal. */
  readonly wood?: string;
  readonly skyline?: boolean;
}

export type Point3 = readonly [x: number, y: number, z: number];

/** Barra de madeira de um ponto a outro. */
export interface Timber {
  readonly from: Point3;
  readonly to: Point3;
  readonly radius: number;
}

/** Uma quina do costado, no espaço da peça, com a UV em metros. */
export interface HullPoint {
  readonly p: Point3;
  readonly uv: readonly [number, number];
}

/** Volume a arrancar do costado, em metros do navio: ao longo, na altura e só num bordo. */
export interface HullGap {
  readonly side: 1 | -1;
  readonly z0: number;
  readonly z1: number;
  readonly y0: number;
  readonly y1: number;
}

/** O costado em grade: `points[bordo][caverna][fiada]`, com o que se vê de cada painel. */
export interface HullGrid {
  readonly points: readonly (readonly (readonly HullPoint[])[])[];
  /** Painéis fora do chão, na ordem [bordo, caverna, fiada]. */
  readonly panels: readonly (readonly [side: number, station: number, row: number])[];
  /** Altura de cada fiada, em metros do navio: abaixo de zero, piche. */
  readonly rows: readonly number[];
  /** Contorno de cada caverna no espaço do navio, por fiada: altura e meia largura. */
  readonly profiles: readonly { readonly z: number; readonly outline: readonly (readonly [y: number, half: number])[] }[];
  /** Se a popa está inteira, e há espelho a fechar. */
  readonly transom: boolean;
  /** Convés: de bordo a bordo, uma linha por caverna. */
  readonly deck: readonly (readonly [port: HullPoint, starboard: HullPoint])[];
  readonly gaps: readonly HullGap[];
  /** Leva do espaço do navio ao da peça. */
  readonly pose: HullPose;
}

export interface HullPose {
  /** Em radianos. */
  readonly roll: number;
  readonly pitch: number;
  /** Meio do trecho, em metros do navio, e quanto ele sobe. */
  readonly middle: number;
  readonly lift: number;
}

export interface WreckPlan {
  readonly kind: 'wreck';
  readonly region: RegionId;
  readonly wood: string;
  readonly skyline: boolean;
  readonly hull: HullGrid | null;
  readonly wedged: boolean;
  /** Chão à sombra do casco emborcado ou do convés, um pouco acima do terreno. */
  readonly shade: readonly (readonly Point3[])[];
  /** Solo desse chão: o do lugar, sem o capim, que ali não nasce. */
  readonly soil: SoilKind;
  /** Quanto céu entra: aberto por cima, ou só pelas pontas rasgadas, nestes Z. */
  readonly roofed: readonly [z0: number, z1: number] | null;
  readonly mouths: readonly number[];
  readonly ribs: readonly Timber[];
  readonly spars: readonly Timber[];
  readonly planks: readonly { readonly at: Point3; readonly turn: number; readonly width: number; readonly length: number }[];
  readonly anchors: readonly { readonly at: Point3; readonly turn: number }[];
  readonly crates: readonly { readonly at: Point3; readonly turn: number }[];
  readonly heaps: readonly { readonly at: Point3; readonly radius: number; readonly height: number; readonly color: string }[];
}

export interface WreckPiece extends SolidPiece {
  readonly plan: WreckPlan;
}

export const GRAY_WOOD = '#a08f7a';
export const CRATE = 0.75;
/** Madeira queimada, e carvão. */
export const CHARRED_WOOD = '#5d5049';
const COAL = '#26232a';
/** Perfil de um monte: raio e altura, em partes dos dele. */
export const HEAP = [[1, 0], [0.62, 0.62], [0.2, 1]] as const;
export const PLANKS_THICK = 0.14;
/** Distância entre as cavernas à mostra, com lugar para passar entre elas. */
const RIB_SPACING = 0.95;
const RIB = 0.09;
/** Abaixo desta altura do chão, em metros, pode haver casco de navio para bater no naufrágio. */
const TIDE = 0.5;
/** Meia largura da borda abaixo da qual a proa é maciça. */
const BEAK = 1.1;
/** Pé-direito para se entrar debaixo do convés, e em quantas faixas ele é medido. */
const HEADROOM = 2;
const DECK_STRIPS = 8;
/** De quanto em quanto a caverna do costado é amostrada, em metros. */
const STATION = 1.1;

const shapes = new Map<string, HullShape>();
function shapeOf(ship: WreckHull['ship']): HullShape {
  let shape = shapes.get(ship);
  if (!shape) shapes.set(ship, (shape = new HullShape({ ...(ship === 'sloop' ? sloop : brigantine), castles: [] })));
  return shape;
}

/** Do espaço do navio ao da peça. O desenho monta a mesma conta em matriz. */
export function posed({ roll, pitch, middle, lift }: HullPose, x: number, y: number, z: number): Point3 {
  const dz = z - middle;
  const [cp, sp] = [Math.cos(pitch), Math.sin(pitch)];
  const [up, along] = [y * cp - dz * sp, y * sp + dz * cp];
  const [cr, sr] = [Math.cos(roll), Math.sin(roll)];
  return [x * cr + up * sr, up * cr - x * sr + lift, along];
}

export function wreckPiece(data: WreckData, island: Island, { terrainAt, soilAt }: Pick<Land, 'terrainAt'> & Partial<Pick<Land, 'soilAt'>>): WreckPiece {
  const id = `${island.id}.${data.id}`;
  const jitter = jitterOf(id);
  const heading = (data.heading * Math.PI) / 180;
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const [x0, z0] = [island.x + data.x, island.z + data.z];
  const world = (x: number, z: number): { x: number; z: number } => ({ x: x0 + x * cos - z * sin, z: z0 + x * sin + z * cos });
  const y = terrainAt(x0, z0);
  const ground = (x: number, z: number): number => {
    const at = world(x, z);
    return terrainAt(at.x, at.z) - y;
  };
  const above = ([x, h, z]: Point3): number => h - ground(x, z);

  const walls: NavWall[] = [];
  const blocks: NavBlock[] = [];
  const ramps: NavRamp[] = [];
  const obstacles: Obstacle[] = [];
  const ribs: Timber[] = [];
  const shade: Point3[][] = [];
  let hull: HullGrid | null = null;
  let roofed: [number, number] | null = null;
  const mouths: number[] = [];

  if (data.hull) {
    const { ship, from, to, buried, gaps: holes = 2, deck } = data.hull;
    const shape = shapeOf(ship);
    const span = (to - from) * shape.length;
    const middle = shape.z((from + to) / 2);
    const [roll, pitch] = [data.hull.roll ?? 0, data.hull.pitch ?? 0].map((degrees) => (degrees * Math.PI) / 180);
    const flipped = Math.cos(roll) < 0;

    // Cavernas: as da forma do casco, ralas, com as pontas do trecho. A roda de proa guarda as dela.
    const stations: number[] = [from];
    for (const s of shape.stations()) {
      if (s <= from || s >= to) continue;
      const gap = (s - stations[stations.length - 1]) * shape.length;
      if (gap >= (s > 0.9 ? 0.45 : STATION) && (to - s) * shape.length > 0.3) stations.push(s);
    }
    stations.push(to);
    const last = shape.levels.length - 1;
    const rows = shape.levels.map((_, j) => j).filter((j) => j === last || j % 2 === last % 2 || (flipped && j === 0));

    // O ponto mais baixo fica enterrado o que os dados pedem.
    const pose: HullPose = { roll, pitch, middle, lift: 0 };
    const outline = stations.flatMap((s) => rows.flatMap((j) => { const p = shape.section(s)[j]; return [posed(pose, p.x, p.y, p.z), posed(pose, -p.x, p.y, p.z)]; }));
    const settled: HullPose = { ...pose, lift: -buried - Math.min(...outline.map((p) => p[1])) };

    const points = [1, -1].map((side) =>
      stations.map((s) => {
        const section = shape.section(s);
        return rows.map((j): HullPoint => {
          const { x, y: h, z, v } = section[j];
          return { p: posed(settled, side * x, h, z), uv: [-z, v] };
        });
      }),
    );

    const panels: [number, number, number][] = [];
    points.forEach((bord, side) => {
      for (let i = 0; i < stations.length - 1; i++) {
        for (let j = 0; j < rows.length - 1; j++) {
          const [a, b, c, d] = [bord[i][j].p, bord[i + 1][j].p, bord[i + 1][j + 1].p, bord[i][j + 1].p];
          if (Math.max(...[a, b, c, d].map(above)) < -0.02) continue;
          panels.push([side, i, j]);
          solidPanel(a, b, c, d, walls, blocks);
        }
      }
    });
    const transom = from === 0;
    if (transom) {
      const [right, left] = points.map((bord) => bord[0]);
      for (let j = 0; j < rows.length - 1; j++) {
        const corners = [left[j].p, right[j].p, right[j + 1].p, left[j + 1].p] as const;
        if (Math.max(...corners.map(above)) > 0) solidPanel(...corners, walls, blocks);
      }
    }

    // No bico da proa não cabe um corpo: é maciço até a borda, ou alguém ficaria entalado ali.
    points[0].forEach((row, i) => {
      if (i === 0 || shape.section(stations[i - 1])[last].x > BEAK) return;
      const four = [points[0][i - 1][rows.length - 1].p, points[1][i - 1][rows.length - 1].p, row[rows.length - 1].p, points[1][i][rows.length - 1].p];
      const [xs, ys, zs] = [0, 1, 2].map((axis) => four.map((p) => p[axis]));
      const foot = Math.min(...points.flatMap((bord) => bord[i].map(({ p }) => p[1])));
      blocks.push({ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y0: Math.min(foot, ...ys), y1: Math.max(...ys) });
    });

    // Convés que ainda está no lugar: rampas que atravessam o navio, com o tombo dele.
    const planking: [HullPoint, HullPoint][] = [];
    if (deck && !flipped) {
      const along = stations.filter((s) => s > deck[0] && s < deck[1]);
      for (const s of [deck[0], ...along, deck[1]]) {
        const h = shape.mainDeckY(s);
        const { x, z } = shape.sectionPointAt(s, h);
        planking.push([{ p: posed(settled, -x, h, z), uv: [-x, -z] }, { p: posed(settled, x, h, z), uv: [x, -z] }]);
      }
      for (let i = 1; i < planking.length; i++) {
        const [[p0, s0], [p1, s1]] = [planking[i - 1], planking[i]];
        const wide = Math.min(p0.p[0], p1.p[0]);
        const far = Math.max(s0.p[0], s1.p[0]);
        const [z0, z1] = [Math.min(p0.p[2], p1.p[2]), Math.max(p0.p[2], p1.p[2])];
        const [port, starboard] = [(p0.p[1] + p1.p[1]) / 2, (s0.p[1] + s1.p[1]) / 2];
        ramps.push({ id: 'deck', axis: 'x', x0: wide, x1: far, z0, z1, from: port, to: starboard });
        // Onde mal se cabe de pé debaixo dele, não se entra: entre o teto e o costado, um corpo ficaria preso.
        for (let k = 0; k < DECK_STRIPS; k++) {
          const [a, b] = [k / DECK_STRIPS, (k + 1) / DECK_STRIPS];
          const [xa, xb] = [wide + (far - wide) * a, wide + (far - wide) * b];
          const under = Math.min(port + (starboard - port) * a, port + (starboard - port) * b);
          const floor = Math.max(ground(xa, z0), ground(xb, z0), ground(xa, z1), ground(xb, z1));
          if (under > floor && under - floor < HEADROOM) blocks.push({ x0: xa, x1: xb, z0, z1, y0: floor - 0.5, y1: under - 0.02, perch: false });
        }
      }
    }

    // Rombos no costado, e tábuas de comprimentos diferentes na beira rasgada.
    const gaps: HullGap[] = [];
    const torn = [...(from > 0 ? [[from, -1]] : []), ...(to < 1 ? [[to, 1]] : [])];
    torn.forEach(([s, out], end) => {
      const z = shape.z(s);
      for (const side of [1, -1] as const) {
        const [low, high] = [Math.max(-1.5, -shape.keelDepth(s)), shape.gunwaleY(s)];
        for (let k = 0; low + 0.5 * k < high; k += 1) {
          const deep = 0.9 * jitter(end, side + 1, k);
          if (deep < 0.2) continue;
          const y1 = low + 0.5 * k + 0.25 + 0.25 * Math.round(jitter(end, side + 1, k, 1));
          // `out` olha para fora do trecho, e a proa está em -Z.
          gaps.push({ side, z0: out > 0 ? z - 0.8 : z - deep, z1: out > 0 ? z + deep : z + 0.8, y0: low + 0.5 * k, y1 });
        }
      }
    });
    for (let k = 0; k < holes; k++) {
      const s = from + (to - from) * (0.2 + 0.6 * ((k + jitter(60, k)) / holes));
      const side = k % 2 === 0 ? 1 : -1;
      const z = shape.z(s);
      const y0 = (flipped ? -0.75 : 0) + 0.25 * Math.round(2 * jitter(61, k));
      const long = 0.7 + 0.6 * jitter(62, k);
      gaps.push({ side, z0: z - long, z1: z + long * 0.6, y0, y1: y0 + 0.25 }, { side, z0: z - long * 0.5, z1: z + long, y0: y0 + 0.25, y1: y0 + 0.5 });
    }
    const profiles = stations.map((s) => ({ z: shape.z(s), outline: rows.map((j) => { const p = shape.section(s)[j]; return [p.y, p.x] as const; }) }));
    hull = { points, panels, profiles, rows: rows.map((j) => shape.levels[j]), transom, deck: planking, gaps, pose: settled };

    // Cavernas à mostra: além da beira rasgada, cada vez mais baixas, e uma atrás de cada rombo.
    const rib = (s: number, side: 1 | -1, reach: number, solid: boolean): void => {
      const section = shape.section(s);
      const top = Math.max(2, Math.round(reach * (rows.length - 1)));
      // Emborcado, elas nascem da borda, que é o que está no chão.
      const row = (j: number): number => (flipped ? rows.length - 1 - j : j);
      const at = (j: number): Point3 => {
        const p = section[rows[row(j)]];
        return posed(settled, side * Math.max(0, p.x - RIB - 0.02), p.y, p.z);
      };
      for (let j = 0; j < top; j += 2) {
        const [a, b] = [at(j), at(Math.min(top, j + 2))];
        if (Math.max(above(a), above(b)) < 0 || Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05) continue;
        ribs.push({ from: a, to: b, radius: RIB });
        if (!solid) continue;
        for (let t = 0; t < 2; t++) {
          const [p, q] = [t / 2, (t + 1) / 2].map((f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
          blocks.push({ x0: Math.min(p[0], q[0]) - RIB, x1: Math.max(p[0], q[0]) + RIB, z0: Math.min(p[2], q[2]) - RIB, z1: Math.max(p[2], q[2]) + RIB, y0: Math.min(p[1], q[1]), y1: Math.max(p[1], q[1]) });
        }
      }
    };
    torn.forEach(([s, out], end) => {
      for (let k = 1; k <= 3; k++) {
        const at = s + (out * (k - 0.45) * RIB_SPACING) / shape.length;
        if (at < 0.02 || at > 0.95) continue;
        for (const side of [1, -1] as const) rib(at, side, (flipped ? 0.95 : 0.98) - 0.2 * k * (0.6 + 0.6 * jitter(end, k, side + 1, 5)), true);
      }
      mouths.push(posed(settled, 0, 0, shape.z(s))[2]);
    });
    for (let k = 0; k < holes; k++) {
      const s = from + (to - from) * (0.2 + 0.6 * ((k + jitter(60, k)) / holes));
      rib(s, k % 2 === 0 ? 1 : -1, 1, false);
    }

    // Debaixo do casco emborcado ou do convés, o chão fica na sombra.
    const cover = flipped ? [from, to] : planking.length > 0 ? deck! : null;
    if (cover) {
      const ends = cover.map((s) => posed(settled, 0, 0, shape.z(s))[2]);
      roofed = [Math.min(...ends), Math.max(...ends)];
      const slices = Math.max(2, Math.ceil(((cover[1] - cover[0]) * shape.length) / 1));
      for (let k = 0; k <= slices; k++) {
        const s = cover[0] + ((Math.min(cover[1], 0.93) - cover[0]) * k) / slices;
        // Largura do casco na altura do chão, de cada bordo.
        const edge = (side: 1 | -1): number => {
          let [best, x] = [Infinity, 0];
          for (let j = 0; j < shape.levels.length; j++) {
            const p = shape.section(s)[j];
            const at = posed(settled, side * p.x, p.y, p.z);
            if (Math.abs(above(at)) < best) [best, x] = [Math.abs(above(at)), at[0]];
          }
          return x;
        };
        const [low, high] = [edge(-1), edge(1)].sort((p, q) => p - q);
        const [a, b] = [Math.min(low + 0.12, 0), Math.max(high - 0.12, 0)];
        const z = posed(settled, 0, 0, shape.z(s))[2];
        shade.push([0, 1 / 3, 2 / 3, 1].map((t): Point3 => { const x = a + (b - a) * t; return [x, ground(x, z) + 0.04, z]; }));
      }
    }

    // O casco dos navios bate no contorno, e não no meio dele.
    for (let along = 0; along <= span; along += 0.8) {
      const s = from + along / shape.length;
      const section = shape.section(Math.min(to, s));
      for (const side of [1, -1]) {
        const column = section.map((p) => posed(settled, side * p.x, p.y, p.z)).filter((p) => above(p) > 0);
        if (column.length === 0) continue;
        const wide = column.reduce((a, b) => (side * a[0] > side * b[0] ? a : b));
        const [low, high] = [Math.min(...column.map((p) => p[1])), Math.max(...column.map((p) => p[1]))];
        if (y + ground(wide[0], wide[2]) > TIDE) continue;
        obstacles.push({ ...world(wide[0] - side * 0.15, wide[2]), radius: 0.15, y0: y + low, y1: y + high });
      }
    }
  }

  const plan = { spars: [] as Timber[], planks: [] as WreckPlan['planks'][number][], anchors: [] as WreckPlan['anchors'][number][], crates: [] as WreckPlan['crates'][number][], heaps: [] as WreckPlan['heaps'][number][] };
  (data.parts ?? []).forEach((part) => {
    const turn = ((part.turn ?? 0) * Math.PI) / 180;
    const [x, z] = part.at;
    const [dx, dz] = [Math.sin(turn), -Math.cos(turn)];
    const row = (from: Point3, to: Point3, radius: number): void => {
      const count = Math.ceil(Math.hypot(to[0] - from[0], to[2] - from[2]) / (1.6 * radius));
      for (let k = 0; k <= count; k++) {
        const t = k / count;
        const h = y + from[1] + (to[1] - from[1]) * t;
        obstacles.push({ ...world(from[0] + (to[0] - from[0]) * t, from[2] + (to[2] - from[2]) * t), radius, y0: h - radius, y1: h + radius });
      }
    };
    switch (part.part) {
      case 'spar': {
        const { length, radius = 0.2 } = part;
        const end = (out: number): Point3 => {
          const [px, pz] = [x + dx * out * (length / 2), z + dz * out * (length / 2)];
          return [px, ground(px, pz) + 0.7 * radius, pz];
        };
        plan.spars.push({ from: end(-1), to: end(1), radius });
        row(end(-1), end(1), radius);
        break;
      }
      case 'planks':
        plan.planks.push({ at: [x, ground(x, z), z], turn, width: part.width, length: part.length });
        break;
      case 'anchor': {
        plan.anchors.push({ at: [x, ground(x, z), z], turn });
        row([x - dx * 0.8, ground(x, z) + 0.2, z - dz * 0.8], [x + dx * 0.7, ground(x, z) + 0.35, z + dz * 0.7], 0.2);
        break;
      }
      case 'heap': {
        const { radius, height, color = COAL } = part;
        const foot = ground(x, z) - 0.1;
        plan.heaps.push({ at: [x, foot, z], radius, height, color });
        for (let k = 0; k < 4; k++) obstacles.push({ ...world(x, z), radius: radius * (0.9 - 0.2 * k), y0: y + foot + (k * height) / 4 - (k === 0 ? 0.3 : 0), y1: y + foot + ((k + 1) * height) / 4 });
        break;
      }
      case 'crate': {
        // Um pouco enterrado, para não mostrar o fundo numa encosta. Só gira de 90 em 90 graus na colisão.
        const h = part.up === undefined ? ground(x, z) - 0.1 : ground(x, z) - 0.1 + part.up * CRATE;
        plan.crates.push({ at: [x, h, z], turn });
        const half = CRATE * (0.5 + 0.2 * Math.abs(Math.sin(2 * turn)));
        blocks.push({ x0: x - half, x1: x + half, z0: z - half, z1: z + half, y0: h, y1: h + CRATE });
        break;
      }
    }
  });

  const soil = { kind: 'forest', heat: 0 } as const;
  // Só ao ser lido, por quem desenha: o solo depende da sombra das plantas, que desviam desta peça.
  const under = (): SoilKind => {
    const below = soilAt?.(x0, z0).kind ?? 'sand';
    return below === 'grass' ? 'forest' : below;
  };
  return {
    id, island: island.id, kind: 'wreck', x: x0, y, z: z0, heading,
    nav: { floors: [], ramps, walls, blocks }, obstacles, holes: [], soil: () => soil,
    plan: { kind: 'wreck', region: island.region, wood: data.wood ?? GRAY_WOOD, skyline: data.skyline ?? false, hull, wedged: data.hull?.wedged ?? false, shade, get soil() { return under(); }, roofed, mouths, ribs, ...plan },
  };
}

/** A colisão de um painel do casco: parede, se está a prumo; se pende, caixas, que barram também a cabeça de quem salta embaixo. */
function solidPanel(a: Point3, b: Point3, c: Point3, d: Point3, walls: NavWall[], blocks: NavBlock[]): void {
  const heights = [a, b, c, d].map((p) => p[1]);
  const [y0, y1] = [Math.min(...heights), Math.max(...heights)];
  const [ax, az, bx, bz] = [(a[0] + d[0]) / 2, (a[2] + d[2]) / 2, (b[0] + c[0]) / 2, (b[2] + c[2]) / 2];
  const lean = Math.max(Math.hypot(d[0] - a[0], d[2] - a[2]), Math.hypot(c[0] - b[0], c[2] - b[2]));
  const rise = Math.max(Math.abs(d[1] - a[1]), Math.abs(c[1] - b[1]));
  if (rise < 0.02 && lean < 0.02) return;
  if (lean < 0.06) walls.push({ ax, az, bx, bz, y0, y1 });
  else {
    // Laje em três trechos, para seguir a planta do casco, que afina.
    for (let k = 0; k < 3; k++) {
      const mix = (p: Point3, q: Point3, t: number): Point3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
      const four = [mix(a, b, k / 3), mix(a, b, (k + 1) / 3), mix(d, c, k / 3), mix(d, c, (k + 1) / 3)];
      const [xs, ys, zs] = [0, 1, 2].map((axis) => four.map((p) => p[axis]));
      blocks.push({ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y0: Math.min(...ys), y1: Math.max(...ys) });
    }
  }
}

/** Meia largura do casco num ponto do espaço do navio; zero fora do trecho que sobrou. */
export function hullWidth({ profiles }: Pick<HullGrid, 'profiles'>, y: number, z: number): number {
  // De popa a proa, o Z diminui.
  const i = profiles.findIndex((profile) => profile.z <= z);
  if (i < 0 || (i === 0 && z - profiles[0].z > 0.05)) return 0;
  const half = ({ outline }: HullGrid['profiles'][number]): number => {
    const k = outline.findIndex(([height]) => height >= y);
    if (k < 0) return 0;
    if (k === 0) return outline[0][0] - y > 0.05 ? 0 : outline[0][1];
    const [[y0, a], [y1, b]] = [outline[k - 1], outline[k]];
    return y1 - y0 < 1e-6 ? b : a + ((b - a) * (y - y0)) / (y1 - y0);
  };
  if (i === 0) return half(profiles[0]);
  const [aft, fore] = [profiles[i - 1], profiles[i]];
  const t = (aft.z - z) / (aft.z - fore.z);
  return half(aft) * (1 - t) + half(fore) * t;
}

/** O que há de errado com um naufrágio no lugar em que está: solto no ar ou todo enterrado. */
export function wreckProblems({ x, y, z, heading, plan: { hull, wedged } }: WreckPiece, { terrainAt }: Pick<Land, 'terrainAt'>): string[] {
  if (!hull) return [];
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const over = ([px, h, pz]: Point3): number => h - (terrainAt(x + px * cos - pz * sin, z + px * sin + pz * cos) - y);
  const problems: string[] = [];
  const stations = hull.points[0].length;
  const lows = Array.from({ length: stations }, (_, i) => Math.min(...hull.points.flatMap((bord) => bord[i].map(({ p }) => over(p)))));
  const floating = lows.filter((low) => low > 0.3).length;
  if (floating > (wedged ? stations - 1 : stations / 4)) problems.push(`casco no ar em ${floating} de ${stations} cavernas`);
  if (hull.panels.length < hull.points[0][0].length) problems.push('casco quase todo enterrado');
  return problems;
}
