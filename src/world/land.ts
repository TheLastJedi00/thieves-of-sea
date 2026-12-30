import type { Island } from './islands';
import './crag-soil';
import { PACKED_STEP, packHeight, stepOf, unpackHeight, type Sheet, type SheetSize } from './sheet';
import { soilFrom, soilOf, type Soil } from './soil';
import { RELIEF, reliefOf, SEA_FLOOR, type Relief } from './terrain';
import type { Work } from './work-queue';

/**
 * O terreno que se vê e em que se pisa: `heightAt` arredondada nos nós da folha de cada ilha. Tudo aqui
 * responde sem folha nenhuma carregada, e com ela só responde mais depressa.
 *
 * As folhas de ilhas vizinhas se cruzam no mar. Cada uma só traz o fundo da própria ilha, e vale a mais
 * alta: assim, nunca há duas superfícies quase iguais no mesmo lugar.
 */
export interface Land extends Pick<Relief, 'heightAt'> {
  /** Altura da malha desenhada, em metros. A diagonal de cada célula vai de noroeste a sudeste. */
  terrainAt(x: number, z: number): number;
  /** Inclinação da malha desenhada, em radianos. */
  slopeAt(x: number, z: number): number;
  /** Solo do terreno a céu aberto, no nó mais próximo. */
  soilAt(x: number, z: number): Soil;
  /** Monta a folha inteira ou uma forma distante. O ponto mais alto é sempre um dos nós, nos três tamanhos. */
  build(island: Island, nodes: SheetSize): Work<Sheet>;
  /** Passa a ler as alturas desta folha inteira, até `drop`. */
  keep(sheet: Sheet): void;
  drop(island: Island): void;
}

/** O ponto mais alto fica a um múltiplo de tantos nós da quina da folha: assim, cai também nas formas distantes. */
const PEAK_NODES = 16;
const CELLS = 256;

interface Kept {
  readonly sheet: Sheet;
  /** Quina da folha, em nós do mundo. */
  readonly west: number;
  readonly north: number;
}

const SEABED: Soil = { kind: 'sand', heat: 0 };

