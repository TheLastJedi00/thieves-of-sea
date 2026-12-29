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
  type Vector3,
} from 'three';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS } from '../lighting/atmosphere-glsl';
import { recenter } from '../core/local-origin';
import { lerp } from '../core/math';
import { GRAVITY } from '../sea/waves';
import { Rng } from '../textures/pixel-art';
import { SPRAY_GRID, generateSprayAtlas } from '../textures/spray-art';

/** Partículas vivas ao mesmo tempo, somando todos os navios. */
export const MAX_PARTICLES = 256;
/** Partículas e altura do jato (metros, em um navio de 22 m) no impacto mais fraco e no mais forte. */
const COUNT = [20, 90] as const;
const HEIGHT = [1.5, 6] as const;
/** Duração da saída da água, em segundos: o jato sobe como cortina, não como estouro. */
const EMISSION = 0.3;

/** Nascimento das partículas ainda não usadas: um futuro que nunca chega. */
const UNUSED = 2 ** 30;

/** Um impacto do casco na água. */
export interface SprayBurst {
  /** Ponto de contato e direção para fora do casco, no mundo. */
  origin: Vector3;
  outward: Vector3;
  /** Velocidade do navio, em m/s, que vai em parte com a água, e (em y) a da superfície subindo pela proa. */
  carry: Vector3;
  /** De 0 a 1. */
  strength: number;
  /** Escala do jato pelo tamanho do navio (1 = 22 m). */
  size: number;
  seed: number;
  /** Instante no relógio do mar. */
  time: number;
}

const SPRITES = SPRAY_GRID * SPRAY_GRID;

const VERTEX = /* glsl */ `
#include <common>
attribute vec3 origin; // a partir da malha, que fica perto da câmera
attribute vec3 velocity;
attribute vec3 life; // nascimento, duração, sprite (os índices da segunda metade são espelhados)
uniform float time;
varying vec3 vAtmosphereRay;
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
  vec4 mvPosition = modelViewMatrix * vec4(center, 1.0);
  mvPosition.xy += position.xy;
  gl_Position = projectionMatrix * mvPosition;
  vAtmosphereRay = mvPosition.xyz * mat3(viewMatrix);
  float sprite = mod(life.z, ${SPRITES}.0);
  vec2 cell = vec2(mod(sprite, ${SPRAY_GRID}.0), floor(sprite / ${SPRAY_GRID}.0));
  vec2 corner = life.z < ${SPRITES}.0 ? position.xy : vec2(-position.x, position.y);
  vSpriteUv = (cell + corner + 0.5) / ${SPRAY_GRID}.0;
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
${ATMOSPHERE_GLSL}
uniform sampler2D atlas;
varying vec3 vAtmosphereRay;
varying vec2 vSpriteUv;
flat varying float vWear;

void main() {
  vec4 texel = texture2D(atlas, vSpriteUv);
  // O limiar sobe com a idade: a rajada se desfaz pixel a pixel.
  if (texel.a < mix(0.15, 0.95, pow(vWear, 1.5))) discard;
  gl_FragColor = vec4(atmosphereFogged(texel.rgb * atmosphereFlatLight, vAtmosphereRay), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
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
        uniforms: { ...ATMOSPHERE_UNIFORMS, time: { value: 0 }, atlas: { value: atlas } },
      }),
    );
    this.name = 'spray';
    this.frustumCulled = false;
  }

  update(t: number): void {
    this.material.uniforms.time.value = t - this.start;
    this.visible = this.aliveAt(t) > 0;
  }

  /** Mantém a malha perto de `focus`, a câmera. */
  follow(focus: Vector3): void {
    recenter(this, this.geometry.getAttribute('origin'), focus);
  }

  /** Tira do ar tudo o que já foi lançado. */
  reset(): void {
    const life = this.geometry.getAttribute('life');
    for (let i = 0; i < MAX_PARTICLES; i++) life.setX(i, UNUSED);
    life.needsUpdate = true;
  }

  /** Quantas partículas estão no ar (ou para sair) no instante `t`. */
  aliveAt(t: number): number {
    const life = this.geometry.getAttribute('life');
    let count = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) if (life.getX(i) + life.getY(i) > t - this.start && life.getX(i) !== UNUSED) count++;
    return count;
  }

  /** Lança o jato de um impacto, reaproveitando as partículas mais antigas. */
  burst({ origin, outward, carry, strength, size, seed, time }: SprayBurst): void {
    const rng = new Rng(seed);
    const { origin: from, velocity, life } = this.geometry.attributes;
    const count = Math.round(lerp(COUNT[0], COUNT[1], strength));
    const speed = Math.sqrt(2 * GRAVITY * size * lerp(HEIGHT[0], HEIGHT[1], strength));
    const width = size * lerp(0.8, 2, strength);
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX_PARTICLES;
      // Ao longo do costado (perpendicular à direção para fora), em leque.
      const side = rng.range(-1, 1);
      const reach = rng.range(0.4, 1) * (1 - 0.25 * side * side);
      const up = carry.y + speed * reach;
      const out = speed * rng.range(0.18, 0.5);
      const along = speed * 0.45 * side;
      from.setXYZ(i, origin.x - this.position.x + outward.x * 0.5 - outward.z * side * width, origin.y, origin.z - this.position.z + outward.z * 0.5 + outward.x * side * width);
      velocity.setXYZ(i, carry.x * 0.75 + outward.x * out - outward.z * along, up, carry.z * 0.75 + outward.z * out + outward.x * along);
      // Cortina embaixo, respingos no alto.
      const sprite = reach > 0.82 ? 2 + rng.int(2) : reach > 0.65 ? 1 + rng.int(3) : rng.int(3);
      life.setXYZ(i, time - this.start + rng.next() * EMISSION, (2 * up) / GRAVITY, sprite + (rng.chance(0.5) ? SPRITES : 0));
    }
    for (const attribute of [from, velocity, life]) attribute.needsUpdate = true;
  }
}
