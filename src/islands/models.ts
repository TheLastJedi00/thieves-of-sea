import { DataTexture, NearestFilter, RGBAIntegerFormat, ShortType, Vector3 } from 'three';
import { islandLayer, type IslandSurfaceName } from '../textures/island-textures';
import { ISLAND_DECALS } from '../textures/island-surfaces';
import { LAYER_SIZE } from '../textures/surfaces';
import type { Rect } from '../textures/pixel-art';

/**
 * Modelos das plantas, pedras e animais: todos na mesma textura de vértices, lida pelo shader. A unidade é o
 * quad, com dois triângulos; um triângulo é um quad com o último canto repetido. Pé na origem, frente em -Z.
 */

/** Quads por instância em cada malha: 96, 24 e 2 triângulos. */
export const MODEL_QUADS = { large: 48, small: 12, card: 1 } as const;
export type ModelSize = keyof typeof MODEL_QUADS;

/** Como um recorte se comporta além da beira dele. `leaning` é o do cartão torto, que se espelha para a copa ficar no rumo da planta. */
type Wrap = 'clamp' | 'repeat' | 'scaled' | 'leaning';
type Tint = readonly [r: number, g: number, b: number];
interface Skin extends Rect {
  readonly surface: IslandSurfaceName;
  readonly wrap: Wrap;
  /** Outra cor para um recorte que já existe: multiplica a dele, de 0 a 1,875, em passos de 1/8. */
  readonly tint?: Tint;
}
const WRAPS: readonly Wrap[] = ['clamp', 'repeat', 'scaled', 'leaning'];
/** Passos por unidade de cada cor da tinta, em quatro bits. */
const TINT_STEPS = 8;
const packSkin = (wrap: Wrap, tint: Tint = [1, 1, 1]): number => tint.reduce((bits, v, i) => bits | (Math.min(15, Math.round(v * TINT_STEPS)) << (4 + 4 * i)), WRAPS.indexOf(wrap));

const skin = (name: keyof typeof ISLAND_DECALS, wrap: Wrap = 'clamp', tint?: Tint): Skin => ({ ...ISLAND_DECALS[name], wrap, tint });
const layer = (surface: IslandSurfaceName, tint?: Tint): Skin => ({ tint, surface, x: 0, y: 0, w: LAYER_SIZE, h: LAYER_SIZE, wrap: 'scaled' });

/** Peles que os modelos usam. As de `layer` são superfícies inteiras, com 64 px/m em qualquer tamanho da planta. */
export const SKINS = {
  palmFrond: skin('palmFrond'), palmFar: skin('palmFar'), palmTrunk: skin('palmTrunk', 'repeat'),
  treeCrown: skin('treeCrown'), treeFar: skin('treeFar'), mangroveFar: skin('mangroveFar'), bark: skin('bark', 'repeat'),
  bush: skin('bush'), fern: skin('fern'), grassTuft: skin('grassTuft'), flowers: skin('flowers'), coral: skin('coral'),
  rock: layer('islandRock'), cliff: layer('cliffRock'),
  gullBody: skin('gullBody'), gullWing: skin('gullWing'), crab: skin('crab'),
  pigBody: skin('pigBody'), pigHead: skin('pigHead'), henBody: skin('henBody'), henHead: skin('henHead'),
  comb: skin('comb'), beak: skin('beak'), reefFish: skin('reefFish'), slimFish: skin('slimFish'),
  // Mar das Brasas.
  scrubCrown: skin('treeCrown', 'clamp', [1.875, 0.875, 0.875]), windTreeFar: skin('windTreeFar', 'leaning'),
  burntTuft: skin('burntTuft'), redFern: skin('redFern'), heather: skin('heather'), succulent: skin('succulent'),
  charredBark: skin('charredBark', 'repeat'), charredEnd: skin('charredEnd'), obsidianBlades: skin('obsidianBlades'), sulfurCrystals: skin('sulfurCrystals'),
  lizardSkin: skin('lizardSkin'), lizardHead: skin('lizardHead'), batBody: skin('batBody'), batWing: skin('batWing'), frigateBody: skin('frigateBody'), frigateWing: skin('frigateWing'),
  pumice: layer('cinder', [1.125, 1, 0.875]),
  // Mar dos Rochedos.
  pineBranch: skin('pineBranch'), pineCrown: skin('pineCrown'), pineFar: skin('pineFar', 'leaning'), pineBark: skin('pineBark', 'repeat'),
  moorHeather: skin('moorHeather'), heathTuft: skin('heathTuft', 'leaning'), kelp: skin('kelp'),
  cormorantBody: skin('cormorantBody'), cormorantHead: skin('cormorantHead'), cormorantWing: skin('cormorantWing'),
  sealBody: skin('sealBody'), sealHead: skin('sealHead'), sealFlipper: skin('sealFlipper'),
} as const satisfies Record<string, Skin>;
export type SkinName = keyof typeof SKINS;
const SKIN_NAMES = Object.keys(SKINS) as SkinName[];

