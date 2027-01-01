import { Color, DataTexture, DataUtils, Float32BufferAttribute, HalfFloatType, LinearFilter, Mesh, RGBAFormat, Vector4, type BufferAttribute, type IUniform } from 'three';
import { clamp } from '../core/math';
import { MeshBuilder, SURFACE_AO_ATTRIBUTE, SURFACE_AO_BACK_ATTRIBUTE, SURFACE_ZONES_ATTRIBUTE, v3 } from '../core/mesh-builder';
import type { ShipPose } from '../sea/ship-motion';
import type { HoleSlot } from '../ships/hole-slots';
import { CUTOUT_COLUMNS, CUTOUT_ROWS, type HullCutout } from '../ships/hull-cutout';
import { LAMP_ZONES, zoneOf } from '../ships/lamp-zones';
import type { ShipModel } from '../ships/ship-model';
import { PALETTE } from '../textures/palette';
import type { RGB } from '../textures/pixel-art';
import { createSurfaceMaterial, inject, type LampUniforms } from '../textures/surface-material';
import { TEXELS_PER_METER } from '../textures/surfaces';
import { HULL_INSET } from './hull-cutouts';
import { RIPPLES_GLSL } from './water-material';

/** A água no porão: o plano, o jorro de cada furo e a espuma em que ele cai, em 1 draw call, no espaço do navio. */

/** Quanto a água sobe ou desce nas bordas com o balanço, e com quantos segundos de atraso ela o segue. */
export const SLOSH = 0.25;
export const SLOSH_LAG = 0.6;
/** Vagas que cabem no shader. */
export const MAX_SPOUTS = 20;
/** Céu que o fundo do porão vê, pela escotilha. */
const HOLD_SKY = 0.1;
/** Vértices de um quad, sem índice, e a ordem dos cantos. */
const CORNERS = [0, 1, 2, 0, 2, 3] as const;
/** O que cada quad desenha. */
const [PLANE, SPOUT, SPLASH] = [0, 1, 2];

/** Superfície no espaço do navio: altura em (0, z0) e inclinação por metro. */
export interface BilgePlane {
  readonly y: number;
  readonly slopeX: number;
  readonly slopeZ: number;
  readonly z0: number;
}

/** Onde a água pode estar: do espelho à antepara da proa, com o meio do porão em `z0`. */
export interface BilgeReach {
  readonly half: number;
  readonly stern: number;
  readonly bow: number;
  readonly z0: number;
}

export function bilgeReach({ shape, layout, data }: Pick<ShipModel, 'shape' | 'layout' | 'data'>): BilgeReach {
  const { from, to } = layout.room('hold')!;
  return { half: data.beam / 2, stern: data.length / 2, bow: shape.z(to), z0: (shape.z(from) + shape.z(to)) / 2 };
}

/**
 * A superfície da água, com `depth` metros no meio e o navio inclinado como em `pose`: ela tende a ficar a prumo do
 * mundo, mas nas bordas não passa de `SLOSH`, nem do que há de água.
 */
export function bilgePlane(y: number, depth: number, { pitch, roll }: Pick<ShipPose, 'pitch' | 'roll'>, { half, stern, bow, z0 }: BilgeReach): BilgePlane {
  const [x, z] = [-Math.tan(roll), Math.tan(pitch)];
  const edge = Math.abs(x) * half + Math.abs(z) * Math.max(stern - z0, z0 - bow);
  const share = Math.min(1, clamp(depth, 0, SLOSH) / (edge || 1));
  return { y, slopeX: x * share, slopeZ: z * share, z0 };
}

export const bilgeHeight = ({ y, slopeX, slopeZ, z0 }: BilgePlane, x: number, z: number): number => y + slopeX * x + slopeZ * (z - z0);

