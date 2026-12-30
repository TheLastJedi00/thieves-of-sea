import type { PerspectiveCamera } from 'three';
import { smoothstep } from '../core/math';
import { GAITS, animalsAt, footing, settling, type AnimalKind, type AnimalPose, type Asleep, type Walker } from '../world/animals';
import type { Island } from '../world/islands';
import { LAND } from '../world/land';
import type { RegionId } from '../world/map';
import { SHYNESS, scaredPose, seaward, stepScare, type Scare } from '../world/shy';
import { SOLIDS } from '../world/solids';
import { WorkQueue } from '../world/work-queue';
import type { AnimalModelName } from './animal-models';
import { packTint, type Flora, type Garden, type Instances } from './flora';

/** Até onde se vê cada animal, em metros. */
const SEEN: Readonly<Record<AnimalKind, number>> = { gull: 400, crab: 120, pig: 120, hen: 120, fish: 120, lizard: 120, frigate: 500, bat: 160, cormorant: 220, seal: 200 };
const FARTHEST = Math.max(...Object.values(SEEN));

/** Os que têm duas formas: até onde vai a de perto, em metros, e quanto o corpo baixa ao deitar, com as patas no chão. */
interface TwoForms {
  readonly near: number;
  readonly drop: number;
  /** Tamanho do menor e o que o maior tem a mais. */
  readonly size: readonly [least: number, more: number];
  readonly models: readonly [near: AnimalModelName, middle: AnimalModelName];
  readonly tints?: readonly number[];
  /** Quanto a cabeça desce, em partes do que o shader daria. */
  readonly bow?: number;
}
/** Penas ruiva, branca, parda e preta. */
const HENS = [packTint(1, 1, 1), packTint(1.35, 1.6, 1.95), packTint(0.8, 0.72, 0.65), packTint(1.1, 1.15, 1.1)];
const TWO_FORMS: Readonly<Partial<Record<AnimalKind, TwoForms>>> = {
  pig: { near: 40, drop: 0.22, size: [0.9, 0.25], models: ['pigNear', 'pigMiddle'] },
  hen: { near: 26, drop: 0.115, size: [0.95, 0.25], models: ['henNear', 'henMiddle'], tints: HENS },
  lizard: { near: 24, drop: 0.02, size: [0.75, 0.6], models: ['lizardNear', 'lizardMiddle'] },
  seal: { near: 45, drop: 0, size: [0.85, 0.3], models: ['sealNear', 'sealMiddle'], bow: 0.5 },
};
/** Os de uma forma só, na malha média. O cardume alterna dois peixes. */
const ONE_FORM: Readonly<Partial<Record<AnimalKind, { readonly model: AnimalModelName; readonly size: TwoForms['size'] }>>> = {
  gull: { model: 'gull', size: [0.95, 0.15] },
  crab: { model: 'crab', size: [0.8, 0.4] },
  frigate: { model: 'frigate', size: [0.95, 0.15] },
  bat: { model: 'bat', size: [0.85, 0.3] },
  cormorant: { model: 'cormorant', size: [0.95, 0.2] },
};
/** Cor de um animal num mar em que ele é diferente. */
const REGION_TINTS: Readonly<Partial<Record<RegionId, Partial<Record<AnimalKind, readonly [number, number, number]>>>>> = {
  // Caranguejo cor de brasa, que se vê na areia preta, e peixes escuros.
  embers: { crab: [1.3, 1.15, 0.55], fish: [0.42, 0.36, 0.46] },
};
const PLAIN = [1, 1, 1] as const;
const swims = (kind: AnimalKind): boolean => kind === 'fish';
/** Parte de cada malha que os animais podem tomar das plantas. */
const SHARE = 0.25;
/** Os animais de uma ilha acham o lugar deles quando o olho chega a isto da costa, em metros, e nisto por quadro, em ms. */
const SETTLE_AT = 600;
const BUDGET = 0.5;

/** Quantos animais estão em cada forma, no quadro atual. */
export interface FaunaCount {
  large: number;
  small: number;
  wet: number;
}

/** Põe os animais das ilhas próximas nas malhas das plantas, a cada quadro. Chamar depois de `flora.update`. */
export class Fauna {
  readonly shown: FaunaCount = { large: 0, small: 0, wet: 0 };
  /** Se dormem: pelo relógio, ou conforme a hora imposta. */
  asleep: Asleep = 'clock';
  private readonly queue = new WorkQueue<Island>(() => performance.now());
  private readonly housed = new WeakSet<Island>();
  /** Quem fugiu de perto do olho, por ilha e pelo número do animal: é só deste cliente. */
  private readonly scares = new Map<Island, Map<number, Scare>>();
  private readonly footings = new WeakMap<Island, ReturnType<typeof footing>>();
  private readonly flora: Flora;

  constructor(flora: Flora) {
    this.flora = flora;
  }

