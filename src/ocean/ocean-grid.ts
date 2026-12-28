import { BufferGeometry, Float32BufferAttribute } from 'three';

/** Células por lado do quadrado central e de cada anel (múltiplo de 4, para os anéis se encaixarem). */
const CELLS = 56;
/** Lado da célula central, em metros. */
const CELL = 1;
/** Anéis em volta do centro; cada um tem o dobro da célula do anterior. */
const RINGS = 4;

/** O centro da malha anda em passos da célula mais grossa: os vértices nunca deslizam sobre as ondas. */
export const CENTER_STEP = CELL * 2 ** RINGS;
/** Distância do centro à borda da malha, em metros. */
export const OCEAN_REACH = (CELLS / 2) * CENTER_STEP;

/**
 * Distância do navio em foco até onde uma onda é desenhada: depois dela, a célula passaria de
 * 1/4 do comprimento. Infinita para as ondas que cabem no anel mais grosso.
 */
export function waveReach(length: number): number {
  let cell = CELL;
  while (cell * 2 <= length / 4) cell *= 2;
  return cell >= CENTER_STEP ? Infinity : (CELLS / 2) * cell - CENTER_STEP / 2;
}

/**
 * Plano em anéis concêntricos no plano y = 0: fino junto ao navio e cada vez mais grosso.
 * As células grossas que encostam em um anel mais fino incluem o vértice do meio da aresta,
 * então não há frestas quando as ondas deslocam a malha.
 */
export function createOceanGrid(): BufferGeometry {
  const positions: number[] = [];
  const index: number[] = [];
  const vertices = new Map<string, number>();
  const vertex = (x: number, z: number): number => {
    const key = `${x},${z}`;
    let i = vertices.get(key);
    if (i === undefined) {
      i = positions.length / 3;
      positions.push(x, 0, z);
      vertices.set(key, i);
    }
    return i;
  };

  for (let ring = 0; ring <= RINGS; ring++) {
    const cell = CELL * 2 ** ring;
    const half = CELLS / 2;
    const hole = ring === 0 ? 0 : CELLS / 4;
    for (let j = -half; j < half; j++) {
      for (let i = -half; i < half; i++) {
        const spansX = i >= -hole && i < hole;
        const spansZ = j >= -hole && j < hole;
        if (spansX && spansZ) continue;
        const [x0, x1, z0, z1] = [i * cell, (i + 1) * cell, j * cell, (j + 1) * cell];
        const [xm, zm] = [(x0 + x1) / 2, (z0 + z1) / 2];
        // Contorno anti-horário visto de cima, começando no lado que encosta no anel fino.
        if (spansZ && i + 1 === -hole) fan(index, [vertex(x1, zm), vertex(x1, z0), vertex(x0, z0), vertex(x0, z1), vertex(x1, z1)]);
        else if (spansZ && i === hole) fan(index, [vertex(x0, zm), vertex(x0, z1), vertex(x1, z1), vertex(x1, z0), vertex(x0, z0)]);
        else if (spansX && j + 1 === -hole) fan(index, [vertex(xm, z1), vertex(x1, z1), vertex(x1, z0), vertex(x0, z0), vertex(x0, z1)]);
        else if (spansX && j === hole) fan(index, [vertex(xm, z0), vertex(x0, z0), vertex(x0, z1), vertex(x1, z1), vertex(x1, z0)]);
        else fan(index, [vertex(x0, z0), vertex(x0, z1), vertex(x1, z1), vertex(x1, z0)]);
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

/** Triangula um polígono convexo em leque a partir do primeiro vértice. */
function fan(index: number[], polygon: number[]): void {
  for (let i = 1; i < polygon.length - 1; i++) index.push(polygon[0], polygon[i], polygon[i + 1]);
}
