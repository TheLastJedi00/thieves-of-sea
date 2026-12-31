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
  Vector3,
} from 'three';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS } from '../lighting/atmosphere-glsl';
import { recenter } from '../core/local-origin';
import { lerp } from '../core/math';
import { GRAVITY } from '../sea/waves';
import { Rng } from '../textures/pixel-art';
import { SPRAY_GRID, generateSprayAtlas } from '../textures/spray-art';

/** Partículas vivas ao mesmo tempo: a faixa dos navios e dos projéteis e a da costa. Uma nunca ocupa lugar da outra. */
export const HULL_PARTICLES = 256;
export const SHORE_PARTICLES = 128;
export const MAX_PARTICLES = HULL_PARTICLES + SHORE_PARTICLES;
/** Partículas e altura do jato (metros, em um navio de 22 m) no impacto mais fraco e no mais forte. */
const COUNT = [20, 90] as const;
const HEIGHT = [1.5, 6] as const;
/** O mesmo num paredão, em metros, e num sopro, que sai estreito por cima da rocha. A largura é a metade do leque. */
type Span = readonly [weak: number, strong: number];
const SHORE_JETS: Record<'wall' | 'blowhole', { count: Span; height: Span; width: Span; lean: number }> = {
  wall: { count: [10, 28], height: [2, 9], width: [2, 4.5], lean: 1 },
  blowhole: { count: [16, 28], height: [4, 12], width: [0.3, 0.6], lean: 0.25 },
};
/** Lado de uma partícula da costa, em metros: são poucas para uma parede inteira. As do casco têm 1 m. */
const SHORE_SIZE = 2.2;
/** O jato de um corpo que passa pela superfície, em metros, da entrada de mansinho à queda do convés. */
const PLUNGE = { count: [9, 36], height: [0.35, 1.6], width: [0.15, 0.4], lean: 0.7 } as const;
/** Partículas da água de um balde. */
const POURED = 14;
/** Lado das partículas miúdas, em metros. */
const PLUNGE_SIZE = 0.45;
/** Lados em que ele se abre. */
const PETALS = 3;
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

/** Uma onda que estoura na costa. */
export interface ShoreBurst extends Pick<SprayBurst, 'origin' | 'outward' | 'strength' | 'seed' | 'time'> {
  readonly blowhole: boolean;
}

/** O que muda de um jato para outro, já em metros e m/s. */
interface Jet {
  count: number;
  speed: number;
  width: number;
  /** Quanto a água se abre para os lados e para fora. */
  lean: number;
  small?: boolean;
}

/** Faixa de partículas: a próxima a usar, a partir da primeira. */
interface Band {
  readonly first: number;
  readonly size: number;
  next: number;
}

const STILL = new Vector3();
const SPRITES = SPRAY_GRID * SPRAY_GRID;
/** Somado ao índice do sprite numa partícula miúda. */
export const SMALL = 2 * SPRITES;

