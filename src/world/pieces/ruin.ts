import { lerp } from '../../core/math';
import type { NavBlock, NavRamp, NavRect } from '../../player/nav';
import type { Island } from '../islands';
import type { Land } from '../land';
import type { Obstacle, SolidPiece } from '../solids';
import { jitterOf } from './jitter';

/** Giro de um elemento, em graus: a frente dele, que é o -Z, vai para o rumo do giro. */
export type Turn = 0 | 90 | 180 | 270;

/** Onde um elemento fica: no espaço da ruína, de preferência em metros inteiros. */
interface Placement {
  readonly at: readonly [x: number, z: number];
  readonly turn?: Turn;
  /** Altura do pé acima do chão da origem, para pôr um elemento sobre outro; sem ela, ele se enterra no terreno. */
  readonly up?: number;
  /** Cor média das pedras dele; sem ela, a da ruína. */
  readonly stone?: string;
}

/** Os elementos do kit. Comprimentos vão no X do elemento, e a frente é o -Z dele. */
export type RuinPart = Placement &
  (
    | { readonly part: 'wall'; readonly length: number; readonly height: number; /** Altura na outra ponta: o muro está quebrado, e desce até ela. */ readonly end?: number }
    | { readonly part: 'corner'; readonly height: number; /** Largura do pé: o pilar afina até 0,75 m. */ readonly foot?: number }
    | { readonly part: 'portal'; readonly width?: number; readonly height?: number }
    | { readonly part: 'column'; readonly height: number; /** Sem o capitel, quebrada. */ readonly broken?: boolean }
    | { readonly part: 'fallen-column'; readonly length: number }
    | { readonly part: 'slab'; readonly width: number; readonly depth: number; readonly rise?: number }
    | { readonly part: 'stairs'; readonly width: number; readonly rise: number }
    | { readonly part: 'altar' }
    /** Pórtico em trapézio: pilares inclinados, verga que se abre e a pedra do símbolo em cima. `width` é a do vão no chão. */
    | { readonly part: 'gate'; readonly width?: number; readonly height?: number }
    /** Forno em torre, redondo, com a boca de fogo na frente. Quebrado, acaba em dentes, e se vê dentro. */
    | { readonly part: 'kiln'; readonly height?: number; readonly radius?: number; readonly broken?: boolean }
    /** Calha de lava, seca e escura no fundo. */
    | { readonly part: 'trough'; readonly length: number }
    | { readonly part: 'anvil' }
    /** Sino de bronze numa armação de pedra, de frente para o -Z. */
    | { readonly part: 'bell' }
    | { readonly part: 'block'; readonly size?: number; readonly symbol?: boolean }
  );

/**
 * Os da maré são um recorte da textura. O da forja, um vulcão com a brasa e a chama, e o dos vigias do norte, um olho
 * sobre três ondas, são pedra em relevo.
 */
export type RuinSymbol = 'tide' | 'forge' | 'watch';

/** Ruína ou marco, como está escrito nos dados da ilha. */
export interface RuinData {
  readonly kind: 'ruin' | 'landmark';
  readonly id: string;
  /** A partir do centro da ilha. */
  readonly x: number;
  readonly z: number;
  /** Rumo do -Z da ruína, em graus de bússola. */
  readonly heading: number;
  /** Cor média da pedra; sem ela, a clara dos Trançadores de Maré ou, com o símbolo dos vigias, a rocha do norte. */
  readonly stone?: string;
  /** O símbolo de quem a fez, nas pedras que o levam; sem ele, a maré. */
  readonly symbol?: RuinSymbol;
  /** Muda a silhueta da ilha e continua à vista ao longe. Um marco sempre muda. */
  readonly skyline?: boolean;
  readonly parts: readonly RuinPart[];
}

/** Uma caixa de pedra. Dela saem a colisão e o desenho. */
export interface StoneBox extends NavRect {
  readonly y0: number;
  readonly y1: number;
  readonly top: 'slab' | 'blocks';
  /** Altura até a qual cada lado encosta em outra caixa, e não se vê: -X, +X, -Z, +Z. */
  readonly hidden?: readonly [number, number, number, number];
  /** Lados com o símbolo, na mesma ordem. */
  readonly symbols?: readonly number[];
  /** O alto dela, quando não é igual ao pé: a pedra afina, se abre ou se inclina. Não vai com `hidden`. */
  readonly crown?: NavRect;
  /** Ninguém passa por baixo: a verga pode ser baixa. */
  readonly low?: boolean;
  readonly stone?: string;
}

