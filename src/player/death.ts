import { clamp } from '../core/math';
import type { BodyInput } from './body';
import type { DamageCause } from './damage';
import { createBody, type Body, type FrameId } from './frames';
import type { Vec3 } from './nav';
import type { Vitals } from './vitals';

/** Segundos até a tela escurecer, e até acordar no navio. */
export const DEATH_FADE = 1;
export const RESPAWN_TIME = 6;

const NOTICES: Readonly<Record<DamageCause, string>> = {
  fall: 'A queda foi alta demais',
  drown: 'Você se afogou',
  lava: 'A lava levou você',
  ball: 'Uma bala de canhão acertou você',
  splinters: 'As lascas do casco acertaram você',
  bomb: 'A explosão levou você',
  bullet: 'Você foi atingido por um tiro',
  blade: 'Você foi ferido à espada',
};

/** O que a tela mostra a quem morreu: quanto escureceu, de 0 a 1, e a causa. */
export const deathScreen = ({ death }: Vitals, t: number): { dark: number; notice: string } | null =>
  death && { dark: clamp((t - death.t) / DEATH_FADE, 0, 1), notice: NOTICES[death.cause] };

/** Se já é hora de acordar: aí valem `createVitals()` e `respawnPlace()`. */
export const wakesUp = ({ death }: Vitals, t: number): boolean => death !== null && t >= death.t + RESPAWN_TIME;

/** A entrada de quem morreu. */
export const LIMP: BodyInput = { moveX: 0, moveY: 0 };

/** O corpo de quem acaba de morrer larga a escada. */
export const goesLimp = (body: Body): Body => (body.mode === 'ladder' ? { ...body, mode: 'air', ladder: null } : body);

/** O navio para onde se volta. */
export interface Refuge {
  readonly frame: FrameId;
  /** Lugar livre e a direção em que se acorda, no espaço dele: o anchor `captain_cabin`. */
  readonly berth: { readonly position: Readonly<Vec3>; readonly direction: Readonly<Vec3> };
}

/** O corpo em pé na sala do capitão, onde o navio estiver. */
export const respawnPlace = ({ frame, berth: { position, direction } }: Refuge): Body =>
  createBody(frame, position.x, position.y, position.z, Math.atan2(-direction.x, -direction.z) + 0); // + 0 normaliza -0
