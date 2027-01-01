/**
 * Luz, céu, névoa e chuva de um instante, a partir da hora e do mar. Lógica pura, sem Three.js:
 * o desenho (`src/lighting`) só copia estes valores para as luzes e os shaders.
 */
import { lerp, smoothstep } from '../core/math';
import type { SeaMix, SeaStateId } from '../sea/waves';
import { astroAt, type DayMoment, type Direction, type HourId } from './day';
import { fogOf, visibilityAt } from './visibility';

/** Cor linear, com cada canal a partir de 0. */
export type LinearRGB = readonly [number, number, number];

export interface Atmosphere {
  /** Do mundo para o astro que ilumina a cena. */
  readonly lightDirection: Direction;
  readonly lightColor: LinearRGB;
  readonly lightIntensity: number;
  /** Luz ambiente que vem de cima e a que volta do mar. */
  readonly skyColor: LinearRGB;
  readonly groundColor: LinearRGB;
  readonly ambientIntensity: number;
  readonly zenith: LinearRGB;
  readonly horizon: LinearRGB;
  /** Brilho do céu e da névoa em volta do astro. */
  readonly glow: LinearRGB;
  readonly glowStrength: number;
  /** Visibilidade dos discos e das estrelas, de 0 a 1. */
  readonly sunDisc: number;
  readonly moonDisc: number;
  readonly stars: number;
  /** Alcance da visão, em metros: onde a névoa rente à água já cobre tudo (ver `visibilityAt`). */
  readonly visibility: number;
  /** Densidade da névoa por metro, rente à água. */
  readonly fogDensity: number;
  /** Altura, em metros, em que a densidade cai a 37%. */
  readonly fogHeight: number;
  /** Distâncias em que a névoa passa a crescer até cobrir tudo. Além de `fogEnd`, nada precisa existir. */
  readonly fogStart: number;
  readonly fogEnd: number;
  /** Chuva e maresia, de 0 a 1. */
  readonly rain: number;
  /** Quanto é noite, de 0 a 1. */
  readonly night: number;
}

interface HourLook {
  light: LinearRGB;
  intensity: number;
  sky: LinearRGB;
  ground: LinearRGB;
  ambient: number;
  zenith: LinearRGB;
  horizon: LinearRGB;
  glow: LinearRGB;
  glowStrength: number;
}

const linear = (hex: string): LinearRGB => {
  const channel = (i: number): number => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return [channel(1), channel(3), channel(5)];
};

const LOOKS: Record<HourId, HourLook> = {
  morning: { light: linear('#ffd9a0'), intensity: 2.6, sky: linear('#d5e6f5'), ground: linear('#4b5a60'), ambient: 1.5, zenith: linear('#4f93c9'), horizon: linear('#d9d9c4'), glow: linear('#ffd48a'), glowStrength: 0.55 },
  noon: { light: linear('#fff2d6'), intensity: 2.6, sky: linear('#dff1ff'), ground: linear('#3a5466'), ambient: 1.6, zenith: linear('#3f8fce'), horizon: linear('#a3cfe2'), glow: linear('#fff4d8'), glowStrength: 0.25 },
  sunset: { light: linear('#ff9d5c'), intensity: 2.6, sky: linear('#c9b8d8'), ground: linear('#5a4750'), ambient: 1.35, zenith: linear('#4c5f9c'), horizon: linear('#e39a7c'), glow: linear('#ff9a48'), glowStrength: 0.85 },
  night: { light: linear('#a9c4ff'), intensity: 1.1, sky: linear('#86a4dc'), ground: linear('#465a86'), ambient: 1.1, zenith: linear('#0e1a3a'), horizon: linear('#2a4068'), glow: linear('#8fb0ea'), glowStrength: 0.18 },
};

interface Climate {
  /** Quanto da luz direta passa. */
  light: number;
  ambient: number;
  /** Céu encoberto: 1 = cinza uniforme, sem astro nem estrelas. */
  cover: number;
  fogHeight: number;
  rain: number;
}