/** Forno redondo. A boca de fogo e a verga dela são caixas à parte. */
export interface StoneKiln {
  readonly x: number;
  readonly z: number;
  readonly y0: number;
  readonly foot: number;
  /** Do pé ao alto: altura e raio de cada volta. */
  readonly rings: readonly (readonly [y: number, radius: number])[];
  readonly broken: boolean;
  /** Para onde olha a boca de fogo. */
  readonly front: readonly [x: number, z: number];
  readonly stone?: string;
}

/** Coluna em pé: o fuste, sobre uma base redonda. */
export interface StoneColumn {
  readonly x: number;
  readonly z: number;
  readonly y0: number;
  /** Onde a base se apoia, à vista. */
  readonly foot: number;
  readonly y1: number;
  readonly broken: boolean;
}

/** Sino, pendurado pelo alto. */
export interface BronzeBell {
  readonly x: number;
  readonly z: number;
  readonly top: number;
}

/** Tambor de uma coluna caída, deitado. */
export interface StoneDrum {
  readonly from: readonly [x: number, y: number, z: number];
  readonly to: readonly [x: number, y: number, z: number];
  readonly radius: number;
}

export interface RuinPlan {
  readonly kind: 'ruin';
  readonly stone: string;
  readonly skyline: boolean;
  readonly boxes: readonly StoneBox[];
  readonly columns: readonly StoneColumn[];
  readonly drums: readonly StoneDrum[];
  readonly kilns: readonly StoneKiln[];
  readonly bells: readonly BronzeBell[];
  readonly symbol: RuinSymbol;
  /** Pedras soltas, baixas demais para barrar quem passa: só desenho. */
  readonly rubble: readonly { readonly x: number; readonly y: number; readonly z: number; readonly size: number; readonly turn: number }[];
}

export interface RuinPiece extends SolidPiece {
  readonly plan: RuinPlan;
}

/** Pedra clara e coral. */
export const PALE_STONE = '#cbbfa8';
/** Pedra dos vigias do norte. */
export const WATCHER_STONE = '#8a8d87';
/** Altura e raio da boca do sino. */
export const BELL = { height: 1.1, radius: 0.55 } as const;
/** Espessura dos muros, e a fiada da textura, em que as alturas caem. */
const THICKNESS = 0.5;
const COURSE = 0.25;
/** Quanto o pé entra no chão. */
const ROOT = 0.4;
/** Raio da base das colunas, que é o da colisão, e o do fuste. */
export const COLUMN_BASE = 0.5;
export const COLUMN_SHAFT = 0.36;
/** Perfil do forno, de garrafa: altura e raio, em partes dos dele. Quebrado, acaba na terceira volta. */
const KILN = [[0, 1.06], [0.36, 1], [0.62, 0.76], [0.82, 0.5], [1, 0.44]] as const;
/** Boca de fogo: quanto sai do corpo, e as medidas do vão. */
export const HEARTH = { out: 0.3, width: 0.9, height: 1 } as const;
/** Degrau entre os cilindros da colisão do forno: menor que o corpo, para ninguém ficar de pé nele. */
const KILN_STEP = 0.2;
/** Até onde vão os dentes de um forno quebrado, acima da última volta. */
const KILN_TEETH = 0.6;
/** Fundo das calhas e das bocas de fogo. */
export const SOOT = '#2c282c';
/** Pé-direito mínimo sob uma verga. */
const HEADROOM = 2.1;
/** Abaixo desta altura do chão, em metros, pode haver casco para bater na pedra. */
const TIDE = 0.5;

const snap = (y: number): number => Math.round(y / COURSE) * COURSE;

