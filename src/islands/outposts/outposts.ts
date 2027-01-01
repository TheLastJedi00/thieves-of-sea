import { Group, LinearSRGBColorSpace, Color, Mesh, Sphere, SRGBColorSpace, Vector3, type BufferGeometry, type MeshLambertMaterial } from 'three';
import type { Atmosphere } from '../../atmosphere/atmosphere';
import { OUTPOST_REACH, outpostSight } from '../../atmosphere/sight';
import { windAt } from '../../climate/climate';
import { clamp, invLerp, lerp, smoothstep } from '../../core/math';
import { cookingSmoke, type Particle } from '../../effects/recipes';
import type { Beacon } from '../../lighting/lamp-glow';
import { SUBMERGED_LAYER, type WaterPasses } from '../../ocean/water-passes';
import { OUTPOSTS } from '../../outposts/data';
import { outpostAt, type LampSpot, type Outpost } from '../../outposts/outposts';
import { windStrength } from '../../sea/wind';
import type { SeaMix } from '../../sea/waves';
import { OutpostTextures } from '../../textures/outpost-surfaces';
import { getSurfaceTextures } from '../../textures/surface-textures';
import { LAYER_SIZE } from '../../textures/surfaces';
import { paintWares } from '../../textures/wares-art';
import type { Stage } from '../../viewer/stage';
import { ISLANDS, type Island } from '../../world/islands';
import { LAND, type Land } from '../../world/land';
import { harborOf } from '../../world/places';
import { WorkQueue } from '../../world/work-queue';
import type { Lod } from './brush';
import { MILL_HUB, smokesOf } from './landmark-mesh';
import { PIECE_STEPS } from '../pieces/packed-mesh';
import { isBetween, Skyline } from '../skyline';
import { KIND_STEP, KINDS, OUTPOST_CODE } from './looks';
import { createOutpostMaterial, createOutpostUniforms, LAMP_REACH, type OutpostUniforms } from './outpost-material';
import { geometriesOf, originOf, packOutpost, type OutpostMesh } from './outpost-mesh';

/** Distâncias ao meio do posto, em metros: onde a malha de perto e a silhueta trocam, em pontilhado; onde cada uma se monta e se larga. */
const SWAP = [232, 250] as const;
const DETAIL = { build: 340, drop: 440 } as const;
const FAR = { build: 1_650, drop: 1_800, fade: [1_350, 1_550] } as const;
/** Quanto da troca se faz por segundo. */
const EASE = 2.5;
/** Tempo da fila em cada quadro, em milissegundos. */
const BUDGET = 2;
/** Os lampiões acendem com o sol se pondo: entre estas partes da noite. */
const DUSK = [0.25, 0.45] as const;
/** De perto, o halo de um lampião é discreto, para não cobrir o que ele ilumina. */
const HALO = { from: [1.5, 6], near: 0.3, full: 60 } as const;
/** Entre estas distâncias, em metros, os lampiões de um posto se juntam num só: há 2 km entre um posto e outro. */
const MERGE = [700, 950] as const;
/** Fumaça das chaminés do marco: baforadas por segundo e até onde se desenha. */
const SMOKE = { rate: 1.1, reach: 420, most: 3 } as const;

interface Model {
  readonly place: Site;
  readonly lod: Lod;
  readonly mesh: Mesh<BufferGeometry, MeshLambertMaterial>;
  readonly wet: Mesh<BufferGeometry, MeshLambertMaterial> | null;
  readonly triangles: number;
}

/** Um porto com posto, antes de alguém chegar perto: o terreno dele ainda não foi lido. */
interface Site {
  readonly island: Island;
  readonly x: number;
  readonly z: number;
}

export interface OutpostView {
  readonly eye: Readonly<Vector3>;
  readonly atmosphere: Pick<Atmosphere, 'night' | 'rain'>;
  readonly mix: SeaMix;
  readonly t: number;
  readonly dt: number;
}

/**
 * As construções dos postos avançados: a malha inteira do mais perto, e só a silhueta dele além de 250 m. Há 2 km entre
 * um posto e outro, e nunca há dois em detalhe.
 */
export class Outposts extends Group {
  /** Os lampiões dos postos ao alcance, para `LampGlow`. Vazia de dia. */
  beacons: readonly Beacon[] = [];
  /** Lampiões do posto mais perto, no mundo, e quanto estão acesos, de 0 a 1: também iluminam os vendedores. */
  lamps: readonly LampSpot[] = [];
  lit = 0;

