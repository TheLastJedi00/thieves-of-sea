import type { NavBlock } from '../player/nav';

/**
 * As peças do kit dos postos avançados: o que cada uma é, quanto mede e o que nela barra o corpo e as balas. O desenho
 * (`src/islands/outposts/`) lê a mesma lista e as mesmas medidas.
 */

/** Um marco por posto, visível do mar. O Farol do Norte já tem a torre dele. */
export type LandmarkKind = 'bellTower' | 'thatchLookout' | 'carvedHeron' | 'stiltRow' | 'forge' | 'crookedChimneys' | 'pigmentMill' | 'greatCrane' | 'shipRibs';

export type PartKind =
  | 'deck' | 'base' | 'stake' | 'ladder' | 'rail'
  | 'wall' | 'post' | 'counter' | 'shelf' | 'roof' | 'awning' | 'sign'
  | 'lamp' | 'lampPost' | 'flag' | 'crates' | 'barrels' | 'bench' | 'laundry' | 'hoist'
  | LandmarkKind;

/** As três lojas de um posto, com o tipo do balcão de cada uma. */
export const SHOPS = ['buyer', 'grocer', 'dyer'] as const;
export type Shop = (typeof SHOPS)[number];

/** Quartos de volta no sentido do relógio, vistos de cima. */
export type Quarter = 0 | 1 | 2 | 3;

/**
 * Uma peça posta. `x`, `y` e `z` são o meio da base dela, no espaço da construção, menos no estrado (`deck`) e no
 * alicerce (`base`), em que `y` é o alto. Com `turn` zero, a frente é -Z e a largura vai em X.
 */
export interface Part {
  readonly kind: PartKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly turn: Quarter;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  /** A loja de que a peça faz parte: o desenho tira daqui placa, mercadoria e cores. */
  readonly shop?: Shop;
}

/** Espessura do estrado, e meia largura das estacas. */
export const DECK_THICK = 0.25;
export const STAKE_RADIUS = 0.16;
/** O balcão se salta (1,20 m), e dali não se alcança telhado algum. */
export const COUNTER = { height: 1.05, depth: 0.6 } as const;
/** Espessura do beiral, e a parte da largura que a cumeeira toma nas balas. */
export const EAVE = 0.25;

/** Medidas de cada peça, sem nada a dizer. Quem a põe pode mudar qualquer uma. */
const SIZES: Record<PartKind, readonly [width: number, height: number, depth: number]> = {
  deck: [2, DECK_THICK, 2], base: [6, 0.6, 5], stake: [2 * STAKE_RADIUS, 2, 2 * STAKE_RADIUS], ladder: [0.6, 3.5, 0.15], rail: [2, 1, 0.1],
  wall: [2, 3, 0.2], post: [0.2, 3, 0.2], counter: [3.8, COUNTER.height, COUNTER.depth], shelf: [2, 1.8, 0.4], roof: [6.8, 1.6, 5.8], awning: [6.4, 0.1, 1.4], sign: [1.6, 0.8, 0.1],
  lamp: [0.3, 0.45, 0.3], lampPost: [0.2, 2.8, 0.2], flag: [0.14, 5.5, 0.14], crates: [1.7, 1.5, 0.8], barrels: [1.4, 0.95, 0.7], bench: [1.8, 0.45, 0.45], laundry: [4, 2.2, 0.14], hoist: [0.3, 3.6, 0.3],
  bellTower: [3.6, 15, 3.6], thatchLookout: [3.6, 12, 3.6], carvedHeron: [1, 12, 1], stiltRow: [16, 5, 4], forge: [5, 12, 5], crookedChimneys: [8, 13, 2], pigmentMill: [4.6, 12, 4.6], greatCrane: [3, 13, 3], shipRibs: [5, 7.5, 13],
};

export const part = (kind: PartKind, x: number, y: number, z: number, more: Partial<Omit<Part, 'kind' | 'x' | 'y' | 'z'>> = {}): Part => {
  const [width, height, depth] = SIZES[kind];
  return { kind, x, y, z, turn: 0, width, height, depth, ...more };
};

/** Caixa em volta do meio da peça, com a base em zero. */
const box = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number): NavBlock => ({ x0, x1, z0, z1, y0, y1 });
const centred = (width: number, depth: number, y0: number, y1: number, x = 0, z = 0): NavBlock => box(x - width / 2, x + width / 2, z - depth / 2, z + depth / 2, y0, y1);
const corners = (width: number, depth: number, thick: number, y0: number, y1: number): NavBlock[] =>
  [-1, 1].flatMap((sx) => [-1, 1].map((sz) => centred(thick, thick, y0, y1, (sx * (width - thick)) / 2, (sz * (depth - thick)) / 2)));

