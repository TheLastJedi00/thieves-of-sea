import { Color, Euler, Float32BufferAttribute, Matrix4, Mesh, Object3D, Quaternion, Vector3, type BufferGeometry, type PerspectiveCamera } from 'three';
import { MeshBuilder, v3, type Paint } from '../core/mesh-builder';
import type { DigKind } from '../items/items';
import type { Vec3 } from '../player/nav';
import { PART_ATTRIBUTE, PartPoses } from '../ships/part-poses';
import { NOWHERE } from '../ships/ship-parts';
import type { Chest } from '../economy/treasure';
import { buildShovel, buildTreasureMap, TREASURE_HULLS, TREASURE_MODELS } from '../ships/treasure-models';
import { createCrowdMaterial } from '../textures/crowd-material';
import { surfaceLayer } from '../textures/surfaces';

/** Lugares de terra revolvida e buracos desenhados de uma vez: os mais perto. */
export const MOST_HEAPS = 12;
export const MOST_HOLES = 6;
const CHESTS = ['chestPlain', 'chestIron', 'chestCrown'] as const satisfies readonly Chest[];
/** Quanto de terra cobre o baú, em metros. */
const COVER = 0.1;
/** Até onde se veem, em metros. */
const REACH = 90;
/** Quanto do céu some num cômodo. */
const INDOOR_SHADE = 0.95;

/** Lona clara tingida: o grão miúdo dela passa por terra solta, sem gastar textura. */
const earth = (tint: string): Paint => ({ layer: surfaceLayer('canvas'), tint: new Color(tint) });
/** Monte baixo e largo de terra solta, de sete lados, um pouco torto. */
function heap(b: MeshBuilder, x: number, z: number, radius: number, height: number, paint: Paint): void {
  const top = v3(x, height, z);
  // A borda entra no chão, que nunca é plano.
  const rim = (k: number): Vector3 => {
    const [angle, r] = [(k * Math.PI * 2) / 7 + x * 9, radius * (1 + 0.22 * Math.sin((k % 7) * 2.4 + z * 11))];
    return v3(x + Math.cos(angle) * r, -0.05, z - Math.sin(angle) * r);
  };
  for (let k = 0; k < 7; k++) b.tri(top, rim(k), rim(k + 1), paint);
}
export function buildHeap(b: MeshBuilder): void {
  const paint = earth('#7d5f3e');
  for (const [x, z, r, h] of [[-0.1, 0.05, 0.3, 0.08], [0.17, 0.09, 0.24, 0.065], [0.04, -0.17, 0.26, 0.07]]) heap(b, x, z, r, h, paint);
}
export function buildHole(b: MeshBuilder): void {
  const at = (k: number): Vector3 => v3(Math.cos((k * Math.PI) / 5) * 0.4, 0.03, -Math.sin((k * Math.PI) / 5) * 0.4);
  const dark = earth('#2b1d12');
  for (let k = 1; k < 9; k++) b.tri(at(0), at(k), at(k + 1), dark);
  const paint = earth('#6d5236');
  for (let k = 0; k < 7; k++) heap(b, Math.cos((k * Math.PI * 2) / 7) * 0.43, Math.sin((k * Math.PI * 2) / 7) * 0.43, 0.25, 0.1 + 0.03 * (k % 3), paint);
}

/** Lugar da pá e do mapa na mão, a partir dos olhos. O fim do cabo da pá fica junto ao corpo, e o mapa, aberto para quem o leva. */
const HANDS: Readonly<Record<DigKind, { readonly at: Vector3; readonly turn: Quaternion; readonly scale: number }>> = {
  shovel: { at: new Vector3(0.27, -0.28, -0.5), turn: new Quaternion().setFromEuler(new Euler(-0.35, Math.PI / 2 + 0.25, 0, 'YXZ')), scale: 0.62 },
  map: { at: new Vector3(0.2, -0.22, -0.48), turn: new Quaternion().setFromEuler(new Euler(0.95, 0.12, -0.05)), scale: 0.5 },
};

export function huntGeometry(): { geometry: BufferGeometry; names: string[] } {
  const b = new MeshBuilder();
  const names: string[] = [];
  const rows: number[] = [];
  const add = (name: string, build: (b: MeshBuilder) => void): void => {
    build(b);
    names.push(name);
    while (rows.length < b.vertexCount) rows.push(names.length - 1);
  };
  add('shovel', buildShovel);
  add('map', buildTreasureMap);
  for (let i = 0; i < MOST_HEAPS; i++) add(`heap${i}`, buildHeap);
  for (let i = 0; i < MOST_HOLES; i++) add(`hole${i}`, buildHole);
  for (const kind of CHESTS) add(kind, TREASURE_MODELS[kind]);
  return { geometry: b.toGeometry().setAttribute(PART_ATTRIBUTE, new Float32BufferAttribute(rows, 1)), names };
}

