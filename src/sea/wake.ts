import { clamp, invLerp } from '../core/math';
import { courseAt, paceAt, type ShipCourse, type ShipPlace } from './ship-motion';
import { GRAVITY, type SeaMix } from './waves';

/**
 * Esteira de um navio: por onde ele passou nos últimos segundos, e as fitas que saem disso. Só aparência: cada tela
 * guarda o caminho que viu. As cristas andam com o navio, como as de verdade: a fase conta da proa para trás.
 */

/** Segundos de caminho guardados, no máximo. */
export const WAKE_TIME = 20;
/** Intervalo entre as amostras, em segundos. */
export const WAKE_STEP = 0.5;
/** Segundos em que o caminho usa todas as amostras: dali para trás, só uma a cada duas, e sempre as mesmas. */
const FINE = 6;
/** Pontos de um caminho, no máximo: as amostras, a proa e o meio do navio. */
export const WAKE_POINTS = FINE / WAKE_STEP + Math.ceil((WAKE_TIME - FINE) / (2 * WAKE_STEP)) + 4;
const tickOf = (t: number): number => Math.floor(t / WAKE_STEP);
/** Tangente do ângulo de Kelvin, de cada lado do caminho: 19,47°, em qualquer velocidade. */
export const WAKE_SPREAD = Math.tan(Math.asin(1 / 3));
/** Rumo das ondas no braço do V: 35,26° para fora do caminho. */
const ALONG = Math.sqrt(2 / 3);
const ACROSS = Math.sqrt(1 / 3);
/** Marcha, em m/s, em que a esteira começa e em que é plena. */
const MARCH = [1, 4] as const;
/** A boca que dá a força inteira: a do Galeão. */
const WIDEST = 9;
/** Salto entre duas amostras que só uma viagem do painel ou uma volta ao porto explica, em metros. */
const LEAP = 30;
const CHOP: SeaMix = { coast: 1, open: 0.7, storm: 0.35 };

export interface WakeSample {
  readonly x: number;
  readonly z: number;
  readonly t: number;
  readonly speed: number;
  /** Força, de 0 a 1, sem a da idade nem a do mar. */
  readonly force: number;
}
/** Da mais antiga à mais nova. */
export type WakeTrail = readonly WakeSample[];

/** O que a esteira precisa saber do navio. */
export interface WakeShip {
  readonly course: ShipCourse;
  readonly length: number;
  readonly beam: number;
  /** Encalhado, ancorado ou naufragado: não abre esteira nova. */
  readonly still: boolean;
}

export const wakeForce = (speed: number, beam: number): number => invLerp(...MARCH, speed) * Math.min(beam / WIDEST, 1);
/** Quanto o mar agitado deixa dela. */
export const wakeInSea = (mix: SeaMix): number => mix.coast * CHOP.coast + mix.open * CHOP.open + mix.storm * CHOP.storm;
/** Distância entre duas cristas, em metros, de 4 a 16. */
export const crestLength = (speed: number): number => clamp(((2 / 3) * 2 * Math.PI * speed * speed) / GRAVITY, 4, 16);

function sampleAt({ course, beam, still }: WakeShip, t: number): WakeSample {
  const { x, z } = courseAt(course, t);
  const speed = still ? 0 : paceAt(course, t);
  return { x, z, t, speed, force: wakeForce(speed, beam) };
}

/** O caminho de um navio que acaba de aparecer: o trecho que a rota atual permite refazer. */
export function startWake(ship: WakeShip, t: number): WakeTrail {
  const from = Math.max(ship.course.startedAt, t - WAKE_TIME);
  const first = Math.ceil(from / WAKE_STEP);
  let trail: WakeTrail = [];
  for (let tick = first; tick * WAKE_STEP <= t; tick++) trail = extend(trail, sampleAt(ship, tick * WAKE_STEP));
  return trail;
}

