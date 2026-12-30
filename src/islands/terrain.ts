import {
  Float32BufferAttribute,
  Frustum,
  Group,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Matrix4,
  Mesh,
  Vector3,
  type MeshLambertMaterial,
  type PerspectiveCamera,
} from 'three';
import type { Atmosphere } from '../atmosphere/atmosphere';
import { clamp } from '../core/math';
import { surfPhase, surfSurge } from '../ocean/surf';
import { SUBMERGED_LAYER } from '../ocean/water-passes';
import type { IslandUniforms } from '../textures/island-textures';
import type { Island } from '../world/islands';
import { beachOf } from '../world/soil';
import type { Ground } from './ground';
import { pulseSlot } from './heat-glow';
import { PATCH_CELLS, ceilingAt, floorAt, soilStage } from './levels';
import type { Seen } from './loader';
import { PatchList, pickPatches, riseOver, type View } from './patches';
import { SheetTextures } from './sheet-textures';
import { islandSight } from './sight';
import { REGION_ORDER } from './soil-looks';
import { MAX_HOLES, PATCH_ATTRIBUTES, createTerrainMaterial, createTerrainUniforms } from './terrain-material';

/** Retalhos por quadro: o nível Alto pede uns 240. */
const MAX_PATCHES = 384;
const FLOATS = 4 * PATCH_ATTRIBUTES.length;
/** Triângulos de um retalho. */
export const PATCH_TRIANGLES = 2 * PATCH_CELLS ** 2;

/** Abaixo disto, a água cobre o terreno inteiro. */
const COVERED = -1;
/** No render submerso, só o que pode estar dentro d'água, até onde ela ainda deixa ver. */
const BED = { lowest: -12, highest: 1.5 } as const;

/** Níveis por segundo com que uma ilha muda de forma quando a folha chega atrasada, e quanto dela surge por segundo. */
const SETTLE = 1.5;
const EMERGE = 0.7;

/** Avanço e recuo da onda na praia: a cada 7 s, como as linhas de espuma. */
const WASH = { middle: 0.2, swing: 0.15 } as const;

/** Caixa em que o terreno some: a boca de uma gruta. */
export interface TerrainHole {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Rumo do comprimento, em radianos de bússola. */
  readonly heading: number;
  readonly width: number;
  readonly length: number;
  readonly height: number;
}

/** Uma ilha no quadro, entre um quadro e outro. */
interface Shown {
  readonly seen: Seen;
  floor: number;
  soil: number;
  sight: number;
  /** Quanto dela já surgiu: a que acaba de ficar pronta aparece aos poucos. */
  emerged: number;
  /** Forma em uso, na ordem de `FORMS`; -1 sem nenhuma. */
  size: number;
}

/** Retalho de células quadradas, com a diagonal de noroeste a sudeste, a mesma de `terrainAt`. */
function createPatch(): InstancedBufferGeometry {
  const side = PATCH_CELLS + 1;
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(Array.from({ length: side * side }, (_, i) => [i % side, 0, Math.floor(i / side)]).flat(), 3));
  const index: number[] = [];
  for (let j = 0; j < PATCH_CELLS; j++) {
    for (let i = 0; i < PATCH_CELLS; i++) {
      const nw = j * side + i;
      const [ne, sw, se] = [nw + 1, nw + side, nw + side + 1];
      index.push(nw, sw, se, nw, se, ne);
    }
  }
  geometry.setIndex(index);
  return geometry;
}

/** Retalhos instanciados: um draw call, seja qual for o número de ilhas. */
class PatchMesh extends Mesh<InstancedBufferGeometry, MeshLambertMaterial> {
  private readonly buffer = new InstancedInterleavedBuffer(new Float32Array(MAX_PATCHES * FLOATS), FLOATS);

  constructor(name: string, material: MeshLambertMaterial) {
    super(createPatch(), material);
    this.name = name;
    // Cada retalho já foi conferido, e a forma só existe na placa de vídeo.
    this.frustumCulled = false;
    PATCH_ATTRIBUTES.forEach((attribute, i) => this.geometry.setAttribute(attribute, new InterleavedBufferAttribute(this.buffer, 4, 4 * i)));
    this.geometry.instanceCount = 0;
  }