/** Parte do corpo que se mexe sozinha: `step` são as patas que andam de lado, e `sweep`, as que remam rente ao chão, como as do lagarto. A ordem é a do shader (`JOINTS_GLSL`). */
export const JOINT_KINDS = ['none', 'stepA', 'stepB', 'legA', 'legB', 'head', 'wingLeft', 'wingRight', 'tail', 'sweepA', 'sweepB'] as const;
export type JointKind = (typeof JOINT_KINDS)[number];
export interface Joint {
  readonly kind: JointKind;
  /** Ponto em volta do qual gira. */
  readonly pivot: Vector3;
}

export interface Corner {
  readonly at: Vector3;
  readonly normal: Vector3;
  /** Em pixels, a partir do canto do recorte. */
  readonly u: number;
  readonly v: number;
  /** Quanto o vento leva este ponto, em metros, no vento mais forte. */
  readonly sway: number;
  /** Luz que chega aqui, de 0 a 1: o miolo da copa é mais escuro. */
  readonly shade: number;
}
export interface Quad {
  readonly skin: SkinName;
  readonly joint: Joint | null;
  readonly corners: readonly [Corner, Corner, Corner, Corner];
}

/** Um modelo, com a malha em que cabe. */
export interface Model {
  readonly size: ModelSize;
  readonly quads: readonly Quad[];
}

const _u = new Vector3();
const _v = new Vector3();

export interface QuadOptions {
  /** Pixels de cada canto; sem eles, o recorte inteiro, com `a` no canto de baixo à esquerda. */
  readonly uvs?: readonly (readonly [number, number])[];
  /** Uma por canto, ou uma para todos; sem ela, a do plano. */
  readonly normals?: readonly Vector3[] | Vector3;
  readonly sway?: readonly number[] | number;
  readonly shade?: readonly number[] | number;
}

/** Junta os quads de um modelo. */
export class ModelBuilder {
  readonly quads: Quad[] = [];
  private joint: Joint | null = null;

  /** O que `fn` constrói se mexe em volta de `pivot`. */
  jointed(kind: JointKind, pivot: Vector3, fn: () => void): void {
    this.joint = { kind, pivot };
    fn();
    this.joint = null;
  }

  quad(name: SkinName, points: readonly [Vector3, Vector3, Vector3, Vector3], { uvs, normals, sway = 0, shade = 1 }: QuadOptions = {}): void {
    const { w, h } = SKINS[name];
    const [a, b, c, d] = points;
    const flat = new Vector3().crossVectors(_u.subVectors(c, a), _v.subVectors(d, b)).normalize();
    const px = uvs ?? [[0, 0], [w, 0], [w, h], [0, h]];
    const corner = (i: number): Corner => ({
      at: points[i].clone(),
      normal: (normals === undefined ? flat : normals instanceof Vector3 ? normals : (normals as readonly Vector3[])[i]).clone().normalize(),
      u: px[i][0], v: px[i][1],
      sway: typeof sway === 'number' ? sway : sway[i],
      shade: typeof shade === 'number' ? shade : shade[i],
    });
    this.quads.push({ skin: name, joint: this.joint, corners: [corner(0), corner(1), corner(2), corner(3)] });
  }