/** Plano (4 triângulos) e, por vaga, o jorro em dois trechos (4) e a espuma dele (2). */
export function bilgeGeometry(slots: readonly HoleSlot[], { half, stern, bow }: BilgeReach, split: number) {
  const b = new MeshBuilder();
  const [spots, kinds]: [number[], number[]] = [[], []];
  const paint = { layer: 0, tint: new Color(1, 1, 1) };
  /** Quad de quatro cantos: ponto de partida e, em cada canto, `u` de -1 a 1 e `k` de 0 a 1. */
  const quad = (kind: number, slot: number, at: (corner: number) => readonly [x: number, y: number, z: number], u: readonly number[], k: readonly number[]): void => {
    b.quad(v3(0, 0, 0), v3(0, 0, 1), v3(1, 0, 1), v3(1, 0, 0), paint);
    for (const corner of CORNERS) {
      spots.push(...at(corner));
      kinds.push(kind, slot, u[corner], k[corner]);
    }
  };
  for (const [aft, fore] of [[split, bow], [stern, split]]) quad(PLANE, 0, (c) => [c === 1 || c === 2 ? half : -half, 0, c < 2 ? aft : fore], [0, 0, 0, 0], [0, 0, 0, 0]);
  const zones = Array.from({ length: 12 }, (_, i) => zoneOf(i < 6 ? 'hold' : 'cabin'));
  slots.forEach(({ position: { x, y, z } }, i) => quad(SPLASH, i, () => [x, y, z], [-1, 1, 1, -1], [-1, -1, 1, 1]));
  slots.forEach(({ position: { x, y, z } }, i) => {
    for (const k of [0, 0.5]) quad(SPOUT, i, () => [x, y, z], [-1, 1, 1, -1], [k, k, k + 0.5, k + 0.5]);
  });
  const geometry = b.toGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(spots, 3));
  geometry.setAttribute('bilge', new Float32BufferAttribute(kinds, 4));
  geometry.setAttribute('inward', new Float32BufferAttribute(kinds.flatMap((_, i) => (i % 4 === 0 ? (kinds[i] === PLANE ? [0, 0] : [-slots[kinds[i + 1]].normal.x, -slots[kinds[i + 1]].normal.z]) : [])), 2));
  const zone = geometry.getAttribute(SURFACE_ZONES_ATTRIBUTE) as BufferAttribute;
  for (let i = 0; i < zone.count; i++) zone.setX(i, (zones[i] ?? zoneOf('hold')) * (1 + LAMP_ZONES.length));
  for (const name of [SURFACE_AO_ATTRIBUTE, SURFACE_AO_BACK_ATTRIBUTE]) (geometry.getAttribute(name) as BufferAttribute).array.fill(HOLD_SKY);
  return geometry;
}

const linear = ([r, g, b]: RGB): string => `vec3(${new Color().setRGB(r / 255, g / 255, b / 255, 'srgb').toArray().map((c) => c.toFixed(4)).join(', ')})`;

const VERTEX_PARS = /* glsl */ `
attribute vec4 bilge;
attribute vec2 inward;
uniform vec4 bilgePlane; // altura, inclinação em x e z, e o z do meio
uniform float bilgeFlow[${MAX_SPOUTS}]; // 0 fechado, 0,3 um fio, 1 à toda
flat varying int vBilgeKind;
flat varying float vBilgeFlow;
varying vec4 vBilgeSpot; // u e v em metros, a meia-largura e quanto falta para a água
float bilgeHeight(vec2 p) { return bilgePlane.x + bilgePlane.y * p.x + bilgePlane.z * (p.y - bilgePlane.w); }
`;

const VERTEX_MAIN = /* glsl */ `
vBilgeKind = int(bilge.x + 0.5);
vBilgeFlow = 1.0;
vBilgeSpot = vec4(0.0);
if (vBilgeKind == ${PLANE}) transformed.y = bilgeHeight(transformed.xz);
else {
  float flow = bilgeFlow[int(bilge.y + 0.5)];
  vBilgeFlow = flow;
  bool strong = flow > 0.5;
  vec3 aim = vec3(inward.x, 0.0, inward.y);
  float speed = strong ? 1.9 : 0.55;
  // Cai do meio do furo à água; com ele submerso, só a superfície ferve.
  float drop = max(position.y - bilgeHeight(position.xz + inward * speed * 0.3), 0.0);
  float fall = sqrt(drop / 4.905);
  if (vBilgeKind == ${SPLASH}) {
    float reach = (strong ? 0.5 : 0.2) * step(0.001, flow);
    vec2 at = position.xz + inward * (speed * fall + (drop > 0.0 ? 0.0 : 0.18)) + bilge.zw * reach;
    transformed = vec3(at.x, bilgeHeight(at) + 0.012, at.y);
    vBilgeSpot = vec4(bilge.zw * reach, reach, drop);
  } else {
    float s = bilge.w * fall;
    vec3 along = aim * speed + vec3(0.0, -9.81 * s, 0.0);
    vec3 at = position + aim * (speed * s) - vec3(0.0, 4.905 * s * s, 0.0);
    // Uma fita virada para quem olha.
    vec3 eye = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 across = normalize(cross(along, eye - at) + vec3(1e-5));
    float width = (strong ? 0.085 : 0.03) * (1.0 + 0.9 * bilge.w) * step(0.03, drop) * step(0.001, flow);
    transformed = at + across * bilge.z * width;
    vBilgeSpot = vec4(bilge.z * width, bilge.w * (drop + 0.4 * speed * fall), width, drop);
  }
}
`;