  private readonly textures = new OutpostTextures();
  private readonly close: OutpostUniforms = createOutpostUniforms();
  /** A silhueta divide tudo com a malha de perto, menos quanto aparece. */
  private readonly distant: OutpostUniforms = { ...this.close, outpostSight: { value: -1 } };
  private readonly material = createOutpostMaterial(this.close, this.textures);
  private readonly farMaterial = createOutpostMaterial(this.distant, null);
  private readonly queue = new WorkQueue<'art' | 'detail' | 'far'>(() => performance.now());
  private readonly sites: readonly Site[];
  private readonly tones = new Map<number, readonly number[]>();
  private detail: Model | null = null;
  private far: Model | null = null;
  private wanted: Lod = 2;
  private share = 0;
  private painted = false;
  private arriving = true;
  private puffed = -Infinity;
  private readonly hills = new Map<Site, Skyline>();

  /** `emit` solta a fumaça. */
  constructor(private readonly emit?: (particles: readonly Particle[]) => void, private readonly land: Pick<Land, 'terrainAt'> = LAND) {
    super();
    this.name = 'outposts';
    this.sites = OUTPOSTS.map(({ id }) => {
      const island = ISLANDS.find((it) => it.id === id)!;
      const { x, z } = harborOf(island)!.plaza;
      return { island, x, z };
    });
    this.queue.add('art', this.textures.draw(), -1, () => {
      paintWares();
      this.painted = true;
    });
  }

  /** O nível Baixo usa menos peças; os outros dois, as mesmas. */
  set low(low: boolean) {
    this.wanted = low ? 1 : 2;
  }

  /** Triângulos no quadro. */
  get triangles(): number {
    return [this.detail, this.far].reduce((sum, model) => sum + (model?.mesh.visible ? model.triangles : 0), 0);
  }

  /** Quem olha chegou de repente: o posto de perto se monta já. */
  arrive(): void {
    this.arriving = true;
  }

  /** Compila os dois materiais antes de o posto aparecer: para a tela e, o de perto, também para os alvos da água. */
  async prepare({ renderer, scene, camera }: Pick<Stage, 'renderer' | 'scene' | 'camera'>, { submerged }: Pick<WaterPasses, 'submerged'>): Promise<void> {
    const [near, far] = [this.material, this.farMaterial].map((material) => this.meshFrom(geometriesOf(EMPTY)[0], material));
    const ready = [renderer.compileAsync(near, camera, scene), renderer.compileAsync(far, camera, scene)];
    renderer.setRenderTarget(submerged);
    ready.push(renderer.compileAsync(near, camera, scene));
    renderer.setRenderTarget(null);
    await Promise.all(ready);
  }

  update({ eye, atmosphere, mix, t, dt }: OutpostView): void {
    const away = (site: Site): number => Math.hypot(site.x - eye.x, site.z - eye.z);
    const nearest = this.sites.reduce((best, site) => (away(site) < away(best) ? site : best));
    const distance = away(nearest);

    if (this.detail && (this.detail.place !== nearest || distance > DETAIL.drop)) this.dropDetail();
    if (this.far && (this.far.place !== nearest || distance > FAR.drop)) this.far = this.drop(this.far);
    const post = distance < FAR.build ? outpostAt(nearest.island, this.land) : null;
    if (post && distance < DETAIL.build && this.detail?.lod !== this.wanted && !this.queue.has('detail')) this.request('detail', nearest, post, this.wanted);
    if (post && !this.far && !this.queue.has('far')) this.request('far', nearest, post, 0);
    if (this.arriving && post) {
      // A silhueta tira as cores das texturas: elas vêm antes.
      this.queue.finish('art');
      this.queue.finish(distance < DETAIL.build ? 'detail' : 'far');
    }
    this.queue.run(BUDGET);

    const goal = this.detail && this.painted ? 1 - invLerp(...SWAP, distance) : 0;
    this.share = this.arriving ? goal : clamp(goal, this.share - EASE * dt, this.share + EASE * dt);
    this.arriving = false;
    this.close.outpostSight.value = this.share;
    this.distant.outpostSight.value = -Math.min(1 - this.share, 1 - invLerp(...FAR.fade, distance));
    if (this.detail) this.show(this.detail, this.share > 0);
    if (this.far) this.show(this.far, this.distant.outpostSight.value < 0);

    this.lit = smoothstep(...DUSK, atmosphere.night);
    this.lamps = post && distance < FAR.build ? post.lamps : [];
    this.close.outpostLit.value = this.lit;
    this.close.outpostTime.value = t % 7200;
    const { dirX, dirZ } = windAt(nearest.x, nearest.z, t);
    this.close.outpostWind.value.set(dirX, dirZ, clamp(windStrength(mix), 0, 1));
    this.beacons = this.lit > 0 ? this.lightsOf(eye, atmosphere, dt) : [];
    if (post && distance < SMOKE.reach) this.smoke(post, t);
  }

