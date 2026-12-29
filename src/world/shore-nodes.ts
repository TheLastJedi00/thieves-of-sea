import { MAP_HALF } from './map';
import { depthAt } from './shore';

/**
 * Profundidade que a água lê, em nós fixos do mundo. As ondas da CPU, a janela da costa e o shader usam
 * os mesmos nós e a mesma interpolação: cada um pode olhar para um lugar, e a água é uma só.
 */
export interface ShoreNodes {
  /** Profundidade guardada no nó `(i, j)`, em passos de 1 / `DEPTH_STEPS` m: negativa em terra. */
  nodeAt(i: number, j: number): number;
  /** Profundidade da água em repouso, em metros, de 0 a `DEEP`. A mesma conta de `shoreDepth`, no shader. */
  waterDepthAt(x: number, z: number): number;
}

/** Distância entre os nós, em metros. */
export const SHORE_STEP = 4;
/** Dali para o fundo, em metros, a água não muda mais. */
export const DEEP = 32;
/** Passos por metro: até `DEEP`, todos cabem sem arredondar nos 16 bits da textura. */
export const DEPTH_STEPS = 64;
/** Mais alto que isto, um nó em terra só tornaria a beira mais íngreme. */
const LAND = -DEEP;

/** Nós lembrados por lado: a janela da costa inteira. Um nó ocupa o lugar do que está a 1.024 m dele. */
const KEPT = 256;
/** Do centro do mapa até onde há nós: além, é tudo fundo. */
const EDGE = MAP_HALF / SHORE_STEP;
const ROW = 2 * EDGE + 1;

export function shoreNodesOf(depth: (x: number, z: number) => number): ShoreNodes {
  // Lembrar só poupa contas: o valor de um nó não depende de quem perguntou antes.
  const owners = new Int32Array(KEPT * KEPT).fill(-1);
  const values = new Int16Array(KEPT * KEPT);

  const nodeAt = (i: number, j: number): number => {
    if (i < -EDGE || i > EDGE || j < -EDGE || j > EDGE) return DEEP * DEPTH_STEPS;
    const id = (j + EDGE) * ROW + i + EDGE;
    const slot = (j & (KEPT - 1)) * KEPT + (i & (KEPT - 1));
    if (owners[slot] !== id) {
      owners[slot] = id;
      values[slot] = Math.round(Math.max(LAND, Math.min(DEEP, depth(i * SHORE_STEP, j * SHORE_STEP))) * DEPTH_STEPS);
    }
    return values[slot];
  };

  return {
    nodeAt,
    waterDepthAt(x, z) {
      const [i, j] = [Math.floor(x / SHORE_STEP), Math.floor(z / SHORE_STEP)];
      const [u, v] = [x / SHORE_STEP - i, z / SHORE_STEP - j];
      // Os triângulos do terreno desenhado, com a diagonal de noroeste a sudeste.
      const corner = nodeAt(i, j);
      const far = nodeAt(i + 1, j + 1);
      const height = u > v ? corner + (nodeAt(i + 1, j) - corner) * (u - v) + (far - corner) * v : corner + (nodeAt(i, j + 1) - corner) * (v - u) + (far - corner) * u;
      return Math.max(0, height / DEPTH_STEPS);
    },
  };
}

/** Os nós do mapa. */
export const { nodeAt, waterDepthAt } = shoreNodesOf(depthAt);