  /** Guarda nas malhas o lugar dos animais por perto. Chamar antes de `flora.update`. */
  reserve(gardens: readonly Garden[]): void {
    let [walkers, others, fish] = [0, 0, 0];
    for (const { island, away } of gardens) {
      if (away > SETTLE_AT || !island.animals) continue;
      if (!this.housed.has(island) && !this.queue.has(island)) this.queue.add(island, settling(island), away, () => void this.housed.add(island));
      if (away > FARTHEST) continue;
      for (const { kind, count } of island.animals) {
        if (away > SEEN[kind]) continue;
        if (swims(kind)) fish += count;
        else others += count;
        if (TWO_FORMS[kind]) walkers += count;
      }
    }
    this.queue.run(BUDGET);
    const { reserved, limits, wetRoom } = this.flora;
    reserved.large = Math.min(walkers, Math.floor(limits.large * SHARE));
    reserved.small = Math.min(others, Math.floor(limits.small * SHARE));
    reserved.wet = Math.min(fish, Math.floor(wetRoom / 2));
  }

  /** Põe cada animal no lugar em que está no instante `t` do relógio do mar. Os ariscos fogem do olho, em `dt` segundos. */
  update(camera: PerspectiveCamera, gardens: readonly Garden[], t: number, sightOf: (island: Island) => number, dt = 0): void {
    const { flora, shown } = this;
    const { x: ex, y: ey, z: ez } = camera.position;
    const meshes = { large: flora.large, small: flora.small, wet: flora.wet };
    for (const mesh of Object.values(meshes)) mesh.count = mesh.fixed;
    for (const { island, away } of gardens) {
      if (away > FARTHEST || !this.housed.has(island)) {
        this.scares.delete(island);
        continue;
      }
      const sight = sightOf(island);
      if (sight <= 0) continue;
      const tints = REGION_TINTS[island.region];
      for (const placed of animalsAt(island, t, this.asleep)) {
        if (placed.hidden) continue;
        const pose = this.startle(island, placed, camera, dt);
        const { kind, own } = pose;
        const distance = Math.hypot(pose.x - ex, pose.y - ey, pose.z - ez);
        const seen = swims(kind) ? Math.min(SEEN.fish, flora.bedReach) : SEEN[kind];
        if (distance > seen) continue;
        const put = (mesh: Instances, room: number, model: AnimalModelName, from: number, to: number, size: number, tint: number, drop = 0): void => {
          if (mesh.count - mesh.fixed >= room) return;
          mesh.put(pose.x - flora.position.x, pose.y - drop, pose.z - flora.position.z, pose.heading % (2 * Math.PI), size, flora.book.placeOf(model), from, to, tint, sight, pose.beat % (2 * Math.PI));
          // O corvo-marinho abre as asas para secar; as outras aves as fecham quando pousam.
          if (kind === 'cormorant') mesh.pose(pose.roll, pose.effort, 0, 1 - pose.graze, 0);
          else mesh.pose(pose.roll, pose.effort, pose.graze * (TWO_FORMS[kind]?.bow ?? 1), kind === 'gull' || kind === 'frigate' ? pose.rest : 0, pose.pitch);
        };
        const { reserved } = flora;
        const light = 0.88 + 0.24 * own;
        const [r, g, b] = tints?.[kind] ?? PLAIN;
        const colored = packTint(r * light, g * light, b * light);
        const two = TWO_FORMS[kind];
        const one = ONE_FORM[kind];
        if (two) {
          const { near, models } = two;
          const size = two.size[0] + two.size[1] * own;
          const tint = two.tints ? two.tints[pose.id % two.tints.length] : colored;
          const drop = size * two.drop * smoothstep(0, 1, pose.rest);
          if (distance < near) put(meshes.large, reserved.large, models[0], 0, near, size, tint, drop);
          if (distance > near - 10) put(meshes.small, reserved.small, models[1], near, -seen, size, tint, drop);
        } else if (one) put(meshes.small, reserved.small, one.model, 0, -seen, one.size[0] + one.size[1] * own, colored);
        else put(meshes.wet, reserved.wet, pose.id % 16 < 8 ? 'reefFish' : 'slimFish', 0, -seen, 0.8 + 0.4 * own, colored);
      }
    }
    for (const [name, mesh] of Object.entries(meshes) as [keyof FaunaCount, Instances][]) {
      shown[name] = mesh.count - mesh.fixed;
      mesh.upload(mesh.fixed);
    }
  }

  /** A pose de um bicho arisco com alguém por perto; os outros ficam como estão. */
  private startle(island: Island, pose: AnimalPose, { position }: PerspectiveCamera, dt: number): AnimalPose {
    const shyness = SHYNESS[pose.kind];
    if (!shyness) return pose;
    let scares = this.scares.get(island);
    const scare = scares?.get(pose.id) ?? null;
    if (!scare && Math.hypot(pose.x - position.x, pose.z - position.z) > shyness.near) return pose;
    let canStand = this.footings.get(island);
    if (!canStand) this.footings.set(island, (canStand = footing(island, LAND, SOLIDS)));
    const afloat = shyness.afloat !== undefined;
    const gait = afloat ? { ...GAITS[pose.kind as Walker], lowest: -Infinity } : GAITS[pose.kind as Walker];
    const next = stepScare(scare, pose, [position], dt, shyness, (x, z) => canStand(x, z, gait), afloat ? (x, z) => seaward(x, z, LAND.terrainAt) : undefined);
    if (!next) {
      scares?.delete(pose.id);
      return pose;
    }
    if (!scares) this.scares.set(island, (scares = new Map()));
    scares.set(pose.id, next);
    return scaredPose(pose, next, gait.body, shyness, LAND.terrainAt);
  }
}
