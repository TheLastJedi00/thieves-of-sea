import { clamp } from '../core/math';
import { FULL_DEPTH } from './balance';
import type { ShipPose } from '../sea/ship-motion';
import { flowOf, levelAt, type ShipDamage } from './damage';
import type { DamagedHull } from './hull';
import { STAGES, sunken, wreckOf } from './sinking';

/** O que a água a bordo muda num navio, visto por quem o põe no mar, anda nele, cozinha nele e o desenha. */
export interface Flood {
  readonly damage: ShipDamage;
  /** Instante em que a água apaga o fogão, se nada mudar no dano. `Infinity`: não apaga. */
  readonly fireOutAt: number;
  /** Instantes do naufrágio, `Infinity` se a água não sobe: porão cheio; hora de sair dele; a carga se solta; nada mais à vista. */
  readonly sinksAt: number;
  readonly leaveAt: number;
  readonly spillsAt: number;
  readonly goneAt: number;
  /** O navio que o mar deixaria em `pose`, com a água que leva em `t`: o calado e, afundando, a descida. */
  carry(pose: ShipPose, t: number): ShipPose;
  /** Quanto o navio desce, em metros. Muda aos poucos, também quando se tira um balde. */
  draughtAt(t: number): number;
  /** Altura da água no meio do porão, no espaço do navio, ou `-Infinity` com ele seco. É a das regras. */
  surfaceAt(t: number): number;
  /** A que se desenha: como a das regras, mas sem saltos. */
  shownAt(t: number): number;
}

/** Água que apaga o fogão, em metros sobre o piso. */
export const DOUSE_DEPTH = 0.5;
/** Segundos em que um salto do nível, como o de um balde despejado, chega ao calado e à água desenhada. */
const EASE_TIME = 1;

/** Instante em que a água apaga o fogão: a do último dano, se já passava dali. */
export function dousedAt(damage: ShipDamage, hull: DamagedHull): number {
  const { amount, since } = damage.water;
  const missing = (hull.capacity * DOUSE_DEPTH) / FULL_DEPTH - amount;
  if (missing <= 0) return since;
  const { shallow } = flowOf(damage, hull);
  return shallow > 0 ? since + missing / shallow : Infinity;
}

/**
 * O efeito do dano `damage` num navio com o piso do porão em `floor`. `before` é o de antes da última mudança: o nível
 * passa de um ao outro em `EASE_TIME`, igual para quem viu os dois.
 */
export function floodOf(damage: ShipDamage, hull: DamagedHull, floor: number, before: Flood | null = null): Flood {
  const { since } = damage.water;
  const gap = before ? (before.shownAt(since) - floor) / FULL_DEPTH - levelAt(damage, hull, since) : 0;
  const easedAt = (t: number): number => {
    const u = clamp((t - since) / EASE_TIME, 0, 1);
    return Math.max(levelAt(damage, hull, t) + gap * (1 - u * u * (3 - 2 * u)), 0);
  };
  const wreck = wreckOf(damage, hull);
  const sinks = wreck?.at ?? Infinity;
  const draughtAt = (t: number): number => easedAt(t) * hull.sinkage;
  return {
    damage,
    sinksAt: sinks,
    leaveAt: sinks + STAGES.leave,
    spillsAt: sinks + STAGES.tilted,
    goneAt: sinks + STAGES.gone,
    carry: (pose, t) => {
      const y = pose.y - draughtAt(t);
      if (!wreck || t <= sinks) return { ...pose, y };
      const { down, pitch, roll } = sunken(wreck, hull, t);
      return { ...pose, y: y - down, pitch: pose.pitch + pitch, roll: pose.roll + roll };
    },
    fireOutAt: dousedAt(damage, hull),
    draughtAt,
    surfaceAt: (t) => {
      const level = levelAt(damage, hull, t);
      return level > 0 ? floor + FULL_DEPTH * level : -Infinity;
    },
    shownAt: (t) => floor + FULL_DEPTH * easedAt(t),
  };
}
