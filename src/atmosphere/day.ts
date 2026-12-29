/**
 * Dia de 24 minutos, tirado do relógio do mar, e a hora imposta sobre ele. Lógica pura: recebe o
 * instante do relógio e devolve a mistura das horas e o lugar do astro. O estado é compartilhável
 * como JSON.
 */
import { clamp, invLerp, lerp, smoothstep } from '../core/math';

export type HourId = 'morning' | 'noon' | 'sunset' | 'night';
/** `clock` segue o ciclo; as demais param o dia numa hora. */
export type HourChoice = HourId | 'clock';

/** As quatro aparências do dia e a hora do jogo em que cada uma para, quando imposta. */
export const HOURS: readonly { id: HourId; label: string; hour: number }[] = [
  { id: 'morning', label: 'Manhã', hour: 7.5 },
  { id: 'noon', label: 'Meio-dia', hour: 12.25 },
  { id: 'sunset', label: 'Pôr do sol', hour: 18.25 },
  { id: 'night', label: 'Noite', hour: 0 },
];

/** Segundos do relógio em uma hora do jogo. */
const HOUR_LENGTH = 60;
/** Duração da troca para uma hora imposta, ou de volta ao relógio, em segundos (a mesma do mar). */
export const DAY_TRANSITION = 8;

/** Peso de cada hora; a soma é 1. */
export type HourMix = Readonly<Record<HourId, number>>;

export interface DayMoment {
  readonly mix: HourMix;
  /** Lugar do astro aceso no caminho dele: 0 = nasce a leste, 1 = se põe a oeste. */
  readonly arc: number;
}

export interface DayState {
  readonly to: HourChoice;
  /** De onde parte a transição; nulo sem ela. */
  readonly from: DayMoment | null;
  /** Início da transição no relógio, em segundos. */
  readonly startedAt: number;
  readonly duration: number;
}

export interface Direction {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

type Body = 'sun' | 'moon';

/** Horas em que o sol e a lua trocam de lugar, no meio de cada crepúsculo. */
const SUNRISE = 5.5;
const SUNSET = 19;
/** Altura de cada astro nas pontas e no meio do caminho, em graus. */
const PATHS: Record<Body, { low: number; high: number }> = { sun: { low: 2, high: 58 }, moon: { low: 10, high: 45 } };

/** Aparência em cada hora do jogo; entre dois marcos diferentes, uma dá lugar à outra. */
const PHASES: readonly (readonly [hour: number, look: HourId])[] = [
  [0, 'night'],
  [4.75, 'night'],
  [6.25, 'morning'],
  [8, 'morning'],
  [10.5, 'noon'],
  [14.5, 'noon'],
  [17.75, 'sunset'],
  [18.25, 'sunset'],
  [19.75, 'night'],
  [24, 'night'],
];

const bodyOf = ({ night }: HourMix): Body => (night >= 0.5 ? 'moon' : 'sun');

/** Hora do jogo, de 0 a 24, no instante `t` do relógio do mar. */
export const hourAt = (t: number): number => (((t / HOUR_LENGTH) % 24) + 24) % 24;

/** O primeiro instante depois de `t`, no relógio do mar, em que são 05:30. */
export function nextDawn(t: number): number {
  const [first, day] = [SUNRISE * HOUR_LENGTH, 24 * HOUR_LENGTH];
  const dawn = first + day * Math.floor((t - first) / day);
  // Um triz antes da hora, a divisão arredonda para cima e já dá a manhã certa.
  return dawn > t ? dawn : dawn + day;
}

/** Horas misturadas e lugar do astro numa hora do jogo. */
function momentAt(hour: number): DayMoment {
  const next = PHASES.findIndex(([end]) => hour < end);
  const [[start, a], [end, b]] = [PHASES[next - 1], PHASES[next]];
  const f = smoothstep(start, end, hour);
  const weight = (id: HourId) => (a === id ? 1 - f : 0) + (b === id ? f : 0);
  const mix = { morning: weight('morning'), noon: weight('noon'), sunset: weight('sunset'), night: weight('night') };
  return { mix, arc: bodyOf(mix) === 'sun' ? invLerp(SUNRISE, SUNSET, hour) : invLerp(SUNSET, SUNRISE + 24, hour < 12 ? hour + 24 : hour) };
}

/** O dia do relógio, igual para todos, no instante `t`. */
export const dayAt = (t: number): DayMoment => momentAt(hourAt(t));

const targetAt = (to: HourChoice, t: number): DayMoment => (to === 'clock' ? dayAt(t) : momentAt(HOURS.find(({ id }) => id === to)!.hour));

/** Hora imposta, ou a do relógio, sem transição. */
export const steadyHour = (to: HourChoice): DayState => ({ to, from: null, startedAt: 0, duration: 0 });

/** O dia que se vê no instante `t`: o do relógio, o imposto ou a troca entre os dois. */
export function shownDay({ to, from, startedAt, duration }: DayState, t: number): DayMoment {
  const target = targetAt(to, t);
  if (!from || t >= startedAt + duration) return target;
  const f = smoothstep(startedAt, startedAt + duration, t);
  const weight = (id: HourId) => lerp(from.mix[id], target.mix[id], f);
  const mix = { morning: weight('morning'), noon: weight('noon'), sunset: weight('sunset'), night: weight('night') };
  const body = bodyOf(mix);
  // O astro que chega já nasce no lugar dele.
  if (bodyOf(from.mix) !== body) return { mix, arc: target.arc };
  // O que vai sumir apaga onde está. Perto da troca, vale a ponta do caminho em que ele se põe ou nasce.
  const pull = clamp(2 * (body === 'moon' ? target.mix.night : 1 - target.mix.night), 0, 1);
  const goal = bodyOf(target.mix) === body ? target.arc : target.arc < 0.5 ? 1 : 0;
  return { mix, arc: lerp(from.arc, goal, f * pull) };
}

/** Começa em `t` a troca para a hora `to`, partindo do que se vê naquele instante. */
export const changeHour = (state: DayState, to: HourChoice, t: number, duration = DAY_TRANSITION): DayState => ({ to, from: shownDay(state, t), startedAt: t, duration });

export interface Astro {
  readonly body: Body;
  /** Do mundo para o astro, unitária. */
  readonly direction: Direction;
  /** 1 = aceso; cai a 0 no meio da troca entre o sol e a lua. */
  readonly strength: number;
}

/** O astro que ilumina a cena, vindo de +X (leste), por +Z (sul), até -X: nunca há dois ao mesmo tempo. */
export function astroAt(day: DayMoment): Astro {
  const body = bodyOf(day.mix);
  const { low, high } = PATHS[body];
  const azimuth = Math.PI * day.arc;
  const height = (lerp(low, high, Math.sin(azimuth)) * Math.PI) / 180;
  return {
    body,
    direction: { x: Math.cos(height) * Math.cos(azimuth), y: Math.sin(height), z: Math.cos(height) * Math.sin(azimuth) },
    strength: Math.abs(2 * day.mix.night - 1),
  };
}
