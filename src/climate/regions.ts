import { smoothstep } from '../core/math';
import type { RegionId } from '../world/map';

/** Quanto cada mar do mapa pesa no clima de um ponto. Puro. */
export type RegionWeights = Readonly<Record<RegionId, number>>;

/** Como um mar passa ao outro. */
export interface RegionBlend {
  /** Metade da transição, em metros, para cada lado da fronteira. */
  readonly half: number;
  /** O Mar do Meio vale inteiro até o primeiro raio e some no segundo. */
  readonly middle: readonly [from: number, to: number];
}

/** Vento e mar mudam ao longo de 1.600 m. */
const CLIMATE_BLEND: RegionBlend = { half: 800, middle: [600, 1200] };

const SIN_60 = Math.sqrt(3) / 2;

/** Pesos dos mares no ponto; a soma é 1. */
export function regionWeights(x: number, z: number, { half, middle: fade }: RegionBlend = CLIMATE_BLEND): RegionWeights {
  /** Peso de um setor, pela distância à borda mais próxima dele (negativa do lado de fora). */
  const sector = (a: number, b: number): number => smoothstep(-half, half, Math.min(a, b));
  const middle = 1 - smoothstep(...fade, Math.hypot(x, z));
  // Distâncias às fronteiras dos rumos 60° e 300°, positivas ao norte. A terceira, ao sul, é x = 0.
  const east = -z * SIN_60 - x / 2;
  const west = -z * SIN_60 + x / 2;
  const crags = sector(east, west);
  const embers = sector(-east, x);
  const palms = sector(-west, -x);
  // Longe do centro a soma dos três já é 1; perto dele, as três fronteiras se encontram.
  const share = (1 - middle) / (crags + embers + palms);
  return { middle, crags: crags * share, embers: embers * share, palms: palms * share };
}
