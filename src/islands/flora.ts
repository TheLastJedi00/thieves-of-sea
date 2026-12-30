import {
  Float32BufferAttribute,
  Frustum,
  Group,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Vector3,
  type MeshLambertMaterial,
} from 'three';
import type { InstanceLimits } from '../atmosphere/quality';
import { clamp } from '../core/math';
import { SUBMERGED_LAYER } from '../ocean/water-passes';
import type { IslandUniforms } from '../textures/island-textures';
import { windStrength, type Wind } from '../sea/wind';
import type { SeaMix } from '../sea/waves';
import type { Island } from '../world/islands';
import type { RegionId } from '../world/map';
import { PLANT_KINDS, plantsOf, type Plants } from '../world/plants';
import { lot, seedOf } from '../world/random';
import { SOIL_KINDS } from '../world/soil';
import { ANIMAL_MODELS } from './animal-models';
import { CARD_ATTRIBUTES, FLORA_ATTRIBUTES, SWAP, TINT_RANGE, createFloraMaterial, createFloraUniforms } from './flora-material';
import { MODEL_QUADS, ModelBook, type ModelSize } from './models';
import { CANOPY_RANGE } from './patches';
import { gridOf, roleOf } from './plant-cells';
import { PLANT_FORMS, PLANT_MODELS } from './plant-models';
import { swayClock } from './sway';
import { CLIFF_CODE, KINDS_PER_REGION, REGION_ORDER, soilLooks } from './soil-looks';

/** Todos os modelos de plantas, pedras e animais. */
export const createModelBook = () => new ModelBook({ ...PLANT_MODELS, ...ANIMAL_MODELS });

/** Instâncias que o buffer de cada malha comporta: as do nível Alto. */
const CAPACITY: InstanceLimits = { large: 250, small: 1000, card: 5000 };
/** Parte da malha média que pode estar no render submerso. */
const WET_SHARE = 0.2;
/** Parte da malha média que arbustos, samambaias e pedras podem tomar das árvores. */
const LOW_SHARE = 0.65;

/** A lista só é refeita quando o olho anda isto, em metros, ou gira isto, em radianos. */
const MOVED = 2;
const TURNED = (5 * Math.PI) / 180;
/** Folga da vista, em graus de abertura, para nada faltar entre uma lista e outra. */
const WIDER = 14;
/** Quanto o alcance de um modelo cresce por lista, em metros: encolher é na hora, para caber. */
const GROWTH = 4;
/** Variação de quanto se vê da ilha que já pede lista nova. */
const SIGHT_STEP = 0.04;

/** Contagem por distância, em faixas de 2 m: diz até onde vai cada modelo sem ordenar nada. */
const BAND = 2;
const BANDS = Math.ceil(CANOPY_RANGE[1] / BAND) + 1;

function createQuads(size: ModelSize): InstancedBufferGeometry {
  const quads = MODEL_QUADS[size];
  const geometry = new InstancedBufferGeometry();
  // Só o número do vértice: o lugar dele está na textura dos modelos.
  geometry.setAttribute('position', new Float32BufferAttribute(Array.from({ length: 4 * quads }, (_, i) => [i, 0, 0]).flat(), 3));
  geometry.setIndex(Array.from({ length: quads }, (_, q) => [0, 1, 2, 0, 2, 3].map((k) => 4 * q + k)).flat());
  return geometry;
}

/** Uma malha instanciada: as plantas primeiro, refeitas de vez em quando, e os animais depois, a cada quadro. */
export class Instances extends Mesh<InstancedBufferGeometry, MeshLambertMaterial> {
  readonly data: Float32Array;
  /** Números por instância. */
  readonly stride: number;
  count = 0;
  /** As primeiras, das plantas: ficam até a próxima lista. */
  fixed = 0;
  private readonly buffer: InstancedInterleavedBuffer;

  constructor(name: string, size: ModelSize, readonly capacity: number, material: MeshLambertMaterial) {
    super(createQuads(size), material);
    this.name = name;
    // As células já foram conferidas, e a forma só existe na placa de vídeo.
    this.frustumCulled = false;
    const attributes = size === 'card' ? FLORA_ATTRIBUTES.slice(0, CARD_ATTRIBUTES) : FLORA_ATTRIBUTES;
    this.stride = 4 * attributes.length;
    this.data = new Float32Array(capacity * this.stride);
    this.buffer = new InstancedInterleavedBuffer(this.data, this.stride);
    attributes.forEach((attribute, i) => this.geometry.setAttribute(attribute, new InterleavedBufferAttribute(this.buffer, 4, 4 * i)));
    this.show();
  }

