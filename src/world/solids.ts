import { shipSpace, type NavRect, type NavSpace, type ShipNav } from '../player/nav';
import type { FindKind, Island, Point } from './islands';
import { LAND, type Land } from './land';
import { lavaPieces } from './lava';
import { kitPieces } from './pieces';
import { outpostPieces } from '../outposts/outposts';
import { eachRock } from './pieces/rock';
import { trunksOf } from './plants';
import type { Soil } from './soil';
import { RELIEF, type Relief } from './terrain';
import { finish, type Work } from './work-queue';

/** Cilindro a prumo, no mundo: tronco, pedra, coluna, estaca. Peça comprida é uma fila deles. */
export interface Obstacle {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly y0: number;
  readonly y1: number;
}

/**
 * Furo no terreno, no mundo: dentro da caixa, a superfície dele não existe, nem para o pé nem para quem
 * desenha. O rumo é o de `depth`; `width` vai no outro eixo.
 */
export interface HoleBox {
  /** Centro. */
  readonly x: number;
  readonly z: number;
  /** Em radianos de bússola. */
  readonly heading: number;
  readonly width: number;
  readonly depth: number;
  readonly y0: number;
  readonly y1: number;
}

/**
 * O que não cabe no mapa de alturas (gruta, ruína, naufrágio, paredão), como a lógica o vê. Quem desenha
 * estende este formato com a malha.
 */
export interface SolidPiece {
  /** `papagaio-rei.gruta` */
  readonly id: string;
  /** Id da ilha. */
  readonly island: string;
  readonly kind: Exclude<FindKind, 'beach'> | 'rock' | 'outpost';
  /** Origem da peça no mundo e o rumo do -Z dela, em radianos de bússola. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
  /** Piso, paredes e teto, no espaço da peça. */
  readonly nav: ShipNav;
  /** O que nela barra também o casco, no mundo. */
  readonly obstacles: readonly Obstacle[];
  readonly holes: readonly HoleBox[];
  /**
   * Piso largo, plano e a céu aberto que cobre a peça: `y` no mundo e a área no espaço dela. Os testes de circulação
   * o percorrem como terreno, e não a cada 0,3 m.
   */
  readonly deck?: { readonly y: number; covers(x: number, z: number): boolean };
  /** Solo próprio, no mundo: o dos pisos dela e, em `soilArea`, o do terreno. */
  readonly soil?: (x: number, z: number) => Soil | null;
  /** Onde `soil` vale também para o terreno, no espaço da peça: poça, fenda, derrame. */
  readonly soilArea?: NavRect;
}

/** O que há de sólido em cada ilha, dito uma vez por ilha, quando alguém chega perto dela. */
export interface SolidSources {
  /** Uma lista ou, se são muitas, um gerador, que as faz uma a uma. */
  readonly pieces: readonly ((island: Island, land: Land) => Iterable<SolidPiece>)[];
  readonly obstacles: readonly ((island: Island, land: Land) => readonly Obstacle[])[];
}

/**
 * De onde vêm as peças e os obstáculos do mapa. Cada spec acrescenta aqui os seus. Tudo fica no círculo de
 * raio mais baixio da ilha, porque fora dele `clearanceAt` promete que não há nada.
 */
export const SOLID_SOURCES: SolidSources = { pieces: [kitPieces, outpostPieces, lavaPieces, eachRock], obstacles: [(island) => trunksOf(island)] };

/** Uma peça posta no mundo. */
export interface PlacedPiece {
  readonly piece: SolidPiece;
  readonly space: NavSpace;
  /** Área que ela ocupa, no espaço dela. */
  readonly area: NavRect;
  localX(x: number, z: number): number;
  localZ(x: number, z: number): number;
  worldX(x: number, z: number): number;
  worldZ(x: number, z: number): number;
}

/** O que pode tocar o corpo perto de um ponto. */
export interface NearSolids {
  readonly pieces: readonly PlacedPiece[];
  readonly obstacles: readonly Obstacle[];
  readonly holes: readonly HoleBox[];
}

