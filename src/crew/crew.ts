import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Euler, Matrix4, Mesh, Quaternion, Vector3, type Object3D } from 'three';
import type { Atmosphere } from '../atmosphere/atmosphere';
import { hullSight } from '../atmosphere/sight';
import { mod, smoothstep } from '../core/math';
import { MeshBuilder } from '../core/mesh-builder';
import { browning } from '../items/galley';
import { isLit, isMeat, ITEM_KINDS, type ItemKind } from '../items/items';
import type { ShipSlot } from '../net/position';
import { CREW_SIZE, SHIP_SLOTS } from '../net/names';
import type { MateState } from '../net/session';
import type { Ladder } from '../player/ladder';
import type { Vec3 } from '../player/nav';
import type { ShipUserData } from '../ships/build-ship';
import { BOMB_FUSE_TIP, browningSlide, buildItem } from '../ships/item-models';
import { zoneOf } from '../ships/lamp-zones';
import { PART_ATTRIBUTE, PartPoses } from '../ships/part-poses';
import { createCrowdMaterial } from '../textures/crowd-material';
import { FOLK } from '../textures/folk-art';
import { createPosedDepthMaterial, type LampUniforms } from '../textures/surface-material';
import { repaint } from '../textures/surface-textures';
import { BODY_PARTS, BONES, buildBody, type Detail } from './body';
import { facing, postOf, type WorkedShip } from './grips';
import { lookOf } from './looks';
import { blend, createBones, figureOf, poseKey, solve, type Figure, type Grasp, type Triple } from './pose';

/** Até onde o corpo tem todos os detalhes, em metros, e a folga para trocar de volta. */
export const DETAIL_REACH = 40;
const DETAIL_SLACK = 1.15;
/** Onde uma pessoa, já menor que um pixel, some. */
const PERSON_FADE = [420, 600] as const;
/** Quem está em cima da câmera não tapa a vista. */
const CROWDING = [0.25, 0.5] as const;
/** Até onde as pessoas fazem sombra. */
const SHADOW_REACH = 30;
/** Segundos de uma pose a outra, e de um lugar a um posto distante. */
const POSE_FADE = 0.18;
const STEP_FADE = 0.4;
/** Céu que se vê de dentro de um cômodo. */
const INDOOR_SHADE = 0.95;

const MAX_PEOPLE = SHIP_SLOTS.length * Math.max(...Object.values(CREW_SIZE));
const ITEM_PART = BODY_PARTS.length;
/** Vértices de um corpo com todos os detalhes e do item mais pesado. */
const MOST_VERTICES = (350 + 120) * 3;
const ITEM_SCALE = 0.8;
const ITEM_TURN = new Quaternion().setFromEuler(new Euler(0.1, 0.5, 0));
const IN_PALM = new Vector3(0, -BONES.fore - 0.05, -0.05);

export interface CrewShip extends WorkedShip {
  readonly slot: ShipSlot;
  readonly object: Pick<Object3D, 'matrixWorld'>;
  readonly data: Pick<ShipUserData, 'parts' | 'ladders' | 'roomAt'>;
}

export interface CrewFrame {
  readonly mates: readonly MateState[];
  readonly shipAt: (slot: ShipSlot) => CrewShip | null;
  /** O navio em volta do qual há sombras, ou `null` sem elas. */
  readonly shaded: ShipSlot | null;
  /** Escadas de mão fora dos navios. */
  readonly ladders: readonly Ladder[];
  readonly eye: Readonly<Vec3>;
  readonly atmosphere: Pick<Atmosphere, 'night' | 'fogEnd'>;
  readonly t: number;
  readonly dt: number;
}

/** Alguém na tela, para os nomes e para o que mais precisa saber onde ele foi desenhado. */
export interface Person {
  readonly mate: MateState;
  /** Alto da cabeça e pés, no mundo. */
  readonly top: Vector3;
  readonly feet: Vector3;
  readonly room: Parameters<typeof zoneOf>[0];
  readonly distance: number;
  /** Quanto dele se vê, de 0 a 1. */
  readonly sight: number;
}

/** O que se guarda de cada um de um quadro ao outro. */
interface Memory {
  /** Espaço em que ele está: noutro, a passagem de uma pose a outra não se aplica. */
  space: ShipSlot | null;
  key: string;
  figure: Figure;
  from: Figure;
  /** Lugar e rumo em que foi desenhado e de onde vem. */
  readonly at: Vector3;
  yaw: number;
  readonly offset: Vector3;
  turn: number;
  /** De 0 a 1: quanto da passagem já foi, e em quantos segundos ela acontece. */
  progress: number;
  span: number;
  stride: number;
  detail: Detail;
}