/** Monta a ruína sobre o terreno: cada elemento vira caixas e cilindros de pedra, lidos pela colisão e pelo desenho. */
export function ruinPiece(data: RuinData, island: Island, { terrainAt }: Pick<Land, 'terrainAt'>): RuinPiece {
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

  const boxes: StoneBox[] = [];
  const columns: StoneColumn[] = [];
  const drums: StoneDrum[] = [];
  const kilns: StoneKiln[] = [];
  const bells: BronzeBell[] = [];
  const ramps: NavRamp[] = [];
  const rubble: { x: number; y: number; z: number; size: number; turn: number }[] = [];

  data.parts.forEach((part, index) => {
    const [ax, az] = part.at;
    const turn = ((part.turn ?? 0) * Math.PI) / 180;
    const [s, c] = [Math.round(Math.sin(turn)), Math.round(Math.cos(turn))];
    const place = (x: number, z: number): [number, number] => [ax + x * c - z * s, az + x * s + z * c];
    const base = snap(part.up ?? ground(ax, az));
    /** Lados do elemento, na ordem -X, +X, -Z, +Z, para os da ruína. */
    const sides = [[1, 0], [0, 1], [-1, 0], [0, -1]].findIndex(([cc, ss]) => cc === c && ss === s);
    const SIDES = [[0, 1, 2, 3], [2, 3, 1, 0], [1, 0, 3, 2], [3, 2, 0, 1]][sides];

    /** Caixa pelas medidas do elemento, enterrada no chão se `low` for zero. */
    const box = (cx: number, cz: number, width: number, depth: number, low: number, high: number, look: { top?: 'slab' | 'blocks'; hidden?: readonly number[]; symbols?: readonly number[]; stone?: string; low?: boolean; /** O alto, pelas medidas do elemento. */ crown?: readonly [cx: number, cz: number, width: number, depth: number] } = {}): void => {
      const rectOf = (mx: number, mz: number, wide: number, deep: number): NavRect => {
        const [p, q] = [place(mx - wide / 2, mz - deep / 2), place(mx + wide / 2, mz + deep / 2)];
        return { x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), z0: Math.min(p[1], q[1]), z1: Math.max(p[1], q[1]) };
      };
      const rect = rectOf(cx, cz, width, depth);
      const foot = low === 0 && part.up === undefined ? Math.min(base, ...[rect.x0, rect.x1].flatMap((x) => [rect.z0, rect.z1].map((z) => ground(x, z)))) - ROOT : base + low;
      const hidden: [number, number, number, number] = [-Infinity, -Infinity, -Infinity, -Infinity];
      look.hidden?.forEach((up, k) => (hidden[SIDES[k]] = base + up));
      boxes.push({ ...rect, y0: foot, y1: base + high, top: look.top ?? 'blocks', hidden, symbols: look.symbols?.map((k) => SIDES[k]), stone: look.stone ?? part.stone, low: look.low, ...(look.crown && { crown: rectOf(...look.crown) }) });
    };
    const loose = (x: number, z: number, k: number): void => {
      const [px, pz] = place(x, z);
      rubble.push({ x: px, z: pz, y: ground(px, pz), size: 0.22 + 0.16 * jitter(index, k, 3), turn: 3 * jitter(index, k, 4) });
    };

    switch (part.part) {
      case 'wall': {
        const { length, height, end } = part;
        if (end === undefined) {
          box(0, 0, length, THICKNESS, 0, snap(height), { top: 'slab' });
          break;
        }
        // Quebrado: trechos de meio metro, que descem em fiadas, com dentes.
        const count = Math.max(2, Math.round(length / 0.5));
        const tops = Array.from({ length: count }, (_, k) => {
          const t = k / (count - 1);
          const tooth = k > 0 && k < count - 1 ? 1.1 * (jitter(index, k) - 0.5) : 0;
          return Math.max(COURSE, snap(lerp(height, end, t * t * (3 - 2 * t)) + tooth));
        });
        for (let k = 0; k < count; k++) {
          let last = k;
          while (last + 1 < count && tops[last + 1] === tops[k]) last++;
          const width = (last - k + 1) * (length / count);
          box(-length / 2 + (k * length) / count + width / 2, 0, width, THICKNESS, 0, tops[k], { hidden: [k > 0 ? Math.min(tops[k - 1], tops[k]) : -Infinity, last < count - 1 ? Math.min(tops[last + 1], tops[k]) : -Infinity, -Infinity, -Infinity] });
          k = last;
        }
        for (let k = 0; k < Math.min(5, length); k++) loose(length * (jitter(index, k, 1) - 0.35), (jitter(index, k, 2) < 0.5 ? -1 : 1) * (0.5 + 0.7 * jitter(index, k, 5)), k);
        break;
      }
      case 'corner':
        box(0, 0, part.foot ?? 0.75, part.foot ?? 0.75, 0, snap(part.height), { top: 'slab', ...(part.foot && { crown: [0, 0, 0.75, 0.75] as const }) });
        break;
      case 'portal': {
        const { width = 1.6, height = 2.5 } = part;
        const top = snap(height);
        for (const side of [-1, 1]) box((side * (width + 0.75)) / 2, 0, 0.75, 0.75, 0, top, { top: 'blocks' });
        box(0, 0, width + 2, 0.75, top, top + 0.5, { top: 'slab' });
        box(0, 0, 1, 0.6, top + 0.5, top + 1.5, { top: 'slab', symbols: [2, 3] });
        break;
      }
      case 'column': {
        const [x, z] = place(0, 0);
        columns.push({ x, z, y0: part.up === undefined ? Math.min(base, ground(x, z)) - ROOT : base, foot: base, y1: base + snap(part.height), broken: part.broken ?? false });
        break;
      }
      case 'fallen-column': {
        // Tambores que rolaram um pouco, cada um deitado no próprio chão.
        const count = Math.max(1, Math.round(part.length / 1.5));
        const size = part.length / count;
        for (let k = 0; k < count; k++) {
          const radius = COLUMN_SHAFT + 0.02;
          const off = 0.22 * (jitter(index, k) - 0.5);
          const ends = [k * size + 0.06, (k + 1) * size - 0.06].map((along) => {
            const [x, z] = place(along - part.length / 2, off);
            return [x, ground(x, z) + radius - 0.08, z] as const;
          });
          drums.push({ from: ends[0], to: ends[1], radius });
        }
        break;
      }
      case 'slab':
        box(0, 0, part.width, part.depth, 0, part.rise ?? COURSE, { top: 'slab' });
        break;
      case 'stairs': {
        // Sobe para a frente do elemento, em degraus de uma fiada por 0,35 m.
        const steps = Math.max(1, Math.round(part.rise / COURSE));
        const deep = 0.35;
        const length = steps * deep;
        for (let k = 0; k < steps; k++) {
          const z = length / 2 - (k + 0.5) * deep;
          box(0, z, part.width, deep, 0, (k + 1) * COURSE, { top: 'slab', hidden: [-Infinity, -Infinity, (k + 1) * COURSE, k * COURSE] });
        }
        break;
      }
      case 'altar':
        box(0, 0, 2, 1.5, 0, COURSE, { top: 'slab' });
        box(0, 0, 1, 0.75, COURSE, 1.25, { symbols: [2, 3] });
        box(0, 0, 1.5, 1, 1.25, 1.5, { top: 'slab' });
        break;
      case 'gate': {
        const { width = 2, height = 2.75 } = part;
        const top = snap(height);
        for (const side of [-1, 1]) box((side * (width + 1.2)) / 2, 0, 1.2, 1.1, 0, top, { crown: [(side * (width + 0.5)) / 2, 0, 0.8, 0.8] });
        box(0, 0, width + 1.5, 0.8, top, top + 0.5, { top: 'slab', crown: [0, 0, width + 2.1, 1] });
        box(0, 0, 1.1, 0.6, top + 0.5, top + 1.5, { top: 'slab', symbols: [2, 3] });
        break;
      }
      case 'kiln': {
        const { height = 5, radius = 1.7, broken = false } = part;
        const [x, z] = place(0, 0);
        const rings = (broken ? KILN.slice(0, 3) : KILN).map(([up, wide]) => [base + up * height, wide * radius] as const);
        const y0 = Math.min(base, ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => ground(x + radius * Math.sin((k * Math.PI) / 4), z + radius * Math.cos((k * Math.PI) / 4)))) - ROOT;
        const [front, back] = [place(0, -1), place(0, 0)];
        kilns.push({ x, z, y0: part.up === undefined ? y0 : base, foot: base, rings, broken, front: [front[0] - back[0], front[1] - back[1]], stone: part.stone });
        const { out, width, height: gap } = HEARTH;
        // As pedras da boca entram no corpo, que é redondo.
        const deep = out + 0.35;
        const middle = -radius - out + deep / 2;
        for (const side of [-1, 1]) box((side * (width + 0.35)) / 2, middle, 0.35, deep, 0, gap);
        box(0, middle, width + 0.9, deep + 0.1, gap, gap + 0.35, { top: 'slab', low: true });
        if (broken) for (let k = 0; k < 5; k++) loose((radius + 0.5 + 0.8 * jitter(index, k, 1)) * (k % 2 ? 1 : -1), 1.6 * (jitter(index, k, 2) - 0.3), k);
        break;
      }
      case 'trough':
        box(0, 0, part.length, 0.55, 0, COURSE, { top: 'slab', stone: SOOT });
        for (const side of [-1, 1]) box(0, side * 0.4, part.length, 0.25, 0, 2 * COURSE, { top: 'slab' });
        break;
      case 'anvil':
        box(0, 0, 1.7, 1.2, 0, COURSE, { top: 'slab' });
        box(0, 0, 1.3, 0.9, COURSE, 0.9, { crown: [0, 0, 0.75, 0.55] });
        box(0, 0, 0.9, 0.6, 0.9, 1.25, { crown: [0.3, 0, 2.2, 0.8], low: true });
        // A face de bater, com o chifre para um lado.
        box(0.3, 0, 2.2, 0.8, 1.25, 1.4, { top: 'slab', low: true });
        break;
      case 'bell': {
        box(0, 0, 3.8, 1.8, 0, COURSE, { top: 'slab' });
        for (const side of [-1, 1]) box(side * 1.25, 0, 0.7, 0.9, COURSE, 2.75, { crown: [side * 1.15, 0, 0.5, 0.6] });
        box(0, 0, 3.3, 0.7, 2.75, 3.25, { top: 'slab' });
        box(0, 0, 1, 0.5, 3.25, 4.25, { top: 'slab', symbols: [2, 3] });
        const [x, z] = place(0, 0);
        bells.push({ x, z, top: base + 2.75 });
        break;
      }
      case 'block': {
        const size = part.size ?? 1;
        box(0, 0, size, size * 0.9, 0, size - 0.12, { top: 'slab', symbols: part.symbol ? [2, 3] : [] });
        break;
      }
    }
  });

  const blocks: NavBlock[] = boxes.flatMap(({ x0, x1, z0, z1, y0, y1, crown }) => {
    if (!crown) return [{ x0, x1, z0, z1, y0, y1 }];
    // A que afina vira uma pilha, com degraus que não apoiam o pé.
    const count = Math.ceil((y1 - y0) / 0.5);
    return Array.from({ length: count }, (_, k): NavBlock => {
      const [a, b] = [k / count, (k + 1) / count];
      const most = (pick: typeof Math.min, from: number, to: number): number => pick(lerp(from, to, a), lerp(from, to, b));
      return { x0: most(Math.min, x0, crown.x0), x1: most(Math.max, x1, crown.x1), z0: most(Math.min, z0, crown.z0), z1: most(Math.max, z1, crown.z1), y0: lerp(y0, y1, a), y1: lerp(y0, y1, b), ...(k < count - 1 && { perch: false }) };
    });
  });
  for (const { from, to, radius } of drums) {
    // Um cilindro deitado: em caixas curtas, que seguem o chão.
    const count = Math.ceil(Math.hypot(to[0] - from[0], to[2] - from[2]) / 0.5);
    for (let k = 0; k < count; k++) {
      const [a, b] = [k / count, (k + 1) / count];
      const [xs, zs] = [[lerp(from[0], to[0], a), lerp(from[0], to[0], b)], [lerp(from[2], to[2], a), lerp(from[2], to[2], b)]];
      const along = Math.abs(to[0] - from[0]) > Math.abs(to[2] - from[2]);
      const middle = lerp(from[1], to[1], (a + b) / 2);
      const wide = 0.85 * radius;
      blocks.push({
        x0: Math.min(...xs) - (along ? 0 : wide), x1: Math.max(...xs) + (along ? 0 : wide),
        z0: Math.min(...zs) - (along ? wide : 0), z1: Math.max(...zs) + (along ? wide : 0),
        y0: middle - radius, y1: middle + 0.95 * radius,
      });
    }
  }

  // Ninguém passa por baixo do sino.
  for (const { x, z, top } of bells) blocks.push({ x0: x - 0.45, x1: x + 0.45, z0: z - 0.45, z1: z + 0.45, y0: top - BELL.height, y1: top });

  const obstacles: Obstacle[] = columns.map(({ x, z, y0, y1 }) => ({ ...world(x, z), radius: COLUMN_BASE, y0: y + y0, y1: y + y1 }));
  for (const { x, z, y0, rings, broken } of kilns) {
    for (let k = 1; k < rings.length; k++) {
      const [[from, wide], [to, thin]] = [rings[k - 1], rings[k]];
      const count = Math.max(1, Math.ceil((wide - thin) / KILN_STEP));
      for (let i = 0; i < count; i++) obstacles.push({ ...world(x, z), radius: lerp(wide, thin, i / count), y0: y + (k === 1 && i === 0 ? y0 : lerp(from, to, i / count)), y1: y + lerp(from, to, (i + 1) / count) + (broken && k === rings.length - 1 && i === count - 1 ? KILN_TEETH : 0) });
    }
  }
  // À beira da água, a pedra barra também o casco dos navios: uma fila de cilindros dentro de cada caixa.
  for (const { x0, x1, z0, z1, y0, y1 } of boxes) {
    const [wide, deep] = [x1 - x0, z1 - z0];
    if (y + ground((x0 + x1) / 2, (z0 + z1) / 2) > TIDE || y + y1 < -TIDE) continue;
    const radius = Math.min(wide, deep, 2) / 2;
    const count = Math.max(1, Math.ceil(Math.max(wide, deep) / 1.2));
    for (let k = 0; k < count; k++) {
      const t = count === 1 ? 0.5 : (radius + (k / (count - 1)) * (Math.max(wide, deep) - 2 * radius)) / Math.max(wide, deep);
      const [x, z] = wide > deep ? [x0 + t * wide, (z0 + z1) / 2] : [(x0 + x1) / 2, z0 + t * deep];
      obstacles.push({ ...world(x, z), radius: radius - 0.01, y0: y + y0, y1: y + y1 - 0.02 });
    }
  }

  const soil = { kind: 'rock', heat: 0 } as const;
  return {
    id, island: island.id, kind: data.kind, x: x0, y, z: z0, heading,
    nav: { floors: [], ramps, walls: [], blocks },
    obstacles, holes: [], soil: () => soil,
    plan: { kind: 'ruin', stone: data.stone ?? (data.symbol === 'watch' ? WATCHER_STONE : PALE_STONE), symbol: data.symbol ?? 'tide', skyline: data.skyline ?? data.kind === 'landmark', boxes, columns, drums, kilns, bells, rubble },
  };
}