  /** Grava os retalhos; `origin` é a origem da malha. */
  fill({ count, relief, x, z, level }: PatchList, shown: readonly Shown[], origin: Vector3, eyeY: number): void {
    const data = this.buffer.array as Float32Array;
    for (let i = 0; i < count; i++) {
      const { seen, floor, soil, sight, size } = shown[relief[i]];
      const { island, forms } = seen;
      const { slot, ground } = forms[size]!;
      const { every, step, shiftX, shiftZ } = ground!;
      const [heights, soils] = SheetTextures.placeOf(size, slot);
      const at = i * FLOATS;
      data[at] = x[i];
      data[at + 1] = z[i];
      data[at + 2] = level[i];
      data[at + 3] = REGION_ORDER.indexOf(island.region) + (shiftX > 0 ? 4 : 0) + (shiftZ > 0 ? 8 : 0) + 16 * pulseSlot(island);
      data[at + 4] = ground!.x - origin.x;
      data[at + 5] = ground!.z - origin.z;
      data[at + 6] = step;
      data[at + 7] = riseOver(eyeY, island.height);
      data[at + 8] = every;
      data[at + 9] = heights;
      data[at + 10] = soils;
      data[at + 11] = sight;
      data[at + 12] = floor;
      data[at + 13] = soil;
      data[at + 14] = beachOf(island);
      data[at + 15] = ceilingAt(island, floor);
    }
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, count * FLOATS);
    this.buffer.needsUpdate = true;
    this.geometry.instanceCount = count;
    this.visible = count > 0;
  }
}

/**
 * O terreno de todas as ilhas à vista: uma malha no quadro e outra no render submerso, com os retalhos
 * escolhidos a cada quadro. A malha acompanha o olho, e a placa de vídeo só vê posições a partir dele.
 */
export class Terrain extends Group {
  /** A câmera está debaixo d'água: o fundo entra no quadro principal. */
  underwater = false;
  /** Até onde o fundo do mar aparece através da água, em metros do olho. */
  bedReach = 150;
  /** Células de `detail` vezes menos que a distância delas. */
  detail = 40;
  /** O marco do mapa e quanto dele aparece: ele não segue o alcance das outras ilhas nem a névoa. */
  landmark: { readonly island: Island; readonly sight: number } | null = null;
  readonly uniforms = createTerrainUniforms();
  readonly textures = new SheetTextures();
  private readonly surface: PatchMesh;
  private readonly bed: PatchMesh;
  private readonly patches = new PatchList(MAX_PATCHES);
  private readonly shown: readonly Shown[];
  private readonly onScreen: Shown[] = [];
  private readonly frustum = new Frustum();
  private readonly viewProjection = new Matrix4();
  private snap = true;

  constructor(seen: readonly Seen[], islands: IslandUniforms) {
    super();
    this.name = 'terrain';
    this.shown = seen.map((one) => ({ seen: one, floor: 5, soil: 2, sight: 0, emerged: 0, size: -1 }));
    const material = createTerrainMaterial({ ...this.uniforms, ...this.textures.uniforms }, islands);
    this.surface = new PatchMesh('ground', material);
    this.surface.receiveShadow = true;
    this.bed = new PatchMesh('seabed', material);
    this.bed.layers.set(SUBMERGED_LAYER);
    this.add(this.surface, this.bed);
  }

  /** Ilhas desenhadas no último quadro. */
  get count(): number {
    return this.onScreen.length;
  }

  /** Quanto se vê de uma ilha no último quadro, de 0 a 1. */
  sightOf(island: Island): number {
    return this.shown.find(({ seen }) => seen.island === island)?.sight ?? 0;
  }

  /** O próximo quadro mostra tudo já no lugar, sem transição: no começo e nos saltos. */
  jump(): void {
    this.snap = true;
  }

  /** Abre os furos das grutas, até `MAX_HOLES`, dos mais próximos do olho para os mais distantes. */
  setHoles(holes: readonly TerrainHole[]): void {
    const { terrainHoles, terrainHoleSides, terrainHoleCount } = this.uniforms;
    terrainHoleCount.value = Math.min(holes.length, MAX_HOLES);
    for (let i = 0; i < terrainHoleCount.value; i++) {
      const { x, y, z, heading, width, length, height } = holes[i];
      terrainHoles.value[i].set(x - this.position.x, y, z - this.position.z, height / 2);
      terrainHoleSides.value[i].set(width / 2, length / 2, Math.sin(heading), Math.cos(heading));
    }
  }