const FRAGMENT_PARS = /* glsl */ `
uniform highp sampler2DArray waterTexture;
uniform vec4 waterDrift;
uniform highp sampler2D bilgeProfile;
uniform vec2 bilgeRange; // yMin, yMax
uniform vec3 bilgeColor;
uniform vec4 bilgeClock; // anéis, queda do jorro, profundidade
flat varying int vBilgeKind;
flat varying float vBilgeFlow;
varying vec4 vBilgeSpot;
${RIPPLES_GLSL}

/** Meia-largura do casco: a mesma conta com que o mar é tirado de dentro dele, ao contrário. */
float bilgeHalfWidth(vec3 p) {
  float v = (clamp((p.y - bilgeRange.x) / (bilgeRange.y - bilgeRange.x), 0.0, 1.0) * ${CUTOUT_ROWS - 1}.0 + 0.5) / ${CUTOUT_ROWS}.0;
  vec2 ends = textureLod(bilgeProfile, vec2(0.5, v), 0.0).yz;
  float u = (p.z - ends.x) / (ends.y - ends.x);
  if (u < 0.0 || u > 1.0) return -1.0;
  return textureLod(bilgeProfile, vec2((u * ${CUTOUT_COLUMNS - 1}.0 + 0.5) / ${CUTOUT_COLUMNS}.0, v), 0.0).x - ${HULL_INSET};
}
`;

const FRAGMENT_COLOR = /* glsl */ `
vec3 bilgeTilt = vec3(0.0);
{
  const vec3 FOAM = ${linear(PALETTE.foam.light)};
  const vec3 FOAM_SHADE = ${linear(PALETTE.foam.shadow)};
  float shore = vBilgeKind == ${SPOUT} ? 1.0 : bilgeHalfWidth(vShipPosition) - abs(vShipPosition.x);
  if (shore < 0.0) discard;
  // Presa aos pixels do mundo, como toda superfície.
  vec2 meters = vShipPosition.xz;
  vec2 grid = (floor(meters * ${TEXELS_PER_METER}.0) + 0.5) / ${TEXELS_PER_METER}.0;
  if (vBilgeKind == ${PLANE}) {
    vec3 ripples = readRipples(meters, ${TEXELS_PER_METER}.0, dFdx(meters), dFdy(meters));
    float tone = floor(clamp(ripples.z * 1.6 - 0.1, 0.0, 0.999) * 4.0) / 3.0;
    diffuseColor.rgb = mix(bilgeColor * 0.42, bilgeColor * 1.2, tone);
    float froth = readWater(1.0, meters, waterDrift.zw * 0.5, ${TEXELS_PER_METER}.0, dFdx(meters), dFdy(meters)).z;
    float amount = 0.75 * clamp(1.0 - shore / 0.16, 0.0, 1.0);
    bool foamy = froth < amount;
    if (foamy) diffuseColor.rgb = froth < amount * 0.5 ? FOAM : FOAM_SHADE;
    diffuseColor.a = foamy ? 0.9 : mix(0.6, 0.86, clamp(bilgeClock.z / 0.8, 0.0, 1.0)) + 0.06 * tone;
    bilgeTilt = vec3(ripples.x, 0.0, ripples.y) * 0.35;
  } else if (vBilgeKind == ${SPLASH}) {
    vec2 spot = (floor(vBilgeSpot.xy * ${TEXELS_PER_METER}.0) + 0.5) / ${TEXELS_PER_METER}.0;
    float away = length(spot) / vBilgeSpot.z;
    float froth = texture(waterTexture, vec3(grid * 0.25 + floor(bilgeClock.x * 8.0) * 0.2137, 1.0)).z;
    // Fervura no meio e anéis que se abrem.
    float ring = step(fract(away * 2.2 - bilgeClock.x), 0.3) * (1.0 - away);
    float amount = max(1.15 - away * 1.7, ring);
    if (froth >= amount) discard;
    diffuseColor = vec4(froth < amount * 0.6 ? FOAM : FOAM_SHADE, 0.92);
  } else {
    vec2 cell = floor(vec2(vBilgeSpot.x, vBilgeSpot.y - bilgeClock.y) * ${TEXELS_PER_METER}.0);
    // Fios compridos ao longo da queda.
    float streak = texture(waterTexture, vec3((cell * vec2(5.0, 1.0) + 0.5) / 256.0, 1.0)).z;
    float edge = abs(floor(vBilgeSpot.x * ${TEXELS_PER_METER}.0) + 0.5) / (${TEXELS_PER_METER}.0 * vBilgeSpot.z);
    if (edge > 0.62 + 0.45 * streak) discard;
    diffuseColor.rgb = streak < 0.34 ? FOAM : streak < 0.62 ? FOAM_SHADE : mix(bilgeColor * 1.6, FOAM_SHADE, 0.35);
    diffuseColor.a = 0.94;
  }
}
`;

