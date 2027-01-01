import { DataTexture, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, LinearMipmapLinearFilter, Mesh, NearestFilter, SRGBColorSpace, ShaderMaterial, type Vector3 } from 'three';
import type { Atmosphere } from '../atmosphere/atmosphere';
import { lightReach } from '../atmosphere/sight';
import { recenter } from '../core/local-origin';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS } from '../lighting/atmosphere-glsl';
import { EFFECTS_ATLAS, EFFECT_SPRITES, generateEffectsAtlas } from '../textures/effects-art';
import { PULSE_SLOTS, PULSE_UNIFORMS, pulseSlot } from '../islands/heat-glow';
import { LANDMARK_GLSL, LANDMARK_UNIFORMS } from '../lighting/landmark-glsl';
import { BLUSH_HEIGHT, COLUMN_FADE } from '../world/volcano';
import { MAX_WORDS, WORD_GLOW, windOn, type Particle } from './recipes';

/** Partículas ao mesmo tempo, no nível Alto. As palavras têm lugares próprios. */
export const MAX_EFFECTS = 512;
/** A partir de quantas partículas cada faísca vai com outra. */
const RICH = 512;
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
#ifdef VOLCANIC
attribute vec4 plume; // na fumaça de uma coluna: borda da cratera, alcance, 1 com o véu do marco, lugar do pulso
uniform float islandPulses[${PULSE_SLOTS}];
flat varying vec4 vPlume; // alcance, véu do marco, luz da lava na base e largura
varying float vAbove; // altura acima da borda
#endif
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
#ifdef VOLCANIC
  // A coluna se abre em rolos desiguais, sorteados pelo nascimento: longe da boca, para não descer sobre a borda.
  if (plume.y > 0.0) {
    vec3 pick = fract(vec3(0.754, 0.569, 0.438) * floor(span.x * 7.0)) - 0.5;
    float open = smoothstep(0.03, 0.35, wear);
    center += vec3(0.9 * pick.x, 0.35 * pick.y, 0.9 * pick.z) * width * open;
    width *= 1.0 + 0.7 * pick.y * open;
  }
#endif
  vec4 mvPosition = modelViewMatrix * vec4(center, 1.0);
  mvPosition.xy += position.xy * width * vec2(1.0, rect.w / rect.z);
  // Mais perto da câmera, no mesmo lugar da tela: nem a fumaça nem um mastro tapam a palavra.
  if (word) mvPosition.xyz *= 0.5;
  gl_Position = projectionMatrix * mvPosition;
  vAtmosphereRay = mvPosition.xyz * mat3(viewMatrix);
  float frame = min(floor(wear * span.z), span.z - 1.0);
  vSpriteUv = (rect.xy + vec2(rect.z * frame, 0.0) + (position.xy + 0.5) * rect.zw) / ${EFFECTS_ATLAS}.0;
  vTint = look.rgb;
#ifdef VOLCANIC
  vPlume = vec4(plume.y, plume.z, islandPulses[int(plume.w + 0.5)], width);
  vAbove = center.y + position.y * width - plume.x;
  // Além do corte da câmera, ela fica presa ao plano de fundo.
  gl_Position.z = min(gl_Position.z, gl_Position.w * (1.0 - 1e-6));
#endif
  vState = vec3(wear, word ? 1.0 : span.w * (1.0 - 0.7 * wear), word ? 1.0 : 0.0);
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
${ATMOSPHERE_GLSL}
#ifdef VOLCANIC
${LANDMARK_GLSL}
uniform float night;
flat varying vec4 vPlume;
varying float vAbove;
#endif
uniform sampler2D atlas;
uniform float lightReach;
varying vec3 vAtmosphereRay;
varying vec2 vSpriteUv;
varying vec3 vTint;
flat varying vec3 vState;