/** Parado, o caminho não cresce: basta a amostra em que a força chegou a zero. */
const extend = (trail: WakeTrail, sample: WakeSample): WakeTrail => (sample.force > 0 || (trail.at(-1)?.force ?? 0) > 0 ? [...trail, sample] : trail);

/** Leva o caminho ao instante `t`: amostra nova a cada `WAKE_STEP`, e as velhas saem. */
export function stepWake(trail: WakeTrail, ship: WakeShip, t: number): WakeTrail {
  const last = trail.at(-1);
  const aged = trail.length && trail[0].t < t - WAKE_TIME ? trail.filter((sample) => sample.t >= t - WAKE_TIME) : trail;
  if (last && tickOf(t) <= tickOf(last.t)) return aged;
  const sample = sampleAt(ship, t);
  if (last && sample.force > 0 && Math.hypot(sample.x - last.x, sample.z - last.z) > LEAP * Math.max(1, t - last.t)) return extend([], sample);
  return extend(aged, sample);
}

/** Um ponto do caminho, da proa para trás. */
export interface WakePoint {
  readonly x: number;
  readonly z: number;
  /** Direção da marcha ali: seno e cosseno do rumo do caminho. */
  readonly aheadX: number;
  readonly aheadZ: number;
  /** Metros de caminho desde a proa. */
  readonly away: number;
  readonly age: number;
  readonly force: number;
  /** Número de onda das cristas, em radianos por metro, e a fase delas no meio do caminho. */
  readonly wave: number;
  readonly phase: number;
}

/** O caminho da proa para trás, com até `seconds` de idade. */
export function wakePath(trail: WakeTrail, ship: WakeShip, t: number, seconds = WAKE_TIME): WakePoint[] {
  const head = sampleAt(ship, t);
  const place: ShipPlace = courseAt(ship.course, t);
  const [fx, fz] = [Math.sin(place.heading), -Math.cos(place.heading)];
  const half = ship.length / 2;
  const points: { x: number; z: number; t: number; speed: number; force: number }[] = [
    { ...head, x: head.x + fx * half, z: head.z + fz * half },
    head,
    ...trail.filter((sample) => sample.t < t - 1e-3 && sample.t >= t - seconds && (t - sample.t < FINE || tickOf(sample.t) % 2 === 0)).reverse(),
  ];
  let away = 0;
  let phase = 0;
  let [aheadX, aheadZ] = [fx, fz];
  return points.map((point, i) => {
    const before = points[i - 1];
    const wave = (2 * Math.PI) / crestLength(point.speed);
    if (before) {
      const [dx, dz] = [before.x - point.x, before.z - point.z];
      const step = Math.hypot(dx, dz);
      // Parado, o rumo do caminho continua o de antes.
      if (step > 0.05) [aheadX, aheadZ] = [dx / step, dz / step];
      away += step;
      phase -= ALONG * wave * step;
    }
    return { x: point.x, z: point.z, aheadX, aheadZ, away, age: t - point.t, force: point.force * (1 - clamp((t - point.t) / seconds, 0, 1)), wave, phase };
  });
}

/** Meio do braço do V e meia largura dele, em metros para o lado do caminho. */
export const armAt = (away: number): { readonly middle: number; readonly half: number } => ({ middle: WAKE_SPREAD * away, half: 0.9 + 0.055 * away });
/** Fase das cristas a `out` metros do caminho, para o lado do braço. */
export const crestPhase = ({ phase, wave }: Pick<WakePoint, 'phase' | 'wave'>, out: number): number => phase + ACROSS * wave * out;
/** Rumo das cristas do braço de um lado (-1 bombordo, 1 estibordo). */
export const crestHeading = ({ aheadX, aheadZ }: Pick<WakePoint, 'aheadX' | 'aheadZ'>, side: -1 | 1): readonly [number, number] => [ALONG * aheadX - side * ACROSS * aheadZ, ALONG * aheadZ + side * ACROSS * aheadX];
