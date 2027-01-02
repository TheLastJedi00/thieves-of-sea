import { Euler, Float32BufferAttribute, Matrix4, Mesh, Quaternion, Vector3, type BufferAttribute, type Object3D } from 'three';
import { MeshBuilder, SURFACE_ZONES_ATTRIBUTE } from '../core/mesh-builder';
import { browning } from '../items/galley';
import { isArm, isLit, isMeat, isDigTool, ITEM_KINDS, MEATS, type Item, type ShipItemKind } from '../items/items';
import type { Vec3 } from '../player/nav';
import { BOMB_FUSE_TIP, browningSlide, bucketFill, buildBucketWater, buildItem } from '../ships/item-models';
import { LAMP_ZONES, zoneOf } from '../ships/lamp-zones';
import type { RoomId } from '../ships/layout';
import { FIXED_PART, PART_ATTRIBUTE, PartPoses } from '../ships/part-poses';
import { NOWHERE } from '../ships/ship-parts';
import { createSurfaceMaterial, type LampUniforms } from '../textures/surface-material';

/** Projéteis desenhados ao mesmo tempo. */
export const MAX_SHOTS = 16;

const handPart = (kind: ShipItemKind): string => `hand_${kind}`;
const shotPart = (index: number): string => `shot_${index}`;
const tossPart = (kind: TossedKind): string => `toss_${kind}`;
/** A água do balde na mão. */
const WATER_PART = 'hand_water';
/** O que voa com a própria forma. O resto é munição. */
const TOSSED = [...MEATS, 'plank'] as const;
type TossedKind = (typeof TOSSED)[number];

/** Lugar do item na mão, a partir dos olhos: embaixo e à direita, perto do corpo. */
const HAND = new Vector3(0.25, -0.2, -0.46);
const HAND_SCALE: Partial<Record<Item['kind'], number>> = { ball: 0.75, bomb: 0.75 };
const HAND_TURN = new Quaternion().setFromEuler(new Euler(0.25, 0.55, 0.1));

/** Geometria de tudo o que se carrega ou voa, com a peça de cada vértice. */
export function itemGeometry(): { geometry: ReturnType<MeshBuilder['toGeometry']>; names: string[] } {
  const b = new MeshBuilder();
  const names = [FIXED_PART];
  const rows: number[] = [];
  const add = (name: string, build: () => void) => {
    build();
    names.push(name);
    while (rows.length < b.vertexCount) rows.push(names.length - 1);
  };
  for (const kind of ITEM_KINDS) add(handPart(kind), () => buildItem(b, kind));
  add(WATER_PART, () => buildBucketWater(b));
  for (const kind of TOSSED) add(tossPart(kind), () => buildItem(b, kind));
  for (let i = 0; i < MAX_SHOTS; i++) add(shotPart(i), () => buildItem(b, 'ball'));
  return { geometry: b.toGeometry().setAttribute(PART_ATTRIBUTE, new Float32BufferAttribute(rows, 1)), names };
}

/**
 * O item na mão e tudo o que voa, em 1 draw call. Fica preso ao navio, no espaço dele, e recebe a
 * luz das luminárias do cômodo em que o jogador está.
 */
export class ItemView extends Mesh {
  private readonly poses: PartPoses;
  private room: RoomId | null | undefined = undefined;
  private readonly handVertices: number;
  private held = false;
  private flying = 0;
  /** Ponta do pavio da bomba acesa na mão, no espaço do navio. */
  fuseTip: Vector3 | null = null;

  constructor(lamps: LampUniforms) {
    const { geometry, names } = itemGeometry();
    const poses = new PartPoses(names);
    super(geometry, createSurfaceMaterial({ poses: poses.texture, lamps }));
    this.poses = poses;
    this.name = 'items';
    this.frustumCulled = false;
    const rows = geometry.getAttribute(PART_ATTRIBUTE);
    let last = 0;
    while (last < rows.count && rows.getX(last) <= ITEM_KINDS.length + 1) last++;
    this.handVertices = last;
    for (const name of names.slice(1)) poses.move(name, NOWHERE);
    this.visible = false;
  }

  /** Põe o item na mão (a pá e o mapa, `HuntView` os desenha) diante da câmera `eyes`, onde quer que ela esteja, no espaço do navio que o desenha. `room` é o cômodo dele, ou `null` a céu aberto e fora dele. */
  hold(ship: Object3D, item: Item | null, eyes: Object3D | null, room: RoomId | null): void {
    const here = item !== null && eyes !== null && !isDigTool(item) && !isArm(item);
    this.fuseTip = null;
    for (const kind of ITEM_KINDS) if (!here || item.kind !== kind) this.poses.move(handPart(kind), NOWHERE);
    if (item?.kind !== 'bucket' || item.water === 0) this.poses.move(WATER_PART, NOWHERE);
    this.held = here;
    this.visible = this.held || this.flying > 0;
    if (!here) return;
    const look = ship.quaternion.clone().invert().multiply(eyes.quaternion);
    const at = HAND.clone().applyQuaternion(look).add(ship.worldToLocal(eyes.position.clone()));
    const pose = new Matrix4().compose(at, look.multiply(HAND_TURN), new Vector3().setScalar(HAND_SCALE[item.kind] ?? 0.62));
    this.poses.move(handPart(item.kind), pose);
    if (item.kind === 'bucket' && item.water > 0) {
      const { y, scale } = bucketFill(item.water);
      this.poses.move(WATER_PART, pose.clone().multiply(new Matrix4().makeTranslation(0, y, 0)).scale(new Vector3(scale, 1, scale)));
    }
    if (isLit(item)) this.fuseTip = BOMB_FUSE_TIP.clone().applyMatrix4(pose);
    if (isMeat(item)) this.poses.set(handPart(item.kind), 'slide', browningSlide(browning(item)));
    if (room === this.room) return;
    this.room = room;
    const zones = this.geometry.getAttribute(SURFACE_ZONES_ATTRIBUTE) as BufferAttribute;
    const zone = zoneOf(room) * (1 + LAMP_ZONES.length);
    for (let i = 0; i < this.handVertices; i++) zones.setX(i, zone);
    zones.needsUpdate = true;
  }

  /** Projéteis e itens arremessados, em posições do mundo. */
  fly(ship: Object3D, shots: readonly { position: Vec3; spin: number; item: Item }[]): void {
    const inverse = ship.matrixWorld.clone().invert();
    const at = new Matrix4();
    let next = 0;
    const tossed = new Set<TossedKind>();
    for (const { position, spin, item } of shots) {
      at.makeRotationFromEuler(new Euler(spin, spin * 0.7, 0)).setPosition(position.x, position.y, position.z).premultiply(inverse);
      if (isMeat(item) || item.kind === 'plank') {
        tossed.add(item.kind);
        this.poses.move(tossPart(item.kind), at);
        if (isMeat(item)) this.poses.set(tossPart(item.kind), 'slide', browningSlide(browning(item)));
      } else if (next < MAX_SHOTS) this.poses.move(shotPart(next++), at);
    }
    for (const kind of TOSSED) if (!tossed.has(kind)) this.poses.move(tossPart(kind), NOWHERE);
    for (let i = next; i < MAX_SHOTS; i++) this.poses.move(shotPart(i), NOWHERE);
    this.flying = shots.length;
    this.visible = this.held || this.flying > 0;
  }

  dispose(): void {
    this.poses.texture.dispose();
  }
}
