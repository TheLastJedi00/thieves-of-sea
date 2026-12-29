import { BufferGeometry, Float32BufferAttribute } from 'three';
import { fogAt, type Atmosphere } from '../atmosphere/atmosphere';

/** Células por lado do quadrado central e de cada anel (múltiplo de 4, para os anéis se encaixarem). */
const CELLS = 56;
/** Lado da célula central, em metros. */
const CELL = 1;
/** Anéis em volta do centro; cada um tem o dobro da célula do anterior. */
const RINGS = 4;

/** O centro da malha anda em passos da célula mais grossa: os vértices nunca deslizam sobre as ondas. */
export const CENTER_STEP = CELL * 2 ** RINGS;
/** Do centro à borda do último anel, em metros: até aqui a malha tem ondas. */
export const WAVES_REACH = (CELLS / 2) * CENTER_STEP;
/** Do centro à borda do penúltimo anel: até onde a malha vai sem o anel externo. */
export const INNER_REACH = WAVES_REACH / 2;
/** Saia plana dali até depois do fim da névoa: contornos, do centro para fora, e em quantas partes cada lado deles se divide. */
const SKIRT = [
  { reach: WAVES_REACH, parts: CELLS },
  { reach: 1600, parts: 10 },
  { reach: 5300, parts: 10 },
] as const;
/** Do centro à borda da malha. */
export const OCEAN_REACH = SKIRT[2].reach;
/** Névoa a partir da qual a água já não se distingue do céu. O shader da água para aqui também. */
export const FULL_FOG = 0.995;
/** Quanto as ondas podem puxar a borda da malha para dentro, em metros (maior soma das amplitudes na Tempestade). */
const EDGE_SWAY = 8;

/**
 * Até que índice desenhar a malha, vista de uma câmera a (`dx`, `dz`) metros do centro dela e na altura
 * `eyeY`: saem a saia e o anel externo quando a névoa os cobre por inteiro. Vale o ponto mais próximo
 * de cada um, que é o menos encoberto.
 */
export function drawnIndices({ innerCount, wavesCount, geometry }: OceanGrid, fog: Pick<Atmosphere, 'fogDensity' | 'fogHeight' | 'fogStart' | 'fogEnd'>, dx: number, dz: number, eyeY: number): number {
  const hidden = (start: number): boolean => {
    const nearest = start - EDGE_SWAY - Math.max(Math.abs(dx), Math.abs(dz));
    // Com as ondas na altura dos olhos ou abaixo, o topo delas é onde a névoa é mais rala.
    return nearest > 0 && fogAt(fog, nearest, eyeY, EDGE_SWAY) >= FULL_FOG;
  };
  if (hidden(INNER_REACH)) return innerCount;
  return hidden(WAVES_REACH) ? wavesCount : geometry.index!.count;
}

/**
 * Distância do navio em foco até onde uma onda é desenhada: depois dela, a célula passaria de
 * 1/4 do comprimento. As que cabem até no anel mais grosso somem na borda dele, onde a saia plana começa.
 */
export function waveReach(length: number): number {
  let cell = CELL;
  while (cell < CENTER_STEP && cell * 2 <= length / 4) cell *= 2;
  return (CELLS / 2) * cell - CENTER_STEP / 2;
}

export interface OceanGrid {
  geometry: BufferGeometry;
  /** Índices antes do anel externo e antes da saia, que vêm por último. */
  innerCount: number;
  wavesCount: number;
}

/**
 * Plano em anéis concêntricos no plano y = 0: fino junto ao navio e cada vez mais grosso.
 * As células grossas que encostam em um anel mais fino incluem o vértice do meio da aresta,
 * então não há frestas quando as ondas deslocam a malha. Em volta, a saia plana usa os mesmos vértices da borda.
 */
export function createOceanGrid(): OceanGrid {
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

  let innerCount = 0;
  for (let ring = 0; ring <= RINGS; ring++) {
    if (ring === RINGS) innerCount = index.length;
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

  const wavesCount = index.length;
  for (let i = 1; i < SKIRT.length; i++) {
    const [inner, outer] = [SKIRT[i - 1], SKIRT[i]].map(({ reach, parts }) => rim(reach, parts).map(([x, z]) => vertex(x, z)));
    stitch(index, inner, outer);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return { geometry, innerCount, wavesCount };
}

/** Triangula um polígono convexo em leque a partir do primeiro vértice. */
function fan(index: number[], polygon: number[]): void {
  for (let i = 1; i < polygon.length - 1; i++) index.push(polygon[0], polygon[i], polygon[i + 1]);
}

/** Contorno de um quadrado, no sentido anti-horário visto de cima, com cada lado em `parts` partes. */
function rim(half: number, parts: number): [x: number, z: number][] {
  const along = Array.from({ length: parts }, (_, i) => -half + (2 * half * i) / parts);
  return [...along.map((t) => [-half, t]), ...along.map((t) => [t, half]), ...along.map((t) => [half, -t]), ...along.map((t) => [-t, -half])] as [number, number][];
}

/** Liga dois contornos, vértice a vértice, avançando sempre no que está mais atrás. */
function stitch(index: number[], inner: number[], outer: number[]): void {
  let [i, o] = [0, 0];
  while (i < inner.length || o < outer.length) {
    const [a, b] = [inner[i % inner.length], outer[o % outer.length]];
    if ((i + 1) / inner.length <= (o + 1) / outer.length) index.push(a, b, inner[++i % inner.length]);
    else index.push(a, b, outer[++o % outer.length]);
  }
}