export function landOf({ heightAt, heightOf, around }: Relief): Land {
  const kept = new Map<Island, Kept>();
  const corners = new Map<Island, { readonly x: number; readonly z: number }>();

  /** Ilha de cujos nós sai o solo do ponto. */
  const ownerAt = (x: number, z: number): Island | null => {
    const near = around(x, z);
    if (near.length < 2) return near[0] ?? null;
    let owner = near[0];
    let nearest = Infinity;
    for (const island of near) {
      const away = Math.sqrt((x - island.x) ** 2 + (z - island.z) ** 2) - island.radius;
      if (away < nearest) [owner, nearest] = [island, away];
    }
    return owner;
  };

  /** Altura guardada no nó `(i, j)` do mundo, em passos de `step` metros. */
  const nodeAt = (island: Island, from: Kept | undefined, step: number, i: number, j: number): number => {
    if (from) {
      const [column, row] = [i - from.west, j - from.north];
      if (column >= 0 && row >= 0 && column <= CELLS && row <= CELLS) return from.sheet.heights[row * (CELLS + 1) + column];
    }
    return packHeight(heightOf(island, i * step, j * step));
  };

  /** Triângulo do ponto: a altura nele e quanto ela muda por metro para leste e para sul. */
  const plane = { height: 0, east: 0, south: 0 };
  const planeAt = (x: number, z: number): typeof plane => {
    plane.height = SEA_FLOOR;
    plane.east = plane.south = 0;
    for (const island of around(x, z)) {
      const step = stepOf(island);
      const from = kept.get(island);
      const [i, j] = [Math.floor(x / step), Math.floor(z / step)];
      const [u, v] = [x / step - i, z / step - j];
      const corner = nodeAt(island, from, step, i, j);
      const far = nodeAt(island, from, step, i + 1, j + 1);
      const other = u > v ? nodeAt(island, from, step, i + 1, j) : nodeAt(island, from, step, i, j + 1);
      const [east, south] = u > v ? [other - corner, far - other] : [far - other, other - corner];
      const height = unpackHeight(corner + east * u + south * v);
      if (height <= plane.height) continue;
      plane.height = height;
      plane.east = (east * PACKED_STEP) / step;
      plane.south = (south * PACKED_STEP) / step;
    }
    return plane;
  };

  const site = { x: 0, z: 0, height: 0, slope: 0 };
  /** Nó do solo no nó `(i, j)` das alturas. */
  const paint = (island: Island, from: Kept | undefined, i: number, j: number): number => {
    const step = stepOf(island);
    const read = (di: number, dj: number): number => unpackHeight(nodeAt(island, from, step, i + di, j + dj));
    site.x = i * step;
    site.z = j * step;
    site.height = read(0, 0);
    site.slope = Math.hypot(read(1, 0) - read(-1, 0), read(0, 1) - read(0, -1)) / (2 * step);
    return soilOf(island)(site);
  };

  /** Quina da folha: centrada na costa o quanto dá, com o ponto mais alto num nó das formas distantes. */
  function* cornerOf(island: Island): Work<{ readonly x: number; readonly z: number }> {
    const known = corners.get(island);
    if (known) return known;
    const step = stepOf(island);
    // De dois em dois nós, para os nós do solo caírem em lugares fixos do mundo.
    const stride = 2 * step;
    const coasts = [island.coast, ...(island.islets ?? []).map(({ coast }) => coast)].flat();
    const [west, east] = spanOf(coasts.map(([x]) => x + island.x));
    const [north, south] = spanOf(coasts.map(([, z]) => z + island.z));
    let top = -Infinity;
    let peak = { x: 0, z: 0 };
    for (let z = Math.ceil(north / stride) * stride; z <= south; z += stride) {
      for (let x = Math.ceil(west / stride) * stride; x <= east; x += stride) {
        const height = heightOf(island, x, z);
        if (height > top) [top, peak] = [height, { x, z }];
      }
      yield;
    }
    const jump = PEAK_NODES * step;
    const settle = (from: number, to: number, at: number): number => at + Math.round(((from + to - CELLS * step) / 2 - at) / jump) * jump;
    const corner = { x: settle(west, east, peak.x), z: settle(north, south, peak.z) };
    corners.set(island, corner);
    return corner;
  }

  return {
    heightAt,
    terrainAt: (x, z) => planeAt(x, z).height,
    slopeAt(x, z) {
      const { east, south } = planeAt(x, z);
      return Math.atan(Math.sqrt(east * east + south * south));
    },
    soilAt(x, z) {
      const island = ownerAt(x, z);
      if (!island) return SEABED;
      const from = kept.get(island);
      const stride = 2 * stepOf(island);
      const [i, j] = [2 * Math.round(x / stride), 2 * Math.round(z / stride)];
      const [column, row] = from ? [i - from.west, j - from.north] : [-1, -1];
      const inside = column >= 0 && row >= 0 && column <= CELLS && row <= CELLS;
      return soilFrom(island.region, from && inside ? from.sheet.soil[(row / 2) * (CELLS / 2 + 1) + column / 2] : paint(island, from, i, j));
    },
    *build(island, nodes) {
      const { x, z } = yield* cornerOf(island);
      const step = stepOf(island);
      const every = CELLS / (nodes - 1);
      const heights = new Int16Array(nodes * nodes);
      const side = (nodes + 1) / 2;
      const soil = new Uint8Array(side * side);
      const sheet: Sheet = { island, nodes, spacing: every * step, x, z, heights, soil };
      const own: Kept = { sheet, west: x / step, north: z / step };
      const known = kept.get(island);
      for (let row = 0; row < nodes; row++) {
        for (let column = 0; column < nodes; column++) heights[row * nodes + column] = nodeAt(island, known, step, own.west + column * every, own.north + row * every);
        yield;
      }
      // O solo lê a inclinação nos nós vizinhos: na folha inteira, já prontos.
      const from = nodes === CELLS + 1 ? own : known;
      for (let row = 0; row < side; row++) {
        for (let column = 0; column < side; column++) soil[row * side + column] = paint(island, from, own.west + 2 * column * every, own.north + 2 * row * every);
        yield;
      }
      return sheet;
    },
    keep(sheet) {
      if (sheet.nodes !== CELLS + 1) throw new Error('Só a folha inteira serve de terreno');
      kept.set(sheet.island, { sheet, west: sheet.x / sheet.spacing, north: sheet.z / sheet.spacing });
    },
    drop(island) {
      kept.delete(island);
    },
  };
}

const spanOf = (values: readonly number[]): [number, number] => [Math.min(...values), Math.max(...values)];

/** O terreno do mapa. */
export const LAND = landOf(RELIEF);
export const { terrainAt, slopeAt, soilAt } = LAND;

/** Terreno só com estas ilhas, para os testes. */
export const landWith = (islands: readonly Island[]): Land => landOf(reliefOf(islands));