const _turn = new Matrix4();
const wrap = (angle: number): number => mod(angle + Math.PI, 2 * Math.PI) - Math.PI;
const partOf = (row: number, part: string): string => `${row}:${part}`;

const templates = new Map<string, BufferGeometry>();
function template(key: string, build: () => BufferGeometry): BufferGeometry {
  let geometry = templates.get(key);
  if (!geometry) templates.set(key, (geometry = build()));
  return geometry;
}
const bodyOf = (ship: ShipSlot, seat: number, detail: Detail) => template(`${ship}/${seat}/${detail}`, () => buildBody(lookOf(ship, seat), detail));
const itemOf = (kind: ItemKind) =>
  template(kind, () => {
    const b = new MeshBuilder();
    buildItem(b, kind);
    return b.toGeometry().setAttribute(PART_ATTRIBUTE, new BufferAttribute(new Float32Array(b.vertexCount).fill(ITEM_PART), 1));
  });

/** Faz antes a textura e as malhas de quem pode aparecer: chegar alguém não trava o quadro. */
export function* prepareCrew(people: readonly Pick<MateState, 'ship' | 'seat'>[]): Generator<void> {
  repaint(FOLK);
  yield;
  for (const kind of ITEM_KINDS) itemOf(kind);
  for (const { ship, seat } of people) {
    bodyOf(ship, seat, 'near');
    bodyOf(ship, seat, 'far');
    yield;
  }
}

/** Luz das luminárias de um cômodo num ponto do navio, com a conta do shader: para onde ela está, com a força por comprimento. */
export function lampAt({ surfaceLamps, surfaceLampZones }: LampUniforms, room: Parameters<typeof zoneOf>[0], point: Readonly<Vec3>): Vector3 {
  const { x: first, y: count } = surfaceLampZones.value[zoneOf(room)];
  const sum = new Vector3();
  let strength = 0;
  for (const lamp of surfaceLamps.value.slice(first, first + count)) {
    const to = new Vector3(lamp.x - point.x, lamp.y - point.y, lamp.z - point.z);
    const d2 = to.lengthSq();
    const fade = Math.max(1 - d2 / lamp.w ** 2, 0);
    const force = (fade * fade) / (1 + 0.3 * d2);
    strength += force;
    sum.addScaledVector(to.normalize(), force);
  }
  return strength > 0 ? sum.normalize().multiplyScalar(strength) : sum.set(0, 0, 0);
}

/**
 * Os outros jogadores, com o que têm na mão, em 1 draw call. A malha acompanha os olhos da câmera, para a GPU só ver
 * coordenadas pequenas, e cada peça de cada um é uma linha da textura de poses.
 */
export class Crew extends Mesh<BufferGeometry> {
  /** Quem foi desenhado neste quadro. */
  people: readonly Person[] = [];
  /** Pontas dos pavios acesos nas mãos deles, no mundo. */
  fuses: readonly Vector3[] = [];
  private readonly poses: PartPoses;
  private readonly memories = new Map<number, Memory>();
  private readonly throws = new Map<number, number>();
  private readonly bones = createBones();
  private composition = '';

  constructor() {
    const poses = new PartPoses(Array.from({ length: MAX_PEOPLE }, (_, row) => [...BODY_PARTS, 'item'].map((part) => partOf(row, part))).flat());
    super(new BufferGeometry(), createCrowdMaterial(poses.texture));
    this.customDepthMaterial = createPosedDepthMaterial(poses.texture);
    this.poses = poses;
    this.name = 'crew';
    this.frustumCulled = false;
    this.receiveShadow = true;
    this.visible = false;
  }

  /** Alguém arremessou o que tinha na mão. */
  threw(seat: number, t: number): void {
    this.throws.set(seat, t);
  }

  /** Quem está num navio, como as portas dele precisam saber. */
  aboard(ship: ShipSlot): { x: number; y: number; z: number; running: boolean }[] {
    return this.people.flatMap(({ mate: { place } }) => (place?.ship === ship && place.posture !== 'ladder' ? [{ x: place.x, y: place.y, z: place.z, running: place.posture === 'run' }] : []));
  }

