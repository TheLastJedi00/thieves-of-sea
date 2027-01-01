import { clamp, lerp } from '../core/math';
import type { Slam } from './slam';

/** O que molha e o que seca um navio num instante. */
export interface WetWeather {
  /** Tempestade no lugar do navio, de 0 a 1. */
  readonly storm: number;
  /** Mar aberto em volta dele, de 0 a 1: as ondas sobem mais pelo costado, e o céu é mais fechado. */
  readonly open: number;
  readonly night: number;
  /** Altura do astro: a componente Y da direção dele. */
  readonly height: number;
}

/** Quanto cada parte de fora de um navio está molhada, de 0 a 1. É só aparência: cada tela faz a sua conta. */
export interface Wetness {
  /** Tudo a céu aberto, pela chuva. */
  readonly rain: number;
  /** Onde os jatos caem, por ponto de impacto: proa, estibordo e bombordo. */
  readonly splash: readonly number[];
  /** Até onde `splash` ainda sobe: a água leva um instante para se espalhar. */
  readonly soaking: readonly number[];
}

/** Segundos de tempestade cheia até o navio ficar encharcado. */
const SOAK_TIME = 25;
/** Segundos para secar por inteiro, com o sol a pino e à noite. */
export const DRY_TIME = { noon: 90, night: 480 } as const;
/** Tempestade a partir da qual nada seca. */
const DAMP = 0.1;
/** Tempestade em que já chove bastante para encharcar. */
const POURING = 0.5;
/** Umidade por segundo enquanto um jato se espalha. */
const SPREAD = 1.5;

/** Quanto seca por segundo. */
export function dryingRate({ storm, open, night, height }: WetWeather): number {
  if (storm >= DAMP) return 0;
  const sun = (1 - night) * clamp(height, 0, 1) * (1 - 0.3 * open);
  return lerp(1 / DRY_TIME.night, 1 / DRY_TIME.noon, sun);
}

/** O navio que acaba de aparecer: seco, ou já encharcado se está na tempestade. */
export const startWetness = ({ storm }: Pick<WetWeather, 'storm'>, points = 3): Wetness => {
  const dry = Array.from({ length: points }, () => 0);
  return { rain: clamp(storm / POURING, 0, 1), splash: dry, soaking: dry };
};

/** As batidas do casco molham o lado em que caem. */
export function splashed(wetness: Wetness, slams: readonly Pick<Slam, 'point' | 'strength'>[]): Wetness {
  if (!slams.length) return wetness;
  const soaking = [...wetness.soaking];
  for (const { point, strength } of slams) soaking[point] = clamp(Math.max(soaking[point], wetness.splash[point]) + 0.25 + 0.5 * strength, 0, 1);
  return { ...wetness, soaking };
}

/** Um quadro de `dt` segundos. */
export function stepWetness(wetness: Wetness, weather: WetWeather, dt: number): Wetness {
  const dry = dryingRate(weather) * dt;
  const full = clamp(weather.storm / POURING, 0, 1);
  const rain = wetness.rain < full ? Math.min(wetness.rain + dt / SOAK_TIME, full) : Math.max(wetness.rain - dry, 0);
  const splash = wetness.splash.map((wet, i) => (wet < wetness.soaking[i] ? Math.min(wet + SPREAD * dt, wetness.soaking[i]) : Math.max(wet - dry, 0)));
  const soaking = wetness.soaking.map((to, i) => (splash[i] >= to ? 0 : to));
  return { rain, splash, soaking };
}

/** Altura, em metros acima da linha d'água, até onde as ondas mantêm o costado molhado. */
export const wetLine = ({ storm, open }: Pick<WetWeather, 'storm' | 'open'>): number => 0.45 + 0.5 * open + 1.1 * storm;