const FRAGMENT_NORMAL = /* glsl */ `
normal = normalize((viewMatrix * vec4(normalize(vec3(0.0, 1.0, 0.0) + bilgeTilt), 0.0)).xyz);
`;

function profileTexture({ data }: HullCutout): DataTexture {
  const texture = new DataTexture(Uint16Array.from(data, (value) => DataUtils.toHalfFloat(value)), CUTOUT_COLUMNS, CUTOUT_ROWS, RGBAFormat, HalfFloatType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** O que a água do porão divide com o mar. */
export interface RippleUniforms extends Readonly<Record<string, IUniform>> {
  readonly waterTexture: IUniform;
  readonly waterDrift: IUniform;
}

export class BilgeWater extends Mesh {
  readonly reach: BilgeReach;
  private readonly slots: readonly HoleSlot[];
  private readonly uniforms: {
    readonly bilgePlane: { value: Vector4 };
    readonly bilgeFlow: { value: number[] };
    readonly bilgeProfile: { value: DataTexture };
    readonly bilgeRange: { value: readonly [number, number] };
    readonly bilgeColor: { value: Color };
    readonly bilgeClock: { value: Vector4 };
  };

  constructor(model: ShipModel, lamps: LampUniforms, ripples: RippleUniforms) {
    const { layout, shape, data } = model;
    const reach = bilgeReach(model);
    const cabin = layout.room('cabin')!;
    const split = Math.min(shape.z(cabin.to), data.length / 2);
    const uniforms = {
      bilgePlane: { value: new Vector4() },
      bilgeFlow: { value: new Array<number>(MAX_SPOUTS).fill(0) },
      bilgeProfile: { value: profileTexture(data.cutout) },
      bilgeRange: { value: [data.cutout.yMin, data.cutout.yMax] as const },
      bilgeColor: { value: new Color() },
      bilgeClock: { value: new Vector4() },
    };
    const material = createSurfaceMaterial({
      lamps,
      transparent: true,
      extra: {
        name: 'bilge',
        uniforms: { ...uniforms, waterTexture: ripples.waterTexture, waterDrift: ripples.waterDrift },
        apply: (shader) => {
          shader.vertexShader = inject(shader.vertexShader, 'common', VERTEX_PARS, 'after');
          shader.vertexShader = inject(shader.vertexShader, 'begin_vertex', VERTEX_MAIN, 'after');
          shader.fragmentShader = inject(shader.fragmentShader, 'common', FRAGMENT_PARS, 'after');
          shader.fragmentShader = inject(shader.fragmentShader, 'color_fragment', FRAGMENT_COLOR, 'after');
          shader.fragmentShader = inject(shader.fragmentShader, 'emissivemap_fragment', FRAGMENT_NORMAL, 'after');
        },
      },
    });
    super(bilgeGeometry(layout.holeSlots, reach, layout.room('hold')!.from < cabin.to ? shape.z(layout.room('hold')!.from) : split), material);
    this.name = 'bilge';
    this.reach = reach;
    this.slots = layout.holeSlots;
    this.uniforms = uniforms;
    this.receiveShadow = true;
    // O shader leva a água ao lugar dela, sempre dentro do casco.
    this.frustumCulled = false;
  }

  /** `flow` diz quanto entra por uma vaga, de 0 a 1; `depth`, a água no meio do porão. */
  show(plane: BilgePlane, depth: number, flow: (slot: number) => number, color: readonly [number, number, number], t: number): void {
    const { bilgePlane, bilgeFlow, bilgeColor, bilgeClock } = this.uniforms;
    bilgePlane.value.set(plane.y, plane.slopeX, plane.slopeZ, plane.z0);
    this.slots.forEach((_, i) => (bilgeFlow.value[i] = flow(i)));
    bilgeColor.value.setRGB(...color);
    // O relógio é grande demais para a GPU: só a parte que se repete vai. O desenho do jorro dá a volta a cada 4 m.
    bilgeClock.value.set((t * 1.5) % 64, (t * 2.4) % 4, depth, 0);
  }

  dispose(): void {
    this.geometry.dispose();
    (this.material as { dispose(): void }).dispose();
    this.uniforms.bilgeProfile.value.dispose();
  }
}
