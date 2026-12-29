import { clamp } from '../core/math';
import type { Island } from './islands';

/** Nós por lado: a folha inteira, de perto, e as duas formas distantes, de 8 em 8 e de 16 em 16 nós dela. */
export type SheetSize = 257 | 33 | 17;

/**
 * Alturas e solo de uma ilha, em nós alinhados ao mundo, prontos para virar textura. Os nós correm de
 * oeste para leste e, linha a linha, de norte para sul.
 */
export interface Sheet {
  readonly island: Island;
  readonly nodes: SheetSize;
  /** Distância entre os nós, em metros. */
  readonly spacing: number;
  /** Quina noroeste, no mundo. */
  readonly x: number;
  readonly z: number;
  /** Lidas com `unpackHeight`. */
  readonly heights: Int16Array;
  /** Um nó a cada dois das alturas, a partir da quina. Lido com `soilFrom`. */
  readonly soil: Uint8Array;
}

/** Quanto a folha passa do baixio, em metros: leva o fundo até onde a água já é opaca. */
export const SHEET_MARGIN = 25;

/** Distância entre os nós da folha inteira, em metros. */
export const stepOf = ({ radius, shoal }: Island): 2 | 4 => (radius + shoal + SHEET_MARGIN <= 256 ? 2 : 4);

/** Altura do menor valor de 16 bits, em metros, e passos por metro. */
const LOWEST = -60;
const PER_METER = 200;
/** Um passo da altura guardada, em metros. */
export const PACKED_STEP = 1 / PER_METER;

/** Altura em passos de 5 mm, de -60 a 267 m. */
export const packHeight = (height: number): number => clamp(Math.round((height - LOWEST) * PER_METER), 0, 0xffff) - 0x8000;
export const unpackHeight = (packed: number): number => (packed + 0x8000) / PER_METER + LOWEST;
