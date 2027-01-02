import { clamp, smoothstep } from '../core/math';
import { SWITCH_TIME } from '../items/inventory';
import type { ArmKind } from '../items/items';
import { GUNS, isGun, SWORD, type Arms } from './arms';

/** Como a arma se mexe na própria mão, puro: a troca de casa, o golpe, o coice e a recarga. */

/** Desvio em relação ao repouso: metros para a direita, para cima e para trás, e radianos. */
export interface ArmPose {
  readonly right: number;
  readonly up: number;
  readonly back: number;
  /** A ponta sobe, vai para a esquerda e tomba para a esquerda. */
  readonly lift: number;
  readonly turn: number;
  readonly roll: number;
}
export const AT_REST: ArmPose = { right: 0, up: 0, back: 0, lift: 0, turn: 0, roll: 0 };
/** Duração do golpe inteiro, com a volta à guarda. */
export const SWING_TIME = 0.5;
/** O coice chega de uma vez e se desfaz pela metade a cada tanto. */
const KICK = { rise: 0.035, half: 0.07 } as const;

const plus = (a: ArmPose, b: Partial<ArmPose>): ArmPose => ({ right: a.right + (b.right ?? 0), up: a.up + (b.up ?? 0), back: a.back + (b.back ?? 0), lift: a.lift + (b.lift ?? 0), turn: a.turn + (b.turn ?? 0), roll: a.roll + (b.roll ?? 0) });

/** Quanto do golpe já passou pelo meio do arco: de -1, à direita, a 1, à esquerda. No instante em que ele conta, 0. */
export const sweepAt = (age: number): number => {
  if (age <= SWORD.lag) return -1 + smoothstep(0, 1, 0.5 * (age / SWORD.lag)) * 2;
  return Math.min(1, smoothstep(0, 1, 0.5 + (0.5 * (age - SWORD.lag)) / 0.1) * 2 - 1);
};
/** Força do coice, de 0 a 1, `age` segundos depois do tiro. */
export const kickAt = (age: number): number => (age < 0 ? 0 : age < KICK.rise ? age / KICK.rise : 2 ** (-(age - KICK.rise) / KICK.half));
/** Quanto a arma está baixada para recarregar, de 0 a 1, e o vaivém das mãos nela. */
export const reloadAt = (age: number, time: number): { readonly down: number; readonly work: number } => {
  const down = smoothstep(0, 0.25, age) * (1 - smoothstep(time - 0.3, time, age));
  return { down, work: down * Math.sin(clamp(age, 0, time) * 7) };
};

/** `since`: desde quando a arma é a da casa escolhida. */
export function armPose(kind: ArmKind, { used, reload }: Pick<Arms, 'used' | 'reload'>, since: number, t: number): ArmPose {
  const drawn = 1 - smoothstep(0, SWITCH_TIME, t - since);
  let pose = plus(AT_REST, { up: -0.32 * drawn, lift: -0.7 * drawn });
  const age = used?.kind === kind ? t - used.t : Infinity;
  if (kind === 'sword') {
    if (age < 0 || age >= SWING_TIME) return pose;
    const back = smoothstep(0.28, SWING_TIME, age);
    const [go, sweep] = [smoothstep(0, 0.06, age) * (1 - back), sweepAt(age)];
    return plus(pose, { right: -0.34 * (sweep + 1) * 0.5 * go + 0.1 * go * (sweep < 0 ? -sweep : 0), up: 0.1 * go, back: -0.12 * go * (1 - sweep * sweep), lift: -0.75 * go, turn: 1.1 * sweep * go, roll: -1.25 * go });
  }
  const heavy = kind === 'rifle';
  const kick = kickAt(age);
  pose = plus(pose, { back: (heavy ? 0.1 : 0.07) * kick, up: 0.02 * kick, lift: (heavy ? 0.16 : 0.42) * kick });
  if (reload?.gun !== kind || !isGun(kind)) return pose;
  const { down, work } = reloadAt(t - reload.since, GUNS[kind].reload);
  return plus(pose, { right: -0.06 * down, up: -0.07 * down + 0.012 * work, lift: (heavy ? 0.55 : 0.35) * down, turn: 0.35 * down, roll: (heavy ? 0.25 : 0.7) * down + 0.05 * work });
}