export interface Solids {
  /** Tudo a até `SOLID_REACH` metros do ponto, e um pouco mais. */
  near(x: number, z: number): NearSolids;
  /** Cilindros a até `radius` metros do ponto, na horizontal: pedras, troncos e o que é sólido nas peças. */
  obstaclesNear(x: number, z: number, radius: number): readonly Obstacle[];
  piecesOf(island: Island): readonly SolidPiece[];
  /** O mesmo que `piecesOf`, uma peça por fatia. */
  gather(island: Island): Work<readonly SolidPiece[]>;
  obstaclesOf(island: Island): readonly Obstacle[];
}

/** Alcance garantido de `near`, em metros: o corpo e um passo de bala. */
export const SOLID_REACH = 1.5;
/** Lado das células de `near` e das que guardam cada obstáculo. */
const CELL = 2;
const BIN = 8;
/** Leva os índices de célula, negativos ou não, a um número só. */
const keyOf = (i: number, j: number): number => (i + 0x8000) * 0x10000 + (j + 0x8000);

export const NOTHING: NearSolids = { pieces: [], obstacles: [], holes: [] };

/** Se o ponto está a menos de `margin` metros do retângulo do furo. */
const overHole = ({ x, z, heading, width, depth }: HoleBox, px: number, pz: number, margin: number): boolean => {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const [dx, dz] = [px - x, pz - z];
  return Math.abs(dx * sin - dz * cos) <= depth / 2 + margin && Math.abs(dx * cos + dz * sin) <= width / 2 + margin;
};

/** Se o terreno, com a superfície em (x, y, z), some neste furo. */
export const inHole = (hole: HoleBox, x: number, y: number, z: number): boolean => y >= hole.y0 && y <= hole.y1 && overHole(hole, x, z, 0);

/** Retângulo que envolve o mapa de navegação da peça ou, se ela não tem um, como uns troncos no chão, os obstáculos dela. */
function areaOf({ x: px, z: pz, heading, nav, soilArea, obstacles }: SolidPiece): NavRect {
  const rects: NavRect[] = [...nav.ramps, ...nav.blocks, ...(soilArea ? [soilArea] : [])];
  for (const { ax, az, bx, bz } of nav.walls) rects.push({ x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) });
  for (const { z0, z1, halfWidth, center = () => 0 } of nav.floors) {
    // A largura e o meio mudam ao longo do piso: 16 trechos bastam para o alcance do índice.
    const spots = Array.from({ length: 17 }, (_, i) => z0 + ((z1 - z0) * i) / 16);
    rects.push({ x0: Math.min(...spots.map((z) => center(z) - halfWidth(z))), x1: Math.max(...spots.map((z) => center(z) + halfWidth(z))), z0, z1 });
  }
  if (rects.length === 0) {
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    for (const { x, z, radius } of obstacles) {
      const [lx, lz] = [(x - px) * cos + (z - pz) * sin, (z - pz) * cos - (x - px) * sin];
      rects.push({ x0: lx - radius, x1: lx + radius, z0: lz - radius, z1: lz + radius });
    }
  }
  const all = (pick: (rect: NavRect) => number): number[] => rects.map(pick);
  return { x0: Math.min(...all((r) => r.x0)), x1: Math.max(...all((r) => r.x1)), z0: Math.min(...all((r) => r.z0)), z1: Math.max(...all((r) => r.z1)) };
}

export function placed(piece: SolidPiece): PlacedPiece {
  const { x: px, z: pz, heading, nav } = piece;
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  return {
    piece,
    space: shipSpace(nav),
    area: areaOf(piece),
    localX: (x, z) => (x - px) * cos + (z - pz) * sin,
    localZ: (x, z) => (z - pz) * cos - (x - px) * sin,
    worldX: (x, z) => px + x * cos - z * sin,
    worldZ: (x, z) => pz + x * sin + z * cos,
  };
}

/** Quinas da área da peça, no mundo. */
export const cornersOf = ({ area: { x0, x1, z0, z1 }, worldX, worldZ }: PlacedPiece): Point[] =>
  [[x0, z0], [x0, z1], [x1, z1], [x1, z0]].map(([x, z]): Point => [worldX(x, z), worldZ(x, z)]);

interface IslandSolids {
  readonly placed: readonly PlacedPiece[];
  readonly holes: readonly HoleBox[];
  readonly obstacles: readonly Obstacle[];
  /** Cada obstáculo na célula do centro dele. */
  readonly bins: ReadonlyMap<number, readonly Obstacle[]>;
  readonly widest: number;
}

