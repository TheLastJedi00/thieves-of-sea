import {
  DataTexture,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Float32BufferAttribute,
  LinearMipmapLinearFilter,
  Mesh,
  NearestFilter,
  SRGBColorSpace,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  type Vector3,
} from 'three';
import { lerp } from '../core/math';
import { GRAVITY } from '../sea/waves';
import { Rng } from '../textures/pixel-art';
import { SPRAY_GRID, generateSprayAtlas } from '../textures/spray-art';

/** Partículas vivas ao mesmo tempo, somando todos os navios. */
export const MAX_PARTICLES = 256;
/** Partículas e altura do jato (metros) no impacto mais fraco e no mais forte. */
const COUNT = [12, 48] as const;
const HEIGHT = [1.5, 5] as const;
/** Duração da saída da água, em segundos: o jato sobe como cortina, não como estouro. */
const EMISSION = 0.22;

/** Nascimento das partículas ainda não usadas: um futuro que nunca chega. */
const UNUSED = 2 ** 30;

/** Um impacto do casco na água. */
export interface SprayBurst {
  /** Ponto de contato e direção para fora do casco, no mundo. */
  origin: Vector3;
  outward: Vector3;
  /** Velocidade do navio, em m/s: parte dela vai com a água. */
  carry: Vector3;
  /** De 0 a 1. */
  strength: number;
  seed: number;
  /** Instante no relógio do mar. */
  time: number;
}

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec3 origin;
attribute vec3 velocity;
attribute vec3 life; // nascimento, duração, sprite
uniform float time;
varying vec2 vSpriteUv;
flat varying float vWear;

void main() {
  float age = time - life.x;
  if (age < 0.0 || age > life.y) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // fora da tela
    return;
  }
  vWear = age / life.y;
  vec3 center = origin + velocity * age - vec3(0.0, 0.5 * ${GRAVITY.toFixed(2)} * age * age, 0.0);
  vec4 mvPosition = viewMatrix * vec4(center, 1.0);
  mvPosition.xy += position.xy;
  gl_Position = projectionMatrix * mvPosition;
  vec2 cell = vec2(mod(life.z, ${SPRAY_GRID}.0), floor(life.z / ${SPRAY_GRID}.0));
  vSpriteUv = (cell + position.xy + 0.5) / ${SPRAY_GRID}.0;
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform sampler2D atlas;
varying vec2 vSpriteUv;
flat varying float vWear;

void main() {
  vec4 texel = texture2D(atlas, vSpriteUv);
  // O limiar sobe com a idade: a rajada se desfaz pixel a pixel.
  if (texel.a < mix(0.12, 0.85, vWear * vWear)) discard;
  gl_FragColor = vec4(texel.rgb, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/**
 * Jatos de água dos impactos: partículas instanciadas em um só draw call, para todos os
 * navios. A CPU só grava o lançamento; a trajetória sai da idade, no vertex shader.
 */
export class Spray extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  private next = 0;

  /** `start`: instante do relógio do mar a partir do qual a GPU conta o tempo (o relógio absoluto não cabe em 32 bits). */
  constructor(private readonly start: number) {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.instanceCount = MAX_PARTICLES;
    for (const name of ['origin', 'velocity', 'life']) geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3));
    const life = geometry.getAttribute('life');
    for (let i = 0; i < MAX_PARTICLES; i++) life.setX(i, UNUSED);

    const { size, data } = generateSprayAtlas();
    const atlas = new DataTexture(data, size, size);
    atlas.colorSpace = SRGBColorSpace;
    atlas.magFilter = NearestFilter;
    atlas.minFilter = LinearMipmapLinearFilter;
    atlas.generateMipmaps = true;
    atlas.needsUpdate = true;

    super(
      geometry,
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: UniformsUtils.merge([UniformsLib.fog, { time: { value: 0 }, atlas: { value: null } }]),
        fog: true,
      }),
    );
    this.material.uniforms.atlas.value = atlas;
    this.name = 'spray';
    this.frustumCulled = false;
  }

  update(t: number): void {
    this.material.uniforms.time.value = t - this.start;
    this.visible = this.aliveAt(t) > 0;
  }

  /** Quantas partículas estão no ar (ou para sair) no instante `t`. */
  aliveAt(t: number): number {
    const life = this.geometry.getAttribute('life');
    let count = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) if (life.getX(i) + life.getY(i) > t - this.start && life.getX(i) !== UNUSED) count++;
    return count;
  }

  /** Lança o jato de um impacto, reaproveitando as partículas mais antigas. */
  burst({ origin, outward, carry, strength, seed, time }: SprayBurst): void {
    const rng = new Rng(seed);
    const { origin: from, velocity, life } = this.geometry.attributes;
    const count = Math.round(lerp(COUNT[0], COUNT[1], strength));
    const speed = Math.sqrt(2 * GRAVITY * lerp(HEIGHT[0], HEIGHT[1], strength));
    const width = lerp(0.5, 1.4, strength);
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX_PARTICLES;
      // Ao longo do costado (perpendicular à direção para fora), em leque.
      const side = rng.range(-1, 1);
      const up = speed * rng.range(0.55, 1) * (1 - 0.25 * side * side);
      const out = speed * rng.range(0.12, 0.42);
      const along = speed * 0.35 * side;
      from.setXYZ(i, origin.x + outward.x * 0.3 - outward.z * side * width, origin.y, origin.z + outward.z * 0.3 + outward.x * side * width);
      velocity.setXYZ(i, carry.x * 0.6 + outward.x * out - outward.z * along, up, carry.z * 0.6 + outward.z * out + outward.x * along);
      // Rajadas embaixo, gotas no alto; as rajadas saem primeiro.
      const height = up / speed;
      const sprite = height > 0.88 ? 2 + rng.int(2) : rng.int(3);
      life.setXYZ(i, time - this.start + rng.next() * EMISSION, (2 * up) / GRAVITY, sprite);
    }
    for (const attribute of [from, velocity, life]) attribute.needsUpdate = true;
  }
}
