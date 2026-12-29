import { weatherAt } from '../climate/climate';
import { invLerp, lerp } from '../core/math';
import { velocityTo, windStrength } from '../sea/wind';
import type { EffectSprite } from '../textures/effects-art';
import { lot, seedOf } from '../world/random';
import { COARSE_WIDTH, COLUMN_WIND, volcanoAt, type Volcano } from '../world/volcano';
import type { Particle } from './recipes';

/**
 * Partículas dos vulcões. Cada fonte solta uma em instantes fixos do relógio, com sorteios que só dependem do
 * número dela: quem chega depois calcula as que já estão no ar e vê a mesma fumaça. Lógica pura.
 */

export const EMITTER_KINDS = ['column', 'vent', 'spark', 'pop', 'ash'] as const;
export type EmitterKind = (typeof EMITTER_KINDS)[number];

/** Uma fonte de partículas. */
export interface Emitter {
  readonly id: string;
  readonly kind: EmitterKind;
  /** Partículas que nascem a cada `life` segundos, o máximo que cada uma vive. */
  readonly count: number;
  readonly life: number;
  /** A partícula de número `serial`, contado desde a origem do relógio, ou `null` se ela não nasce. */
  spawn(serial: number, birth: number): Particle | null;
}

/** Instante em que nasce a partícula de número `serial`: a de lugar `k` entre `N` nasce em `(n + k/N) × vida`. */
export const birthOf = ({ count, life }: Pick<Emitter, 'count' | 'life'>, serial: number): number => (serial * life) / count;

/** Uma partícula e o lugar dela, que não muda: só a que nasce uma vida depois o toma. */
export interface Birth {
  readonly slot: number;
  readonly particle: Particle;
}

/** O que nasce depois de `from` e até `to`. */
export function birthsBetween(emitter: Emitter, from: number, to: number): Birth[] {
  const births: Birth[] = [];
  const { count, life } = emitter;
  for (let serial = Math.floor((from * count) / life) - 1; ; serial++) {
    const birth = birthOf(emitter, serial);
    if (birth > to) return births;
    const particle = birth > from ? emitter.spawn(serial, birth) : null;
    if (particle) births.push({ slot: ((serial % count) + count) % count, particle });
  }
}

const SMOKES: readonly EffectSprite[] = ['smoke', 'smokeWide', 'smokeTorn'];
const BASE = { frames: 1, drag: 0, gravity: 0, wind: 0, glow: 0 };

/** Velocidade do vento mais forte na fumaça, em m/s. */
const DRIFT = COLUMN_WIND[1];
const driftAt = (x: number, z: number, t: number): { x: number; z: number } => {
  const { heading, mix } = weatherAt(x, z, t);
  return velocityTo(heading, DRIFT * windStrength(mix));
};

/** Coluna de um vulcão. No nível Baixo, uma sim e outra não das mesmas partículas, mais largas. */
export function columnOf({ id, mouth, column }: Volcano, coarse = false): Emitter | null {
  if (!mouth || !column) return null;
  const seed = seedOf(`${id}.coluna`);
  const [stride, scale, y] = coarse ? [2, COARSE_WIDTH, column.coarseY] : [1, 1, column.y];
  const { life, rise, brake, width, tint, lean } = column;
  return {
    id: `${id}.coluna`,
    kind: 'column',
    count: column.count / stride,
    life,
    spawn(serial, birth) {
      const drift = driftAt(mouth.x, mouth.z, birth);
      const wide = scale * lerp(0.75, 1, invLerp(0.6, 1, volcanoAt(id, birth).smoke));
      const shade = lerp(0.88, 1.1, lot(seed, serial * stride, 1));
      return {
        ...BASE,
        position: { x: mouth.x - (drift.x * lean) / DRIFT, y, z: mouth.z - (drift.z * lean) / DRIFT },
        // Sem arrasto: a deriva inteira vai na velocidade, e o vento em que nasceu não muda mais.
        velocity: { x: drift.x, y: rise, z: drift.z },
        gravity: brake,
        birth,
        life,
        sprite: SMOKES[Math.floor(lot(seed, serial * stride) * SMOKES.length)],
        size: [width[0] * wide, width[1] * wide],
        tint: [tint[0] * shade, tint[1] * shade, tint[2] * shade],
      };
    },
  };
}