  /**
   * Tubo por anéis de pontos, com normais suaves: tronco, raiz, galho. A pele dá a volta `turns` vezes em u, e cada
   * anel diz o seu v, em pixels.
   */
  tube(name: SkinName, rings: readonly { at: Vector3; radius: number; v: number; sway?: number; shade?: number }[], sides: number, turns = 1): void {
    const { w } = SKINS[name];
    const loops = rings.map(({ at, radius }, r) => {
      const before = rings[Math.max(0, r - 1)].at;
      const after = rings[Math.min(rings.length - 1, r + 1)].at;
      const axis = after.clone().sub(before).normalize();
      const side = Math.abs(axis.y) > 0.8 ? new Vector3(1, 0, 0) : new Vector3().crossVectors(axis, new Vector3(0, 1, 0)).normalize();
      const up = new Vector3().crossVectors(side, axis).normalize();
      return Array.from({ length: sides + 1 }, (_, i) => {
        const angle = (2 * Math.PI * i) / sides;
        const normal = side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle));
        return { point: at.clone().addScaledVector(normal, radius), normal };
      });
    });
    for (let r = 0; r + 1 < rings.length; r++) {
      const [low, high] = [rings[r], rings[r + 1]];
      for (let i = 0; i < sides; i++) {
        const [a, b, c, d] = [loops[r][i], loops[r][i + 1], loops[r + 1][i + 1], loops[r + 1][i]];
        const [u0, u1] = [(turns * w * i) / sides, (turns * w * (i + 1)) / sides];
        this.quad(name, [a.point, b.point, c.point, d.point], {
          uvs: [[u0, low.v], [u1, low.v], [u1, high.v], [u0, high.v]],
          normals: [a.normal, b.normal, c.normal, d.normal],
          sway: [low.sway ?? 0, low.sway ?? 0, high.sway ?? 0, high.sway ?? 0],
          shade: [low.shade ?? 1, low.shade ?? 1, high.shade ?? 1, high.shade ?? 1],
        });
      }
    }
  }

  model(size: ModelSize): Model {
    return { size, quads: this.quads };
  }
}

export const buildModel = (size: ModelSize, fn: (b: ModelBuilder) => void): Model => {
  const builder = new ModelBuilder();
  fn(builder);
  return builder.model(size);
};

/** Lado curto da textura: 128 lugares por linha. */
export const MODELS_WIDTH = 128;
/** Primeira linha dos vértices; antes dela, as peles e as articulações. */
export const FIRST_VERTEX = MODELS_WIDTH;
const JOINTS_AT = 64;
/** Unidades por metro, por pixel da pele e por metro de balanço. */
export const MODEL_SCALE = { place: 1000, uv: 16, sway: 100 } as const;

const pair = (low: number, high: number): number => ((Math.round(high) & 255) << 8) | (Math.round(low) & 255);

/** Direção em dois números de 0 a 255 (octaedro). */
function packNormal({ x, y, z }: Vector3): number {
  const sum = Math.abs(x) + Math.abs(y) + Math.abs(z);
  let [u, v] = [x / sum, z / sum];
  if (y < 0) [u, v] = [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), (1 - Math.abs(u)) * (v < 0 ? -1 : 1)];
  return pair(127.5 + 127.5 * u, 127.5 + 127.5 * v);
}

/**
 * Os modelos na placa de vídeo. Dois lugares de quatro números de 16 bits por vértice: posição e normal;
 * lugar na pele, balanço com luz e pele com articulação.
 */
export class ModelBook<Name extends string> {
  readonly texture: DataTexture;
  readonly bytes: number;
  private readonly places = new Map<Name, number>();

