import { mod } from '../core/math';

/**
 * Camadas de rocha do Mar dos Rochedos: as mesmas em toda a região, inclinadas para nordeste, de modo que uma ilha
 * continua a outra e a mesma altura muda de tom e de saliência de um lado a outro.
 */

/** Cor da camada: ardósia fria, neutra e parda. */
export type StratumTone = 'cold' | 'neutral' | 'brown';

export interface Stratum {
  /** Número dela na pilha, de baixo para cima; a sequência se repete a cada 12. */
  readonly index: number;
  readonly tone: StratumTone;
  /** Quanto a face sai da linha da parede, em metros, de 0 a `JUT`. As duras formam bancadas. */
  readonly jut: number;
  /** Alturas da camada na vertical do ponto, em metros acima do mar. */
  readonly y0: number;
  readonly y1: number;
}

/** Espessura, tom e saliência das 12 camadas, de baixo para cima. */
export const STACK: readonly (readonly [thickness: number, tone: StratumTone, jut: number])[] = [
  [6.5, 'cold', 0.5],
  [2.4, 'brown', 1.4],
  [8.2, 'neutral', 0.3],
  [3.6, 'cold', 1.1],
  [5.2, 'neutral', 0],
  [2, 'cold', 1.5],
  [9, 'cold', 0.4],
  [4.4, 'brown', 0.9],
  [7.1, 'neutral', 0.2],
  [2.8, 'neutral', 1.3],
  [5.9, 'brown', 0.1],
  [4, 'cold', 1],
];
export const STRATA_COUNT = STACK.length;
/** Topo de cada camada, a partir da base da pilha. */
export const TOPS = STACK.reduce<number[]>((tops, [thickness]) => [...tops, (tops[tops.length - 1] ?? 0) + thickness], []);
export const PERIOD = TOPS[STRATA_COUNT - 1];

/** Mergulho das camadas para nordeste: 6°, em metros por metro em cada eixo. */
export const DIP = Math.tan((6 * Math.PI) / 180) / Math.SQRT2;
/** Altura do pé de uma pilha na vertical do ponto: baixa para leste e para norte. */
const rootAt = (x: number, z: number): number => DIP * (z - x);

/** A camada de um ponto do mundo. */
export function strataAt(x: number, y: number, z: number): Stratum {
  const root = rootAt(x, z);
  const within = mod(y - root, PERIOD);
  let k = 0;
  while (k < STRATA_COUNT - 1 && within >= TOPS[k]) k++;
  const [thickness, tone, jut] = STACK[k];
  const y1 = y - within + TOPS[k];
  return { index: STRATA_COUNT * Math.floor((y - root) / PERIOD) + k, tone, jut, y0: y1 - thickness, y1 };
}

/** A camada de número `index` na vertical do ponto. */
export function stratumOf(index: number, x: number, z: number): Stratum {
  const k = mod(index, STRATA_COUNT);
  const [thickness, tone, jut] = STACK[k];
  const y1 = rootAt(x, z) + PERIOD * Math.floor(index / STRATA_COUNT) + TOPS[k];
  return { index, tone, jut, y0: y1 - thickness, y1 };
}

/** As camadas entre duas alturas, de baixo para cima, cortadas nelas: as fileiras de uma face. */
export function strataBetween(x: number, z: number, y0: number, y1: number): Stratum[] {
  const found: Stratum[] = [];
  for (let y = y0; y < y1 - 1e-6; ) {
    const stratum = strataAt(x, y + 1e-6, z);
    found.push({ ...stratum, y0: y, y1: Math.min(stratum.y1, y1) });
    y = stratum.y1;
  }
  return found;
}
