import { isArm, type ArmKind } from '../items/items';
import type { ShotReport } from '../net/schema';
import type { Vec3 } from '../player/nav';
import type { ShipPose } from '../sea/ship-motion';
import { BULLET_SPEED, isGun } from './arms';
import { toShip, toWorld, turnToShip, turnToWorld } from './flight';
import type { Gunfire } from './gunfire';
import type { Source } from './projectiles';

/** O tiro ou o golpe de uma arma de mão, no mesmo formato dos arremessos: dele, cada tela refaz tudo. */

export interface Aimed {
  /** Os olhos e para onde, no mundo. */
  readonly eye: Vec3;
  readonly look: Vec3;
}

export const armShot = (arm: ArmKind, { eye, look }: Aimed, from: ShotReport['from'], t: number): Omit<ShotReport, 'seq' | 'by'> => ({
  t, position: eye, velocity: { x: look.x * BULLET_SPEED, y: look.y * BULLET_SPEED, z: look.z * BULLET_SPEED }, item: { kind: arm }, explodesAt: null, from, thrown: true,
});

/** Para onde vai um tiro, num vetor de 1 m. */
export function headingOf({ velocity: { x, y, z } }: Pick<ShotReport, 'velocity'>): Vec3 {
  const length = Math.hypot(x, y, z) || 1;
  return { x: x / length, y: y / length, z: z / length };
}

/** Põe em `gunfire` o que a rede, ou a própria mão, trouxe. `poseAt`: o navio em que está quem golpeia, ou `null` no mundo. */
export function enter(gunfire: Gunfire, id: string, shot: ShotReport, source: Source, poseAt: ((t: number) => ShipPose) | null): void {
  const { item, t, position } = shot;
  if (!isArm(item)) return;
  const look = headingOf(shot);
  if (isGun(item.kind)) return gunfire.fire({ ...source, id, gun: item.kind, t, position, direction: look });
  if (!poseAt) return gunfire.swing({ ...source, id, t, bladeAt: () => ({ eye: position, look }) });
  // A lâmina anda com o navio até o instante em que conta.
  const pose = poseAt(t);
  const [eye, way] = [toShip(pose, position), turnToShip(pose, look)];
  gunfire.swing({ ...source, id, t, bladeAt: (now) => ({ eye: toWorld(poseAt(now), eye), look: turnToWorld(poseAt(now), way) }) });
}