  dispose(): void {
    if (this.detail) this.dropDetail();
    if (this.far) this.far = this.drop(this.far);
    this.material.dispose();
    this.farMaterial.dispose();
  }

  private halo(atmosphere: Pick<Atmosphere, 'night' | 'rain'>, distance: number): number {
    return this.lit * outpostSight(atmosphere, distance) * invLerp(HALO.from[0], HALO.from[1], distance) * lerp(HALO.near, 1, invLerp(HALO.from[1], HALO.full, distance));
  }

  /**
   * Os lampiões de todos os postos ao alcance, com ou sem a malha deles, do mais perto ao mais longe. De longe um
   * posto é uma luz só: assim a troca do mais perto não se vê, e todos cabem em `LampGlow`.
   */
  private lightsOf(eye: Readonly<Vector3>, atmosphere: OutpostView['atmosphere'], dt: number): Beacon[] {
    const near = this.sites.map((site) => ({ site, away: Math.hypot(site.x - eye.x, site.z - eye.z) })).filter(({ away }) => away < OUTPOST_REACH.clear).sort((a, b) => a.away - b.away);
    return near.flatMap(({ site, away }) => {
      const few = invLerp(...MERGE, away);
      const lamps = outpostAt(site.island, this.land)?.lamps ?? [];
      // Nada além da névoa se desenha: quem tapa a luz de um porto distante é o relevo, conferido à parte.
      let hills = this.hills.get(site);
      if (!hills) this.hills.set(site, (hills = new Skyline(this.land.terrainAt, isBetween)));
      if (few > 0 && lamps[0]) hills.update(eye, { x: lamps[0][0], y: lamps[0][1], z: lamps[0][2] }, dt);
      const clear = 1 - few * hills.cover;
      return lamps.slice(0, few < 1 ? undefined : 1).map(([x, y, z], i) => ({ x, y, z, reach: 0, radius: 0, sight: this.halo(atmosphere, Math.hypot(x - eye.x, y - eye.y, z - eye.z)) * clear * (i > 0 ? 1 - few : 1) }));
    });
  }

  private smoke(post: Outpost, t: number): void {
    const mouths = smokesOf(post);
    const to = Math.floor(t * SMOKE.rate);
    for (let k = Math.max(Math.floor(this.puffed * SMOKE.rate) + 1, to - SMOKE.most); k <= to; k++) {
      mouths.forEach((at, i) => {
        if ((k + i) % mouths.length > 0) return;
        const [puff] = cookingSmoke(at, { x: 0, y: 0.8, z: 0 }, k / SMOKE.rate, (k * 7 + i) % 2 ** 31, true);
        this.emit?.([{ ...puff, life: 5, size: [0.5, 2.4] }]);
      });
    }
    this.puffed = t;
  }

  private request(slot: 'detail' | 'far', place: Site, post: Outpost, lod: Lod): void {
    this.queue.add(slot, packOutpost(post, lod, lod === 0 ? (code) => this.toneOf(code) : undefined), slot === 'far' ? 0 : 1, (packed) => {
      const before = this[slot];
      const model = this.model(place, post, lod, packed);
      if (slot === 'detail') {
        this.detail = model;
        this.light(post);
      } else this.far = model;
      if (before) this.drop(before);
    });
  }

  private model(place: Site, post: Outpost, lod: Lod, packed: OutpostMesh): Model {
    const origin = originOf(post);
    const [whole, wet] = geometriesOf(packed);
    const sphere = boundsOf(packed);
    whole.boundingSphere = wet.boundingSphere = sphere;
    const mesh = this.meshFrom(whole, lod === 0 ? this.farMaterial : this.material);
    mesh.position.copy(origin);
    this.add(mesh);
    let under: Model['wet'] = null;
    if (lod > 0) {
      // Pela transparência da água, só se veem as estacas e as escadas.
      under = this.meshFrom(wet, this.material);
      under.layers.set(SUBMERGED_LAYER);
      under.position.copy(origin);
      this.add(under);
    }
    return { place, lod, mesh, wet: under, triangles: packed.index.length / 3 };
  }

