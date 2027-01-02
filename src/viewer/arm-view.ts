import { Euler, Float32BufferAttribute, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry, type Material, type PerspectiveCamera } from 'three';
import type { ArmPose } from '../combat/arm-motion';
import { clamp } from '../core/math';
import { MeshBuilder } from '../core/mesh-builder';
import { ARM_KINDS, type ArmKind } from '../items/items';
import { buildArm } from '../ships/arm-models';
import { PART_ATTRIBUTE, PartPoses } from '../ships/part-poses';
import { NOWHERE } from '../ships/ship-parts';
import { createCrowdMaterial } from '../textures/crowd-material';

const INDOOR_SHADE = 0.95;
/** Lugar de cada arma em repouso, a partir dos olhos, para onde a ponta se vira e o tamanho na tela. */
const REST: Readonly<Record<ArmKind, ArmPose & { readonly scale: number }>> = {
  sword: { right: 0.27, up: -0.27, back: -0.52, lift: 0.9, turn: 0.3, roll: 0.1, scale: 0.85 },
  revolver: { right: 0.2, up: -0.18, back: -0.5, lift: 0.04, turn: 0.07, roll: 0, scale: 0.9 },
  rifle: { right: 0.18, up: -0.19, back: -0.42, lift: 0.03, turn: 0.06, roll: 0, scale: 0.85 },
};
/** A arma é modelada com a ponta em +X, e a câmera olha para -Z. */
const AHEAD = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);

/** Lugar da arma no espaço da câmera. Em pé, a tela é estreita, e a mão vem para o meio. */
export function armMatrix(kind: ArmKind, pose: ArmPose, aspect: number): Matrix4 {
  const { scale, ...rest } = REST[kind];
  const at = new Vector3((rest.right + pose.right) * clamp(aspect / 1.2, 0.45, 1), rest.up + pose.up, rest.back + pose.back);
  const turn = new Quaternion().setFromEuler(new Euler(rest.lift + pose.lift, rest.turn + pose.turn, rest.roll + pose.roll, 'YXZ'));
  return new Matrix4().compose(at, turn.multiply(AHEAD), new Vector3().setScalar(scale));
}

/** A arma na própria mão, em 1 draw call. A malha acompanha os olhos, como a da pá. */
export class ArmView extends Mesh<BufferGeometry> {
  private readonly poses: PartPoses;

  constructor() {
    const b = new MeshBuilder();
    const rows: number[] = [];
    ARM_KINDS.forEach((kind, row) => {
      buildArm(b, kind, 'near');
      while (rows.length < b.vertexCount) rows.push(row);
    });
    const poses = new PartPoses(ARM_KINDS);
    super(b.toGeometry().setAttribute(PART_ATTRIBUTE, new Float32BufferAttribute(rows, 1)), createCrowdMaterial(poses.texture));
    this.poses = poses;
    this.name = 'arms';
    this.frustumCulled = false;
    this.receiveShadow = true;
    this.visible = false;
  }

  show(camera: PerspectiveCamera, arm: ArmKind | null, pose: ArmPose, lamp: Vector3 | null): void {
    this.visible = arm !== null;
    if (!arm) return;
    this.position.copy(camera.position);
    for (const kind of ARM_KINDS) if (kind !== arm) this.poses.move(kind, NOWHERE);
    this.poses.move(arm, armMatrix(arm, pose, camera.aspect).premultiply(new Matrix4().makeRotationFromQuaternion(camera.quaternion)));
    this.poses.set(arm, 'shade', lamp ? INDOOR_SHADE : 0);
    this.poses.shine(arm, lamp ?? new Vector3(), 1);
  }

  dispose(): void {
    this.geometry.dispose();
    (this.material as Material).dispose();
    this.poses.texture.dispose();
  }
}
