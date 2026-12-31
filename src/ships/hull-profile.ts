import { invLerp, lerp } from '../core/math';
import type { Vec3 } from '../player/nav';
import { planOf, type HullPlan, type PlanPoint } from './hull-plan';
import type { HullShape } from './hull-shape';
import type { ShipConfig } from './types';

/** Fatia do casco entre duas alturas: a maior meia-largura dela em cada trecho do comprimento, ou -1 onde não há casco. */
export interface HullBand {
  readonly y0: number;
  readonly y1: number;
  readonly half: Float64Array;
}

/** O casco como o fundo e os obstáculos o veem: a prumo, com a linha d'água em y = 0. */
export interface HullProfile {
  readonly draft: number;
  /** Altura da borda mais alta. */
  readonly top: number;
  /** Alcance de tudo isto em volta do meio do navio, em planta. */
  readonly radius: number;
  /** Pontos que sondam o fundo: a até `POINT_GAP` metros um do outro, em quatro níveis. */
  readonly points: readonly Vec3[];
  readonly bands: readonly HullBand[];
  /** Começo do primeiro trecho das fatias e o comprimento de cada um, da proa para a popa. */
  readonly bow: number;
  readonly slice: number;
  /** A maior largura entre a linha d'água e o convés principal: é o que os outros navios encontram. */
  readonly plan: HullPlan;
  /** Comprimento × boca × calado, em m³: a massa, num choque. */
  readonly bulk: number;
}

export const POINT_GAP = 1.25;
/** O nível da sapata dos paredões, que fica a 1 m de profundidade. */
const SHELF_LEVEL = 0.8;
/** Altura das fatias e quantos trechos cada uma tem. */
const BAND = 0.5;
const SLICES = 48;
/** Níveis em que se mede a planta, entre a linha d'água e o convés principal. */
const PLAN_LEVELS = 6;

/** Tabela fixa do casco, tirada da mesma forma que o desenho. */
export function hullProfile(shape: HullShape, { hull: { draft, length, beam } }: Pick<ShipConfig, 'hull'>): HullProfile {
  const stations = shape.stations();
  const top = Math.max(...stations.map((s) => shape.gunwaleY(s)));

  /** O costado de estibordo na altura `y`, da popa à proa, onde há casco nela. */
  const outlineAt = (y: number): { x: number; z: number }[] => {
    const line = stations.filter((s) => shape.section(s)[0].y <= y + 1e-9).map((s) => shape.sectionPointAt(s, y));
    // O espelho é curvo: o meio dele passa das alhetas.
    return y >= shape.counterY ? [{ x: line[0].x, z: line[0].z + shape.transomBulge }, ...line] : line;
  };

  const points: Vec3[] = [];
  for (const level of [0, -SHELF_LEVEL, -(SHELF_LEVEL + draft) / 2, -draft]) {
    // Onde a quilha sobe, o ponto a acompanha.
    const line = stations.map((s) => {
      const y = Math.max(level, shape.section(s)[0].y);
      return { ...shape.sectionPointAt(s, y), y };
    });
    const [stern, bow] = [line[0], line[line.length - 1]];
    const add = (x: number, y: number, z: number): void => {
      points.push({ x, y, z });
      if (x > 0.01) points.push({ x: -x, y, z });
    };
    const across = Math.ceil(stern.x / POINT_GAP);
    for (let i = 0; i < across; i++) add((i * stern.x) / across, stern.y, stern.z);
    // Pontos a passos iguais ao longo do costado, da popa à roda de proa.
    const lengths = line.slice(1).map((p, i) => Math.hypot(p.x - line[i].x, p.z - line[i].z));
    const total = lengths.reduce((sum, length) => sum + length, 0);
    const count = Math.ceil(total / POINT_GAP);
    for (let k = 0, i = 0, passed = 0; k < count; k++) {
      const along = (k * total) / count;
      while (passed + lengths[i] <= along) passed += lengths[i++];
      const [aft, fore, t] = [line[i], line[i + 1], (along - passed) / lengths[i]];
      add(lerp(aft.x, fore.x, t), lerp(aft.y, fore.y, t), lerp(aft.z, fore.z, t));
    }
    add(bow.x, bow.y, bow.z);
  }

  const rows = Math.ceil((top + draft) / BAND);
  const outlines = Array.from({ length: rows + 1 }, (_, i) => outlineAt(lerp(-draft, top, i / rows)));
  const zs = outlines.flat().map(({ z }) => z);
  const [bow, stern] = [Math.min(...zs), Math.max(...zs)];
  const slice = (stern - bow) / SLICES;
  /** Maior meia-largura de um contorno em cada trecho. */
  const widths = outlines.map((outline) => {
    const half = new Float64Array(SLICES).fill(-1);
    for (let i = 1; i < outline.length; i++) {
      const [aft, fore] = [outline[i - 1], outline[i]];
      const [z0, z1] = [Math.min(aft.z, fore.z), Math.max(aft.z, fore.z)];
      const at = (z: number): number => (z1 - z0 < 1e-9 ? Math.max(aft.x, fore.x) : lerp(aft.x, fore.x, invLerp(aft.z, fore.z, z)));
      for (let k = Math.max(0, Math.floor((z0 - bow) / slice)); k < SLICES && bow + k * slice <= z1; k++) {
        half[k] = Math.max(half[k], at(Math.max(z0, bow + k * slice)), at(Math.min(z1, bow + (k + 1) * slice)));
      }
    }
    return half;
  });
  const bands = Array.from({ length: rows }, (_, i): HullBand => ({
    y0: lerp(-draft, top, i / rows),
    y1: lerp(-draft, top, (i + 1) / rows),
    half: widths[i].map((half, k) => Math.max(half, widths[i + 1][k])),
  }));

  let radius = Math.max(...points.map(({ x, z }) => Math.hypot(x, z)));
  for (const { half } of bands) half.forEach((x, k) => {
    if (x >= 0) radius = Math.max(radius, Math.hypot(x, bow + k * slice), Math.hypot(x, bow + (k + 1) * slice));
  });
  const sides = stations.flatMap((s): PlanPoint[] => Array.from({ length: PLAN_LEVELS + 1 }, (_, i) => shape.sectionPointAt(s, (i * shape.mainDeckY(s)) / PLAN_LEVELS)));
  const plan = planOf([...sides, { x: 0, z: Math.max(...sides.map(({ z }) => z)) + shape.transomBulge }]);
  return { draft, top, radius, points, bands, bow, slice, plan, bulk: length * beam * draft };
}
