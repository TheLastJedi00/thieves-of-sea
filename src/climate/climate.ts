import { clamp } from '../core/math';
import type { SeaMix } from '../sea/waves';
import type { Wind } from '../sea/wind';
import { MAP_HALF, QUADRANT, REGIONS, type RegionId } from '../world/map';
import { regionWeights } from './regions';
import { prevailingWind, typicalWeather } from './seas';
import { stormStrengthAt, stormsAt } from './storms';

/**
 * Clima de qualquer ponto do mapa em qualquer instante, só do relógio do mar e de tabelas fixas:
 * nada passa pela rede. Ele é calculado nos nós de uma grade e interpolado entre os quatro
 * vizinhos. A GPU recebe os mesmos nós e faz a mesma conta de `climateAt`.
 */
export interface Weather {
  /** Rumo para onde o vento vai, em radianos de bússola. Número real, fora de (-π, π]. */
  readonly heading: number;
  readonly mix: SeaMix;
  /** Cinza no ar, de 0 a 1. */
  readonly ash: number;
}

/** Quadrado de nós num instante. */
export interface ClimateNodes {
  /** Lugar do primeiro nó, a noroeste. */
  readonly x: number;
  readonly z: number;
  /** Nós por lado. */
  readonly size: number;
  /** Rumo, Alto mar, Tempestade e cinza de cada nó, ao longo de X e depois de Z: um `vec4` por nó. */
  readonly values: Float32Array;
}

/** Distância entre os nós, em metros: eles são os cantos dos quadrantes. */
export const NODE_STEP = QUADRANT;
/** A grade vai a 1 km além do mapa. Dali em diante vale a borda. */
const EDGE = (MAP_HALF + 1000) / NODE_STEP;
const SIDE = 2 * EDGE + 1;

const SEAS = Object.keys(REGIONS) as RegionId[];
/** Pesos dos mares em cada nó, que não mudam no tempo. */
const WEIGHTS = Array.from({ length: SIDE * SIDE }, (_, n) => {
  const weights = regionWeights(((n % SIDE) - EDGE) * NODE_STEP, (Math.floor(n / SIDE) - EDGE) * NODE_STEP);
  return SEAS.map((id) => weights[id]);
});

/** Nós a partir da coluna e da linha dadas, contadas do centro do mapa. */
function nodesFrom(column: number, row: number, size: number, t: number): ClimateNodes {
  const winds = SEAS.map((id) => prevailingWind(id, t));
  const typical = SEAS.map((id) => typicalWeather(id, t));
  const storms = stormsAt(t);
  const values = new Float32Array(4 * size * size);
  for (let n = 0; n < size * size; n++) {
    const i = clamp(column + (n % size), -EDGE, EDGE);
    const j = clamp(row + Math.floor(n / size), -EDGE, EDGE);
    const weights = WEIGHTS[(j + EDGE) * SIDE + i + EDGE];
    const storm = stormStrengthAt(storms, i * NODE_STEP, j * NODE_STEP);
    let heading = 0;
    let coast = 0;
    let ash = 0;
    for (let s = 0; s < SEAS.length; s++) {
      heading += weights[s] * winds[s];
      coast += weights[s] * typical[s].coast;
      ash += weights[s] * typical[s].ash;
    }
    values[4 * n] = heading;
    values[4 * n + 1] = (1 - coast) * (1 - storm);
    values[4 * n + 2] = storm;
    values[4 * n + 3] = ash;
  }
  return { x: column * NODE_STEP, z: row * NODE_STEP, size, values };
}

/** Janela de 4 × 4 nós em volta do ponto: cobre pelo menos 500 m para cada lado dele. */
export const climateNodes = (x: number, z: number, t: number): ClimateNodes => nodesFrom(Math.floor(x / NODE_STEP) - 1, Math.floor(z / NODE_STEP) - 1, 4, t);

/** Clima no ponto, interpolado entre os nós. Fora deles, vale a beirada. */
export function climateAt({ x: x0, z: z0, size, values }: ClimateNodes, x: number, z: number): Weather {
  const u = clamp((x - x0) / NODE_STEP, 0, size - 1);
  const v = clamp((z - z0) / NODE_STEP, 0, size - 1);
  const [i, j] = [Math.min(Math.floor(u), size - 2), Math.min(Math.floor(v), size - 2)];
  const [fu, fv] = [u - i, v - j];
  const at = 4 * (j * size + i);
  const below = at + 4 * size;
  const value = (k: number): number =>
    (1 - fv) * ((1 - fu) * values[at + k] + fu * values[at + 4 + k]) + fv * ((1 - fu) * values[below + k] + fu * values[below + 4 + k]);
  const [open, storm] = [value(1), value(2)];
  return { heading: value(0), mix: { coast: Math.max(0, 1 - open - storm), open, storm }, ash: value(3) };
}

/** Clima num ponto. Para muitos pontos próximos no mesmo instante, use uma só `climateNodes`. */
export const weatherAt = (x: number, z: number, t: number): Weather => climateAt(nodesFrom(Math.floor(x / NODE_STEP), Math.floor(z / NODE_STEP), 2, t), x, z);

/** Vento num ponto e instante. */
export function windAt(x: number, z: number, t: number): Wind {
  const { heading } = weatherAt(x, z, t);
  return { dirX: Math.sin(heading), dirZ: -Math.cos(heading) };
}