void main() {
  vec4 texel = texture2D(atlas, vSpriteUv);
  // O limiar sobe com a idade: a mancha se desfaz pixel a pixel, sem transparência.
  float least = mix(0.15, 0.95, pow(vState.x, vState.z > 0.0 ? 9.0 : 1.5));
#ifdef VOLCANIC
  // No fim do alcance, ou com uma tempestade no caminho, a coluna se desfaz do mesmo jeito.
  if (vPlume.x > 0.0) {
    float sight = 1.0 - clamp((length(vAtmosphereRay) / vPlume.x - ${COLUMN_FADE}) / ${(1 - COLUMN_FADE).toFixed(3)}, 0.0, 1.0);
    if (vPlume.y > 0.0) sight *= (1.0 - landmarkCover) * smoothstep(0.0, 0.03, landmarkSeen(vAtmosphereRay));
    if (sight <= 0.0) discard;
    least = mix(1.0, least, sight);
  }
#endif
  if (texel.a < least) discard;
  float own = vState.y;
  vec3 color = texel.rgb * vTint * mix(atmosphereFlatLight, vec3(vState.z > 0.0 ? 1.0 : 1.7), own);
  // Luz própria atravessa a névoa e a noite, como a das luminárias.
  float seen = own * (1.0 - smoothstep(0.55 * lightReach, lightReach, length(vAtmosphereRay)));
#ifdef VOLCANIC
  if (vPlume.x > 0.0) {
    // O laranja da lava, por baixo de cada mancha: a mesma conta de \`columnBlush\`.
    float blush = night * vPlume.z * (1.0 - clamp(vAbove / ${BLUSH_HEIGHT}.0, 0.0, 1.0));
    color += texel.rgb * vec3(1.0, 0.3, 0.06) * (0.4 * blush * blush);
  }
  vec3 fogged = vPlume.y > 0.0 ? landmarkFogged(color, vAtmosphereRay) : atmosphereFogged(color, vAtmosphereRay);
#else
  vec3 fogged = atmosphereFogged(color, vAtmosphereRay);
#endif
  gl_FragColor = vec4(mix(fogged, color, seen), 1.0 + seen * (1.0 - vState.z)); // o que brilha, sem as palavras: só o Ultra lê
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface EffectsOptions {
  /** Lugares, sem contar as palavras. */
  readonly capacity?: number;
  /** Só os vulcões: cada partícula tem o lugar dela (`put`), e a fumaça das colunas conhece o vulcão. */
  readonly volcanic?: boolean;
}

/** Clarões, fumaça, faíscas, lascas e palavras de todos os navios, ou os sinais dos vulcões, em 1 draw call. */
export class Effects extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  /** Partículas do nível de qualidade. */
  private capacity: number;
  private readonly most: number;
  private next = 0;
  private nextWord = 0;
  /** As palavras vêm antes das partículas: os lugares que sobram no fim nem são desenhados. */
  private readonly base: number;
  private readonly ends: Float64Array;

  /** `start`: instante a partir do qual a GPU conta o tempo (o relógio absoluto não cabe em 32 bits). */
  constructor(private readonly start: number, { capacity = MAX_EFFECTS, volcanic = false }: EffectsOptions = {}) {
    const base = volcanic ? 0 : MAX_WORDS;
    const slots = base + capacity;
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.instanceCount = slots;
    for (const [name, size] of [['origin', 3], ['velocity', 3], ['span', 4], ['motion', 3], ['wind', 2], ['rect', 4], ['look', 4], ...(volcanic ? ([['plume', 4]] as const) : [])] as const) {
      geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(slots * size), size));
    }
    const span = geometry.getAttribute('span');
    for (let i = 0; i < slots; i++) span.setX(i, UNUSED);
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
        defines: volcanic ? { VOLCANIC: '' } : {},
        uniforms: { ...ATMOSPHERE_UNIFORMS, ...(volcanic ? { ...LANDMARK_UNIFORMS, ...PULSE_UNIFORMS, night: { value: 0 } } : {}), time: { value: 0 }, lightReach: { value: 800 }, atlas: { value: atlas } },
      }),
    );
    this.most = this.capacity = capacity;
    this.base = base;
    this.ends = new Float64Array(slots);
    this.name = volcanic ? 'volcanoes' : 'effects';
    this.frustumCulled = false;
    this.visible = false;
  }

  set limit(count: number) {
    this.capacity = Math.min(count, this.most);
    this.next %= this.capacity;
    const { base } = this;
    this.geometry.instanceCount = base + this.capacity;
    this.ends.fill(0, base + this.capacity);
    const span = this.geometry.getAttribute('span');
    for (let i = base + this.capacity; i < base + this.most; i++) span.setX(i, UNUSED);
    span.needsUpdate = true;
  }

  aliveAt(t: number): number {
    return this.ends.reduce((count, end) => count + (end > t ? 1 : 0), 0);
  }

  /** Lança partículas, reaproveitando as mais antigas. */
  emit(particles: readonly Particle[]): void {
    const all = this.capacity < RICH ? particles : particles.flatMap((it) => (it.sprite === 'spark' ? [it, { ...it, velocity: { x: -it.velocity.z, y: it.velocity.y * 0.8, z: it.velocity.x } }] : [it]));
    this.put(all.map((particle) => {
      let i = this.base + this.next;
      if (particle.glow >= WORD_GLOW) {
        i = this.nextWord;
        this.nextWord = (this.nextWord + 1) % MAX_WORDS;
      } else this.next = (this.next + 1) % this.capacity;
      return { slot: i, particle };
    }));
  }

  /** Grava cada partícula no lugar dela. */
  put(births: readonly { readonly slot: number; readonly particle: Particle }[]): void {
    if (births.length === 0) return;
    const { origin, velocity, span, motion, wind, rect, look, plume } = this.geometry.attributes;
    for (const { slot: i, particle: p } of births) {
      origin.setXYZ(i, p.position.x - this.position.x, p.position.y, p.position.z - this.position.z);
      velocity.setXYZ(i, p.velocity.x, p.velocity.y, p.velocity.z);
      span.setXYZW(i, p.birth - this.start, p.life, p.frames, p.glow);
      motion.setXYZ(i, p.drag, p.gravity, p.size[1]);
      const blown = windOn(p);
      wind.setXY(i, blown.x, blown.z);
      const [x, y, w, h] = EFFECT_SPRITES[p.sprite];
      rect.setXYZW(i, x, y, w, h);
      look.setXYZW(i, p.tint[0], p.tint[1], p.tint[2], p.size[0]);
      plume?.setXYZW(i, p.plume?.rim ?? 0, p.plume?.reach ?? 0, p.plume?.landmark ? 1 : 0, p.plume ? pulseSlot(p.plume) : 0);
      this.ends[i] = p.birth + p.life;
    }
    for (const attribute of [origin, velocity, span, motion, wind, rect, look, ...(plume ? [plume] : [])]) attribute.needsUpdate = true;
  }

  /** Mantém a malha perto de `focus`, a câmera. */
  follow(focus: Vector3): void {
    recenter(this, this.geometry.getAttribute('origin'), focus);
  }

  /** Tira do ar tudo o que já foi lançado. */
  reset(): void {
    this.ends.fill(0);
    const span = this.geometry.getAttribute('span');
    for (let i = 0; i < span.count; i++) span.setX(i, UNUSED);
    span.needsUpdate = true;
  }

  update(t: number, atmosphere: Pick<Atmosphere, 'rain' | 'night'>): void {
    this.material.uniforms.time.value = t - this.start;
    this.material.uniforms.lightReach.value = lightReach(atmosphere);
    if (this.material.uniforms.night) this.material.uniforms.night.value = atmosphere.night;
    this.visible = this.ends.some((end) => end > t);
  }
}
