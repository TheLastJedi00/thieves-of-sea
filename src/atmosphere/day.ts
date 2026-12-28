/**
 * Hora do dia escolhida, sem ciclo automático. Lógica pura: recebe o instante do relógio e
 * devolve a mistura das horas e o lugar do astro. O estado é compartilhável como JSON.
 */
import { lerp, smoothstep } from '../core/math';

export type HourId = 'morning' | 'noon' | 'sunset' | 'night';

export const HOURS: readonly { id: HourId; label: string }[] = [
  { id: 'morning', label: 'Manhã' },
  { id: 'noon', label: 'Meio-dia' },
  { id: 'sunset', label: 'Pôr do sol' },
  { id: 'night', label: 'Noite' },
];

/** Duração da troca de hora, em segundos (a mesma do mar). */
export const DAY_TRANSITION = 8;

/** Peso de cada hora; a soma é 1. */
export type HourMix = Readonly<Record<HourId, number>>;

export interface DayMoment {
  readonly mix: HourMix;
  /** Lugar do sol no arco: 0 = manhã, 1 = meio-dia, 2 = pôr do sol. */
  readonly arc: number;
}

export interface DayState {
  readonly from: DayMoment;
  readonly to: DayMoment;
  /** Início da transição no relógio, em segundos. */
  readonly startedAt: number;
  readonly duration: number;
}

export interface Direction {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const ARC: Record<Exclude<HourId, 'night'>, number> = { morning: 0, noon: 1, sunset: 2 };
/** Altura e azimute (de +X para +Z) do sol em cada ponto do arco, em graus: nasce em +X e se põe em -X. */
const SUN = [
  { height: 22, azimuth: -12 },
  { height: 58, azimuth: 37 },
  { height: 9, azimuth: 204 },
] as const;
const MOON = { height: 35, azimuth: 235 };

const only = (id: HourId): HourMix => ({ morning: 0, noon: 0, sunset: 0, night: 0, [id]: 1 });

/** Hora parada. */
export function steadyHour(id: HourId): DayState {
  const moment = { mix: only(id), arc: id === 'night' ? ARC.sunset : ARC[id] };
  return { from: moment, to: moment, startedAt: 0, duration: 0 };
}

/** Horas misturadas e lugar do sol no instante `t`. */
export function dayAt({ from, to, startedAt, duration }: DayState, t: number): DayMoment {
  const f = duration > 0 ? smoothstep(startedAt, startedAt + duration, t) : 1;
  const mix = (id: HourId) => lerp(from.mix[id], to.mix[id], f);
  return { mix: { morning: mix('morning'), noon: mix('noon'), sunset: mix('sunset'), night: mix('night') }, arc: lerp(from.arc, to.arc, f) };
}

/** Começa em `t` a troca para a hora `id`, partindo da mistura daquele instante. */
export function changeHour(state: DayState, id: HourId, t: number, duration = DAY_TRANSITION): DayState {
  const now = dayAt(state, t);
  // Rumo à noite, o sol apaga onde está. Com a noite já dominando, ele muda de lugar apagado.
  const arc = id === 'night' ? now.arc : ARC[id];
  return { from: now.mix.night >= 0.5 ? { ...now, arc } : now, to: { mix: only(id), arc }, startedAt: t, duration };
}

const direction = (height: number, azimuth: number): Direction => {
  const [h, a] = [(height * Math.PI) / 180, (azimuth * Math.PI) / 180];
  return { x: Math.cos(h) * Math.cos(a), y: Math.sin(h), z: Math.cos(h) * Math.sin(a) };
};

export interface Astro {
  readonly body: 'sun' | 'moon';
  /** Do mundo para o astro, unitária. */
  readonly direction: Direction;
  /** 1 = aceso; cai a 0 no meio da troca entre o sol e a lua. */
  readonly strength: number;
}

/** O astro que ilumina a cena: nunca há dois ao mesmo tempo. */
export function astroAt({ mix, arc }: DayMoment): Astro {
  if (mix.night >= 0.5) return { body: 'moon', direction: direction(MOON.height, MOON.azimuth), strength: 2 * mix.night - 1 };
  const i = Math.min(Math.floor(arc), SUN.length - 2);
  const [a, b] = [SUN[i], SUN[i + 1]];
  return { body: 'sun', direction: direction(lerp(a.height, b.height, arc - i), lerp(a.azimuth, b.azimuth, arc - i)), strength: 1 - 2 * mix.night };
}
