import type { NavBlock } from '../../player/nav';
import { JUT, LIFT } from '../cliffs';
import type { Island, Point } from '../islands';
import type { Land } from '../land';
import type { RegionId } from '../map';
import type { SolidPiece } from '../solids';

/** Arco de pedra entre duas paredes, de face para face: o de navio passa sobre o canal, e o topo dele é uma ponte. */
export interface Arch {
  /** O meio de cada ponta, na linha das duas paredes, que ficam a prumo do eixo dele. */
  readonly from: Point;
  readonly to: Point;
  /** Comprimento sob a pedra, que é também a largura da ponte. */
  readonly depth: number;
  /** Acima do mar: até onde o vão tem a largura inteira, o meio dele e o topo, igual ao dos maciços que ele liga. */
  readonly spring: number;
  readonly clear: number;
  readonly top: number;
  readonly ship?: boolean;
}

/** Vão mínimo dos dois tipos, em metros. O de navio sai das medidas do Galeão. */
export const SHIP_ARCH = { width: 56, spring: 24, clear: 46, channel: 42, water: 12, depth: 20, bridge: 5 } as const;
export const FOOT_ARCH = { width: 3, height: 3 } as const;

/**
 * O que o desenho lê. No espaço da peça, o eixo do arco é -Z, de `from` para `to`, com a origem no meio do vão, e a
 * passagem corre em X. As alturas contam do mar.
 */
export interface ArchPlan {
  readonly kind: 'arch';
  readonly region: RegionId;
  /** De linha a linha de parede. */
  readonly length: number;
  /** Meia largura do vão, entre as saliências das paredes. */
  readonly half: number;
  readonly depth: number;
  readonly spring: number;
  readonly clear: number;
  readonly top: number;
  readonly ship: boolean;
  /** Altura do teto a `u` metros do meio do vão. */
  soffit(u: number): number;
}

export interface ArchPiece extends SolidPiece {
  readonly rock: ArchPlan;
}

/** Fatias da colisão: em cada uma, o teto é o ponto mais baixo dela. */
const SLICES = 24;

/** Fundo da sapata, com a folga da altura guardada em 16 bits. */
const SHELF = 1.02;

/** Meia elipse sobre os pés a prumo. */
export const soffitOf = ({ spring, clear }: Pick<Arch, 'spring' | 'clear'>, half: number, u: number): number => spring + (clear - spring) * Math.sqrt(Math.max(0, 1 - (u / half) ** 2));

export function archPieces(island: Island): ArchPiece[] {
  return (island.arches ?? []).map((arch, i): ArchPiece => {
    const { from, to, depth, spring, clear, ship = false } = arch;
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const half = length / 2 - JUT;
    const top = arch.top + LIFT;
    const y = (top + spring) / 2;
    const soffit = (u: number): number => soffitOf(arch, half, u);
    const across = { x0: -depth / 2, x1: depth / 2, y1: top - y };
    const blocks: NavBlock[] = Array.from({ length: SLICES }, (_, k) => {
      const [a, b] = [k, k + 1].map((n) => ((2 * n) / SLICES - 1) * half);
      return { ...across, z0: a, z1: b, y0: Math.min(soffit(a), soffit(b)) - y };
    });
    // As pontas entram na rocha, até a linha das paredes.
    for (const side of [-1, 1]) blocks.push({ ...across, z0: Math.min(side * half, (side * length) / 2), z1: Math.max(side * half, (side * length) / 2), y0: spring - y });
    const soil = { kind: island.region === 'crags' ? 'slab' : 'rock', heat: 0 } as const;
    return {
      id: `${island.id}.arco.${i + 1}`, island: island.id, kind: 'rock', y,
      x: island.x + (from[0] + to[0]) / 2, z: island.z + (from[1] + to[1]) / 2, heading: Math.atan2(to[0] - from[0], from[1] - to[1]),
      nav: { floors: [], ramps: [], walls: [], blocks },
      obstacles: [], holes: [], soil: () => soil,
      // Debaixo do arco a pé também se anda: ele não pode contar como terreno.
      ...(ship ? { deck: { y: top, covers: (x: number, z: number) => Math.abs(x) <= depth / 2 && Math.abs(z) <= length / 2 } } : {}),
      rock: { kind: 'arch', region: island.region, length, half, depth, spring, clear, top, ship, soffit },
    };
  });
}

/** O que falta ao vão de um arco, medido também no chão ou no canal debaixo dele. */
export function archProblems({ x, z, heading, rock }: ArchPiece, { terrainAt }: Pick<Land, 'terrainAt'>): string[] {
  const { half, depth, spring, clear, top, ship, soffit } = rock;
  const problems: string[] = [];
  const need = (what: string, value: number, least: number): void => {
    if (value < least - 1e-6) problems.push(`${what}: ${value.toFixed(1)} m, de ${least} m`);
  };
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  /** Chão a `u` metros do meio, ao longo do arco, e a `v` ao longo da passagem. */
  const ground = (u: number, v: number): number => terrainAt(x + sin * u + cos * v, z - cos * u + sin * v);
  const rows = Array.from({ length: Math.ceil(depth) + 1 }, (_, i) => i * (depth / Math.ceil(depth)) - depth / 2);
  need('pedra acima do vão', top - clear, 1);
  if (!ship) {
    need('largura', 2 * half, FOOT_ARCH.width);
    const free = Math.min(...rows.flatMap((v) => [-1, 0, 1].map((side) => soffit((side * FOOT_ARCH.width) / 2) - ground((side * FOOT_ARCH.width) / 2, v))));
    need('altura', free, FOOT_ARCH.height);
    return problems;
  }
  need('largura', 2 * half, SHIP_ARCH.width);
  need('largura a prumo', spring, SHIP_ARCH.spring);
  need('altura no meio', clear, SHIP_ARCH.clear);
  need('largura da ponte', depth, SHIP_ARCH.bridge);
  if (depth > SHIP_ARCH.depth) problems.push(`${depth} m sob a pedra, de até ${SHIP_ARCH.depth} m`);
  let channel = Infinity;
  for (const v of rows) {
    const reach = (side: number): number => {
      let u = 0;
      while (u < half && ground(side * u, v) < -SHELF) u += 0.25;
      return u;
    };
    channel = Math.min(channel, reach(-1) + reach(1));
  }
  // Um passo da sonda de cada lado.
  need('canal entre as sapatas', channel + 0.5, SHIP_ARCH.channel);
  need('água no meio', -Math.max(...rows.map((v) => ground(0, v))) + 0.05, SHIP_ARCH.water);
  return problems;
}