  update({ mates, shipAt, shaded, ladders, eye, atmosphere, t, dt }: CrewFrame): void {
    this.position.set(eye.x, eye.y, eye.z);
    const people: Person[] = [];
    const fuses: Vector3[] = [];
    const bodies: { mate: MateState; memory: Memory }[] = [];
    let nearest = Infinity;
    for (const mate of mates) {
      const { place } = mate;
      const ship = place && place.ship !== null ? shipAt(place.ship) : null;
      if (!place || (place.ship !== null && !ship) || bodies.length === MAX_PEOPLE) continue;
      const memory = this.pose(mate, ship, ladders, t, dt);
      const matrix = new Matrix4().makeRotationY(memory.yaw).setPosition(memory.at);
      if (ship) matrix.premultiply(ship.object.matrixWorld);
      const feet = new Vector3().setFromMatrixPosition(matrix);
      const distance = feet.distanceTo(eye);
      memory.detail = distance <= DETAIL_REACH * (memory.detail === 'near' ? DETAIL_SLACK : 1) ? 'near' : 'far';
      const sight = hullSight(atmosphere, distance) * (1 - smoothstep(...PERSON_FADE, distance)) * (distance > 3 ? 1 : smoothstep(...CROWDING, Math.hypot(feet.x - eye.x, feet.z - eye.z)));
      const room = ship && place.posture !== 'ladder' ? ship.data.roomAt(place) : null;
      solve(memory.figure, this.bones);
      const top = new Vector3(0, 0.36, 0).applyMatrix4(this.bones.head).applyMatrix4(matrix);
      people.push({ mate, top, feet, room, distance, sight });
      if (sight === 0) continue;
      nearest = place.ship === shaded ? Math.min(nearest, distance) : nearest;

      const row = bodies.length;
      bodies.push({ mate, memory });
      const chest = { x: memory.at.x, y: memory.at.y + 1.2, z: memory.at.z };
      const lamp = ship ? lampAt(ship.data.parts.lamps.uniforms, room, chest) : new Vector3();
      if (ship) lamp.applyMatrix4(_turn.extractRotation(ship.object.matrixWorld));
      const [x, y, z] = [matrix.elements[12] - eye.x, matrix.elements[13] - eye.y, matrix.elements[14] - eye.z];
      const near = matrix.clone().setPosition(x, y, z);
      const put = (part: string, local: Matrix4) => {
        const name = partOf(row, part);
        this.poses.move(name, local);
        this.poses.set(name, 'shade', room === null ? 0 : INDOOR_SHADE);
        this.poses.shine(name, lamp, sight);
      };
      for (const part of BODY_PARTS) put(part, new Matrix4().multiplyMatrices(near, this.bones[part]));
      if (!mate.item || memory.detail === 'far') continue;
      const palm = IN_PALM.clone().applyMatrix4(this.bones.foreR);
      const held = new Matrix4().compose(palm, ITEM_TURN, new Vector3().setScalar(ITEM_SCALE));
      put('item', new Matrix4().multiplyMatrices(near, held));
      this.poses.set(partOf(row, 'item'), 'slide', isMeat(mate.item) ? browningSlide(browning(mate.item)) : 0);
      if (isLit(mate.item)) fuses.push(BOMB_FUSE_TIP.clone().applyMatrix4(held).applyMatrix4(matrix));
    }
    for (const seat of this.memories.keys()) if (!mates.some((mate) => mate.seat === seat && mate.place)) this.memories.delete(seat);
    this.people = people;
    this.fuses = fuses;
    this.visible = bodies.length > 0;
    this.castShadow = nearest <= SHADOW_REACH;
    if (this.visible) this.compose(bodies);
  }