/** O que há de errado com uma ruína no lugar em que está: pedra enterrada ou no ar, e verga baixa. */
export function ruinProblems({ x, y, z, heading, plan: { boxes, columns } }: RuinPiece, { terrainAt }: Pick<Land, 'terrainAt'>): string[] {
  const problems: string[] = [];
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const ground = (px: number, pz: number): number => terrainAt(x + px * cos - pz * sin, z + px * sin + pz * cos) - y;
  for (const box of boxes) {
    const [mx, mz] = [(box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2];
    const where = `em (${mx.toFixed(1)}, ${mz.toFixed(1)})`;
    const below = [box.x0, mx, box.x1].flatMap((px) => [box.z0, mz, box.z1].map((pz) => ground(px, pz)));
    const [low, high] = [Math.min(...below), Math.max(...below)];
    if (box.y1 < high) problems.push(`pedra enterrada ${where}`);
    if (box.y0 <= low) continue;
    // Não chega ao chão: ou está sobre outra pedra, ou é verga.
    const held = boxes.some((other) => other !== box && Math.abs(other.y1 - box.y0) < 0.02 && other.x0 < box.x1 && other.x1 > box.x0 && other.z0 < box.z1 && other.z1 > box.z0) || columns.some((column) => Math.abs(column.y1 - box.y0) < 0.02 && column.x > box.x0 && column.x < box.x1 && column.z > box.z0 && column.z < box.z1);
    if (!held) problems.push(`pedra no ar ${where}`);
    else if (!box.low && box.y0 - high < HEADROOM && !boxes.some((other) => other.y1 <= box.y0 + 0.02 && other.x0 <= box.x0 + 0.5 && other.x1 >= box.x1 - 0.5 && other.z0 <= box.z0 + 0.5 && other.z1 >= box.z1 - 0.5)) problems.push(`verga a ${(box.y0 - high).toFixed(1)} m do chão ${where}`);
  }
  return problems;
}