  constructor(readonly models: Readonly<Record<Name, Model>>) {
    const entries = Object.entries(models) as [Name, Model][];
    const joints: (Joint | null)[] = [null];
    const jointOf = (joint: Joint | null): number => {
      const at = joints.findIndex((known) => known === joint || (known && joint && known.kind === joint.kind && known.pivot.equals(joint.pivot)));
      return at >= 0 ? at : joints.push(joint) - 1;
    };
    const quads = entries.reduce((sum, [, model]) => sum + model.quads.length, 0);
    const rows = Math.ceil((FIRST_VERTEX + quads * 8) / MODELS_WIDTH);
    const data = new Int16Array(MODELS_WIDTH * rows * 4);
    if (SKIN_NAMES.length > JOINTS_AT) throw new Error('Peles demais');
    SKIN_NAMES.forEach((name, i) => {
      const { x, y, w, h, surface, wrap, tint }: Skin = SKINS[name];
      data.set([pair(x, y), pair(w, h), islandLayer(surface), packSkin(wrap, tint)], 4 * i);
    });
    let start = 0;
    for (const [name, { size, quads: own }] of entries) {
      if (own.length > MODEL_QUADS[size]) throw new Error(`${name}: ${own.length} quads`);
      // Um número só: o primeiro quad e quantos são.
      this.places.set(name, start * 64 + own.length);
      for (const [q, { skin: name, joint, corners }] of own.entries()) {
        for (const [c, { at, normal, u, v, sway, shade }] of corners.entries()) {
          const texel = FIRST_VERTEX + 2 * (4 * (start + q) + c);
          const { place, uv, sway: far } = MODEL_SCALE;
          data.set([at.x * place, at.y * place, at.z * place, packNormal(normal), u * uv, v * uv, pair(Math.min(255, sway * far), shade * 255), pair(SKIN_NAMES.indexOf(name), jointOf(joint))].map(Math.round), 4 * texel);
        }
      }
      start += own.length;
    }
    if (joints.length > MODELS_WIDTH - JOINTS_AT) throw new Error('Articulações demais');
    joints.forEach((joint, i) => {
      if (joint) data.set([...joint.pivot.toArray().map((v) => Math.round(v * MODEL_SCALE.place)), JOINT_KINDS.indexOf(joint.kind)], 4 * (JOINTS_AT + i));
    });
    this.bytes = data.byteLength;
    this.texture = new DataTexture(data, MODELS_WIDTH, rows, RGBAIntegerFormat, ShortType);
    this.texture.internalFormat = 'RGBA16I';
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    this.texture.unpackAlignment = 4;
    this.texture.needsUpdate = true;
  }

  /** Lugar do modelo, como a instância o guarda. */
  placeOf(name: Name): number {
    return this.places.get(name)!;
  }
}

/** Leitura de um vértice, no shader. `modelAt` devolve falso além do último quad do modelo. */
export const MODELS_GLSL = /* glsl */ `
uniform highp isampler2D islandModels;

ivec4 modelTexel(int i) {
  return texelFetch(islandModels, ivec2(i % ${MODELS_WIDTH}, i / ${MODELS_WIDTH}), 0);
}
vec2 modelPair(int packed) {
  return vec2(packed & 255, (packed >> 8) & 255);
}

struct ModelVertex { vec3 at; vec3 normal; vec2 uv; float sway; float shade; int joint; vec4 rect; float surface; int wrap; vec3 tint; };

bool modelAt(float model, int vertex, out ModelVertex m) {
  int packed = int(model + 0.5);
  if (vertex / 4 >= (packed & 63)) return false;
  int i = ${FIRST_VERTEX} + 2 * (4 * (packed >> 6) + vertex);
  ivec4 a = modelTexel(i), b = modelTexel(i + 1);
  m.at = vec3(a.xyz) / ${MODEL_SCALE.place}.0;
  vec2 o = modelPair(a.w) / 127.5 - 1.0;
  m.normal = vec3(o.x, 1.0 - abs(o.x) - abs(o.y), o.y);
  if (m.normal.y < 0.0) m.normal.xz = (1.0 - abs(o.yx)) * vec2(o.x < 0.0 ? -1.0 : 1.0, o.y < 0.0 ? -1.0 : 1.0);
  m.normal = normalize(m.normal);
  m.uv = vec2(b.xy) / ${MODEL_SCALE.uv}.0;
  vec2 pose = modelPair(b.z);
  m.sway = pose.x / ${MODEL_SCALE.sway}.0;
  m.shade = pose.y / 255.0;
  ivec4 skin = modelTexel(b.w & 255);
  m.joint = ${JOINTS_AT} + ((b.w >> 8) & 255);
  m.rect = vec4(modelPair(skin.x), modelPair(skin.y));
  m.surface = float(skin.z);
  m.wrap = skin.w & 15;
  m.tint = vec3((skin.w >> 4) & 15, (skin.w >> 8) & 15, (skin.w >> 12) & 15) / ${TINT_STEPS}.0;
  return true;
}
`;

