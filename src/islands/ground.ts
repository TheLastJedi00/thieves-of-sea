import { unpackHeight, type Sheet, type SheetSize } from '../world/sheet';
import { PATCH_CELLS, SHEET_CELLS, TOP_LEVEL } from './levels';

/** Nós entre os picos possíveis de uma folha: o mais alto dela cai sempre num deles. */
const PEAK_NODES = 16;

/** Menor e maior altura em cada retalho de cada nível: diz o que está à vista sem ler as alturas. */
export interface Ground {
  readonly nodes: SheetSize;
  /** Nós da folha por nó guardado, e o nível em que cada nó guardado é um vértice. */
  readonly every: number;
  readonly finest: number;
  /** Quina noroeste, no mundo, e metros por nó da folha. */
  readonly x: number;
  readonly z: number;
  readonly step: number;
  /** Quanto a malha do nível mais alto se desloca, em nós, para o ponto mais alto ser um vértice dela. */
  readonly shiftX: number;
  readonly shiftZ: number;
  readonly low: Float32Array;
  readonly high: Float32Array;
}

/** Retalhos por lado num nível. */
export const patchesAcross = (level: number): number => 2 ** (TOP_LEVEL - level);
/** Lugar do primeiro retalho de cada nível nas listas de um terreno. */
const STARTS = Array.from({ length: TOP_LEVEL + 1 }, (_, level) => Array.from({ length: level }, (_, i) => patchesAcross(i) ** 2).reduce((a, b) => a + b, 0));
export const patchIndex = (level: number, i: number, j: number): number => STARTS[level] + j * patchesAcross(level) + i;

export function groundOf({ nodes, spacing, x, z, heights }: Sheet): Ground {
  const every = SHEET_CELLS / (nodes - 1);
  const finest = Math.log2(every);
  const low = new Float32Array(patchIndex(TOP_LEVEL, 0, 0) + 1);
  const high = new Float32Array(low.length);

  const across = patchesAcross(finest);
  for (let j = 0; j < across; j++) {
    for (let i = 0; i < across; i++) {
      let [least, most] = [Infinity, -Infinity];
      for (let row = j * PATCH_CELLS; row <= (j + 1) * PATCH_CELLS; row++) {
        for (let at = row * nodes + i * PATCH_CELLS, end = at + PATCH_CELLS; at <= end; at++) {
          if (heights[at] < least) least = heights[at];
          if (heights[at] > most) most = heights[at];
        }
      }
      low[patchIndex(finest, i, j)] = unpackHeight(least);
      high[patchIndex(finest, i, j)] = unpackHeight(most);
    }
  }
  for (let level = finest + 1; level <= TOP_LEVEL; level++) {
    for (let j = 0; j < patchesAcross(level); j++) {
      for (let i = 0; i < patchesAcross(level); i++) {
        const four = [0, 1, 2, 3].map((k) => patchIndex(level - 1, 2 * i + (k & 1), 2 * j + (k >> 1)));
        low[patchIndex(level, i, j)] = Math.min(...four.map((k) => low[k]));
        high[patchIndex(level, i, j)] = Math.max(...four.map((k) => high[k]));
      }
    }
  }

  // Os mesmos nós em toda forma da ilha, então o mesmo pico.
  const jump = PEAK_NODES / every;
  let peak = 0;
  for (let row = 0; row < nodes; row += jump) for (let column = 0; column < nodes; column += jump) if (heights[row * nodes + column] > heights[peak]) peak = row * nodes + column;
  const shift = (node: number): number => ((node / jump) % 2) * PEAK_NODES;
  return { nodes, every, finest, x, z, step: spacing / every, shiftX: shift(peak % nodes), shiftZ: shift(Math.floor(peak / nodes)), low, high };
}