const CLIMATES: Record<SeaStateId, Climate> = {
  coast: { light: 1, ambient: 1, cover: 0, fogHeight: 90, rain: 0 },
  open: { light: 1, ambient: 1, cover: 0, fogHeight: 90, rain: 0 },
  storm: { light: 0.2, ambient: 0.9, cover: 1, fogHeight: 250, rain: 1 },
};
/** Cinza das nuvens em relação à claridade do céu limpo da mesma hora. */
const CLOUD_TINT: LinearRGB = [0.86, 0.95, 1.06];
const NIGHT_CLOUD_TINT: LinearRGB = [0.6, 0.95, 1.7];
/** Quanto da cor da luz do astro as nuvens apagam. */
const CLOUD_BLEACH = 0.75;
const CLOUD_LIGHT = 0.6;
/** Quanto as nuvens clareiam a mais à noite: sem isso, a névoa da Tempestade seria preta. */
const NIGHT_CLOUD = 0.6;

/** Cor do ar com cinza, em relação à claridade, e quanto ela toma do céu e da luz. */
const ASH_TINT: LinearRGB = [1.2, 0.97, 0.66];
const ASH_SHARE = { sky: 0.85, light: 0.5 };
/** Quanto da luz direta a cinza cheia segura. */
const ASH_SHADE = 0.15;
/** Quanto da cinza a chuva da Tempestade tira do ar. */
const ASH_WASHED = 0.6;

/** Além da borda do mapa (`borderAt` = 1): quanto sobra da luz e do céu, e a altura da névoa. */
const BLACK_WATERS = { light: 0.25, ambient: 0.6, sky: 0.12, fogHeight: 250 };

/** Bruma do mar: quanto o horizonte, e com ele a névoa, clareia e perde a cor em tempo limpo. */
const MIST = { share: 0.4, light: 1.12 };

const HOUR_IDS = Object.keys(LOOKS) as HourId[];
const SEA_IDS = Object.keys(CLIMATES) as SeaStateId[];
export const luma = ([r, g, b]: LinearRGB): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Atmosfera da hora `day` com a mistura de mar `sea`, a `border` (0 a 1, de `borderAt`) além da borda do mapa e com `ash` (0 a 1) de cinza no ar. */
export function atmosphereAt(day: DayMoment, sea: SeaMix, border = 0, ash = 0): Atmosphere {
  const clean = insideMap(day, sea);
  const inside = ash > 0 ? ashen(clean, ash * (1 - ASH_WASHED * sea.storm)) : clean;
  const visibility = visibilityAt({ mix: sea, ash }, day, border);
  const hazy = { ...inside, horizon: misty(inside.horizon, 1 - sea.storm) };
  return { ...(border > 0 ? blackened(hazy, border) : hazy), visibility, ...fogOf(visibility, 1 - (1 - sea.storm) * (1 - border)) };
}

/** A cor do horizonte com a bruma por cima, `clear` (0 a 1) de tempo limpo. */
function misty(horizon: LinearRGB, clear: number): LinearRGB {
  const pale = MIST.light * luma(horizon);
  return [0, 1, 2].map((i) => lerp(horizon[i], pale, MIST.share * clear)) as unknown as LinearRGB;
}

/** O que não depende do alcance da visão. */
type Look = Omit<Atmosphere, 'visibility' | 'fogDensity' | 'fogStart' | 'fogEnd'>;

/** Cinza no ar: céu e luz pardos, e um pouco menos de sol. */
function ashen(a: Look, ash: number): Look {
  const tint = (color: LinearRGB, share: number): LinearRGB => [0, 1, 2].map((i) => lerp(color[i], luma(color) * ASH_TINT[i], share * ash)) as unknown as LinearRGB;
  const { sky, light } = ASH_SHARE;
  return {
    ...a,
    lightColor: tint(a.lightColor, light),
    lightIntensity: a.lightIntensity * (1 - ASH_SHADE * ash),
    skyColor: tint(a.skyColor, light),
    zenith: tint(a.zenith, sky),
    horizon: tint(a.horizon, sky),
    glow: tint(a.glow, light),
  };
}

