import { smoothstep } from '../core/math';
import type { RegionId } from '../world/map';

/** Quanto cada mar do mapa pesa no clima de um ponto. Puro. */
export type RegionWeights = Readonly<Record<RegionId, number>>;

/** Metade da transição entre dois mares, em metros, para cada lado da fronteira. */
const HALF_BLEND = 800;
/** O Mar do Meio vale inteiro até o primeiro raio e some no segundo. */
const MIDDLE_FADE = [600, 1200] as const;

const SIN_60 = Math.sqrt(3) / 2;

/** Peso de um setor, pela distância à borda mais próxima dele (negativa do lado de fora). */
const sector = (a: number, b: number): number => smoothstep(-HALF_BLEND, HALF_BLEND, Math.min(a, b));

/** Pesos dos mares no ponto; a soma é 1. */
export function regionWeights(x: number, z: number): RegionWeights {
  const middle = 1 - smoothstep(...MIDDLE_FADE, Math.hypot(x, z));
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
