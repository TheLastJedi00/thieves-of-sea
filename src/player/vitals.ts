import { atRest, setRate, workAt, type Work, type WorkSpec } from '../controls/work';
import { damageFrom, DROWNING, LAVA_BURN, LAVA_TOUCH, type DamageCause, type ShotHarm } from './damage';

/**
 * Vida e fôlego. Puro: guarda pontos de partida, ritmos e instantes, e só muda em evento. A morte sai da conta no
 * instante exato em que a vida acaba, em qualquer taxa de quadros.
 */

export const FULL_HEALTH = 100;
/** Fôlego, em segundos debaixo d'água, e quanto dele volta por segundo com a cabeça de fora. */
export const FULL_BREATH = 30;
const BREATH_BACK = FULL_BREATH / 4;
/** Segundos fora da lava até o primeiro contato voltar a valer. */
export const LAVA_RESPITE = 1;

const HEALTH: WorkSpec = { min: 0, max: FULL_HEALTH, stops: [], pause: 0 };
const BREATH: WorkSpec = { min: 0, max: FULL_BREATH, stops: [], pause: 0 };

/** Quantos tiros que já feriram se guardam: mais do que voam ao mesmo tempo. */
const REMEMBERED = 16;

/** O último dano de uma vez só. O da lava e o do afogamento, por segundo, saem de `healthAt`. */
export interface Wound {
  readonly amount: number;
  readonly cause: DamageCause;
  readonly t: number;
}

/** Serializável em JSON. */
export interface Vitals {
  readonly health: Work;
  readonly breath: Work;
  /** Se a cabeça está debaixo d'água e se o pé está na lava viva. */
  readonly under: boolean;
  readonly burning: boolean;
  /** Quando o pé saiu da lava pela última vez. */
  readonly cooledAt: number | null;
  readonly wound: Wound | null;
  /** Tiros que já feriram: nenhum fere duas vezes. */
  readonly shots: readonly string[];
  readonly death: { readonly t: number; readonly cause: DamageCause } | null;
}

export const createVitals = (): Vitals => ({
  health: atRest(FULL_HEALTH),
  breath: atRest(FULL_BREATH),
  under: false,
  burning: false,
  cooledAt: null,
  wound: null,
  shots: [],
  death: null,
});

export const healthAt = ({ health }: Vitals, t: number): number => workAt(health, HEALTH, t);
export const breathAt = ({ breath }: Vitals, t: number): number => workAt(breath, BREATH, t);

/** Põe a vida em `value` a partir de `t`, no ritmo do que fere agora. */
const healthFrom = (v: Vitals, value: number, t: number): Work => ({ value, rate: 0 - (v.burning ? LAVA_BURN : 0) - (isDrowning(v, t) ? DROWNING : 0), since: t });

const isDrowning = (v: Vitals, t: number): boolean => v.under && t >= breathless(v);

/** Instante em que o fôlego acaba. */
const breathless = ({ breath: { value, rate, since } }: Vitals): number => (rate < 0 ? since - value / rate : Infinity);

/** O que o tempo fez até `t`: o fôlego que acabou e a morte que chegou. */
export function settleVitals(v: Vitals, t: number): Vitals {
  if (v.death) return v;
  const out = breathless(v);
  // Quem morre antes de perder o fôlego não chega a se afogar.
  const early = dying(v, Math.min(t, out));
  if (early) return early;
  if (out <= t && v.health.since < out) v = { ...v, health: healthFrom(v, healthAt(v, out), out) };
  return dying(v, t) ?? v;
}

/** Quem morreu até `t` do que fere por segundo, ou `null`. */
function dying(v: Vitals, t: number): Vitals | null {
  const { value, rate, since } = v.health;
  if (rate >= 0) return null;
  const at = since - value / rate;
  return at <= t ? dead(v, v.burning ? 'lava' : 'drown', at) : null;
}

const dead = (v: Vitals, cause: DamageCause, t: number): Vitals => ({ ...v, health: atRest(0), breath: atRest(breathAt(v, t)), under: false, burning: false, death: { t, cause } });

/** A cabeça entra na água ou sai dela. */
export function breathe(v: Vitals, under: boolean, t: number): Vitals {
  v = settleVitals(v, t);
  if (v.death || under === v.under) return v;
  const next: Vitals = { ...v, under, breath: setRate(v.breath, BREATH, under ? -1 : BREATH_BACK, t) };
  return isDrowning(v, t) ? { ...next, health: healthFrom(next, healthAt(v, t), t) } : next;
}

/** Tira `amount` de uma vez. Com `shot`, o mesmo tiro só fere uma vez. */
export function hurt(v: Vitals, amount: number, cause: DamageCause, t: number, shot?: string): Vitals {
  // O instante de um tiro pode ser um pouco anterior ao último evento.
  t = Math.max(t, v.health.since);
  v = settleVitals(v, t);
  if (v.death || amount <= 0 || (shot !== undefined && v.shots.includes(shot))) return v;
  const left = healthAt(v, t) - amount;
  const next: Vitals = { ...v, wound: { amount, cause, t }, shots: shot === undefined ? v.shots : [...v.shots, shot].slice(-REMEMBERED) };
  return left <= 0 ? dead(next, cause, t) : { ...next, health: healthFrom(next, left, t) };
}

/** O que um tiro faz a quem ele atinge. */
export const hurtByShot = (v: Vitals, harm: ShotHarm): Vitals => hurt(v, damageFrom(harm), harm.kind, harm.t, harm.shot);

export function heal(v: Vitals, amount: number, t: number): Vitals {
  v = settleVitals(v, t);
  return v.death ? v : { ...v, health: healthFrom(v, Math.min(FULL_HEALTH, healthAt(v, t) + amount), t) };
}

/** O pé entra na lava viva ou sai dela. O primeiro contato só volta a valer depois de `LAVA_RESPITE` fora. */
export function burn(v: Vitals, burning: boolean, t: number): Vitals {
  v = settleVitals(v, t);
  if (v.death || burning === v.burning) return v;
  const next: Vitals = { ...v, burning, cooledAt: burning ? v.cooledAt : t };
  const turned: Vitals = { ...next, health: healthFrom(next, healthAt(v, t), t) };
  // A folga cobre a soma de frações de segundo num relógio grande.
  return burning && (v.cooledAt === null || t >= v.cooledAt + LAVA_RESPITE - 1e-6) ? hurt(turned, LAVA_TOUCH, 'lava', t) : turned;
}