/** Águas Negras: o céu e a névoa apagam. */
function blackened(a: Look, border: number): Look {
  const { light, ambient, sky, fogHeight } = BLACK_WATERS;
  const dim = (color: LinearRGB): LinearRGB => [0, 1, 2].map((i) => color[i] * lerp(1, sky, border)) as unknown as LinearRGB;
  const left = 1 - border;
  return {
    ...a,
    lightIntensity: a.lightIntensity * lerp(1, light, border),
    ambientIntensity: a.ambientIntensity * lerp(1, ambient, border),
    zenith: dim(a.zenith),
    horizon: dim(a.horizon),
    glowStrength: a.glowStrength * left,
    sunDisc: a.sunDisc * left,
    moonDisc: a.moonDisc * left,
    stars: a.stars * left,
    fogHeight: lerp(a.fogHeight, fogHeight, border),
  };
}

function insideMap(day: DayMoment, sea: SeaMix): Look {
  const hour = (pick: (look: HourLook) => number): number => HOUR_IDS.reduce((sum, id) => sum + day.mix[id] * pick(LOOKS[id]), 0);
  const color = (key: 'light' | 'sky' | 'ground' | 'zenith' | 'horizon' | 'glow'): LinearRGB => [hour((l) => l[key][0]), hour((l) => l[key][1]), hour((l) => l[key][2])];
  const climate = (key: keyof Climate): number => SEA_IDS.reduce((sum, id) => sum + sea[id] * CLIMATES[id][key], 0);

  const astro = astroAt(day);
  const cover = climate('cover');
  const clear = 1 - cover;
  const horizon = color('horizon');
  const cloud = luma(horizon) * CLOUD_LIGHT * (1 + NIGHT_CLOUD * day.mix.night);
  const clouded = (c: LinearRGB, dim: number): LinearRGB => [0, 1, 2].map((i) => c[i] * clear + cloud * dim * lerp(CLOUD_TINT[i], NIGHT_CLOUD_TINT[i], day.mix.night) * cover) as unknown as LinearRGB;
  const visible = astro.strength * clear;
  const bleached = (c: LinearRGB): LinearRGB => {
    const gray = luma(c);
    // De noite, a luz continua azulada mesmo encoberta.
    const share = CLOUD_BLEACH * cover * (1 - day.mix.night);
    return [lerp(c[0], gray, share), lerp(c[1], gray, share), lerp(c[2], gray, share)];
  };

  return {
    lightDirection: astro.direction,
    lightColor: bleached(color('light')),
    lightIntensity: hour((l) => l.intensity) * astro.strength * climate('light'),
    skyColor: bleached(color('sky')),
    groundColor: color('ground'),
    ambientIntensity: hour((l) => l.ambient) * climate('ambient'),
    zenith: clouded(color('zenith'), 0.85),
    horizon: clouded(horizon, 1),
    glow: color('glow'),
    glowStrength: hour((l) => l.glowStrength) * visible,
    sunDisc: astro.body === 'sun' ? visible : 0,
    moonDisc: astro.body === 'moon' ? visible : 0,
    stars: smoothstep(0.5, 1, day.mix.night) * clear,
    fogHeight: climate('fogHeight'),
    rain: climate('rain'),
    night: day.mix.night,
  };
}

/** Quanto a névoa encobre um ponto na altura `y`, a `distance` metros de uma câmera na altura `eyeY`. O GLSL repete esta conta. */
export function fogAt(a: Pick<Atmosphere, 'fogDensity' | 'fogHeight' | 'fogStart' | 'fogEnd'>, distance: number, eyeY: number, y = 0): number {
  const [low, high] = [Math.max(eyeY, 0) / a.fogHeight, Math.max(y, 0) / a.fogHeight];
  // Média de e^(-altura) ao longo do olhar.
  const thinning = Math.abs(high - low) < 1e-3 ? Math.exp(-low) : (Math.exp(-low) - Math.exp(-high)) / (high - low);
  const veil = Math.exp(-((a.fogDensity * distance) ** 2) * thinning);
  return 1 - veil * (1 - smoothstep(a.fogStart, a.fogEnd, distance));
}