  put(x: number, y: number, z: number, turn: number, size: number, model: number, from: number, to: number, tint: number, sight: number, phase: number): void {
    if (this.count === this.capacity) return;
    const { data, stride } = this;
    const end = (this.count + 1) * stride;
    let at = this.count++ * stride;
    data[at++] = x;
    data[at++] = y;
    data[at++] = z;
    data[at++] = turn;
    data[at++] = size;
    data[at++] = model;
    data[at++] = from;
    data[at++] = to;
    data[at++] = tint;
    data[at++] = sight;
    data[at++] = phase;
    data.fill(0, at, end);
  }

  /** Pose da última instância posta: tombo, força da passada, cabeça, asas e inclinação. */
  pose(roll: number, effort: number, graze: number, fold: number, pitch: number): void {
    this.data.set([roll, effort, graze, fold, pitch], this.count * this.stride - 5);
  }

  /** Manda à placa de vídeo o que mudou da instância `from` em diante. */
  upload(from = 0): void {
    if (this.count > from) {
      // Uma faixa só: a malha fora da vista não vai à placa, e as faixas se somariam a cada quadro.
      const { buffer, stride } = this;
      const start = Math.min(from * stride, ...buffer.updateRanges.map((range) => range.start));
      const end = Math.max(this.count * stride, ...buffer.updateRanges.map((range) => range.start + range.count));
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(start, end - start);
      buffer.needsUpdate = true;
    }
    this.show();
  }

  private show(): void {
    this.geometry.instanceCount = this.count;
    this.visible = this.count > 0;
  }
}

/** Tinta em 24 bits, num número só. */
export const packTint = (r: number, g: number, b: number): number => {
  const bits = (v: number): number => Math.round((clamp(v, 0, TINT_RANGE) * 255) / TINT_RANGE);
  return bits(r) + 256 * bits(g) + 65536 * bits(b);
};

/** Uma ilha com plantas à vista. */
export interface Garden {
  readonly island: Island;
  /** Distância do olho à costa, em metros. */
  readonly away: number;
}

/** Aparência de cada planta de uma ilha, sorteada uma vez. */
interface Looks {
  readonly tint: Float64Array;
  readonly phase: Float32Array;
}

/**
 * Plantas e pedras das ilhas à vista, em três malhas por tamanho: um draw call cada, seja qual for a variedade.
 * De perto ao longe, uma árvore passa de `large` a `small` e a `card`, em pontilhado, e além de 1.000 m a copa é
 * o próprio terreno. O que está debaixo d'água fica numa quarta malha, no render submerso.
 */
export class Flora extends Group {
  readonly uniforms = createFloraUniforms();
  readonly book = createModelBook();
  readonly large: Instances;
  readonly small: Instances;
  readonly card: Instances;
  readonly wet: Instances;
  /** Teto de cada malha e até onde vão o modelo de perto e o médio, em metros. */
  limits: InstanceLimits = CAPACITY;
  reach: { readonly large: number; readonly small: number } = { large: 90, small: 240 };
  /** Até onde se vê através da água. */
  bedReach = 150;
  /** Lugares guardados para os animais. */
  readonly reserved = { large: 0, small: 0, wet: 0 };
  /** Quantas listas já foram feitas. */
  builds = 0;
  /** Até onde vai cada modelo na lista atual. */
  readonly shown = { large: 0, small: 0, low: 0, blade: 0 };

  private readonly rocks: Readonly<Record<RegionId, readonly [number, number, number]>>;
  private readonly cliffs: readonly [number, number, number];
  /** Lugar de cada modelo no livro, por espécie. */
  private readonly places = PLANT_KINDS.map((kind) => PLANT_FORMS[kind].models.map((name) => this.book.placeOf(name)));
  private readonly looks = new WeakMap<Island, Looks>();
  private readonly eye = new Vector3(Infinity, 0, 0);
  private readonly ahead = new Vector3();
  private readonly facing = new Vector3();
  private readonly lens = new PerspectiveCamera();
  private readonly frustum = new Frustum();
  private readonly viewProjection = new Matrix4();
  private readonly sights = new Map<Island, number>();
  private readonly listed: { island: Island; sight: number }[] = [];
  private readonly trees = new Uint32Array(BANDS);
  private readonly lows = new Uint32Array(BANDS);
  private readonly blades = new Uint32Array(BANDS);
  private stale = true;
  private snap = true;
  private built = '';