/** O que barra, no espaço da peça, antes de girar. As estacas são cilindros, e as da água, obstáculos dos navios. */
function solidOf({ kind, width: w, height: h, depth: d }: Part): NavBlock[] {
  switch (kind) {
    case 'deck':
    case 'base':
      return [centred(w, d, -h, 0)];
    case 'rail':
    case 'wall':
    case 'post':
    case 'counter':
    case 'shelf':
    case 'awning':
    case 'lampPost':
    case 'flag':
    case 'hoist':
    case 'bench':
    case 'barrels':
      return [centred(w, d, 0, h)];
    case 'roof':
      // Duas águas: o beiral inteiro e a cumeeira, que vai de lado a lado.
      return [centred(w, d, 0, EAVE), centred(w, d * 0.6, EAVE, EAVE + (h - EAVE) * 0.45), centred(w, d * 0.25, EAVE + (h - EAVE) * 0.45, h)];
    case 'crates':
      return [centred(w, d, 0, h / 2), centred(w / 2, d, h / 2, h, -w / 4)];
    case 'laundry':
      return [centred(d, d, 0, h, -w / 2), centred(d, d, 0, h, w / 2)];
    case 'bellTower':
      return [...corners(w, d, 0.7, 0, 3.2), centred(w, d, 3.2, h - 5.3), ...corners(w, d, 0.6, h - 5.3, h - 3.2), centred(w, d, h - 3.2, h - 2), centred(w * 0.4, d * 0.4, h - 2, h)];
    case 'thatchLookout':
      return [...corners(w, d, 0.3, 0, h - 5.2), centred(w, d, h - 5.2, h - 5), ...corners(w, d, 0.3, h - 5, h - 2.9), centred(w, d, h - 2.9, h - 1.5), centred(w * 0.4, d * 0.4, h - 1.5, h)];
    case 'carvedHeron':
      return [centred(w, d, 0, 0.6), centred(0.6, 0.6, 0.6, h - 4.4), centred(1.6, 0.8, h - 3.4, h - 2.2, 0.2), centred(0.5, 0.4, h - 2.2, h - 0.3, -0.5)];
    case 'stiltRow':
      // Três casas: o piso fica fora do alcance de quem salta da água.
      return [-1, 0, 1].map((n) => centred(3.8, d, 2.4, h, n * (w / 3)));
    case 'forge':
      return [centred(w, d, 0, 3.2), centred(1.7, 1.7, 3.2, h, w / 4, d / 4)];
    case 'crookedChimneys':
      return [-1, 0, 1].map((n) => centred(d * 0.9, d * 0.9, 0, h - 1.5 * Math.abs(n) - 0.5 * (n + 1), n * (w / 2 - d / 2)));
    case 'pigmentMill':
      return [centred(w, d, 0, h * 0.4), centred(w * 0.76, d * 0.76, h * 0.4, h * 0.85), centred(w * 0.4, d * 0.4, h * 0.85, h)];
    case 'greatCrane':
      return [centred(w, d, 0, 0.6), centred(0.7, 0.7, 0.6, h)];
    case 'shipRibs':
      // Pares de cavernas em volta da quilha; entre um par e outro, passa-se.
      return [centred(0.5, d, 0, 0.45), ...Array.from({ length: 5 }, (_, k) => -d / 2 + 0.3 + ((d - 0.6) * k) / 4).flatMap((z) => [-1, 1].map((side) => centred(0.35, 0.35, 0, h - 1.5, side * (w / 2), z)))];
    case 'stake':
    case 'ladder':
    case 'sign':
    case 'lamp':
      return [];
  }
}

const turned = ({ x0, x1, z0, z1, ...rest }: NavBlock, turn: Quarter): NavBlock => {
  switch (turn) {
    case 0:
      return { x0, x1, z0, z1, ...rest };
    case 1:
      return { x0: -z1, x1: -z0, z0: x0, z1: x1, ...rest };
    case 2:
      return { x0: -x1, x1: -x0, z0: -z1, z1: -z0, ...rest };
    case 3:
      return { x0: z0, x1: z1, z0: -x1, z1: -x0, ...rest };
  }
};

/** Leva um ponto do espaço da peça ao da construção. */
export function partPoint({ x, y, z, turn }: Part, px: number, py: number, pz: number): readonly [x: number, y: number, z: number] {
  const [tx, tz] = turn === 0 ? [px, pz] : turn === 1 ? [-pz, px] : turn === 2 ? [-px, -pz] : [pz, -px];
  return [x + tx, y + py, z + tz];
}

/** As caixas da peça, no espaço da construção. */
export const blocksOf = (piece: Part): NavBlock[] =>
  solidOf(piece).map((block) => {
    const { x0, x1, z0, z1, y0, y1 } = turned(block, piece.turn);
    return { x0: piece.x + x0, x1: piece.x + x1, z0: piece.z + z0, z1: piece.z + z1, y0: piece.y + y0, y1: piece.y + y1 };
  });