/** O que há de sólido nas ilhas de um relevo. */
export function solidsOf({ around }: Pick<Relief, 'around'>, land: Land, sources: SolidSources = SOLID_SOURCES): Solids {
  const known = new Map<Island, IslandSolids>();
  const pieces = new Map<Island, readonly SolidPiece[]>();
  const cells = new Map<number, NearSolids>();
  /** A última célula respondida: um passo pergunta dezenas de vezes pela mesma. */
  let [lastKey, last] = [NaN, NOTHING];

  /** Só as peças: quem as desenha ao longe não precisa dos milhares de troncos. */
  function* gather(island: Island): Work<readonly SolidPiece[]> {
    const own: SolidPiece[] = [];
    for (const source of pieces.has(island) ? [] : sources.pieces) {
      for (const piece of source(island, land)) {
        own.push(piece);
        yield;
      }
    }
    // Outro pode ter feito a lista entre uma fatia e outra: fica a primeira.
    if (!pieces.has(island)) pieces.set(island, own);
    return pieces.get(island)!;
  }
  const piecesOf = (island: Island): readonly SolidPiece[] => pieces.get(island) ?? finish(gather(island));

  const solidsOn = (island: Island): IslandSolids => {
    let solids = known.get(island);
    if (!solids) {
      const pieces = piecesOf(island);
      const obstacles = [...sources.obstacles.flatMap((source) => source(island, land)), ...pieces.flatMap((piece) => piece.obstacles)];
      const bins = new Map<number, Obstacle[]>();
      for (const obstacle of obstacles) {
        const key = keyOf(Math.floor(obstacle.x / BIN), Math.floor(obstacle.z / BIN));
        const bin = bins.get(key);
        if (bin) bin.push(obstacle);
        else bins.set(key, [obstacle]);
      }
      const widest = obstacles.reduce((widest, { radius }) => Math.max(widest, radius), 0);
      solids = { placed: pieces.map(placed), holes: pieces.flatMap(({ holes }) => holes), obstacles, bins, widest };
      known.set(island, solids);
    }
    return solids;
  };

  const obstaclesNear = (x: number, z: number, radius: number): Obstacle[] => {
    const found: Obstacle[] = [];
    for (const island of around(x, z)) {
      const { bins, widest } = solidsOn(island);
      if (bins.size === 0) continue;
      const reach = radius + widest;
      for (let i = Math.floor((x - reach) / BIN); i <= Math.floor((x + reach) / BIN); i++) {
        for (let j = Math.floor((z - reach) / BIN); j <= Math.floor((z + reach) / BIN); j++) {
          for (const o of bins.get(keyOf(i, j)) ?? []) if ((x - o.x) ** 2 + (z - o.z) ** 2 <= (radius + o.radius) ** 2) found.push(o);
        }
      }
    }
    return found;
  };

  return {
    obstaclesNear,
    gather,
    near(x, z) {
      const i = Math.floor(x / CELL);
      const j = Math.floor(z / CELL);
      const key = keyOf(i, j);
      if (key === lastKey) return last;
      const islands = around(x, z);
      if (islands.length === 0) return NOTHING;
      let cell = cells.get(key);
      if (!cell) {
        const [cx, cz] = [(i + 0.5) * CELL, (j + 0.5) * CELL];
        const reach = SOLID_REACH + CELL * Math.SQRT1_2;
        const pieces = islands.flatMap((island) =>
          solidsOn(island).placed.filter(({ area, localX, localZ }) => {
            const [px, pz] = [localX(cx, cz), localZ(cx, cz)];
            return px >= area.x0 - reach && px <= area.x1 + reach && pz >= area.z0 - reach && pz <= area.z1 + reach;
          }),
        );
        const holes = islands.flatMap((island) => solidsOn(island).holes.filter((hole) => overHole(hole, cx, cz, reach)));
        const obstacles = obstaclesNear(cx, cz, reach);
        cell = pieces.length + holes.length + obstacles.length === 0 ? NOTHING : { pieces, holes, obstacles };
        cells.set(key, cell);
      }
      [lastKey, last] = [key, cell];
      return cell;
    },
    piecesOf,
    obstaclesOf: (island) => solidsOn(island).obstacles,
  };
}

/** O que há de sólido no mapa. */
export const SOLIDS = solidsOf(RELIEF, LAND);
export const { obstaclesNear } = SOLIDS;
