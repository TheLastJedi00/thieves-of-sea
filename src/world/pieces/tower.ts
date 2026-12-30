import { PLAYER_HEIGHT, STEP_HEIGHT, type NavBlock, type NavRamp, type NavRect } from '../../player/nav';
import type { Island } from '../islands';
import type { Land } from '../land';
import type { SolidPiece } from '../solids';
import { WATCHER_STONE } from './ruin';

/**
 * Torres dos vigias do norte: quadradas, com a porta na frente, que é o -Z, e a escada em lances junto às paredes. A
 * em ruínas acaba num mirante aberto e perdeu o canto de trás, à direita; o farol acaba na câmara do fogo.
 */
export interface TowerData {
  readonly kind: 'tower';
  readonly id: string;
  /** A partir do centro da ilha: um chão quase plano, de 8 × 8 m. */
  readonly x: number;
  readonly z: number;
  /** Para onde olha a porta, em graus de bússola. */
  readonly heading: number;
  /** O farol, com 18 m e a câmara do fogo; sem isto, a torre em ruínas, de 9 m. */
  readonly lighthouse?: boolean;
  /** Cor média da pedra; sem ela, a rocha dos Rochedos. */
  readonly stone?: string;
}

/** Caixa de pedra. Só as de `shell` se veem ao longe. */
export interface TowerBox extends NavRect {
  readonly y0: number;
  readonly y1: number;
  readonly top: 'slab' | 'blocks';
  readonly shell: boolean;
}

/** Lance de escada, que sobe de `from` a `to` no eixo dele. */
export interface TowerFlight {
  readonly axis: 'x' | 'z';
  readonly from: number;
  readonly to: number;
  /** Lado da parede e lado do vão, no outro eixo. */
  readonly wall: number;
  readonly well: number;
  readonly y0: number;
  readonly y1: number;
  readonly steps: number;
  /** O primeiro é maciço até o chão. */
  readonly solid: boolean;
}

export interface TowerPlan {
  readonly kind: 'tower';
  readonly stone: string;
  readonly boxes: readonly TowerBox[];
  readonly flights: readonly TowerFlight[];
  /** Por dentro das paredes, a meia largura e a altura em que elas acabam. */
  readonly inner: number;
  readonly tall: number;
  /** Onde se chega no alto. */
  readonly top: readonly [x: number, y: number, z: number];
  /** Meio da fogueira, no farol. */
  readonly fire: readonly [x: number, y: number, z: number] | null;
}

export interface TowerPiece extends SolidPiece {
  readonly plan: TowerPlan;
}

/** Espessura das paredes, largura da escada e grossura da pedra debaixo dela. */
const WALL = 0.5;
const WIDTH = 0.9;
export const FLIGHT_THICK = 0.35;
export const TOWER_STEP = 0.245;
/** Quanto o pé entra no chão. */
const ROOT = 0.6;
/** Porta: meia largura, altura e a queda até o degrau de fora. */
export const DOOR = { half: 0.6, height: 2.25, step: 0.25 } as const;
/** Lado e altura do fogareiro da câmara. */
const HEARTH_SIDE = 1.7;
export const HEARTH_RISE = 0.7;
/** Meio lado da pilha de lenha, em cima dele. */
export const PYRE = 0.7;
/** Peitoril alto demais para saltar. */
const SILL = 1.4;

const RUINED = { half: 3, flights: 3, steps: 9, tall: 9 } as const;
const LIT = { half: 3.5, flights: 5, steps: 12, ceiling: 17.7, tall: 18 } as const;
/** Altura do piso da câmara do fogo e do meio do fogo, a partir do chão do farol. */
export const CHAMBER = LIT.flights * LIT.steps * TOWER_STEP;
export const FIRE = CHAMBER + HEARTH_RISE + 0.7;

type Side = 'south' | 'west' | 'north' | 'east';
/** O alto de uma parede: até onde vai cada trecho, no eixo dela, e a altura dele. */
type Crest = readonly (readonly [to: number, top: number])[];
interface Gap {
  readonly from: number;
  readonly to: number;
  readonly y0: number;
  readonly y1: number;
}

