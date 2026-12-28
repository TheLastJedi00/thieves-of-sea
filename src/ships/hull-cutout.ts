import { clamp, lerp } from '../core/math';
import type { HullShape } from './hull-shape';
import type { ShipConfig } from './types';

/** Amostras de popa a proa e do piso mais baixo ao alcatrate. */
export const CUTOUT_COLUMNS = 128;
export const CUTOUT_ROWS = 48;

/** Quanto o recorte desce abaixo do piso mais baixo. */
const FLOOR_MARGIN = 0.4;

/**
 * Perfil do casco para tirar a água de dentro dele, em qualquer altura: o navio sobe e desce
 * metros em relação às ondas, e a largura na superfície muda com o bojo e o recolhimento.
 *
 * Cada linha é uma altura, de `yMin` a `yMax`, e vai da popa à proa **naquela altura** (a roda
 * é lançada e o espelho, inclinado). Abaixo do piso mais baixo não há o que manter seco, e o
 * recorte ali abriria buracos na água junto ao pé da roda, então a primeira linha é zero.
 * Texel RGBA: meia-largura, Z da popa, Z da proa, livre.
 */
export interface HullCutout {
  readonly yMin: number;
  readonly yMax: number;
  readonly data: Float32Array;
}

export function hullCutout(shape: HullShape, config: ShipConfig): HullCutout {
  const { cabin, hold } = config.interior;
  const yMin = config.hull.freeboard + Math.min(cabin.floor, -hold.depth) - FLOOR_MARGIN;
  const yMax = shape.mainDeckY(1) + config.hull.bulwark;
  const data = new Float32Array(CUTOUT_COLUMNS * CUTOUT_ROWS * 4);
  const stations = shape.stations();
  for (let row = 0; row < CUTOUT_ROWS; row++) {
    const y = lerp(yMin, yMax, row / (CUTOUT_ROWS - 1));
    // Segue o costado facetado, com o Z real de cada caverna, para nunca passar dele.
    const outline = stations.map((s) => shape.sectionPointAt(s, y));
    const stern = Math.max(...outline.map((p) => p.z));
    const bow = Math.min(...outline.map((p) => p.z));
    for (let column = 0; column < CUTOUT_COLUMNS; column++) {
      const z = lerp(stern, bow, column / (CUTOUT_COLUMNS - 1));
      let width = 0;
      for (let i = 1; row > 0 && i < outline.length; i++) {
        const [a, b] = [outline[i - 1], outline[i]];
        if (z > Math.max(a.z, b.z) || z < Math.min(a.z, b.z)) continue;
        width = Math.max(width, a.z === b.z ? Math.max(a.x, b.x) : lerp(a.x, b.x, (a.z - z) / (a.z - b.z)));
      }
      data.set([width, stern, bow, 0], (row * CUTOUT_COLUMNS + column) * 4);
    }
  }
  return { yMin, yMax, data };
}

/** Meia-largura do recorte no ponto (z, y) do navio, lida como o shader lê a textura (0 fora do casco). */
export function cutoutHalfWidth({ yMin, yMax, data }: HullCutout, z: number, y: number): number {
  const v = clamp((y - yMin) / (yMax - yMin), 0, 1) * (CUTOUT_ROWS - 1);
  const row = Math.min(Math.floor(v), CUTOUT_ROWS - 2);
  const read = (channel: number, u: number): number => {
    const column = Math.min(Math.floor(u), CUTOUT_COLUMNS - 2);
    const at = (r: number, c: number) => data[(r * CUTOUT_COLUMNS + c) * 4 + channel];
    return lerp(lerp(at(row, column), at(row, column + 1), u - column), lerp(at(row + 1, column), at(row + 1, column + 1), u - column), v - row);
  };
  const [stern, bow] = [read(1, 0), read(2, 0)];
  const u = (z - stern) / (bow - stern);
  return u < 0 || u > 1 ? 0 : read(0, u * (CUTOUT_COLUMNS - 1));
}
