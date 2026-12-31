import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { DRAUGHT, type Lie, type Surroundings } from '../cargo/drop';
import { clamp, smoothstep } from '../core/math';
import type { BodyMode } from '../player/frames';
import type { Vec3 } from '../player/nav';
import type { WaterAt } from '../player/water';

/** Onde um volume se desenha: nos braços de alguém ou no lugar em que ficou. */

const UP = new Vector3(0, 1, 0);
const ONE = new Vector3(1, 1, 1);

/** Nos braços, contado dos olhos de quem leva: à frente e abaixo deles, para o caminho ficar à vista. */
const IN_ARMS = new Vector3(0, -1.08, -0.86);
/** Quanto os braços descem para quem olha para baixo ver o chão adiante. */
const LOWERED = 0.24;
/** Nadando, quanto à frente se empurra o que boia. */
const PUSHED = 1.1;
/** Na escada, ao lado de quem sobe, por fora do costado, e abaixo dos olhos. */
const BESIDE = { aside: 0.62, out: 0.2, down: 0.95 };
/** Ondas mais longe que isto não inclinam o que boia, em metros. */
const TILT_REACH = 25;
const SPAN = 0.4;

/** Quem leva um volume. As rotações são as do espaço em que está. */
export interface Carrier {
  /** Os olhos, no mundo. */
  readonly eye: Readonly<Vec3>;
  /** O espaço dele no mundo: um navio, ou a identidade. */
  readonly space: Matrix4;
  /** Fora de qualquer navio: com a água alta, o volume já boia nos braços. */
  readonly ashore: boolean;
  readonly yaw: number;
  readonly pitch: number;
  readonly mode: BodyMode;
  /** Para fora da escada em que está, no espaço dele. */
  readonly out: Readonly<Vec3> | null;
}

export function carriedPose({ eye, space, ashore, yaw, pitch, mode, out }: Carrier, waterAt: WaterAt, t: number): Matrix4 {
  const at = new Vector3(eye.x, eye.y, eye.z);
  const turn = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(space));
  if (mode === 'swim' || mode === 'dive') {
    const ahead = new Vector3(0, 0, -PUSHED).applyAxisAngle(UP, yaw);
    return floating(at.x + ahead.x, at.z + ahead.z, yaw, waterAt, t);
  }
  if (mode === 'ladder' && out) {
    const away = new Vector3(out.x, 0, out.z);
    const offset = new Vector3().crossVectors(UP, away).multiplyScalar(BESIDE.aside).addScaledVector(away, BESIDE.out);
    offset.y = -BESIDE.down;
    return new Matrix4().compose(at.add(offset.applyQuaternion(turn)), turn.multiply(new Quaternion().setFromAxisAngle(UP, Math.atan2(-out.x, -out.z))), ONE);
  }
  turn.multiply(new Quaternion().setFromAxisAngle(UP, yaw));
  const offset = IN_ARMS.clone();
  offset.y -= LOWERED * smoothstep(0.3, 0.9, -pitch);
  at.add(offset.applyQuaternion(turn));
  if (ashore) at.y = Math.max(at.y, waterAt(at.x, at.z, t) - DRAUGHT);
  return new Matrix4().compose(at, turn, ONE);
}

/** Boiando em (x, z), inclinado como a onda. */
function floating(x: number, z: number, yaw: number, waterAt: WaterAt, t: number): Matrix4 {
  return new Matrix4().compose(new Vector3(x, waterAt(x, z, t) - DRAUGHT, z), leaning((px, pz) => waterAt(px, pz, t), x, z, yaw), ONE);
}

/** A prumo com uma superfície, medida em volta de (x, z). */
function leaning(heightAt: (x: number, z: number) => number, x: number, z: number, yaw: number): Quaternion {
  const slope = (a: number, b: number): number => clamp((a - b) / (2 * SPAN), -0.8, 0.8);
  const normal = new Vector3(-slope(heightAt(x + SPAN, z), heightAt(x - SPAN, z)), 1, -slope(heightAt(x, z + SPAN), heightAt(x, z - SPAN))).normalize();
  return new Quaternion().setFromUnitVectors(UP, normal).multiply(new Quaternion().setFromAxisAngle(UP, yaw));
}

/** Giro próprio de cada volume, para uma pilha não parecer um muro. */
export function turnOf(id: string): number {
  let hash = 7;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) % 9973;
  return (hash / 9973) * 2 * Math.PI;
}

/** Guardado num navio, no chão ou boiando. `space`: o navio em que está, no mundo. */
export function restingPose(id: string, lie: Lie, afloat: boolean, space: Matrix4 | null, eye: Readonly<Vec3>, { land, waterAt }: Pick<Surroundings, 'land' | 'waterAt'>, t: number): Matrix4 {
  const at = new Vector3(lie.x, lie.y, lie.z);
  if (space) return new Matrix4().compose(at, new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(space)), ONE);
  const yaw = turnOf(id) + (afloat ? 0.3 * Math.sin(t * 0.21 + turnOf(id)) : 0);
  const near = Math.hypot(at.x - eye.x, at.z - eye.z) < TILT_REACH;
  const surface = afloat ? (x: number, z: number) => waterAt(x, z, t) : (x: number, z: number) => land.supportAt(x, z, lie.y, SPAN)?.y ?? lie.y;
  return new Matrix4().compose(at, near ? leaning(surface, at.x, at.z, yaw) : new Quaternion().setFromEuler(new Euler(0, yaw, 0)), ONE);
}
