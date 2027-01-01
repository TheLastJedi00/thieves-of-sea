import { isAmmo, type Ammo, type Item } from '../items/items';

/** Canhão de um navio: mira, carga, pavio e recuo. Lógica pura, com instantes no lugar de valores por quadro. */

const DEGREE = Math.PI / 180;
/** Inclinação do tubo, em radianos. */
export const ELEVATION = { min: -5 * DEGREE, max: 15 * DEGREE } as const;
/** Velocidade da mira, em radianos por segundo. */
export const AIM_SPEED = 15 * DEGREE;
/** Segundos para a munição entrar pela boca. */
export const LOAD_TIME = 1;
/** Segundos do pavio do canhão. */
export const FUSE_TIME = 1.5;
/** Segundos do pavio da bomba, desde que é aceso. */
export const BOMB_FUSE = 8;
/** Quando a bomba explode, ou `null` se não está acesa ou não é uma. */
export const fuseEnd = (item: Item): number | null => (!isAmmo(item) || item.litAt === null ? null : item.litAt + BOMB_FUSE);
/** Recuo: distância, tempo até o fim do coice e tempo total até voltar. */
export const RECOIL = { distance: 0.4, kick: 0.12, time: 2 } as const;

/** Um eixo da mira: parado em `value`, ou andando desde `since` para o lado `dir`. */
export interface AimAxis {
  readonly value: number;
  readonly dir: -1 | 0 | 1;
  readonly since: number;
}

export interface Cannon {
  /** Giro horizontal: positivo para a direita de quem aponta. */
  readonly yaw: AimAxis;
  /** Inclinação: positiva para cima. */
  readonly pitch: AimAxis;
  readonly load: { readonly ammo: Ammo; readonly since: number } | null;
  /** Quando o pavio do canhão foi aceso. */
  readonly fuseAt: number | null;
  /** Último tiro. */
  readonly firedAt: number | null;
}

const STILL: AimAxis = { value: 0, dir: 0, since: 0 };
export const IDLE_CANNON: Cannon = { yaw: STILL, pitch: STILL, load: null, fuseAt: null, firedAt: null };

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);
const axisAt = ({ value, dir, since }: AimAxis, min: number, max: number, t: number): number => clamp(value + dir * AIM_SPEED * Math.max(t - since, 0), min, max);

/** Mira no instante `t`. `traverse` é o giro máximo para cada lado. */
export const aimOf = ({ yaw, pitch }: Cannon, traverse: number, t: number): { yaw: number; pitch: number } => ({
  yaw: axisAt(yaw, -traverse, traverse, t),
  pitch: axisAt(pitch, ELEVATION.min, ELEVATION.max, t),
});

/** Começa a mover a mira, ou a para com 0. */
export function aim(cannon: Cannon, traverse: number, yaw: -1 | 0 | 1, pitch: -1 | 0 | 1, t: number): Cannon {
  if (cannon.yaw.dir === yaw && cannon.pitch.dir === pitch) return cannon;
  const now = aimOf(cannon, traverse, t);
  return { ...cannon, yaw: { value: now.yaw, dir: yaw, since: t }, pitch: { value: now.pitch, dir: pitch, since: t } };
}

const recoiling = ({ firedAt }: Cannon, t: number): boolean => firedAt !== null && t < firedAt + RECOIL.time;

/** Se o canhão está ocupado demais para receber munição ou fogo. */
export const isBusy = (cannon: Cannon, t: number): boolean =>
  cannon.fuseAt !== null || recoiling(cannon, t) || (cannon.load !== null && t < cannon.load.since + LOAD_TIME);

/** Carrega pela boca; `null` se não dá agora. */
export const load = (cannon: Cannon, ammo: Ammo, t: number): Cannon | null => (cannon.load || isBusy(cannon, t) ? null : { ...cannon, load: { ammo, since: t } });

/** Acende o pavio; `null` com o canhão vazio ou ocupado. */
export const lightFuse = (cannon: Cannon, t: number): Cannon | null => (cannon.load && !isBusy(cannon, t) ? { ...cannon, fuseAt: t } : null);

/** O que sai de um canhão: um tiro, ou a bomba que explode dentro dele. */
export type Outcome = { readonly kind: 'shot' | 'burst'; readonly t: number; readonly ammo: Ammo };

/** Leva o canhão até `t`: dispara quando o pavio chega ao fim. */
export function settle(cannon: Cannon, t: number): { cannon: Cannon; outcome: Outcome | null } {
  const { load: loaded, fuseAt } = cannon;
  if (!loaded) return { cannon, outcome: null };
  const { ammo } = loaded;
  const shot = fuseAt === null ? Infinity : fuseAt + FUSE_TIME;
  const burst = ammo.litAt === null ? Infinity : ammo.litAt + BOMB_FUSE;
  const at = Math.min(shot, burst);
  if (t < at) return { cannon, outcome: null };
  return { cannon: { ...cannon, load: null, fuseAt: null, firedAt: at }, outcome: { kind: shot <= burst ? 'shot' : 'burst', t: at, ammo } };
}

/** Quanto o canhão está para dentro do navio, em metros. */
export function recoilAt({ firedAt }: Cannon, t: number): number {
  if (firedAt === null || t < firedAt || t >= firedAt + RECOIL.time) return 0;
  const age = t - firedAt;
  if (age < RECOIL.kick) return RECOIL.distance * (1 - (1 - age / RECOIL.kick) ** 2);
  const back = (age - RECOIL.kick) / (RECOIL.time - RECOIL.kick);
  return RECOIL.distance * (1 - back * back * (3 - 2 * back));
}