/** O baú que sai da terra enquanto se cava. */
export interface Rising {
  readonly place: Readonly<Vec3>;
  readonly chest: Chest;
  /** Para onde olha quem cava: o baú sai de frente para ele. */
  readonly yaw: number;
  /** De 0, todo enterrado, a 1, todo fora. */
  readonly done: number;
}

/** O que está na mão, e quanto a pá já entrou na terra, de 0 a 1. */
export interface Held {
  readonly kind: DigKind;
  readonly thrust: number;
  /** A luz das luminárias do cômodo, ou `null` a céu aberto. */
  readonly lamp: Vector3 | null;
}

/** A pá e o mapa na mão, a terra revolvida e os buracos, em 1 draw call. A malha acompanha os olhos, como a da carga. */
export class HuntView extends Mesh<BufferGeometry> {
  private readonly poses: PartPoses;

  constructor() {
    const { geometry, names } = huntGeometry();
    const poses = new PartPoses(names);
    super(geometry, createCrowdMaterial(poses.texture));
    this.poses = poses;
    this.name = 'hunt';
    this.frustumCulled = false;
    this.receiveShadow = true;
    this.visible = false;
  }

  /** `groundAt`: a altura do chão, de que sai a inclinação de cada monte. */
  show(camera: PerspectiveCamera, held: Held | null, heaps: readonly Readonly<Vec3>[], holes: readonly Readonly<Vec3>[], rising: Rising | null, groundAt: (x: number, z: number) => number): void {
    const eye = camera.position;
    this.position.copy(eye);
    for (const kind of ['shovel', 'map'] as const) {
      if (held?.kind !== kind) {
        this.poses.move(kind, NOWHERE);
        continue;
      }
      const { at, turn, scale } = HANDS[kind];
      const from = at.clone().add(new Vector3(0, -0.12 * held.thrust, -0.14 * held.thrust)).applyQuaternion(camera.quaternion);
      this.poses.move(kind, new Matrix4().compose(from, camera.quaternion.clone().multiply(turn), new Vector3().setScalar(scale)));
      this.poses.set(kind, 'shade', held.lamp ? INDOOR_SHADE : 0);
      this.poses.shine(kind, held.lamp ?? new Vector3(), 1);
    }
    const shown = this.lay('heap', MOST_HEAPS, heaps, eye, groundAt) + this.lay('hole', MOST_HOLES, holes, eye, groundAt);
    for (const kind of CHESTS) {
      if (rising?.chest !== kind) {
        this.poses.move(kind, NOWHERE);
        continue;
      }
      const { place: { x, y, z }, yaw, done } = rising;
      const sunk = (1 - done) * (TREASURE_HULLS[kind][1] + COVER);
      this.poses.move(kind, new Matrix4().makeRotationY(yaw).setPosition(x - eye.x, y - sunk - eye.y, z - eye.z));
      this.poses.shine(kind, new Vector3(), 1);
    }
    this.visible = held !== null || rising !== null || shown > 0;
  }

  dispose(): void {
    this.geometry.dispose();
    (this.material as { dispose(): void }).dispose();
    this.poses.texture.dispose();
  }

  private lay(name: string, most: number, spots: readonly Readonly<Vec3>[], eye: Readonly<Vec3>, groundAt: (x: number, z: number) => number): number {
    const far = ({ x, z }: Readonly<Vec3>): number => Math.hypot(x - eye.x, z - eye.z);
    const near = spots.filter((spot) => far(spot) < REACH).sort((a, b) => far(a) - far(b)).slice(0, most);
    for (let i = 0; i < most; i++) {
      const spot = near[i];
      if (!spot) {
        this.poses.move(`${name}${i}`, NOWHERE);
        continue;
      }
      const { x, y, z } = spot;
      const up = new Vector3((groundAt(x - 0.4, z) - groundAt(x + 0.4, z)) / 0.8, 1, (groundAt(x, z - 0.4) - groundAt(x, z + 0.4)) / 0.8).normalize();
      const turn = new Quaternion().setFromUnitVectors(Object3D.DEFAULT_UP, up);
      this.poses.move(`${name}${i}`, new Matrix4().compose(new Vector3(x - eye.x, y - eye.y, z - eye.z), turn, new Vector3(1, 1, 1)));
      this.poses.shine(`${name}${i}`, new Vector3(), 1);
    }
    return near.length;
  }
}
