import { clamp, invLerp } from '../core/math';
import { stepOf } from '../world/sheet';
import type { Island } from '../world/islands';

/**
 * Nível de detalhe do terreno. O nível `n` tem células de 2ⁿ nós da folha. A conta é contínua: a parte
 * inteira diz a malha, e a fração, quanto os vértices dela já andaram para os da malha seguinte. A mesma
 * conta, em GLSL, está em `terrain-material.ts`, com estas constantes.
 */

/** Células por lado da folha inteira e de um retalho. */
export const SHEET_CELLS = 256;
export const PATCH_CELLS = 8;
/** Neste nível, um retalho só cobre a folha. */
export const TOP_LEVEL = 5;
/** Parte do alcance de um nível em que os vértices começam a passar ao seguinte e em que já chegaram. */
export const MORPH = [0.72, 0.98] as const;

/** Nível a `distance` metros do olho; `reach` é até onde vai o nível 0. */
export function lodAt(distance: number, reach: number): number {
  const level = Math.max(0, Math.ceil(Math.log2(Math.max(distance, 0.001) / reach)));
  return Math.min(TOP_LEVEL, level + invLerp(MORPH[0], MORPH[1], distance / (reach * 2 ** level)));
}

/** Distâncias da costa, em metros, em que a ilha muda de forma. */
export const RANGES = {
  /** A folha inteira é pedida aqui, usada a partir de `near` e largada em `drop`. */
  sheet: 600,
  near: 500,
  drop: 700,
  /** Fim da primeira forma distante, nas folhas de 4 m, e da segunda. */
  first: 1200,
  second: 2000,
} as const;
/** Parte final de cada trecho em que uma forma passa à seguinte. */
const HANDOVER = 0.1;

/** Nível da primeira forma distante de uma ilha: células de 32 m nas duas folhas. */
export const firstLevel = (island: Island): number => (stepOf(island) === 4 ? 3 : 4);

/** Menor nível de uma ilha cuja costa está a `away` metros: ao longe ela tem um só, em toda a malha. */
export function floorAt(island: Island, away: number): number {
  const first = firstLevel(island);
  // De perto manda a distância de cada vértice; o piso desce depressa o bastante para sair da frente dela.
  if (away < RANGES.sheet) return Math.max(0, first - (1.2 * (RANGES.sheet - away)) / (RANGES.sheet - RANGES.near));
  const step = (end: number): number => invLerp(1 - HANDOVER, 1, away / end);
  return Math.max(first, 3 + step(RANGES.first) + step(RANGES.second));
}

/** Maior nível de uma ilha com esse piso: dentro dela, a distância só afina a malha, para ela não mudar de forma antes da hora. */
export const ceilingAt = (island: Island, floor: number): number => Math.max(floor, firstLevel(island));

/**
 * Finura do solo: 0 é a de cada nó da folha; 1, um nó a cada 16; 2, um a cada 32. Acompanha o piso do
 * nível, para a cor não saltar quando a folha dá lugar a uma forma distante.
 */
export const soilStage = (island: Island, floor: number): number => clamp(floor - firstLevel(island) + 1, 0, 1) + clamp(floor - 4, 0, 1);
