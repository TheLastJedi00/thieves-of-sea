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
/** Distância do olho em que o terreno volta a ter a forma inteira, enquanto a parede se desfaz. */
export const RETREAT_RANGE = [1080, 1200] as const;

/** Os vizinhos de um vértice na malha: a diagonal das células vai de noroeste a sudeste. */
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]] as const;

/** Altura do nó `(i, j)` da folha numa malha com um vértice a cada `reach` nós, a `step` metros um do outro. */
export function settled(heightOf: (i: number, j: number) => number, i: number, j: number, reach: number, step: number): number {
  const height = heightOf(i, j);
  let low = height;
  for (const far of [reach, reach / 2]) {
    if (far < 1 || reach < 2) continue;
    for (const [di, dj] of NEIGHBOURS) {
      const other = heightOf(i + di * far, j + dj * far);
      if (height - other > STEEP * far * step + STEP) low = Math.min(low, other);
    }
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
  for (int k = 0; k < 2; k++) {
    float far = float(1 << level) / float(k + 1);
    if (far < terrainData.x) break;
    float steep = ${STEEP} * far * terrainPlace.z + ${STEP.toFixed(1)};
    for (int n = 0; n < 6; n++) {
      vec2 to = n < 4 ? vec2(n < 2 ? 1 - 2 * n : 0, n < 2 ? 0 : 5 - 2 * n) : vec2(9 - 2 * n);
      float other = terrainHeight(node + to * far);
      if (height - other > steep) low = min(low, other);
    }
  }
  return mix(height, low, share);
}
`;
