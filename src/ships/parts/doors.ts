import { BufferAttribute, Color, DynamicDrawUsage, Mesh, type BufferGeometry, type Material, type Vector3 } from 'three';
import { MeshBuilder, type Paint, type UV } from '../../core/mesh-builder';
import { CLOSED_DOOR, doorAngle, stepDoor, type DoorSill, type DoorState } from '../../player/doors';
import type { Vec3 } from '../../player/nav';
import { DOOR_ANGLE_ATTRIBUTE, DOOR_PIVOT_ATTRIBUTE } from '../../textures/surface-material';
import { DECALS, TEXELS_PER_METER, surfaceLayer } from '../../textures/surfaces';
import { doorLeaf, LEAF, type WallOpening } from '../openings';
import { PAINTS } from '../paints';

const LEAF_PAINT: Paint = { layer: surfaceLayer(DECALS.doorLeaf.surface), tint: new Color('#ffffff') };

/** Folha fechada: as duas faces com o desenho da porta e as quinas de topo e lados. */
function buildLeaf(b: MeshBuilder, opening: WallOpening): void {
  const { at, height } = doorLeaf(opening);
  const { width, thickness } = LEAF;
  const p = (x: number, y: number, z: number): Vector3 => at(x * width, y * height, z * thickness);
  const quad = (corners: readonly [number, number, number][], outward: Vector3, paint: Paint, uv?: readonly UV[]) => {
    const points = corners.map((c) => p(...c));
    const facing = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])).dot(outward) > 0;
    const order = facing ? [0, 1, 2, 3] : [3, 2, 1, 0];
    const [a, c, d, e] = order.map((i) => points[i]);
    b.quad(a, c, d, e, paint, uv ? { uvs: order.map((i) => uv[i]) } : {});
  };
  const { x, y, w, h } = DECALS.doorLeaf;
  // A folha aparada por causa do piso perde o alto do desenho, sem esticá-lo.
  const [u0, v0, u1, v1] = [x / TEXELS_PER_METER, y / TEXELS_PER_METER, (x + w) / TEXELS_PER_METER, Math.min(y / TEXELS_PER_METER + height, (y + h) / TEXELS_PER_METER)];
  const face: UV[] = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const direction = (from: Vector3, to: Vector3) => to.clone().sub(from);
  const through = direction(p(0, 0, 0), p(0, 0, 1));
  const along = direction(p(0, 0, 0), p(1, 0, 0));
  quad([[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], through, LEAF_PAINT, face);
  quad([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], through.clone().negate(), LEAF_PAINT, face);
  quad([[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]], along, PAINTS.darkWood);
  quad([[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], along.clone().negate(), PAINTS.darkWood);
  quad([[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], direction(p(0, 0, 0), p(0, 1, 0)), PAINTS.darkWood);
}

/**
 * Todas as folhas de um navio em um só draw call. Cada vértice sabe em que eixo e quanto girar;
 * o giro acontece no vertex shader (`createSurfaceMaterial({ swinging: true })`).
 */
export class Doors extends Mesh<BufferGeometry, Material> {
  readonly sills: readonly DoorSill[];
  private states: DoorState[];
  private readonly signs: readonly number[];
  private readonly verticesPerDoor: number;

  constructor(openings: readonly WallOpening[], material: Material) {
    const builder = new MeshBuilder();
    for (const opening of openings) buildLeaf(builder, opening);
    super(builder.toGeometry(), material);
    this.name = 'doors';
    this.sills = openings.map(({ center, height }) => ({ x: center.x, y: center.y - height / 2, z: center.z }));
    this.states = openings.map(() => CLOSED_DOOR);
    const leaves = openings.map(doorLeaf);
    this.signs = leaves.map((leaf) => leaf.sign);
    const { count } = this.geometry.getAttribute('position');
    this.verticesPerDoor = openings.length > 0 ? count / openings.length : 0;
    const pivots = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const { pivot } = leaves[Math.floor(i / this.verticesPerDoor)];
      pivots.set([pivot.x, pivot.z], i * 2);
    }
    this.geometry.setAttribute(DOOR_PIVOT_ATTRIBUTE, new BufferAttribute(pivots, 2));
    this.geometry.setAttribute(DOOR_ANGLE_ATTRIBUTE, new BufferAttribute(new Float32Array(count), 1).setUsage(DynamicDrawUsage));
    // A folha aberta sai do volume da fechada.
    this.geometry.computeBoundingSphere();
    this.geometry.boundingSphere!.radius += LEAF.width;
  }

  /** Abre e fecha conforme os jogadores, com os pés no espaço do navio. */
  update(players: readonly Readonly<Vec3>[], dt: number): void {
    const angles = this.geometry.getAttribute(DOOR_ANGLE_ATTRIBUTE) as BufferAttribute;
    this.states = this.states.map((state, i) => {
      const next = stepDoor(state, this.sills[i], players, dt);
      if (next.swing !== state.swing) {
        const start = i * this.verticesPerDoor;
        (angles.array as Float32Array).fill(this.signs[i] * doorAngle(next), start, start + this.verticesPerDoor);
        angles.needsUpdate = true;
      }
      return next;
    });
  }
}