  /** Escolhe os retalhos do quadro. Chamar com a câmera já no lugar. */
  update(camera: PerspectiveCamera, atmosphere: Atmosphere, t: number, dt: number): void {
    camera.updateMatrixWorld();
    const eye = camera.position;
    this.moveTo(Math.round(eye.x), Math.round(eye.z));
    this.uniforms.terrainEye.value.copy(eye).sub(this.position);
    this.uniforms.terrainDetail.value = this.detail;
    this.uniforms.terrainWash.value = washAt(t);
    this.settle(atmosphere, eye.y, dt);

    this.frustum.setFromProjectionMatrix(this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.pick(this.surface, { frustum: this.frustum, eye, detail: this.detail, farthest: atmosphere.fogEnd, lowest: this.underwater ? -Infinity : COVERED, highest: Infinity });
    this.pick(this.bed, { frustum: this.frustum, eye, detail: this.detail, farthest: Math.min(this.bedReach, atmosphere.fogEnd), ...BED });
  }

  dispose(): void {
    this.textures.dispose();
    this.surface.geometry.dispose();
    this.bed.geometry.dispose();
    this.surface.material.dispose();
  }

  /** Leva a origem da malha para junto do olho, e os furos com ela. */
  private moveTo(x: number, z: number): void {
    const [dx, dz] = [this.position.x - x, this.position.z - z];
    this.position.set(x, 0, z);
    for (const hole of this.uniforms.terrainHoles.value) {
      hole.x += dx;
      hole.z += dz;
    }
  }

  /** Metros do olho até a ilha: até a costa ou, de dentro da água, até a beira do baixio dela. */
  private awayOf({ island, away }: Seen): number {
    return this.underwater ? Math.max(0, away - island.shoal) : away;
  }

  private pick(mesh: PatchMesh, view: View): void {
    this.patches.count = 0;
    this.onScreen.forEach(({ seen, floor, size }, i) => {
      // O fundo do mar em volta do marco segue o limite de todos.
      const farthest = mesh === this.surface && this.landmark?.island === seen.island ? Infinity : view.farthest;
      if (this.awayOf(seen) < farthest) pickPatches(i, { ground: seen.forms[size]!.ground!, height: seen.island.height, floor, ceiling: ceilingAt(seen.island, floor) }, farthest === view.farthest ? view : { ...view, farthest }, this.patches);
    });
    mesh.fill(this.patches, this.onScreen, this.position, view.eye.y);
  }

  /** Decide que ilhas aparecem, com que forma e em que nível, e as leva até lá aos poucos. */
  private settle(atmosphere: Atmosphere, eyeY: number, dt: number): void {
    this.onScreen.length = 0;
    for (const one of this.shown) {
      const { seen } = one;
      const visible = this.landmark?.island === seen.island ? this.landmark.sight : islandSight(seen.island, this.awayOf(seen), atmosphere, eyeY);
      if (!this.fit(one, dt) || visible === 0) {
        one.sight = one.emerged = 0;
        continue;
      }
      one.emerged = this.snap ? 1 : Math.min(1, one.emerged + EMERGE * dt);
      one.sight = visible * one.emerged;
      this.onScreen.push(one);
    }
    this.onScreen.sort((a, b) => a.seen.away - b.seen.away);
    this.snap = false;
  }

  /** Nível e forma de uma ilha. A mais simples que sirva ao nível em que ela está; sem nenhuma pronta, `false`. */
  private fit(one: Shown, dt: number): boolean {
    const { island, away, forms } = one.seen;
    const ready = (size: number): Ground | null => forms[size]?.ground ?? null;
    const best = ready(0) ?? ready(1) ?? ready(2);
    if (!best) {
      one.size = -1;
      return false;
    }
    const finest = best.finest;
    const jump = this.snap || one.size < 0 ? Infinity : SETTLE * dt;
    const toward = (from: number, to: number): number => from + clamp(to - from, -jump, jump);
    const goal = Math.max(floorAt(island, away), finest);
    one.floor = Math.max(toward(one.floor, goal), finest);
    one.soil = Math.max(toward(one.soil, soilStage(island, goal)), stageOf(finest));
    one.size = 0;
    for (const size of [2, 1, 0]) {
      const ground = ready(size);
      if (!ground || ground.finest > Math.min(one.floor, goal) || stageOf(ground.finest) > one.soil) continue;
      one.size = size;
      break;
    }
    return true;
  }
}

/** Finura do solo que uma forma guarda, pelo nível dos nós dela. */
const stageOf = (finest: number): number => Math.max(0, finest - 2);

/** Até onde a onda molha a praia no instante `t`, em metros acima do mar. */
export const washAt = (t: number): number => WASH.middle + WASH.swing * surfSurge(surfPhase(t));

