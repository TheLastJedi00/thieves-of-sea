import { REGION_ORDER } from './soil-looks';

/**
 * Recuo do terreno atrás dos paredões. Com células maiores que a da folha, a rampa entre um nó no pé e outro no topo
 * passaria à frente da parede. Por isso, enquanto as paredes são desenhadas, um nó que tenha outro muito abaixo dele
 * a uma célula de distância desce até ele: a rampa vai para dentro da rocha, e quem fecha o alto é o forro do topo
 * (`pieces/cliff-mesh.ts`). A mesma conta, em GLSL, é a que vale; esta serve aos testes.
 */

/** Metros por metro a partir dos quais a diferença entre dois nós é parede, e não encosta, e mais quantos. */
const STEEP = 0.7;
const STEP = 1;
/** Nas formas distantes, a partir deste nível, os nós ficam tão longe um do outro que uma parede baixa já parece encosta. */
const COARSE = { level: 4, steep: 0.4 } as const;
/** Distância do olho em que o terreno volta a ter a forma inteira, enquanto a parede se desfaz. */
export const RETREAT_RANGE = [1080, 1200] as const;

/** Os vizinhos de um vértice na malha: a diagonal das células vai de noroeste a sudeste. */
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]] as const;

/** Altura do nó `(i, j)` da folha numa malha com um vértice a cada `reach` nós, a `step` metros um do outro. */
export function settled(heightOf: (i: number, j: number) => number, i: number, j: number, reach: number, step: number): number {
  const height = heightOf(i, j);
  if (reach < 2) return height;
  const half = (reach / 2) * step * (reach >= 2 ** COARSE.level ? COARSE.steep : STEEP);
  let low = height;
  for (const [di, dj] of NEIGHBOURS) {
    const middle = heightOf(i + (di * reach) / 2, j + (dj * reach) / 2);
    const other = heightOf(i + di * reach, j + dj * reach);
    if (height - middle > half + STEP) low = Math.min(low, middle);
    // A parede pode estar em qualquer das metades da aresta.
    if (height - other > 2 * half + STEP || middle - other > half + STEP) low = Math.min(low, other);
  }
  return low;
}

export const RETREAT_GLSL = /* glsl */ `
/** Quanto vale o recuo num nó: só nos Rochedos, e só com as paredes à vista. */
float terrainRetreat(vec2 node) {
  if (int(mod(terrainPatch.w, 4.0)) != ${REGION_ORDER.indexOf('crags')}) return 0.0;
  return 1.0 - smoothstep(${RETREAT_RANGE.map((v) => v.toFixed(1)).join(', ')}, length(terrainPlace.xy + node * terrainPlace.z - terrainEye.xz));
}

float terrainSettled(vec2 node, int level) {
  float height = terrainHeight(node);
  float share = level == 0 ? 0.0 : terrainRetreat(node);
  if (share == 0.0) return height;
  float low = height;
  float far = float(1 << level);
  if (far < terrainData.x) return height;
  // Nas formas distantes, pode não haver nó no meio da aresta.
  bool halved = 0.5 * far >= terrainData.x;
  float rest = 0.5 * far * terrainPlace.z * (level >= ${COARSE.level} ? ${COARSE.steep} : ${STEEP});
  for (int n = 0; n < 6; n++) {
    vec2 to = (n < 4 ? vec2(n < 2 ? 1 - 2 * n : 0, n < 2 ? 0 : 5 - 2 * n) : vec2(9 - 2 * n)) * far;
    float other = terrainHeight(node + to);
    float middle = halved ? terrainHeight(node + 0.5 * to) : height;
    if (height - middle > rest + ${STEP.toFixed(1)}) low = min(low, middle);
    // A parede pode estar em qualquer das metades da aresta.
    if (height - other > 2.0 * rest + ${STEP.toFixed(1)} || (halved && middle - other > rest + ${STEP.toFixed(1)})) low = min(low, other);
  }
  return mix(height, low, share);
}
`;