  constructor(islands: IslandUniforms) {
    super();
    this.name = 'flora';
    const uniforms = { ...this.uniforms, islandModels: { value: this.book.texture } };
    const [solid, flat] = [createFloraMaterial(uniforms, islands, false), createFloraMaterial(uniforms, islands, true)];
    this.large = new Instances('large', 'large', CAPACITY.large, solid);
    this.small = new Instances('small', 'small', CAPACITY.small, solid);
    this.card = new Instances('card', 'card', CAPACITY.card, flat);
    this.wet = new Instances('wet', 'small', Math.ceil(CAPACITY.small * WET_SHARE), solid);
    this.wet.layers.set(SUBMERGED_LAYER);
    this.add(this.large, this.small, this.card, this.wet);
    // A pedra solta tem a cor da rocha do terreno, tirada da mesma textura.
    const looks = soilLooks();
    const tintOf = (code: number): readonly [number, number, number] => {
      const soil = looks[code];
      const mean = islands.islandLayers.value[soil.w];
      return [soil.x / mean.x, soil.y / mean.y, soil.z / mean.z];
    };
    this.rocks = Object.fromEntries(REGION_ORDER.map((region, i) => [region, tintOf(i * KINDS_PER_REGION + SOIL_KINDS[region].indexOf('rock'))])) as unknown as Flora['rocks'];
    // As camadas pintadas clareiam a parede; o bloco que caiu dela acompanha.
    this.cliffs = tintOf(CLIFF_CODE).map((c) => 1.35 * c) as unknown as Flora['cliffs'];
  }

  /** Quantas instâncias cabem no render submerso. */
  get wetRoom(): number {
    return Math.floor(this.limits.small * WET_SHARE);
  }

  /** Com a câmera debaixo d'água, o que está nela entra também no quadro principal. */
  set underwater(on: boolean) {
    if (on) this.wet.layers.enable(0);
    else this.wet.layers.set(SUBMERGED_LAYER);
  }

  /** O próximo quadro já mostra tudo no alcance final: no começo e nos saltos. */
  jump(): void {
    this.snap = this.stale = true;
  }

  /** Refaz as listas, se o olho saiu do lugar. `sightOf` diz quanto se vê de cada ilha. */
  update(camera: PerspectiveCamera, gardens: readonly Garden[], sightOf: (island: Island) => number): boolean {
    this.listed.length = 0;
    for (const { island, away } of gardens) {
      if (away > CANOPY_RANGE[1] || !island.plants) continue;
      const sight = sightOf(island);
      if (sight > 0) this.listed.push({ island, sight });
      const known = this.sights.get(island) ?? 0;
      if (Math.abs(known - sight) > SIGHT_STEP || (known > 0) !== (sight > 0) || (known < 1) !== (sight < 1)) this.stale = true;
    }
    camera.getWorldDirection(this.facing);
    const settings = `${camera.fov} ${camera.aspect} ${this.reach.large} ${this.reach.small} ${this.limits.large} ${this.bedReach} ${this.reserved.large} ${this.reserved.small} ${this.reserved.wet}`;
    const isStale = this.stale || settings !== this.built || camera.position.distanceTo(this.eye) > MOVED || this.facing.angleTo(this.ahead) > TURNED;
    if (isStale) {
      this.built = settings;
      this.rebuild(camera);
    }
    this.uniforms.floraEye.value.copy(camera.position).sub(this.position);
    return isStale;
  }

  /** O vento que balança as plantas: o do lugar do olho, no instante `t` do relógio do mar. */
  blow({ dirX, dirZ }: Wind, mix: SeaMix, t: number): void {
    const force = windStrength(mix);
    this.uniforms.floraWind.value.set(dirX * force, dirZ * force, swayClock(t));
  }

  dispose(): void {
    this.book.texture.dispose();
    for (const mesh of [this.large, this.small, this.card, this.wet]) mesh.geometry.dispose();
    this.large.material.dispose();
    this.card.material.dispose();
  }

