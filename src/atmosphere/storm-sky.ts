/** Cores das tempestades à vista, para o céu e a névoa. Lógica pura. */
import type { Weather } from '../climate/climate';
import { STORM_RADIUS, type Storm } from '../climate/storms';
import { lerp } from '../core/math';
import { atmosphereAt, luma, type Atmosphere, type LinearRGB } from './atmosphere';
import type { DayMoment } from './day';
import { WALL_HEIGHT, wallsInSight, type Wall } from './storm-wall';

/** Claridade da nuvem vista de longe, em relação ao céu de quem está nela. */
const FAR_SHADE = 0.4;
/** Quanto a nuvem distante puxa para a cor do alto do céu: ela é sombra, e a sombra é azul. */
const FAR_TINT = 0.55;

export interface StormSky {
  /** Da mais longe à mais perto. */
  readonly walls: readonly Wall[];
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
  readonly eye: { readonly x: number; readonly y: number; readonly z: number };
  readonly day: DayMoment;
  readonly weather: Pick<Weather, 'mix' | 'ash'>;
  readonly border: number;
  /** Quanto do mar vem do clima do lugar, de 0 a 1 (ver `wallsInSight`). */
  readonly share: number;
}

const scaled = (color: LinearRGB, by: number): LinearRGB => [color[0] * by, color[1] * by, color[2] * by];

/**
 * O paredão visto de onde está o olho. Conforme se entra na tempestade, a cor do paredão chega à do céu de lá: não há instante em que uma troque pela outra.
 */
export function stormSkyAt(atmosphere: Atmosphere, { storms, eye, day, weather, border, share }: StormViewer): StormSky {
  const within = weather.mix.storm;
  const inside = atmosphereAt(day, { coast: 0, open: 0, storm: 1 }, border, weather.ash);
  const shade = lerp(FAR_SHADE, 1, within);
  const seen = (color: LinearRGB): LinearRGB => {
    const tint = scaled(atmosphere.zenith, luma(color) / Math.max(luma(atmosphere.zenith), 1e-4));
    const share = FAR_TINT * (1 - within);
    return scaled([lerp(color[0], tint[0], share), lerp(color[1], tint[1], share), lerp(color[2], tint[2], share)], shade);
  };
  return {
    walls: within >= 1 ? [] : wallsInSight(storms, eye.x, eye.z, atmosphere.fogEnd, share),
    top: (WALL_HEIGHT - eye.y) / STORM_RADIUS,
    low: seen(inside.horizon),
    high: seen(inside.zenith),
    detail: 1 - within,
  };
}
