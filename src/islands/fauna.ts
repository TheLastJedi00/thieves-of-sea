import type { PerspectiveCamera } from 'three';
import { smoothstep } from '../core/math';
import { animalsAt, settling, type AnimalKind, type Asleep } from '../world/animals';
import type { Island } from '../world/islands';
import { WorkQueue } from '../world/work-queue';
import type { AnimalModelName } from './animal-models';
import { packTint, type Flora, type Garden, type Instances } from './flora';

/** Até onde se vê cada animal, e até onde o porco e a galinha têm a forma de perto, em metros. */
const SEEN: Readonly<Record<AnimalKind, number>> = { gull: 400, crab: 120, pig: 120, hen: 120, fish: 120 };
const NEAR = { pig: 40, hen: 26 } as const;
/** Quanto o corpo baixa ao deitar: as patas somem no chão. */
const DROP = { pig: 0.22, hen: 0.115 } as const;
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
      if (away > SEEN.gull) continue;
      for (const { kind, count } of island.animals) {
        if (kind === 'fish') fish += away < SEEN.fish ? count : 0;
        else if (kind === 'gull') others += count;
        else if (away < SEEN[kind]) {
          others += count;
          if (kind !== 'crab') walkers += count;
        }
      }
    }
    this.queue.run(BUDGET);
    const { reserved, limits, wetRoom } = this.flora;
    reserved.large = Math.min(walkers, Math.floor(limits.large * SHARE));
    reserved.small = Math.min(others, Math.floor(limits.small * SHARE));
    reserved.wet = Math.min(fish, Math.floor(wetRoom / 2));
  }

  /** Põe cada animal no lugar em que está no instante `t` do relógio do mar. */
  update(camera: PerspectiveCamera, gardens: readonly Garden[], t: number, sightOf: (island: Island) => number): void {
    const { flora, shown } = this;
    const { x: ex, y: ey, z: ez } = camera.position;
    const meshes = { large: flora.large, small: flora.small, wet: flora.wet };
    for (const mesh of Object.values(meshes)) mesh.count = mesh.fixed;
    for (const { island, away } of gardens) {
      if (away > SEEN.gull || !this.housed.has(island)) continue;
      const sight = sightOf(island);
      if (sight <= 0) continue;
      for (const pose of animalsAt(island, t, this.asleep)) {
        const { kind, own } = pose;
        const distance = Math.hypot(pose.x - ex, pose.y - ey, pose.z - ez);
        const seen = kind === 'fish' ? Math.min(SEEN.fish, flora.bedReach) : SEEN[kind];
        if (distance > seen) continue;
        const put = (mesh: Instances, room: number, model: AnimalModelName, from: number, to: number, size: number, tint: number, drop = 0): void => {
          if (mesh.count - mesh.fixed >= room) return;
          mesh.put(pose.x - flora.position.x, pose.y - drop, pose.z - flora.position.z, pose.heading % (2 * Math.PI), size, flora.book.placeOf(model), from, to, tint, sight, pose.beat % (2 * Math.PI));
          mesh.pose(pose.roll, pose.effort, pose.graze, kind === 'gull' ? pose.rest : 0, pose.pitch);
        };
        const { reserved } = flora;
        const light = 0.88 + 0.24 * own;
        if (kind === 'pig' || kind === 'hen') {
          const near = NEAR[kind];
          const size = (kind === 'pig' ? 0.9 : 0.95) + 0.25 * own;
          const tint = kind === 'pig' ? packTint(light, light, light) : HENS[pose.id % HENS.length];
          const drop = size * DROP[kind] * smoothstep(0, 1, pose.rest);
          if (distance < near) put(meshes.large, reserved.large, `${kind}Near`, 0, near, size, tint, drop);
          if (distance > near - 10) put(meshes.small, reserved.small, `${kind}Middle`, near, -seen, size, tint, drop);
        } else if (kind === 'fish') {
          put(meshes.wet, reserved.wet, pose.id % 16 < 8 ? 'reefFish' : 'slimFish', 0, -seen, 0.8 + 0.4 * own, packTint(light, light, light));
        } else put(meshes.small, reserved.small, kind, 0, -seen, kind === 'gull' ? 0.95 + 0.15 * own : 0.8 + 0.4 * own, packTint(light, light, light));
      }
    }
    for (const [name, mesh] of Object.entries(meshes) as [keyof FaunaCount, Instances][]) {
      shown[name] = mesh.count - mesh.fixed;
      mesh.upload(mesh.fixed);
    }
  }
}

/** Penas ruiva, branca, parda e preta. */
const HENS = [packTint(1, 1, 1), packTint(1.35, 1.6, 1.95), packTint(0.8, 0.72, 0.65), packTint(1.1, 1.15, 1.1)];
