/** Até onde se vê, em metros, conforme o clima e a hora: dona única da distância em que a névoa fecha. Lógica pura. */
import type { Weather } from '../climate/climate';
import type { SeaStateId } from '../sea/waves';
import type { DayMoment, HourId } from './day';

/** Alcance de cada clima ao meio-dia. */
const REACH: Record<SeaStateId, number> = { coast: 5000, open: 4500, storm: 180 };
/** Quanto sobra do alcance em cada hora e com o ar cheio de cinza. */
const HOUR_FACTOR: Record<HourId, number> = { noon: 1, sunset: 0.9, morning: 0.85, night: 0.65 };
const ASH_FACTOR = 0.85;
/** Alcance nas Águas Negras. */
export const BLACK_WATERS_VISIBILITY = 150;

/** Raiz de -ln(0,02): leva o alcance à densidade de uma névoa exponencial quadrática. */
const VEIL = Math.sqrt(-Math.log(0.02));

/**
 * Distância em que a névoa rente à água chega a 98%, com `border` (0 a 1, de `borderAt`) além da borda
 * do mapa. Tudo se mistura pela média geométrica: 180 m e 5 km a meio caminho dão uns 900 m, e não 2,6 km.
 */
export function visibilityAt({ mix, ash }: Pick<Weather, 'mix' | 'ash'>, day: DayMoment, border = 0): number {
  const seas = (Object.keys(REACH) as SeaStateId[]).reduce((sum, id) => sum + mix[id] * Math.log(REACH[id]), 0);
  const hours = (Object.keys(HOUR_FACTOR) as HourId[]).reduce((sum, id) => sum + day.mix[id] * Math.log(HOUR_FACTOR[id]), 0);
  // Dentro da tempestade, hora e cinza já não contam.
  const clear = seas + (1 - mix.storm) * (hours + ash * Math.log(ASH_FACTOR));
  return Math.exp((1 - border) * clear + border * Math.log(BLACK_WATERS_VISIBILITY));
}

/** Névoa que dá esse alcance: densidade por metro e o trecho em que ela termina de cobrir tudo. */
export const fogOf = (visibility: number) => ({ fogDensity: VEIL / visibility, fogStart: 0.83 * visibility, fogEnd: 1.03 * visibility });
