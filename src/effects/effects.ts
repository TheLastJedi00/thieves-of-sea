import { DataTexture, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, LinearMipmapLinearFilter, Mesh, NearestFilter, SRGBColorSpace, ShaderMaterial, type Vector3 } from 'three';
import type { Atmosphere } from '../atmosphere/atmosphere';
import { lightReach } from '../atmosphere/sight';
import { recenter } from '../core/local-origin';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS } from '../lighting/atmosphere-glsl';
import { EFFECTS_ATLAS, EFFECT_SPRITES, generateEffectsAtlas } from '../textures/effects-art';
import { MAX_WORDS, WORD_GLOW, windOn, type Particle } from './recipes';

/** Partículas ao mesmo tempo, no nível Alto. As palavras têm lugares próprios. */
export const MAX_EFFECTS = 256;
const SLOTS = MAX_EFFECTS + MAX_WORDS;
/** Nascimento de lugar vazio: um futuro que nunca chega. */
const UNUSED = 2 ** 30;

const VERTEX = /* glsl */ `
#include <common>
attribute vec3 origin; // a partir da malha, que fica perto da câmera
attribute vec3 velocity;
attribute vec4 span; // nascimento, duração, quadros, luz própria
attribute vec3 motion; // arrasto, queda, largura final
attribute vec2 wind; // velocidade que o vento dá, em X e Z
attribute vec4 rect; // recorte do atlas, em pixels
attribute vec4 look; // tinta, largura inicial
uniform float time;
varying vec3 vAtmosphereRay;
varying vec2 vSpriteUv;
varying vec3 vTint;
flat varying vec3 vState; // idade de 0 a 1, luz própria, palavra

void main() {
  float age = time - span.x;
  if (age < 0.0 || age > span.y) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // fora da tela
    return;
  }
  float wear = age / span.y;
  bool word = span.w >= ${WORD_GLOW.toFixed(1)};
  // Com arrasto, a partícula para no ar e passa a andar com o vento.
  float reach = motion.x > 0.0 ? (1.0 - exp(-motion.x * age)) / motion.x : age;
  vec3 center = origin + velocity * reach + vec3(wind.x, 0.0, wind.y) * (age - reach) - vec3(0.0, 0.5 * motion.y * age * age, 0.0);
  float width = mix(look.w, motion.z, sqrt(wear));
  if (word) width *= min(wear / 0.1, 1.0) * (1.0 + 0.3 * sin(min(wear / 0.28, 1.0) * PI));
  vec4 mvPosition = modelViewMatrix * vec4(center, 1.0);
  mvPosition.xy += position.xy * width * vec2(1.0, rect.w / rect.z);
  // Mais perto da câmera, no mesmo lugar da tela: nem a fumaça nem um mastro tapam a palavra.
  if (word) mvPosition.xyz *= 0.5;
  gl_Position = projectionMatrix * mvPosition;
  vAtmosphereRay = mvPosition.xyz * mat3(viewMatrix);
  float frame = min(floor(wear * span.z), span.z - 1.0);
  vSpriteUv = (rect.xy + vec2(rect.z * frame, 0.0) + (position.xy + 0.5) * rect.zw) / ${EFFECTS_ATLAS}.0;
  vTint = look.rgb;
  vState = vec3(wear, word ? 1.0 : span.w * (1.0 - 0.7 * wear), word ? 1.0 : 0.0);
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
${ATMOSPHERE_GLSL}
uniform sampler2D atlas;
uniform float lightReach;
varying vec3 vAtmosphereRay;
varying vec2 vSpriteUv;
varying vec3 vTint;
flat varying vec3 vState;

void main() {
  vec4 texel = texture2D(atlas, vSpriteUv);
  // O limiar sobe com a idade: a mancha se desfaz pixel a pixel, sem transparência.
  if (texel.a < mix(0.15, 0.95, pow(vState.x, vState.z > 0.0 ? 9.0 : 1.5))) discard;
  float own = vState.y;
  vec3 color = texel.rgb * vTint * mix(atmosphereFlatLight, vec3(vState.z > 0.0 ? 1.0 : 1.7), own);
  // Luz própria atravessa a névoa e a noite, como a das luminárias.
  float seen = own * (1.0 - smoothstep(0.55 * lightReach, lightReach, length(vAtmosphereRay)));
  gl_FragColor = vec4(mix(atmosphereFogged(color, vAtmosphereRay), color, seen), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Clarões, fumaça, faíscas, lascas e palavras de todos os navios, em 1 draw call. */
export class Effects extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  /** Partículas do nível de qualidade. */
  private capacity = MAX_EFFECTS;
  private next = 0;
  private nextWord = 0;
  private readonly ends = new Float64Array(SLOTS);

  /** `start`: instante a partir do qual a GPU conta o tempo (o relógio absoluto não cabe em 32 bits). */
  constructor(private readonly start: number) {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.instanceCount = SLOTS;
    for (const [name, size] of [['origin', 3], ['velocity', 3], ['span', 4], ['motion', 3], ['wind', 2], ['rect', 4], ['look', 4]] as const) {
      geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(SLOTS * size), size));
    }
    const span = geometry.getAttribute('span');
    for (let i = 0; i < SLOTS; i++) span.setX(i, UNUSED);
    const { size, data } = generateEffectsAtlas();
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
        uniforms: { ...ATMOSPHERE_UNIFORMS, time: { value: 0 }, lightReach: { value: 800 }, atlas: { value: atlas } },
      }),
    );
    this.name = 'effects';
    this.frustumCulled = false;
    this.visible = false;
  }

  set limit(count: number) {
    this.capacity = Math.min(count, MAX_EFFECTS);
    this.next %= this.capacity;
    this.ends.fill(0, this.capacity, MAX_EFFECTS);
    const span = this.geometry.getAttribute('span');
    for (let i = this.capacity; i < MAX_EFFECTS; i++) span.setX(i, UNUSED);
    span.needsUpdate = true;
  }

  aliveAt(t: number): number {
    return this.ends.reduce((count, end) => count + (end > t ? 1 : 0), 0);
  }

  /** Lança partículas, reaproveitando as mais antigas. */
  emit(particles: readonly Particle[]): void {
    if (particles.length === 0) return;
    const { origin, velocity, span, motion, wind, rect, look } = this.geometry.attributes;
    for (const p of particles) {
      let i = this.next;
      if (p.glow >= WORD_GLOW) {
        i = MAX_EFFECTS + this.nextWord;
        this.nextWord = (this.nextWord + 1) % MAX_WORDS;
      } else this.next = (this.next + 1) % this.capacity;
      origin.setXYZ(i, p.position.x - this.position.x, p.position.y, p.position.z - this.position.z);
      velocity.setXYZ(i, p.velocity.x, p.velocity.y, p.velocity.z);
      span.setXYZW(i, p.birth - this.start, p.life, p.frames, p.glow);
      motion.setXYZ(i, p.drag, p.gravity, p.size[1]);
      const blown = windOn(p);
      wind.setXY(i, blown.x, blown.z);
      const [x, y, w, h] = EFFECT_SPRITES[p.sprite];
      rect.setXYZW(i, x, y, w, h);
      look.setXYZW(i, p.tint[0], p.tint[1], p.tint[2], p.size[0]);
      this.ends[i] = p.birth + p.life;
    }
    for (const attribute of [origin, velocity, span, motion, wind, rect, look]) attribute.needsUpdate = true;
  }

  /** Mantém a malha perto de `focus`, a câmera. */
  follow(focus: Vector3): void {
    recenter(this, this.geometry.getAttribute('origin'), focus);
  }

  /** Tira do ar tudo o que já foi lançado. */
  reset(): void {
    this.ends.fill(0);
    const span = this.geometry.getAttribute('span');
    for (let i = 0; i < SLOTS; i++) span.setX(i, UNUSED);
    span.needsUpdate = true;
  }

  update(t: number, atmosphere: Pick<Atmosphere, 'rain'>): void {
    this.material.uniforms.time.value = t - this.start;
    this.material.uniforms.lightReach.value = lightReach(atmosphere);
    this.visible = this.ends.some((end) => end > t);
  }
}