/** Monta a torre. A escada sai do canto de trás, à direita, passa por trás e sobe no sentido do relógio. */
export function towerPiece(data: TowerData, island: Island, { terrainAt }: Pick<Land, 'terrainAt'>): TowerPiece {
  const { half, flights: count, steps } = data.lighthouse ? LIT : RUINED;
  const inner = half - WALL;
  const well = inner - WIDTH;
  const heading = (data.heading * Math.PI) / 180;
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const [x0, z0] = [island.x + data.x, island.z + data.z];
  const groundAt = (x: number, z: number): number => terrainAt(x0 + x * cos - z * sin, z0 + x * sin + z * cos);
  const under = around(half + 0.3).map(([x, z]) => groundAt(x, z));
  // O piso fica acima de todo o terreno que a torre cobre.
  const y = Math.max(...under);
  const foot = Math.min(...under) - y - ROOT;

  const boxes: TowerBox[] = [];
  const box = ([ax, bx, az, bz]: readonly [x0: number, x1: number, z0: number, z1: number], low: number, high: number, top: TowerBox['top'] = 'slab', shell = false): void => {
    boxes.push({ x0: ax, x1: bx, z0: az, z1: bz, y0: low, y1: high, top, shell });
  };
  /** Parede em trechos, cortada nos vãos. As da frente e de trás vão de quina a quina. */
  const wall = (side: Side, crest: Crest, gaps: readonly Gap[] = []): void => {
    const along = side === 'north' || side === 'south';
    const end = along ? half : inner;
    const near = side === 'south' || side === 'east' ? inner : -half;
    const cuts = [...new Set([-end, -inner, inner, end, ...crest.map(([to]) => to), ...gaps.flatMap(({ from, to }) => [from, to])])].sort((a, b) => a - b);
    // Trechos vizinhos iguais são uma pedra só. No farol, a quina fica à parte, para o clarão acabar nela.
    const runs: { from: number; to: number; spans: [number, number][] }[] = [];
    for (let i = 1; i < cuts.length; i++) {
      const [from, to] = [cuts[i - 1], cuts[i]];
      const spans: [number, number][] = [];
      let low = foot;
      for (const gap of gaps.filter((g) => g.from < to - 1e-6 && g.to > from + 1e-6).sort((a, b) => a.y0 - b.y0)) {
        spans.push([low, gap.y0]);
        low = gap.y1;
      }
      spans.push([low, crest.find(([until]) => until >= to - 1e-6)![1]]);
      const last = runs[runs.length - 1];
      if (last && String(last.spans) === String(spans) && !(data.lighthouse && Math.abs(from) === inner)) last.to = to;
      else runs.push({ from, to, spans });
    }
    for (const { from, to, spans } of runs) {
      for (const [low, high] of spans) {
        // Uma emenda no piso da câmara segura ali o clarão do fogo.
        const seam = low < CHAMBER - 0.3 && high > CHAMBER ? CHAMBER - 0.3 : high;
        for (const [y0, y1] of [[low, seam], [seam, high]]) if (y1 > y0) box(along ? [from, to, near, near + WALL] : [near, near + WALL, from, to], y0, y1, 'blocks', true);
      }
    }
  };
  const slit = (middle: number, low: number, wide = 0.35): Gap => ({ from: middle - wide / 2, to: middle + wide / 2, y0: low, y1: low + 1.25 });
  const door: Gap = { from: -DOOR.half, to: DOOR.half, y0: 0, y1: DOOR.height };

  // Um lance por parede, com um patamar em cada quina.
  const rise = steps * TOWER_STEP;
  const flights: TowerFlight[] = [];
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
  for (let k = 0; k < count; k++) {
    const [[sx, sz], [ex, ez]] = [corners[k % 4], corners[(k + 1) % 4]];
    const axis = sz === ez ? 'x' : 'z';
    const [from, to, side] = axis === 'x' ? [sx, ex, sz] : [sz, ez, sx];
    flights.push({ axis, from: well * from, to: well * to, wall: side * inner, well: side * well, y0: k * rise, y1: (k + 1) * rise, steps, solid: k === 0 });
    if (k === count - 1) break;
    const [px, pz] = [ex, ez].map((sign) => [sign * well, sign * inner].sort((a, b) => a - b));
    box([px[0], px[1], pz[0], pz[1]], (k + 1) * rise - FLIGHT_THICK, (k + 1) * rise);
  }

  // O chão e o degrau da porta.
  box([-inner, inner, -inner, inner], foot, 0);
  box([-DOOR.half - 0.2, DOOR.half + 0.2, -half - 0.8, -half], foot, -DOOR.step);
  let top: TowerPlan['top'];
  if (data.lighthouse) {
    const windows = [-1, 1].map((side): Gap => ({ from: side < 0 ? -2.4 : 0.25, to: side < 0 ? -0.25 : 2.4, y0: CHAMBER + SILL, y1: LIT.ceiling - 0.3 }));
    const crest = (end: number): Crest => [[end, LIT.ceiling]];
    wall('north', crest(half), [door, slit(-1.4, 7), slit(1.2, 11), ...windows]);
    wall('south', crest(half), [slit(0.7, 2.5), slit(-1.4, 8), ...windows]);
    wall('west', crest(inner), [slit(0, 5), slit(1.4, 10.5), ...windows]);
    wall('east', crest(inner), [slit(0, 3), slit(0, 11), ...windows]);
    // Piso da câmara. O último lance entra por trás, com um peitoril no lado do vão.
    box([-inner, inner, -inner, well], CHAMBER - 0.3, CHAMBER);
    box([-inner, -well, well, inner], CHAMBER - 0.3, CHAMBER);
    box([well, inner, well, inner], CHAMBER - 0.3, CHAMBER);
    box([-well, inner, well - 0.25, well], CHAMBER, CHAMBER + SILL);
    // Rodapé, cornija da câmara e beiral, com o que resta das ameias.
    for (const [out, low, high] of [[0.2, foot, 0.5], [0.25, CHAMBER + 0.4, CHAMBER + 0.9]] as const) {
      const wide = half + out;
      // O rodapé para na porta.
      if (low < 0) for (const side of [-1, 1]) box([side < 0 ? -wide : DOOR.half + 0.2, side < 0 ? -DOOR.half - 0.2 : wide, -wide, -half], low, high, 'slab', true);
      else box([-wide, wide, -wide, -half], low, high, 'slab', true);
      box([-wide, wide, half, wide], low, high, 'slab', true);
      box([-wide, -half, -half, half], low, high, 'slab', true);
      box([half, wide, -half, half], low, high, 'slab', true);
    }
    const eave = half + 0.35;
    box([-eave, eave, -eave, eave], LIT.ceiling, LIT.tall, 'slab', true);
    for (const [x, z, wide, deep, high] of [[-1, -1, 1.2, 0.5, 1], [1, -1, 1.2, 0.5, 1], [-1, 1, 1.2, 0.5, 0.75], [-1, -0.7, 0.5, 0.8, 0.75], [1, -0.7, 0.5, 0.8, 0.5], [0, -1, 1, 0.5, 0.75], [-1, 0.1, 0.5, 1, 0.5], [0.2, 1, 1.2, 0.5, 0.25]] as const) {
      const [cx, cz] = [x * (eave - wide / 2), z * (eave - deep / 2)];
      box([cx - wide / 2, cx + wide / 2, cz - deep / 2, cz + deep / 2], LIT.tall, LIT.tall + high, 'blocks', true);
    }
    const side = HEARTH_SIDE / 2;
    box([-side, side, -side, side], CHAMBER, CHAMBER + HEARTH_RISE);
    top = [-1.8, CHAMBER, -1.8];
  } else {
    const tall = count * rise;
    const [low, high] = [8.25, RUINED.tall];
    wall('north', [[-2, high], [-1, low], [0, high], [1, low], [2, high], [half, high - 0.25]], [door, slit(-1.2, 5.25)]);
    wall('west', [[-1.5, high], [-0.5, low], [0.5, high], [1.5, low], [inner, high]], [slit(0, 4.25)]);
    wall('south', [[-2, high], [-1.25, 7.25], [-0.5, 6], [0.25, 4], [0.9, 2.5], [1.5, 1.75], [half, 0.25]]);
    wall('east', [[-1.7, high], [-0.8, low], [0.3, high - 0.5], [0.8, 5.25], [1.2, 3], [1.6, 1.5], [inner, 0.25]], [slit(-1, 3.25, 0.6)]);
    // Mirante, no canto da frente à direita, sobre um pilar.
    const deep = 0.3;
    box([well, inner, -inner, -well], tall - FLIGHT_THICK, tall);
    box([0.5, inner, -well, deep], tall - FLIGHT_THICK, tall);
    box([0.5, 0.95, deep - 0.45, deep], 0, tall - FLIGHT_THICK, 'blocks');
    // O que caiu do canto.
    for (const [cx, cz, size, up] of [[4.1, 1.1, 0.9, 0.65], [4.7, 3.5, 1.1, 0.8], [1.3, 4.2, 0.9, 0.55], [2.9, 5, 0.7, 0.45]] as const) {
      const at = groundAt(cx, cz) - y;
      box([cx - size / 2, cx + size / 2, cz - size * 0.4, cz + size * 0.4], at - ROOT, at + up, 'blocks');
    }
    top = [1.6, tall, -0.7];
  }

  const ramps: NavRamp[] = [];
  const blocks: NavBlock[] = boxes.map(({ x0, x1, z0, z1, y0, y1 }) => ({ x0, x1, z0, z1, y0, y1 }));
  if (data.lighthouse) blocks.push({ x0: -PYRE, x1: PYRE, z0: -PYRE, z1: PYRE, y0: CHAMBER + HEARTH_RISE, y1: CHAMBER + HEARTH_RISE + 0.6, perch: false });
  for (const { axis, from, to, wall: far, well: near, y0, y1, solid } of flights) {
    const [c0, c1] = [Math.min(far, near), Math.max(far, near)];
    const rect = (a: number, b: number): NavRect => {
      const [u0, u1] = [Math.min(a, b), Math.max(a, b)];
      return axis === 'x' ? { x0: u0, x1: u1, z0: c0, z1: c1 } : { x0: c0, x1: c1, z0: u0, z1: u1 };
    };
    ramps.push({ id: 'stairs', axis, ...rect(from, to), from: from < to ? y0 : y1, to: from < to ? y1 : y0 });
    // Debaixo da rampa, uma pedra por degrau, para ninguém passar por ela.
    for (let k = 0; k < steps; k++) {
      const high = y0 + k * TOWER_STEP;
      if (high > 0) blocks.push({ ...rect(from + ((to - from) * k) / steps, from + ((to - from) * (k + 1)) / steps), y0: solid ? 0 : high - FLIGHT_THICK, y1: high });
    }
  }

  const soil = { kind: 'rock', heat: 0 } as const;
  return {
    id: `${island.id}.${data.id}`, island: island.id, kind: 'ruin', x: x0, y, z: z0, heading,
    nav: { floors: [], ramps, walls: [], blocks },
    obstacles: [], holes: [], soil: () => soil,
    plan: { kind: 'tower', stone: data.stone ?? WATCHER_STONE, boxes, flights, inner, tall: data.lighthouse ? LIT.ceiling : RUINED.tall, top, fire: data.lighthouse ? [0, FIRE, 0] : null },
  };
}

