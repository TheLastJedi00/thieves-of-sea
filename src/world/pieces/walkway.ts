import type { NavBlock, NavRamp } from '../../player/nav';
import { isOver, massifsOf } from '../cliffs';
import type { Island } from '../islands';
import type { Land } from '../land';
import type { RegionId } from '../map';
import type { SolidPiece } from '../solids';

/**
 * Passagem de pedra presa à rocha: escada talhada onde a altura muda e bancada onde não muda. Lances, patamares e
 * degraus saem sozinhos do comprimento de cada trecho. Ao longo de uma parede, o meio fica a 2,2 m da linha dela.
 */
export interface Walkway {
  /** O meio do piso em cada quina, com a altura dele. Cada trecho reto tem 3 m ou mais. */
  readonly path: readonly (readonly [x: number, z: number, y: number])[];
  /** Largura do piso; sem ela, 1,6 m. */
  readonly width?: number;
  /** Rocha debaixo do piso, em metros, para uma ponte ou marquise; sem ela, desce até o chão. */
  readonly thick?: number;
}

export const WALKWAY = { width: 1.6, step: 0.25, flight: 12, landing: 2, slope: 35 } as const;

/** Lance de escada ou patamar, em metros ao longo do trecho, com as alturas no mundo. */
export interface WalkwayPart {
  readonly from: number;
  readonly to: number;
  readonly y0: number;
  readonly y1: number;
  /** Degraus, todos iguais e de até 0,25 m. Zero num patamar. */
  readonly steps: number;
}

/** O que o desenho lê de um trecho. No espaço da peça, `z` é `length / 2 - along`, e as alturas contam de `y` dela. */
export interface WalkwayPlan {
  readonly kind: 'walkway';
  readonly region: RegionId;
  readonly length: number;
  readonly width: number;
  readonly thick: number | null;
  /** Base da rocha, no mundo, quando ela desce até o chão. */
  readonly bottom: number;
  readonly parts: readonly WalkwayPart[];
  /** Lado encostado numa parede, no eixo X da peça: ali o desenho entra na rocha. Zero se nenhum. */
  readonly against: -1 | 0 | 1;
}

export interface WalkwayPiece extends SolidPiece {
  readonly rock: WalkwayPlan;
}

/** Comprimento de cada bloco debaixo de um lance: dentro dele, a rampa sobe menos que um degrau vencido a pé. */
const SLICE = 0.4;
const ROOT = 1.5;
const PROBE = 2;
/** Onde se procura a parede em que a passagem encosta, a partir do meio dela. */
const BEYOND = 2.6;

/** Lances e patamares de um trecho: meio patamar em cada quina, e outro a cada 12 m de escada. */
export function walkwayParts(length: number, y0: number, y1: number): WalkwayPart[] {
  const { flight, landing, step } = WALKWAY;
  const half = landing / 2;
  if (y0 === y1) return [{ from: -half, to: length + half, y0, y1, steps: 0 }];
  const count = Math.ceil((length + 1e-9) / (flight + landing));
  const run = (length - count * landing) / count;
  const parts: WalkwayPart[] = [{ from: -half, to: half, y0, y1: y0, steps: 0 }];
  for (let i = 0; i < count; i++) {
    const from = half + i * (run + landing);
    const [low, high] = [y0 + ((y1 - y0) * i) / count, y0 + ((y1 - y0) * (i + 1)) / count];
    parts.push({ from, to: from + run, y0: low, y1: high, steps: Math.ceil(Math.abs(high - low) / step - 1e-9) });
    parts.push({ from: from + run, to: from + run + landing, y0: high, y1: high, steps: 0 });
  }
  return parts;
}

/** As passagens de uma ilha, uma peça por trecho reto. */
export function walkwayPieces(island: Island, { terrainAt }: Pick<Land, 'terrainAt'>): WalkwayPiece[] {
  if (!island.walkways) return [];
  const masses = massifsOf(island).flatMap(({ masses }) => masses);
  return island.walkways.flatMap(({ path, width = WALKWAY.width, thick }, n) =>
    path.slice(1).map((to, m): WalkwayPiece => {
      const from = path[m];
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
      const [ux, uz] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
      const [x, z] = [island.x + (from[0] + to[0]) / 2, island.z + (from[1] + to[1]) / 2];
      let foot = Math.min(from[2], to[2]);
      for (let along = -length / 2 - 1; along <= length / 2 + 1; along += PROBE) {
        for (const side of [-1, 0, 1]) foot = Math.min(foot, terrainAt(x + ux * along - (uz * side * width) / 2, z + uz * along + (ux * side * width) / 2));
      }
      const bottom = foot - ROOT;
      const y = (Math.max(from[2], to[2]) + bottom) / 2;
      const parts = walkwayParts(length, from[2], to[2]);

      const ramps: NavRamp[] = [];
      const blocks: NavBlock[] = [];
      const across = { x0: -width / 2, x1: width / 2 };
      const block = (start: number, end: number, top: number): number =>
        blocks.push({ ...across, z0: length / 2 - end, z1: length / 2 - start, y0: (thick === undefined ? bottom : top - thick) - y, y1: top - y });
      for (const part of parts) {
        if (part.steps === 0) {
          block(part.from, part.to, part.y0);
          continue;
        }
        ramps.push({ id: 'stairs', axis: 'z', ...across, z0: length / 2 - part.to, z1: length / 2 - part.from, from: part.y1 - y, to: part.y0 - y });
        const count = Math.ceil((part.to - part.from) / SLICE);
        for (let i = 0; i < count; i++) {
          const [a, b] = [i / count, (i + 1) / count].map((t) => t * (part.to - part.from) + part.from);
          const [ya, yb] = [i / count, (i + 1) / count].map((t) => t * (part.y1 - part.y0) + part.y0);
          block(a, b, Math.min(ya, yb));
        }
      }
      // Do meio do piso, a linha da parede fica a 2,2 m.
      const against = ([-1, 1] as const).find((side) =>
        [0.25, 0.5, 0.75].every((t) => {
          const [px, pz] = [from[0] + ux * t * length - uz * side * BEYOND, from[1] + uz * t * length + ux * side * BEYOND];
          return masses.some((mass) => mass.height > from[2] + t * (to[2] - from[2]) + 0.5 && isOver(mass, px, pz));
        }),
      );
      const soil = { kind: island.region === 'crags' ? 'slab' : 'rock', heat: 0 } as const;
      return {
        id: `${island.id}.passagem.${n + 1}.${m + 1}`, island: island.id, kind: 'rock', x, y, z, heading: Math.atan2(ux, -uz),
        nav: { floors: [], ramps, walls: [], blocks },
        obstacles: [], holes: [], soil: () => soil,
        rock: { kind: 'walkway', region: island.region, length, width, thick: thick ?? null, bottom, parts, against: against ?? 0 },
      };
    }),
  );
}

/** O que há de errado com as medidas de uma passagem. */
export function walkwayProblems({ rock: { length, width, parts } }: WalkwayPiece): string[] {
  const problems: string[] = [];
  if (width < WALKWAY.width) problems.push(`piso de só ${width} m de largura`);
  if (length < 3) problems.push(`trecho de só ${length.toFixed(1)} m`);
  const steepest = Math.max(...parts.map(({ from, to, y0, y1 }) => (Math.atan2(Math.abs(y1 - y0), to - from) * 180) / Math.PI));
  if (steepest > WALKWAY.slope) problems.push(`escada de ${steepest.toFixed(1)}°`);
  return problems;
}
