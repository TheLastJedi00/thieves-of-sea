import { Color, type Vector3 } from 'three';
import type { MeshBuilder, Paint, UV } from '../../core/mesh-builder';
import { CLOSED_DOOR, doorAngle, stepDoor, type DoorSill, type DoorState, type Passer } from '../../player/doors';
import { DECALS, TEXELS_PER_METER, surfaceLayer } from '../../textures/surfaces';
import { doorLeaf, LEAF, type DoorLeaf, type WallOpening } from '../openings';
import { PAINTS } from '../paints';
import { turnAbout, type PartPoses } from '../part-poses';
import type { PartContext } from './context';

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

const doorPart = (index: number): string => `door_${index}`;

/** Folhas das portas, cada uma como peça móvel. */
export function buildDoors(ctx: PartContext): void {
  doorsOf(ctx.layout.wallOpenings).forEach((opening, i) => ctx.part(doorPart(i), (b) => buildLeaf(b, opening)));
}

const doorsOf = (openings: readonly WallOpening[]): WallOpening[] => openings.filter((o) => o.kind === 'door');

/** Abre e fecha as portas de um navio conforme os jogadores. */
export class Doors {
  readonly sills: readonly DoorSill[];
  private states: DoorState[];
  private readonly leaves: readonly DoorLeaf[];

  constructor(openings: readonly WallOpening[], private readonly poses: PartPoses) {
    const doors = doorsOf(openings);
    this.sills = doors.map(({ center, height }) => ({ x: center.x, y: center.y - height / 2, z: center.z }));
    this.states = doors.map(() => CLOSED_DOOR);
    this.leaves = doors.map(doorLeaf);
  }

  /** Abertura de cada porta, de 0 a 1, na ordem de `sills`. */
  get swings(): readonly number[] {
    return this.states.map(({ swing }) => swing);
  }

  /** `players`: pés dos jogadores, no espaço do navio. */
  update(players: readonly Passer[], dt: number): void {
    this.states = this.states.map((state, i) => {
      const next = stepDoor(state, this.sills[i], players, dt);
      if (next.swing !== state.swing) {
        const angle = doorAngle(next);
        this.poses.move(doorPart(i), turnAbout(this.leaves[i].pivot, 'y', this.leaves[i].sign * angle));
        // Aberta, a folha fica dentro do cômodo, e a face de fora escurece como ele.
        this.poses.set(doorPart(i), 'shade', Math.abs(Math.sin(angle)));
      }
      return next;
    });
  }
}
