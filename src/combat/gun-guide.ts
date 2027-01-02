import { clamp } from '../core/math';
import { AIM_SPEED, aimOf, ELEVATION, type Cannon } from './cannon';

/** O olhar que guia o canhão: diz um rumo, e a mira o persegue começando e parando de girar. Puro. */

/** Desvio do rumo desejado que ainda não move o canhão, em radianos. */
export const SLACK = (0.5 * Math.PI) / 180;
/** Mudanças da mira em qualquer segundo: cada uma é uma mensagem na rede. */
export const MAX_CHANGES = 4;

type Dir = -1 | 0 | 1;
export interface Aim<T = number> {
  readonly yaw: T;
  readonly pitch: T;
}
export interface Guide {
  /** Para onde se quer apontar, sempre ao alcance do canhão. */
  readonly want: Aim;
  /** Para que lado cada eixo gira. */
  readonly dirs: Aim<Dir>;
  /** Quando `dirs` mudou, no último segundo. */
  readonly changes: readonly number[];
}

export interface GuideInput {
  /** Giro pedido pelo olhar neste quadro, na convenção do canhão: direita e para cima. */
  readonly turn: Aim;
  /** O que as teclas ou o analógico pedem: têm prioridade, e o olhar recomeça de onde eles deixarem. */
  readonly manual: Aim<Dir> | null;
  readonly t: number;
  readonly dt: number;
}

const moving = ({ yaw, pitch }: Aim<Dir>): number => Math.abs(yaw) + Math.abs(pitch);

/** Segue até chegar, e parado só sai com mais que a folga (ou que um quadro lento, que passaria do ponto). */
function chase(error: number, dir: Dir, step: number): Dir {
  if (error * dir > step / 2) return dir;
  return Math.abs(error) > Math.max(SLACK, step) ? (Math.sign(error) as Dir) : 0;
}

export const startGuide = (cannon: Cannon, traverse: number, t: number): Guide => ({ want: aimOf(cannon, traverse, t), dirs: { yaw: 0, pitch: 0 }, changes: [] });

/** Leva a guia até `t`, com o canhão como está nesse instante. */
export function stepGuide(guide: Guide, cannon: Cannon, traverse: number, { turn, manual, t, dt }: GuideInput): Guide {
  const now = aimOf(cannon, traverse, t);
  const changes = guide.changes.filter((at) => at <= t && t - at < 1);
  const { dirs } = guide;
  let want = now;
  let next = manual;
  if (!next) {
    want = { yaw: clamp(guide.want.yaw + turn.yaw, -traverse, traverse), pitch: clamp(guide.want.pitch + turn.pitch, ELEVATION.min, ELEVATION.max) };
    const step = AIM_SPEED * dt;
    next = { yaw: chase(want.yaw - now.yaw, dirs.yaw, step), pitch: chase(want.pitch - now.pitch, dirs.pitch, step) };
    // Só começa a girar quem ainda terá como parar: cada eixo em movimento guarda uma mudança para isso.
    if (MAX_CHANGES - changes.length - 1 < moving(next)) next = { yaw: next.yaw === dirs.yaw ? next.yaw : 0, pitch: next.pitch === dirs.pitch ? next.pitch : 0 };
  }
  if (next.yaw === dirs.yaw && next.pitch === dirs.pitch) return { want, dirs, changes };
  return { want, dirs: next, changes: [...changes, t] };
}