  /** Leva alguém ao próximo quadro: onde está, para onde se vira e em que pose. */
  private pose(mate: MateState, ship: CrewShip | null, worldLadders: readonly Ladder[], t: number, dt: number): Memory {
    const { seat, item } = mate;
    const place = mate.place!;
    const { posture } = place;
    const post = ship && (posture === 'walk' || posture === 'run') ? postOf(mate, ship, t) : null;
    const at = post ? post.stand : new Vector3(place.x, place.y, place.z);
    let yaw = post ? post.yaw : place.yaw;
    if (posture === 'ladder') {
      const away = ({ foot, top }: Ladder) => Math.hypot((foot.x + top.x) / 2 - place.x, (foot.z + top.z) / 2 - place.z);
      const [ladder] = [...(ship ? ship.data.ladders : worldLadders)].sort((a, b) => away(a) - away(b));
      if (ladder && away(ladder) < 2) yaw = facing({ x: -ladder.out.x, y: 0, z: -ladder.out.z });
    }
    const known = this.memories.get(seat);
    const memory: Memory = known ?? { space: place.ship, key: '', figure: null!, from: null!, at: at.clone(), yaw, offset: new Vector3(), turn: 0, progress: 1, span: POSE_FADE, stride: seat * 0.37, detail: 'far' };
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    // Quem trabalha anda com o que gira; de resto, com a velocidade que tem.
    const drift = post && known ? post.stand.clone().sub(memory.at).multiplyScalar(1 / Math.max(dt, 1e-3)).clampLength(0, 2) : null;
    const working = drift && memory.progress === 1 ? drift : new Vector3();
    const [vx, vz] = post ? [working.x, working.z] : [place.vx, place.vz];
    const [right, ahead] = [vx * cos - vz * sin, -vx * sin - vz * cos];
    memory.stride += Math.hypot(right, ahead) * dt;
    let work: Grasp | null = null;
    if (post) {
      const local = (p: Vector3): Triple => {
        const [dx, dy, dz] = [p.x - at.x, p.y - at.y, p.z - at.z];
        return [dx * cos - dz * sin, dy, dx * sin + dz * cos];
      };
      work = { kind: post.kind, handR: local(post.handR), handL: local(post.handL) };
    }
    const thrownAt = this.throws.get(seat);
    const goal = figureOf({ posture, right, up: place.vy, ahead, stride: memory.stride, lookYaw: wrap(place.yaw - yaw), pitch: place.pitch, work, item: item !== null, t: t + seat * 1.3, height: place.y, thrown: thrownAt === undefined ? Infinity : t - thrownAt });
    const key = poseKey({ posture, work });
    if (!known || place.ship !== memory.space) {
      memory.progress = 1;
      memory.space = place.ship;
    } else if (key !== memory.key) {
      memory.from = memory.figure;
      memory.offset.copy(memory.at).sub(at);
      memory.turn = wrap(memory.yaw - yaw);
      memory.progress = 0;
      memory.span = memory.offset.length() > 0.3 ? STEP_FADE : POSE_FADE;
      // Reapareceu longe: não há caminho a mostrar.
      if (memory.offset.length() > 3) memory.progress = 1;
    }
    memory.key = key;
    memory.progress = Math.min(memory.progress + dt / memory.span, 1);
    const k = smoothstep(0, 1, memory.progress);
    memory.figure = k < 1 ? blend(memory.from, goal, k) : goal;
    memory.at.copy(at).addScaledVector(memory.offset, 1 - k);
    memory.yaw = yaw + memory.turn * (1 - k);
    this.memories.set(seat, memory);
    return memory;
  }

  /** Junta as malhas de quem está na tela. Só quando muda quem está, o que tem na mão ou o detalhe. */
  private compose(bodies: readonly { readonly mate: MateState; readonly memory: Memory }[]): void {
    const held = (mate: MateState, detail: Detail) => (detail === 'near' && mate.item ? mate.item.kind : null);
    const composition = bodies.map(({ mate, memory: { detail } }) => `${mate.ship}/${mate.seat}/${detail}/${held(mate, detail)}`).join();
    if (composition === this.composition) return;
    this.composition = composition;
    const pieces = bodies.flatMap(({ mate, memory: { detail } }, row) => {
      const item = held(mate, detail);
      return [bodyOf(mate.ship, mate.seat, detail), ...(item ? [itemOf(item)] : [])].map((source) => ({ source, row }));
    });
    const { geometry } = this;
    for (const [name, { itemSize }] of Object.entries(pieces[0].source.attributes)) {
      if (!geometry.hasAttribute(name)) geometry.setAttribute(name, new BufferAttribute(new Float32Array(MAX_PEOPLE * MOST_VERTICES * itemSize), itemSize).setUsage(DynamicDrawUsage));
      const target = geometry.getAttribute(name) as BufferAttribute;
      let next = 0;
      for (const { source, row } of pieces) {
        const from = source.getAttribute(name).array;
        const shift = name === PART_ATTRIBUTE ? row * (BODY_PARTS.length + 1) : 0;
        for (let i = 0; i < from.length; i++) target.array[next + i] = from[i] + shift;
        next += from.length;
      }
      target.clearUpdateRanges();
      target.addUpdateRange(0, next);
      target.needsUpdate = true;
    }
    geometry.setDrawRange(0, pieces.reduce((sum, { source }) => sum + source.getAttribute('position').count, 0));
  }

  dispose(): void {
    this.geometry.dispose();
    this.poses.texture.dispose();
  }
}
