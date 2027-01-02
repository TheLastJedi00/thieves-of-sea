import type { ArmKind } from '../items/items';
import type { Vec3 } from '../player/nav';

/**
 * As armas de mão, puro: a tabela de todas e o estado das de cada um, em instantes, como `cannon.ts`. Distâncias em
 * metros, tempos em segundos, ângulos em radianos. Nada disto vai à rede: só o tiro e o golpe.
 */

const degrees = (value: number): number => (value * Math.PI) / 180;

export type GunKind = Exclude<ArmKind, 'sword'>;
export const SWORD = { damage: 35, reach: 2, arc: degrees(70), every: 0.6, /** Do clique ao golpe. */ lag: 0.15 } as const;

export interface GunStats {
  /** Dano até `full`, e o de `reach`, em linha reta entre os dois. */
  readonly damage: number;
  readonly far: number;
  readonly full: number;
  readonly reach: number;
  readonly every: number;
  /** Tiros que cabem na arma, os que se levam além deles, e o tempo de recarregar. */
  readonly loads: number;
  readonly spare: number;
  readonly reload: number;
  /** Maior desvio do tiro. Pela luneta, nenhum. */
  readonly spread: number;
}
export const GUNS: Readonly<Record<GunKind, GunStats>> = {
  revolver: { damage: 30, far: 10, full: 12, reach: 40, every: 0.5, loads: 5, spare: 15, reload: 3, spread: degrees(2) },
  rifle: { damage: 70, far: 70, full: 300, reach: 300, every: 0, loads: 1, spare: 10, reload: 3.5, spread: degrees(3) },
};
/** Velocidade das balas de mão, em linha reta. */
export const BULLET_SPEED = 180;
export const isGun = (kind: ArmKind): kind is GunKind => kind !== 'sword';

/** O dano de uma bala que andou `distance`. */
export function bulletDamage(gun: GunKind, distance: number): number {
  const { damage, far, full, reach } = GUNS[gun];
  if (distance > reach) return 0;
  return distance <= full ? damage : damage + ((far - damage) * (distance - full)) / (reach - full);
}

interface Charge {
  readonly loaded: number;
  readonly spare: number;
}
export interface Arms {
  readonly guns: Readonly<Record<GunKind, Charge>>;
  /** O último golpe ou tiro. */
  readonly used: { readonly kind: ArmKind; readonly t: number } | null;
  readonly reload: { readonly gun: GunKind; readonly since: number } | null;
}
const chargeOf = (gun: GunKind): Charge => ({ loaded: GUNS[gun].loads, spare: GUNS[gun].spare });
export const FULL_ARMS: Arms = { guns: { revolver: chargeOf('revolver'), rifle: chargeOf('rifle') }, used: null, reload: null };

/** A caixa de munição completa as reservas, e não a arma. */
export const refill = (arms: Arms): Arms => {
  const { revolver, rifle } = arms.guns;
  if (revolver.spare === GUNS.revolver.spare && rifle.spare === GUNS.rifle.spare) return arms;
  return { ...arms, guns: { revolver: { ...revolver, spare: GUNS.revolver.spare }, rifle: { ...rifle, spare: GUNS.rifle.spare } } };
};

export interface ArmInput {
  /** A arma pronta na mão, ou `null` se ela não se usa agora: outra casa, um posto, a água. */
  readonly arm: ArmKind | null;
  readonly attack: boolean;
  readonly reload: boolean;
  /** Correndo, não se recarrega. */
  readonly running: boolean;
  /** Recarrega sozinha ao esvaziar (no toque). */
  readonly auto: boolean;
}
/** O que se fez: um golpe, um tiro ou o estalo da arma vazia. */
export type ArmAct = 'swing' | 'shot' | 'empty' | null;

/** A folga das contas com frações de segundo num relógio grande. */
const EPSILON = 1e-6;

/** Leva as armas a `t`. */
export function stepArms(arms: Arms, { arm, attack, reload, running, auto }: ArmInput, t: number): { readonly arms: Arms; readonly act: ArmAct } {
  const loading = arms.reload;
  if (loading) {
    const { loads, reload: time } = GUNS[loading.gun];
    if (arm !== loading.gun || running) arms = { ...arms, reload: null };
    else if (t >= loading.since + time - EPSILON) {
      const { loaded, spare } = arms.guns[loading.gun];
      const taken = Math.min(loads - loaded, spare);
      arms = { ...arms, guns: { ...arms.guns, [loading.gun]: { loaded: loaded + taken, spare: spare - taken } }, reload: null };
    } else return { arms, act: null };
  }
  if (!arm) return { arms, act: null };
  const ready = !arms.used || arms.used.kind !== arm || t >= arms.used.t + (isGun(arm) ? GUNS[arm].every : SWORD.every) - EPSILON;
  if (!isGun(arm)) return attack && ready ? { arms: { ...arms, used: { kind: arm, t } }, act: 'swing' } : { arms, act: null };
  const { loaded, spare } = arms.guns[arm];
  if (attack && ready && loaded > 0) return { arms: { ...arms, guns: { ...arms.guns, [arm]: { loaded: loaded - 1, spare } }, used: { kind: arm, t } }, act: 'shot' };
  const wants = reload || ((attack || (auto && ready)) && loaded === 0);
  const begins = wants && !running && spare > 0 && loaded < GUNS[arm].loads;
  return { arms: begins ? { ...arms, reload: { gun: arm, since: t } } : arms, act: attack && loaded === 0 ? 'empty' : null };
}

/** Desvia uma direção em até `most`. `u` e `v`, de 0 a 1, dizem quanto e para que lado. */
export function strayed({ x, y, z }: Vec3, most: number, u: number, v: number): Vec3 {
  if (most === 0) return { x, y, z };
  const [off, around] = [Math.tan(most * Math.sqrt(u)), v * 2 * Math.PI];
  // Dois eixos de lado: um na horizontal, a não ser que se mire a prumo.
  const flat = Math.hypot(x, z);
  const [rx, rz] = flat > 1e-6 ? [-z / flat, x / flat] : [1, 0];
  const [ux, uy, uz] = [-rz * y, rz * x - rx * z, rx * y];
  const [side, up] = [Math.cos(around) * off, Math.sin(around) * off];
  const aim = { x: x + rx * side + ux * up, y: y + uy * up, z: z + rz * side + uz * up };
  const length = Math.hypot(aim.x, aim.y, aim.z);
  return { x: aim.x / length, y: aim.y / length, z: aim.z / length };
}