const VERTEX = /* glsl */ `
#include <common>
attribute vec3 origin; // a partir da malha, que fica perto da câmera
attribute vec3 velocity;
attribute vec3 life; // nascimento, duração, sprite (os índices da segunda metade são espelhados, e os de ${SMALL} em diante, miúdos)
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
  // O jato de quem mergulha nasce em volta dos olhos dele: colada neles, a partícula encolhe, ou taparia a tela.
  float plunge = ${PLUNGE_SIZE} * smoothstep(0.4, 2.2, length(mvPosition.xyz));
  mvPosition.xy += position.xy * (life.z >= ${SMALL}.0 ? plunge : gl_InstanceID < ${HULL_PARTICLES} ? 1.0 : ${SHORE_SIZE.toFixed(1)});
  gl_Position = projectionMatrix * mvPosition;
  vAtmosphereRay = mvPosition.xyz * mat3(viewMatrix);
  float sprite = mod(life.z, ${SPRITES}.0);
  vec2 cell = vec2(mod(sprite, ${SPRAY_GRID}.0), floor(sprite / ${SPRAY_GRID}.0));
  vec2 corner = mod(life.z, ${SMALL}.0) < ${SPRITES}.0 ? position.xy : vec2(-position.x, position.y);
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
 * navios e a costa. A CPU só grava o lançamento; a trajetória sai da idade, no vertex shader.
 */
export class Spray extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  private readonly hull: Band = { first: 0, size: HULL_PARTICLES, next: 0 };
  private readonly shore: Band = { first: HULL_PARTICLES, size: SHORE_PARTICLES, next: 0 };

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

  /** Lança o jato de um impacto, reaproveitando as partículas mais antigas dos navios. */
  burst(burst: SprayBurst): void {
    const { origin, outward, strength, size } = burst;
    this.launch(this.hull, { ...burst, origin: origin.clone().addScaledVector(outward, 0.5) }, { count: lerp(...COUNT, strength), speed: speedTo(size * lerp(...HEIGHT, strength)), width: size * lerp(0.8, 2, strength), lean: 1 });
  }

  /** Lança o jato de uma onda na costa, na faixa dela. */
  splash({ strength, blowhole, ...burst }: ShoreBurst): void {
    const { count, height, width, lean } = SHORE_JETS[blowhole ? 'blowhole' : 'wall'];
    this.launch(this.shore, { ...burst, carry: STILL }, { count: lerp(...count, strength), speed: speedTo(lerp(...height, strength)), width: lerp(...width, strength), lean });
  }

  /** Lança o jato de alguém que entra na água ou sai dela em `origin`, na superfície, para todos os lados. */
  plunge({ origin, strength, seed, time }: Pick<SprayBurst, 'origin' | 'strength' | 'seed' | 'time'>): void {
    const { count, height, width, lean } = PLUNGE;
    const jet = { count: lerp(...count, strength) / PETALS, speed: speedTo(lerp(...height, strength)), width: lerp(...width, strength), lean, small: true };
    for (let i = 0; i < PETALS; i++) {
      const heading = (i * 2 * Math.PI) / PETALS + (seed % 7);
      this.launch(this.hull, { origin, outward: new Vector3(Math.sin(heading), 0, Math.cos(heading)), carry: STILL, seed: seed + i, time }, jet);
    }
  }

  /** A água de um balde, que sai de `origin` com `velocity` e se desfaz `fall` segundos depois. */
  pour({ origin, velocity: flight, fall, seed, time }: { readonly origin: Vector3; readonly velocity: Vector3; readonly fall: number; readonly seed: number; readonly time: number }): void {
    const rng = new Rng(seed);
    const { origin: from, velocity, life } = this.geometry.attributes;
    for (let n = 0; n < POURED; n++) {
      const i = this.hull.first + this.hull.next;
      this.hull.next = (this.hull.next + 1) % this.hull.size;
      const spread = (value: number): number => value * rng.range(0.85, 1.05) + rng.range(-0.4, 0.4);
      from.setXYZ(i, origin.x - this.position.x, origin.y, origin.z - this.position.z);
      velocity.setXYZ(i, spread(flight.x), spread(flight.y), spread(flight.z));
      life.setXYZ(i, time - this.start + rng.next() * 0.12, fall, rng.int(SPRITES) + SMALL);
    }
    for (const attribute of [from, velocity, life]) attribute.needsUpdate = true;
  }

  private launch(band: Band, { origin, outward, carry, seed, time }: Pick<SprayBurst, 'origin' | 'outward' | 'carry' | 'seed' | 'time'>, { count, speed, width, lean, small }: Jet): void {
    const rng = new Rng(seed);
    const { origin: from, velocity, life } = this.geometry.attributes;
    for (let n = 0; n < Math.round(count); n++) {
      const i = band.first + band.next;
      band.next = (band.next + 1) % band.size;
      // Ao longo do costado (perpendicular à direção para fora), em leque.
      const side = rng.range(-1, 1);
      const reach = rng.range(0.4, 1) * (1 - 0.25 * side * side);
      const up = carry.y + speed * reach;
      const out = lean * speed * rng.range(0.18, 0.5);
      const along = lean * speed * 0.45 * side;
      from.setXYZ(i, origin.x - this.position.x - outward.z * side * width, origin.y, origin.z - this.position.z + outward.x * side * width);
      velocity.setXYZ(i, carry.x * 0.75 + outward.x * out - outward.z * along, up, carry.z * 0.75 + outward.z * out + outward.x * along);
      // Cortina embaixo, respingos no alto.
      const sprite = reach > 0.82 ? 2 + rng.int(2) : reach > 0.65 ? 1 + rng.int(3) : rng.int(3);
      life.setXYZ(i, time - this.start + rng.next() * EMISSION, (2 * up) / GRAVITY, sprite + (rng.chance(0.5) ? SPRITES : 0) + (small ? SMALL : 0));
    }
    for (const attribute of [from, velocity, life]) attribute.needsUpdate = true;
  }
}

/** Velocidade para subir até `height` metros. */
const speedTo = (height: number): number => Math.sqrt(2 * GRAVITY * height);
