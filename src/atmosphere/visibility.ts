/** Até onde se vê, em metros, conforme o clima e a hora: dona única da distância em que a névoa fecha. Lógica pura. */
import { lerp } from '../core/math';
import type { Weather } from '../climate/climate';
import type { SeaStateId } from '../sea/waves';
import type { DayMoment, HourId } from './day';

/**
 * Alcance de cada clima ao meio-dia. Com o clima típico de cada mar, dá uns 1.800 m nas Palmeiras, 1.600 no Mar
 * do Meio e 1.400 nos Rochedos; a cinza leva as Brasas a 1.200.
 */
const REACH: Record<SeaStateId, number> = { coast: 1935, open: 1350, storm: 180 };
/** Quanto sobra do alcance em cada hora e com o ar cheio de cinza. */
const HOUR_FACTOR: Record<HourId, number> = { noon: 1, sunset: 0.9, morning: 0.85, night: 0.65 };
const ASH_FACTOR = 0.735;
/** Fora da tempestade e das Águas Negras, sempre se vê ao menos isto: há uma ilha a essa distância de todo ponto do mar. */
export const LEAST_CLEAR = 1000;
/** Alcance nas Águas Negras. */
export const BLACK_WATERS_VISIBILITY = 150;

/** Raiz de -ln(0,02): leva o alcance à densidade de uma névoa exponencial quadrática. */
const VEIL = Math.sqrt(-Math.log(0.02));

/**
 * Distância em que a névoa já cobre tudo rente à água, com `border` (0 a 1, de `borderAt`) além da borda
 * do mapa. Tudo se mistura pela média geométrica: 180 m e 1,6 km a meio caminho dão uns 540 m, e não 900.
 */
export function visibilityAt({ mix, ash }: Pick<Weather, 'mix' | 'ash'>, day: DayMoment, border = 0): number {
  const calm = 1 - mix.storm;
  const seas = calm > 0 ? (mix.coast * Math.log(REACH.coast) + mix.open * Math.log(REACH.open)) / calm : 0;
  const hours = (Object.keys(HOUR_FACTOR) as HourId[]).reduce((sum, id) => sum + day.mix[id] * Math.log(HOUR_FACTOR[id]), 0);
  const fair = Math.max(seas + hours + ash * Math.log(ASH_FACTOR), Math.log(LEAST_CLEAR));
  // Dentro da tempestade, hora e cinza já não contam.
  const here = calm * fair + mix.storm * Math.log(REACH.storm);
  return Math.exp((1 - border) * here + border * Math.log(BLACK_WATERS_VISIBILITY));
}

/**
 * Névoa que dá esse alcance: densidade por metro e o trecho em que ela termina de cobrir tudo. Em tempo limpo é a
 * bruma do mar: rala até metade do alcance, e fechada no fim. `thick`, de 0 a 1, é quanto ela é a da tempestade ou
 * a das Águas Negras, que já começa cheia.
 */
export const fogOf = (visibility: number, thick = 0) => ({ fogDensity: lerp(1.2, VEIL, thick) / visibility, fogStart: lerp(0.6, 0.83, thick) * visibility, fogEnd: lerp(1, 1.03, thick) * visibility });