  private rebuild(camera: PerspectiveCamera): void {
    this.builds++;
    this.stale = false;
    this.eye.copy(camera.position);
    this.ahead.copy(this.facing);
    // A malha acompanha o olho: a placa de vídeo só vê posições pequenas.
    this.position.set(Math.round(this.eye.x), 0, Math.round(this.eye.z));
    this.sights.clear();
    for (const { island, sight } of this.listed) this.sights.set(island, sight);
    const { lens } = this;
    lens.position.copy(camera.position);
    lens.quaternion.copy(camera.quaternion);
    lens.fov = Math.min(170, camera.fov + WIDER);
    lens.aspect = camera.aspect;
    lens.near = camera.near;
    lens.far = CANOPY_RANGE[1];
    lens.updateProjectionMatrix();
    lens.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.viewProjection.multiplyMatrices(lens.projectionMatrix, lens.matrixWorldInverse));

    for (const mesh of [this.large, this.small, this.card, this.wet]) mesh.count = 0;
    this.soak();
    this.measureReach();
    this.fill();
    for (const mesh of [this.large, this.small, this.card, this.wet]) {
      mesh.fixed = mesh.count;
      mesh.upload();
    }
    this.snap = false;
  }

  /** Chama `each` com cada planta das células à vista; `role` é o índice em `ROLES`. */
  private scan(each: (island: Island, plants: Plants, i: number, away: number, role: number, sight: number) => void, reaches: readonly [number, number, number]): void {
    const { eye } = this;
    for (const { island, sight } of this.listed) {
      const plants = plantsOf(island);
      const { cells, order } = gridOf(island);
      const [ox, oz] = [island.x - eye.x, island.z - eye.z];
      for (const { box, starts } of cells) {
        const nearest = box.distanceToPoint(eye);
        if (nearest > reaches[0] && nearest > reaches[1]) continue;
        if (!this.frustum.intersectsBox(box)) continue;
        for (let role = 0; role < 3; role++) {
          if (nearest > reaches[role]) continue;
          for (let k = starts[role]; k < starts[role + 1]; k++) {
            const i = order[k];
            const away = Math.sqrt((ox + plants.x[i]) ** 2 + (plants.y[i] - eye.y) ** 2 + (oz + plants.z[i]) ** 2);
            if (away < reaches[role]) each(island, plants, i, away, role, sight);
          }
        }
      }
    }
  }

  /** Decide até onde vai cada modelo para tudo caber: passando do teto, saem os mais distantes. */
  private measureReach(): void {
    const { trees, lows, blades, limits, reach, reserved, shown } = this;
    const counts = [trees, lows, blades];
    for (const list of counts) list.fill(0);
    this.scan((_, plants, i, away, role) => {
      if (role === 0 || away < SEEN[plants.kind[i]]) counts[role][Math.floor(away / BAND)]++;
    }, FARTHEST);
    for (const list of counts) for (let i = 1; i < BANDS; i++) list[i] += list[i - 1];
    /** Maior distância até a qual a contagem cabe em `room`. */
    const fit = (list: Uint32Array, room: number): number => {
      let i = 0;
      while (i < BANDS && list[i] <= room) i++;
      return i * BAND;
    };
    const within = (list: Uint32Array, distance: number): number => (distance < BAND ? 0 : list[Math.min(BANDS - 1, Math.floor(distance / BAND) - 1)]);
    const grown = (from: number, to: number): number => (this.snap ? to : Math.min(to, from + GROWTH));

    shown.large = grown(shown.large, Math.min(reach.large, fit(trees, limits.large - reserved.large)));
    const room = limits.small - reserved.small - reserved.wet - this.wet.count;
    shown.low = grown(shown.low, fit(lows, LOW_SHARE * room));
    const inner = within(trees, shown.large - SWAP);
    shown.small = Math.max(shown.large, grown(shown.small, Math.min(reach.small, fit(trees, inner + room - within(lows, shown.low)))));
    // As árvores ao longe têm a vez; o capim fica com o que sobra.
    const far = trees[BANDS - 1] - within(trees, shown.small - SWAP);
    shown.blade = grown(shown.blade, fit(blades, Math.max(0, limits.card - far)));
  }

  private fill(): void {
    const { shown, large, small, card, limits, reserved } = this;
    const [originX, originZ] = [this.position.x, this.position.z];
    const roomLarge = limits.large - reserved.large;
    const roomSmall = limits.small - reserved.small - reserved.wet - this.wet.count;
    const { places } = this;
    // Uma função só, sem criar nada por planta: numa mata, isto roda dez mil vezes por lista.
    let looks: Looks | null = null;
    let of: Island | null = null;
    const put = (mesh: Instances, room: number, plants: Plants, i: number, form: number, from: number, to: number, sight: number): void => {
      if (mesh.count >= room) return;
      mesh.put(of!.x - originX + plants.x[i], plants.y[i], of!.z - originZ + plants.z[i], plants.turn[i], plants.size[i], places[plants.kind[i]][form], from, to, looks!.tint[i], sight, looks!.phase[i]);
    };
    this.scan((island, plants, i, away, role, sight) => {
      if (island !== of) [of, looks] = [island, this.looksOf(island, plants)];
      if (role === 1) {
        const end = Math.min(SEEN[plants.kind[i]], shown.low);
        if (away < end) put(small, roomSmall, plants, i, 0, 0, -end, sight);
      } else if (role === 2) {
        const end = Math.min(SEEN[plants.kind[i]], shown.blade);
        if (away < end) put(card, limits.card, plants, i, 0, 0, -end, sight);
      } else {
        // Perto de uma troca, entram os dois modelos.
        if (away < shown.large + MOVED) put(large, roomLarge, plants, i, 0, 0, shown.large, sight);
        if (away > shown.large - SWAP - MOVED && away < shown.small + MOVED && shown.small > shown.large) put(small, roomSmall, plants, i, 1, shown.large, shown.small, sight);
        if (away > shown.small - SWAP - MOVED) put(card, limits.card, plants, i, 2, shown.small, -CANOPY_RANGE[1], sight);
      }
    }, [CANOPY_RANGE[1], shown.low, shown.blade]);
  }

  /** O que está dentro d'água: coral e pedras. */
  private soak(): void {
    const { eye, wet, bedReach } = this;
    const [originX, originZ] = [this.position.x, this.position.z];
    const room = this.wetRoom - this.reserved.wet;
    for (const { island, sight } of this.listed) {
      const plants = plantsOf(island);
      const { tint, phase } = this.looksOf(island, plants);
      for (const i of gridOf(island).wet) {
        const kind = PLANT_KINDS[plants.kind[i]];
        const { models, seen } = PLANT_FORMS[kind];
        const [x, y, z] = [island.x + plants.x[i], plants.y[i], island.z + plants.z[i]];
        const end = Math.min(seen!, bedReach);
        if (wet.count >= room || (x - eye.x) ** 2 + (z - eye.z) ** 2 > end ** 2 || (x - eye.x) * this.ahead.x + (z - eye.z) * this.ahead.z < -8) continue;
        wet.put(x - originX, y, z - originZ, plants.turn[i], plants.size[i], this.book.placeOf(models[0]), 0, -end, tint[i], sight, phase[i]);
      }
    }
  }

  private looksOf(island: Island, plants: Plants): Looks {
    const known = this.looks.get(island);
    if (known) return known;
    const seed = seedOf(island.id);
    const rock = this.rocks[island.region];
    const own = { tint: new Float64Array(plants.count), phase: new Float32Array(plants.count) };
    for (let i = 0; i < plants.count; i++) {
      const light = 0.86 + 0.26 * lot(seed, i, 1);
      const warm = 0.12 * (lot(seed, i, 2) - 0.4);
      const kind = PLANT_KINDS[plants.kind[i]];
      const [r, g, b] = kind === 'boulder' || kind === 'flatRock' || kind === 'crag' ? rock : kind === 'block' || kind === 'slate' || kind === 'shard' || kind === 'cairn' ? this.cliffs : [1 + warm, 1, 1 - warm];
      own.tint[i] = packTint(r * light, g * light, b * light);
      own.phase[i] = 2 * Math.PI * lot(seed, i, 3);
    }
    this.looks.set(island, own);
    return own;
  }
}

/** Até onde se vê cada espécie, em metros. */
const SEEN = PLANT_KINDS.map((kind) => PLANT_FORMS[kind].seen ?? CANOPY_RANGE[1]);
/** Mais longe que cada papel pode ir, em metros. */
const farthest = (role: 'low' | 'blade'): number => Math.max(...PLANT_KINDS.filter((kind) => roleOf(kind) === role).map((kind) => PLANT_FORMS[kind].seen!));
const FARTHEST: readonly [number, number, number] = [CANOPY_RANGE[1], farthest('low'), farthest('blade')];