  private meshFrom(geometry: BufferGeometry, material: MeshLambertMaterial): Mesh<BufferGeometry, MeshLambertMaterial> {
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = true;
    return mesh;
  }

  /** Põe no material os lampiões e a roda do moinho deste posto. */
  private light(post: Outpost): void {
    const origin = originOf(post);
    this.close.outpostLamps.value.forEach((lamp, i) => {
      const spot = post.lamps[i];
      if (spot) lamp.set(spot[0] - origin.x, spot[1], spot[2] - origin.z, LAMP_REACH);
      else lamp.set(0, -1000, 0, 0.001);
    });
    const mill = post.pieces.find(({ building: { parts } }) => parts.some(({ kind }) => kind === 'pigmentMill'));
    if (!mill) return;
    const [sin, cos] = [Math.sin(mill.heading), Math.cos(mill.heading)];
    this.close.outpostAxle.value.set(-sin, cos);
    this.close.outpostHub.value.set(mill.x - sin * MILL_HUB.z - origin.x, mill.y + MILL_HUB.y, mill.z + cos * MILL_HUB.z - origin.z);
  }

  private show({ mesh, wet }: Model, visible: boolean): void {
    mesh.visible = visible;
    if (wet) wet.visible = visible;
  }

  private dropDetail(): void {
    this.queue.cancel('detail');
    if (this.detail) this.drop(this.detail);
    this.detail = null;
    this.share = 0;
    this.textures.unload();
  }

  private drop({ mesh, wet }: Model): null {
    this.remove(mesh);
    mesh.geometry.dispose();
    if (wet) {
      this.remove(wet);
      wet.geometry.dispose();
    }
    return null;
  }

  /** Cor média, linear, de uma superfície: a silhueta não lê textura. */
  private toneOf(code: number): readonly number[] {
    let tone = this.tones.get(code);
    if (tone) return tone;
    const kind = code < OUTPOST_CODE ? Math.floor(code / KIND_STEP) : KINDS.plain;
    if (kind === KINDS.ember) tone = [0.4, 0.1, 0.02];
    else if (kind === KINDS.lamp) tone = [1, 0.75, 0.4];
    else {
      const [maps, layer] = code < OUTPOST_CODE ? [getSurfaceTextures().color, code % KIND_STEP] : [this.textures.color, code - OUTPOST_CODE];
      tone = averageOf(maps.image.data as Uint8Array, layer);
    }
    this.tones.set(code, tone);
    return tone;
  }
}

/** Malha sem vértice algum, só para compilar o material. */
const EMPTY: OutpostMesh = { vertices: 3, position: new Int16Array(12), normal: new Int8Array(12), tint: new Uint8Array(12), uv: new Int16Array(6), look: new Uint8Array(12), index: Uint32Array.of(0, 1, 2), wet: new Uint32Array(0), low: 0, high: 0 };

function averageOf(pixels: Uint8Array, layer: number): readonly number[] {
  const color = new Color();
  const sum = [0, 0, 0];
  const first = 4 * LAYER_SIZE ** 2 * layer;
  let count = 0;
  for (let i = 0; i < LAYER_SIZE ** 2; i += 37, count++) {
    const at = first + 4 * i;
    color.setRGB(pixels[at] / 255, pixels[at + 1] / 255, pixels[at + 2] / 255, SRGBColorSpace).getRGB(color, LinearSRGBColorSpace);
    sum[0] += color.r;
    sum[1] += color.g;
    sum[2] += color.b;
  }
  return sum.map((total) => total / count);
}

/** Esfera em volta da malha, com folga para as bandeiras e a roda. */
function boundsOf({ position, vertices, low, high }: OutpostMesh): Sphere {
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < vertices; i++) {
    x0 = Math.min(x0, position[4 * i]);
    x1 = Math.max(x1, position[4 * i]);
    z0 = Math.min(z0, position[4 * i + 2]);
    z1 = Math.max(z1, position[4 * i + 2]);
  }
  const center = new Vector3((x0 + x1) / (2 * PIECE_STEPS), (low + high) / 2, (z0 + z1) / (2 * PIECE_STEPS));
  return new Sphere(center, Math.hypot((x1 - x0) / (2 * PIECE_STEPS), (high - low) / 2, (z1 - z0) / (2 * PIECE_STEPS)) + 3);
}