/**
 * Pose dos animais: as partes giram em volta da articulação, e depois o corpo inteiro se inclina. `pose` traz a
 * força da passada, quanto a cabeça desce, quanto as asas se fecham e a inclinação; nas plantas, é tudo zero.
 */
export const JOINTS_GLSL = /* glsl */ `
vec3 turnX(vec3 p, float a) { float s = sin(a), c = cos(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
vec3 turnY(vec3 p, float a) { float s = sin(a), c = cos(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
vec3 turnZ(vec3 p, float a) { float s = sin(a), c = cos(a); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }

void poseModel(inout ModelVertex m, vec4 pose, float beat, float roll) {
  ivec4 joint = modelTexel(m.joint);
  vec3 pivot = vec3(joint.xyz) / ${MODEL_SCALE.place}.0;
  vec3 p = m.at - pivot;
  float swing = sin(beat) * pose.x;
  if (joint.w == ${JOINT_KINDS.indexOf('stepA')} || joint.w == ${JOINT_KINDS.indexOf('stepB')}) {
    p = turnZ(p, joint.w == ${JOINT_KINDS.indexOf('stepA')} ? 0.4 * swing : -0.4 * swing);
  } else if (joint.w == ${JOINT_KINDS.indexOf('legA')} || joint.w == ${JOINT_KINDS.indexOf('legB')}) {
    p = turnX(p, joint.w == ${JOINT_KINDS.indexOf('legA')} ? 0.6 * swing : -0.6 * swing);
  } else if (joint.w == ${JOINT_KINDS.indexOf('head')}) {
    float down = -0.95 * pose.y + 0.06 * swing;
    p = turnX(p, down);
    m.normal = turnX(m.normal, down);
  } else if (joint.w == ${JOINT_KINDS.indexOf('wingLeft')} || joint.w == ${JOINT_KINDS.indexOf('wingRight')}) {
    float side = joint.w == ${JOINT_KINDS.indexOf('wingRight')} ? 1.0 : -1.0;
    float lift = side * (0.12 + 0.75 * swing) * (1.0 - pose.z), fold = -side * 1.35 * pose.z;
    // Fechada, a asa encurta e perde o cotovelo, para caber rente ao corpo.
    p *= mix(vec3(1.0), vec3(0.6, 1.0, 0.35), pose.z);
    p = turnY(turnZ(p, lift), fold);
    m.normal = turnY(turnZ(m.normal, lift), fold);
  } else if (joint.w >= ${JOINT_KINDS.indexOf('tail')}) {
    float side = joint.w == ${JOINT_KINDS.indexOf('sweepB')} ? -0.55 : 0.55;
    p = turnY(p, side * swing);
    m.normal = turnY(m.normal, side * swing);
  }
  m.at = turnX(turnZ(p + pivot, -roll), pose.w);
  m.normal = turnX(turnZ(m.normal, -roll), pose.w);
}
`;
