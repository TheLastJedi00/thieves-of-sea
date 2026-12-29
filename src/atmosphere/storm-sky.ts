/** Cores e clarões das tempestades à vista, para o céu e a névoa. Lógica pura. */
import type { Weather } from '../climate/climate';
import { flashAt, type Flash } from '../climate/lightning';
import { STORM_RADIUS, type Storm } from '../climate/storms';
import { lerp } from '../core/math';
import { atmosphereAt, luma, type Atmosphere, type LinearRGB } from './atmosphere';
import type { DayMoment } from './day';
import { WALL_HEIGHT, wallsInSight, type Wall } from './storm-wall';

/** Cor do clarão, em luz linear. */
export const FLASH_COLOR: LinearRGB = [0.5, 0.72, 1.2];
/** Luz do clarão na nuvem inteira, vista de longe e de dentro. O foco dele é do desenho do céu. */
const FLASH_SPREAD = { far: 0.05, inside: 0.15 };
/** Quanto o clarão clareia o navio que está na tempestade. */
const FLASH_AMBIENT = 1.2;
/** Claridade da nuvem vista de longe, em relação ao céu de quem está nela. */
const FAR_SHADE = 0.4;
/** Quanto a nuvem distante puxa para a cor do alto do céu: ela é sombra, e a sombra é azul. */
const FAR_TINT = 0.55;

export interface StormWall extends Wall {
  readonly flash: Flash;
  /** Quanto da luz do clarão a nuvem inteira recebe. */
  readonly glow: number;
}

export interface StormSky {
  /** Da mais longe à mais perto. */
  readonly walls: readonly StormWall[];
  /** Alto das nuvens acima do olho, em raios. */
  readonly top: number;
  /** Cor da nuvem junto à água e no alto. */
  readonly low: LinearRGB;
  readonly high: LinearRGB;
  /** Quanto o desenho da nuvem aparece: dentro dela, só há o cinza. */
  readonly detail: number;
}

export interface StormViewer {
  readonly storms: readonly Storm[];
  readonly t: number;
  readonly eye: { readonly x: number; readonly y: number; readonly z: number };
  readonly day: DayMoment;
  readonly weather: Pick<Weather, 'mix' | 'ash'>;
  readonly border: number;
  /** Quanto do mar vem do clima do lugar, de 0 a 1 (ver `wallsInSight`). */
  readonly share: number;
}

const scaled = (color: LinearRGB, by: number): LinearRGB => [color[0] * by, color[1] * by, color[2] * by];
const plus = (a: LinearRGB, b: LinearRGB): LinearRGB => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/**
 * O paredão visto de onde está o olho e a atmosfera com o clarão da tempestade em que ele está. Conforme
 * se entra nela, a cor do paredão chega à do céu de lá: não há instante em que uma troque pela outra.
 */
export function stormSkyAt(atmosphere: Atmosphere, { storms, t, eye, day, weather, border, share }: StormViewer): { atmosphere: Atmosphere; sky: StormSky } {
  const within = weather.mix.storm;
  const inside = atmosphereAt(day, { coast: 0, open: 0, storm: 1 }, border, weather.ash);
  const shade = lerp(FAR_SHADE, 1, within);
  const seen = (color: LinearRGB): LinearRGB => {
    const tint = scaled(atmosphere.zenith, luma(color) / Math.max(luma(atmosphere.zenith), 1e-4));
    const share = FAR_TINT * (1 - within);
    return scaled([lerp(color[0], tint[0], share), lerp(color[1], tint[1], share), lerp(color[2], tint[2], share)], shade);
  };
  const spread = lerp(FLASH_SPREAD.far, FLASH_SPREAD.inside, within);
  const walls = within >= 1 ? [] : wallsInSight(storms, eye.x, eye.z, atmosphere.fogEnd, share);
  const sky: StormSky = {
    walls: walls.map((wall) => {
      const flash = flashAt(wall.id, t);
      return { ...wall, flash, glow: spread * flash.strength };
    }),
    top: (WALL_HEIGHT - eye.y) / STORM_RADIUS,
    low: seen(inside.horizon),
    high: seen(inside.zenith),
    detail: 1 - within,
  };
  const around = within > 0 && storms.length > 0 ? within * flashAt(nearest(storms, eye).id, t).strength : 0;
  if (around === 0) return { atmosphere, sky };
  const light = scaled(FLASH_COLOR, FLASH_SPREAD.inside * around);
  return {
    sky,
    atmosphere: { ...atmosphere, horizon: plus(atmosphere.horizon, light), zenith: plus(atmosphere.zenith, light), ambientIntensity: atmosphere.ambientIntensity * (1 + FLASH_AMBIENT * around) },
  };
}

const nearest = (storms: readonly Storm[], { x, z }: { x: number; z: number }): Storm =>
  storms.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
