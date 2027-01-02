import { Matrix4, Quaternion, Vector3 } from 'three';
import { kickAt, reloadAt, sweepAt, SWING_TIME } from '../combat/arm-motion';
import { GUNS, isGun } from '../combat/arms';
import { lerp, smoothstep } from '../core/math';
import type { ArmKind } from '../items/items';
import type { Triple } from './pose';

/** Como os outros seguram cada arma: o rifle com as duas mãos, o revólver com uma, a espada em guarda. Sem malha. */

export interface Wield {
  readonly kind: ArmKind;
  /** Segundos desde o último golpe ou tiro, e desde que começou a recarregar. */
  readonly used: number;
  readonly reload: number;
}
export interface Held {
  readonly handR: Triple;
  /** `null` se a outra mão fica livre. */
  readonly handL: Triple | null;
  /** Para onde vão a ponta e o alto da arma. */
  readonly point: Vector3;
  readonly top: Vector3;
  /** Quanto o tronco gira com o golpe, para a esquerda. */
  readonly twist: number;
}

/** Altura do peito, de onde a arma parte, em metros. */
const CHEST = 1.38;
const UP = new Vector3(0, 1, 0);
const triple = ({ x, y, z }: Vector3): Triple => [x, y, z];

/** `yaw` e `pitch`: o olhar em relação ao corpo. */
export function wieldOf({ kind, used, reload }: Wield, yaw: number, pitch: number): Held {
  const flat = new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const ahead = flat.clone().multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch));
  const right = new Vector3().crossVectors(flat, UP);
  const top = new Vector3().crossVectors(right, ahead);
  const at = (far: number, side: number, high: number): Vector3 => new Vector3(0, CHEST + high, 0).addScaledVector(ahead, far).addScaledVector(right, side);
  const tilted = (angle: number): Pick<Held, 'point' | 'top'> => ({ point: ahead.clone().multiplyScalar(Math.cos(angle)).addScaledVector(top, Math.sin(angle)), top: top.clone().multiplyScalar(Math.cos(angle)).addScaledVector(ahead, -Math.sin(angle)) });

  if (!isGun(kind)) {
    const guard = tilted(0.95);
    const back = smoothstep(0.28, SWING_TIME, used);
    const go = used < 0 || used >= SWING_TIME ? 0 : smoothstep(0, 0.06, used) * (1 - back);
    const sweep = sweepAt(Math.max(used, 0));
    const turn = 1.15 * sweep;
    const cut = ahead.clone().multiplyScalar(Math.cos(turn)).addScaledVector(right, -Math.sin(turn));
    // O fio vai na frente: o dorso fica do lado de onde a lâmina vem.
    const spine = right.clone().multiplyScalar(Math.cos(turn)).addScaledVector(ahead, Math.sin(turn));
    return { handR: triple(at(0.34, 0.22, -0.2).lerp(at(0.46 - 0.08 * sweep * sweep, 0.08 - 0.3 * sweep, -0.04), go)), handL: null, point: guard.point.lerp(cut, go).normalize(), top: guard.top.lerp(spine, go).normalize(), twist: 0.35 * sweep * go };
  }
  const kick = used < 0 ? 0 : kickAt(used);
  const { down, work } = reload >= 0 && reload < GUNS[kind].reload ? reloadAt(reload, GUNS[kind].reload) : { down: 0, work: 0 };
  const rifle = kind === 'rifle';
  const aim = tilted((rifle ? 0.12 : 0.4) * kick);
  const side = (point: Triple): Vector3 => new Vector3(0, point[1], 0).addScaledVector(flat, -point[2]).addScaledVector(right, point[0]);
  const low = rifle ? side([0.14, 1.03, -0.28]) : side([0.1, 1.12, -0.34]);
  const raised = (rifle ? side([-0.3, 0.85, -0.45]) : side([-0.35, 0.3, -0.85])).normalize();
  const handR = (rifle ? at(0.22 - 0.06 * kick, 0.14, -0.05) : at(0.5 - 0.08 * kick, 0.14, 0.03 * kick)).lerp(low, down);
  const point = aim.point.lerp(raised, down).normalize();
  const grip = rifle ? at(0.48 - 0.06 * kick, 0.0, -0.05).lerp(handR.clone().addScaledVector(point, 0.3 + 0.08 * work), down) : side([-0.24, 0.9, -0.08]).lerp(side([-0.04, 1.16 + 0.05 * work, -0.38]), down);
  return { handR: triple(handR), handL: rifle || down > 0 ? triple(grip) : null, point, top: aim.top, twist: rifle ? lerp(-0.25, 0, down) : 0 };
}

/** O giro da arma, modelada com a ponta em +X e o alto em +Y. */
export function turnOf({ point, top }: Pick<Held, 'point' | 'top'>): Quaternion {
  const z = new Vector3().crossVectors(point, top).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(point, new Vector3().crossVectors(z, point), z));
}
