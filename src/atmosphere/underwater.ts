/** O que se vê com o olho debaixo d'água: a névoa vira a cor da água do lugar, e a luz cai com a profundidade. Lógica pura. */
import type { SeaMix, SeaStateId } from '../sea/waves';
import { luma, type Atmosphere, type LinearRGB } from './atmosphere';
import { fogOf } from './visibility';

/** Até onde se vê dentro da água, em metros. */
const REACH: Readonly<Record<SeaStateId, number>> = { coast: 25, open: 18, storm: 10 };
/** O que sobra da luz no fundo, e em quantos metros a parte que se perde cai a 37%. */
export const DEEPEST_LIGHT = 0.35;
const LIGHT_FALL = 7;
/** Claridade que a cor da água nunca perde: à noite, mesmo na Tempestade, o casco e a superfície ainda se recortam nela. */
export const FAINTEST = 0.032;
/** Parte da luz direta que a água espalha, a mesma do que não tem normal. */
const SCATTERED = 0.6;
/** Quanto a cor da água entra na luz ambiente, e quanto mais clara ela é para cima. */
const TINTED = 0.6;
const UPWARD = 1.45;
/** Dentro d'água a névoa não afina com a altura, nem com o olho numa crista. */
const EVEN = 1e4;

export interface Water {
  readonly mix: SeaMix;
  /** Cor da água do lugar, sem luz (`waterColorAt`). */
  readonly color: LinearRGB;
}

const each = (pick: (i: number) => number): LinearRGB => [pick(0), pick(1), pick(2)];

/** Quanto da luz de cima chega a `depth` metros, de 1 a `DEEPEST_LIGHT`. */
export const lightAtDepth = (depth: number): number => DEEPEST_LIGHT + (1 - DEEPEST_LIGHT) * Math.exp(-Math.max(depth, 0) / LIGHT_FALL);

/** Alcance da visão dentro da água, em metros. Os mares se misturam pela média geométrica, como em `visibilityAt`. */
export const underwaterReach = (mix: SeaMix): number => Math.exp((Object.keys(REACH) as SeaStateId[]).reduce((sum, id) => sum + mix[id] * Math.log(REACH[id]), 0));

/** A atmosfera `above`, vista de `depth` metros abaixo da superfície. */
export function underwater(above: Atmosphere, { mix, color }: Water, depth: number): Atmosphere {
  const left = lightAtDepth(depth);
  const arriving = (luma(above.skyColor) * above.ambientIntensity + SCATTERED * luma(above.lightColor) * above.lightIntensity) / Math.PI;
  const glare = Math.hypot(left * arriving, FAINTEST / Math.max(luma(color), 1e-4));
  const body = each((i) => color[i] * glare);
  const strongest = Math.max(...color, 1e-4);
  const tinted = (light: LinearRGB): LinearRGB => each((i) => light[i] * (1 - TINTED + (TINTED * color[i]) / strongest));
  const visibility = underwaterReach(mix);
  return {
    ...above,
    lightColor: tinted(above.lightColor),
    lightIntensity: above.lightIntensity * left,
    skyColor: tinted(above.skyColor),
    groundColor: tinted(above.groundColor),
    ambientIntensity: above.ambientIntensity * left,
    zenith: each((i) => body[i] * UPWARD),
    horizon: body,
    glowStrength: 0,
    sunDisc: 0,
    moonDisc: 0,
    stars: 0,
    rain: 0,
    fogHeight: EVEN,
    visibility,
    ...fogOf(visibility),
  };
}