/** Pontos a cada metro de um quadrado, com as bordas. */
function around(half: number): [number, number][] {
  const count = Math.ceil(2 * half);
  const at = (i: number): number => -half + (2 * half * i) / count;
  return Array.from({ length: (count + 1) ** 2 }, (_, k) => [at(k % (count + 1)), at(Math.floor(k / (count + 1)))]);
}

/** O que há de errado com o lugar de uma torre: encosta demais debaixo dela, ou soleira alta ou soterrada. */
export function towerProblems({ x, y, z, heading, plan: { inner } }: TowerPiece, { terrainAt }: Pick<Land, 'terrainAt'>): string[] {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const ground = (px: number, pz: number): number => terrainAt(x + px * cos - pz * sin, z + px * sin + pz * cos) - y;
  const problems: string[] = [];
  const half = inner + WALL;
  const fall = -Math.min(...around(half).map(([px, pz]) => ground(px, pz)));
  if (fall > 1.5) problems.push(`o chão cai ${fall.toFixed(1)} m debaixo da torre`);
  const sill = ground(0, -half - 1);
  if (-sill > DOOR.step + STEP_HEIGHT) problems.push(`soleira a ${(-sill).toFixed(2)} m do chão`);
  if (sill > DOOR.height - PLAYER_HEIGHT) problems.push(`porta soterrada em ${sill.toFixed(2)} m`);
  return problems;
}
