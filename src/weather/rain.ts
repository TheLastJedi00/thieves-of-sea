import {
  Color,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  RGFormat,
  SRGBColorSpace,
  ShaderMaterial,
  Vector3,
  Vector4,
  type Camera,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from 'three';
import type { Weather } from '../climate/climate';
import { mod } from '../core/math';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS } from '../lighting/atmosphere-glsl';
import { WAVES_GLSL, createWaveUniforms, setWaveUniforms } from '../ocean/wave-glsl';
import { LIVE_SEA, type SeaState } from '../sea/sea-state';
import { seaMoment, type SeaMix } from '../sea/waves';
import { velocityTo, windStrength } from '../sea/wind';
import { MAX_COVER_SPANS, sheltered, type CoverSpan } from '../ships/rain-cover';
import { PALETTE } from '../textures/palette';
import { Rng, type RGB } from '../textures/pixel-art';
import { RAIN_ATLAS, STREAK, TUFT, TUFT_BASE, generateRainAtlas } from '../textures/rain-art';

/** Gotas no nível Alto e tufos de maresia, todos no mesmo draw call. */
export const MAX_DROPS = 512;
export const MAX_TUFTS = 64;
/** Flocos de cinza das Brasas: usam os lugares que a maresia deixa vagos. */
export const MAX_FLAKES = MAX_TUFTS;
/** Riscos de vento, no mesmo draw call, em qualquer mar. */
export const MAX_GUSTS = 24;
/** Lado, em metros, do volume de chuva e da área de maresia, que se repetem em volta da câmera. */
export const RAIN_BOX = 12;
export const TUFT_BOX = 36;
/** Quanto os dois volumes avançam na direção do olhar: atrás da câmera, ninguém vê. */
const RAIN_LEAD = 3.5;
/** O mesmo, sob um convés: as gotas de perto não apareceriam, e as janelas podem estar longe. */
const INDOOR_LEAD = 8;
const TUFT_LEAD = 13;
/** Área dos riscos de vento, quanto ela avança no olhar e o alcance deles, em metros. */
const GUST_BOX = 56;
const GUST_LEAD = 16;
const GUST_REACH = [8, 40] as const;
/** Duração de um risco, em segundos. */
const GUST_LIFE = 1.8;
/** Duração de um tufo, em segundos. */
const TUFT_LIFE = 3.2;
/** Tempo de uma volta do floco que cai, em segundos. */
const FLAKE_TURN = 5;

/** O que o vento leva: rapidez no rumo dele e queda, em m/s, num volume de lado `box` que se repete. */
export interface Drifting {
  readonly speed: number;
  readonly fall: number;
  readonly box: number;
}
/** Três camadas de gotas, cada uma com a sua velocidade: a chuva não cai em bloco. */
export const RAIN_LAYERS: readonly Drifting[] = [
  { speed: 5, fall: 10, box: RAIN_BOX },
  { speed: 6.2, fall: 11.2, box: RAIN_BOX },
  { speed: 4.4, fall: 8.8, box: RAIN_BOX },
];
export const TUFTS: Drifting = { speed: 8, fall: 0, box: TUFT_BOX };
export const GUSTS: Drifting = { speed: 11, fall: 0, box: GUST_BOX };
export const FLAKES: Drifting = { speed: 1.5, fall: 0.45, box: RAIN_BOX };

const wrap = (v: Vector3, box: number): Vector3 => v.set(mod(v.x, box), mod(v.y, box), mod(v.z, box));

export function velocityOf({ speed, fall }: Drifting, heading: number): Vector3 {
  const { x, z } = velocityTo(heading, speed);
  return new Vector3(x, -fall, z);
}

/**
 * Soma a `drift` o avanço de `dt` segundos com o vento de agora, módulo o lado do volume. Multiplicado
 * pelo relógio absoluto, um giro mínimo do vento levaria as gotas a quilômetros dali.
 */
export const blow = (drift: Vector3, what: Drifting, heading: number, dt: number): Vector3 => wrap(drift.addScaledVector(velocityOf(what, heading), dt), what.box);

/** Deslocamento de uma camada em relação à câmera, módulo `box`, em precisão dupla: as posições distantes não cabem nos 32 bits da GPU. */
export const wrapOffset = (out: Vector3, drift: Vector3, center: Vector3, box: number): Vector3 => wrap(out.subVectors(drift, center), box);

/** Tufos e gotas desenhados com a chuva em `rain` (0 a 1) e o limite de gotas do nível de qualidade. */
export function rainCounts(rain: number, dropLimit: number): { tufts: number; drops: number } {
  const amount = Math.min(Math.max(rain, 0), 1);
  return { tufts: Math.round(amount * MAX_TUFTS), drops: Math.round(amount * Math.min(dropLimit, MAX_DROPS)) };
}

/** Flocos desenhados com `ash` (0 a 1) no ar. A Tempestade os lava: a maresia toma o lugar deles. */
export const flakeCount = (ash: number, tufts: number): number => Math.min(Math.round(ash * MAX_FLAKES), MAX_TUFTS - tufts);

/** Riscos de vento desenhados em cada mar. */
export const gustCount = (mix: SeaMix): number => Math.min(Math.round(windStrength(mix) * MAX_GUSTS), MAX_GUSTS);

/** A mesma conta de `sheltered`, em `src/ships/rain-cover.ts`. `ray` vai da câmera ao ponto, em eixos do mundo. */
const RAIN_COVER_GLSL = /* glsl */ `
uniform int coverCount;
uniform vec4 coverSpans[${MAX_COVER_SPANS}]; // z0, z1, y0, y1
uniform float coverWidths[${MAX_COVER_SPANS}];
uniform mat4 rayToShip;

bool sheltered(vec3 ray, float margin) {
  vec3 p = (rayToShip * vec4(ray, 1.0)).xyz;
  for (int i = 0; i < ${MAX_COVER_SPANS}; i++) {
    if (i >= coverCount) break;
    vec4 span = coverSpans[i];
    if (p.z < span.x - margin || p.z > span.y + margin || abs(p.x) > coverWidths[i] + margin) continue;
    if (p.y < margin + mix(span.z, span.w, clamp((p.z - span.x) / (span.y - span.x), 0.0, 1.0))) return true;
  }
  return false;
}
`;

const ATLAS = `${RAIN_ATLAS}.0`;

const VERTEX = /* glsl */ `
#include <common>
${WAVES_GLSL}
${RAIN_COVER_GLSL}
attribute vec4 seed; // posição no volume (0 a 1) e sorteio
uniform vec3 rainOffsets[${RAIN_LAYERS.length}];
uniform vec3 rainAxes[${RAIN_LAYERS.length}]; // para onde cada camada cai
uniform vec3 rainCenter; // centro do volume, a partir da câmera
uniform vec3 tuftOffset;
uniform vec3 tuftCenter;
uniform float tuftPulse;
uniform int tuftCount;
uniform vec3 flakeOffset;
uniform float flakePulse;
uniform int flakeCount;
uniform vec3 gustOffset;
uniform vec3 gustCenter;
uniform vec3 gustAxis;
uniform float gustPulse;
uniform int gustCount;
varying vec3 vAtmosphereRay;
varying vec2 vRainUv;
flat varying float vWear;
flat varying float vMist;
flat varying float vAsh; // tom do floco de cinza; 0 no que é água

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // fora da tela
  vAtmosphereRay = vec3(0.0);
  vRainUv = vec2(0.0);
  vWear = 0.5;
  vMist = 0.0;
  vAsh = 0.0;
  vec3 ray;
  vec3 along; // meio comprimento da peça
  vec3 across;
  float margin;
  if (gl_InstanceID < ${MAX_TUFTS} && gl_InstanceID >= ${MAX_TUFTS} - flakeCount) {
    vec3 at = mod(seed.xyz * ${FLAKES.box}.0 + flakeOffset, ${FLAKES.box}.0) - ${FLAKES.box / 2}.0;
    float turn = 6.2831853 * (seed.w + flakePulse);
    vec3 rim = abs(at) / ${FLAKES.box / 2}.0;
    ray = rainCenter + at + 0.3 * vec3(sin(turn), 0.0, cos(turn));
    if (length(ray) < 1.8) return;
    vec3 side = normalize(cross(ray, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
    vec3 up = normalize(cross(side, ray));
    // Metade de um texel, em metros; o floco são os primeiros 5 × 4 texels de um risco, a cabeça da gota.
    float texel = mix(1.0, 2.0, fract(seed.w * 13.0)) * (1.0 - smoothstep(0.85, 1.0, max(rim.x, max(rim.y, rim.z)))) / 128.0;
    along = (side * cos(turn) + up * sin(turn)) * 5.0 * texel;
    across = (up * cos(turn) - side * sin(turn)) * ${STREAK.height}.0 * texel;
    margin = 0.05;
    vAsh = mix(0.2, 1.0, fract(seed.w * 29.0));
    vRainUv = (vec2(0.0, floor(seed.w * ${STREAK.rows}.0)) + (position.xy + 0.5) * vec2(5.0 / ${STREAK.height}.0, 1.0)) * ${STREAK.height}.0 / ${ATLAS};
  } else if (gl_InstanceID < ${MAX_TUFTS}) {
    if (gl_InstanceID >= tuftCount) return;
    vec2 at = mod(seed.xz * ${TUFT_BOX}.0 + tuftOffset.xz, ${TUFT_BOX}.0) - ${TUFT_BOX / 2}.0;
    vec3 waveNormal;
    vec3 compression;
    // Preso à água: o ponto de repouso anda com o vento, e a onda o levanta.
    vec4 climate = oceanClimate(at);
    vec3 wave = oceanWave(at, climate.x, oceanSwell(at, climate), shoreBed(at), 0.0, waveNormal, compression);
    ray = tuftCenter + vec3(at.x, 0.0, at.y) + wave + vec3(0.0, 0.35, 0.0);
    if (length(ray) < 3.0) return;
    float age = fract(seed.y + tuftPulse);
    vec2 rim = abs(at) / ${TUFT_BOX / 2}.0;
    // Nasce e morre desfeito em pixels, também na borda da área.
    vWear = max(abs(age * 2.0 - 1.0), smoothstep(0.75, 1.0, max(rim.x, rim.y)));
    vWear = mix(0.25, 1.0, vWear * vWear);
    vMist = 1.0;
    float size = mix(0.8, 1.3, seed.w);
    along = normalize(vec3(-ray.z, 0.0, ray.x)) * ${(TUFT.width / 128).toFixed(3)} * size;
    across = vec3(0.0, ${(TUFT.height / 128).toFixed(3)} * size, 0.0);
    margin = 0.35;
    float sprite = floor(fract(seed.w * 7.0) * ${TUFT.count}.0);
    vRainUv = vec2(position.x + 0.5, (${TUFT_BASE}.0 + (sprite + position.y + 0.5) * ${TUFT.height}.0) / ${ATLAS});
  } else if (gl_InstanceID < ${MAX_TUFTS + MAX_GUSTS}) {
    if (gl_InstanceID - ${MAX_TUFTS} >= gustCount) return;
    vec2 at = mod(seed.xz * ${GUST_BOX}.0 + gustOffset.xz, ${GUST_BOX}.0) - ${GUST_BOX / 2}.0;
    // Do nível do mar à altura das velas baixas; o risco corre reto.
    ray = gustCenter + vec3(at.x, mix(1.2, 9.0, seed.w), at.y);
    float reach = length(ray);
    if (reach < ${GUST_REACH[0]}.0 || reach > ${GUST_REACH[1]}.0) return;
    float grow = sin(3.14159265 * fract(seed.y + gustPulse));
    // Quatro vezes maior que a gota: de longe, um traço de um pixel de textura sumiria.
    along = -gustAxis * ${(STREAK.width / 32).toFixed(1)} * grow;
    across = normalize(cross(along, ray) + vec3(0.0, 1e-4, 0.0)) * ${(1.5 / 32).toFixed(5)};
    // Longe do convés: perto dele, o risco pareceria um objeto caindo.
    margin = 3.0;
    vMist = 0.9;
    // Só a linha fina do desenho, sem a cabeça da gota.
    float sprite = floor(fract(seed.w * 5.0) * ${STREAK.columns * STREAK.rows}.0);
    vec2 cell = vec2(mod(sprite, ${STREAK.columns}.0), floor(sprite / ${STREAK.columns}.0));
    vRainUv = (cell + vec2(position.x + 0.5, (position.y + 1.5) / ${STREAK.height}.0)) * vec2(${STREAK.width}.0, ${STREAK.height}.0) / ${ATLAS};
  } else {
    int layer = gl_InstanceID % ${RAIN_LAYERS.length};
    vec3 at = mod(seed.xyz * ${RAIN_BOX}.0 + rainOffsets[layer], ${RAIN_BOX}.0) - ${RAIN_BOX / 2}.0;
    ray = rainCenter + at;
    vec3 axis = rainAxes[layer];
    vec3 side = cross(axis, ray);
    // Perto demais, um risco viraria uma barra na tela.
    if (length(ray) < 1.8 || dot(side, side) < 0.04) return;
    vec3 rim = abs(at) / ${RAIN_BOX / 2}.0;
    float shrink = 1.0 - smoothstep(0.85, 1.0, max(rim.x, max(rim.y, rim.z)));
    along = -axis * ${(STREAK.width / 128).toFixed(3)} * shrink; // u = 0 é a gota, na frente
    across = normalize(side) * ${(STREAK.height / 128).toFixed(5)};
    margin = 0.05;
    float sprite = floor(seed.w * ${STREAK.columns * STREAK.rows}.0);
    vec2 cell = vec2(mod(sprite, ${STREAK.columns}.0), floor(sprite / ${STREAK.columns}.0));
    vRainUv = (cell + position.xy + 0.5) * vec2(${STREAK.width}.0, ${STREAK.height}.0) / ${ATLAS};
  }
  // Nenhum trecho da peça pode estar sob o convés: as pontas e o meio.
  if (sheltered(ray, margin) || sheltered(ray - along, margin) || sheltered(ray + along, margin)) return;
  ray += along * position.x * 2.0 + across * position.y * 2.0;
  vAtmosphereRay = ray;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * ray, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
${ATMOSPHERE_GLSL}
uniform sampler2D atlas;
uniform vec3 rainShadow;
uniform vec3 rainBase;
uniform vec3 rainLight;
uniform vec3 ashShadow;
uniform vec3 ashLight;
varying vec3 vAtmosphereRay;
varying vec2 vRainUv;
flat varying float vWear;
flat varying float vMist;
flat varying float vAsh;

void main() {
  vec2 texel = texture2D(atlas, vRainUv).rg;
  if (texel.g < vWear) discard;
  vec3 color = texel.r < 0.5 ? mix(rainShadow, rainBase, texel.r * 2.0) : mix(rainBase, rainLight, texel.r * 2.0 - 1.0);
  if (vAsh > 0.0) color = mix(ashShadow, ashLight, vAsh * texel.r);
  color *= atmosphereFlatLight;
  // A água deixa ver o céu atrás dela: sem isso, a gota sumiria no cinza da névoa.
  vec3 sky = atmosphereSky(normalize(vAtmosphereRay));
  color = mix(color + sky * 0.15 * texel.r, mix(color, sky, 0.55), vMist);
  gl_FragColor = vec4(atmosphereFogged(color, vAtmosphereRay), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const linear = ([r, g, b]: RGB): Color => new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);

/** Navio que abriga da chuva e do vento. */
export interface RainShip {
  object: Object3D;
  cover: readonly CoverSpan[];
}

/**
 * Riscos de vento, em qualquer mar, cinza das Brasas e chuva e maresia da Tempestade em um só draw call. Cada camada só
 * guarda quanto o vento já a levou; a posição de cada gota sai disso no vertex shader, presa ao mundo e
 * repetida em volta da câmera. Só aparência: não precisa ser igual entre jogadores. Os pixels são opacos
 * ou descartados, como nos jatos: nada a ordenar nem a misturar.
 */
export class Rain extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  /** Limite de gotas do nível de qualidade. */
  dropLimit = MAX_DROPS;
  private ship: RainShip | null = null;
  private sea: SeaState = LIVE_SEA;
  private time: number | null = null;
  /** Quanto cada camada já andou, módulo o volume dela. */
  private readonly drifts = { rain: RAIN_LAYERS.map(() => new Vector3()), tufts: new Vector3(), gusts: new Vector3(), flakes: new Vector3() };
  private readonly center = new Vector3();
  private readonly eye = new Vector3();
  private readonly look = new Vector3();
  private readonly weather = {
    ...createWaveUniforms(),
    coverCount: { value: 0 },
    coverSpans: { value: Array.from({ length: MAX_COVER_SPANS }, () => new Vector4()) },
    coverWidths: { value: new Array<number>(MAX_COVER_SPANS).fill(0) },
    rayToShip: { value: new Matrix4() },
    rainOffsets: { value: RAIN_LAYERS.map(() => new Vector3()) },
    rainAxes: { value: RAIN_LAYERS.map(() => new Vector3()) },
    rainCenter: { value: new Vector3() },
    tuftOffset: { value: new Vector3() },
    tuftCenter: { value: new Vector3() },
    tuftPulse: { value: 0 },
    tuftCount: { value: 0 },
    flakeOffset: { value: new Vector3() },
    flakePulse: { value: 0 },
    flakeCount: { value: 0 },
    gustOffset: { value: new Vector3() },
    gustCenter: { value: new Vector3() },
    gustAxis: { value: new Vector3() },
    gustPulse: { value: 0 },
    gustCount: { value: 0 },
  };

  constructor() {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const rng = new Rng(2026);
    geometry.setAttribute('seed', new InstancedBufferAttribute(Float32Array.from({ length: (MAX_TUFTS + MAX_GUSTS + MAX_DROPS) * 4 }, () => rng.next()), 4));
    geometry.instanceCount = 0;

    const atlas = new DataTexture(generateRainAtlas(), RAIN_ATLAS, RAIN_ATLAS, RGFormat);
    atlas.needsUpdate = true;
    const { spray: { shadow, base, light }, ash } = PALETTE;
    super(geometry, new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, side: DoubleSide }));
    this.material.uniforms = {
      ...ATMOSPHERE_UNIFORMS,
      ...this.weather,
      atlas: { value: atlas },
      rainShadow: { value: linear(shadow) },
      rainBase: { value: linear(base) },
      rainLight: { value: linear(light) },
      ashShadow: { value: linear(ash.shadow) },
      ashLight: { value: linear(ash.light) },
    };
    this.name = 'rain';
    this.frustumCulled = false;
    this.visible = false;
    // Depois do que é opaco, que já esconde a maior parte das gotas, e antes do céu.
    this.renderOrder = 0.5;
  }

  setShip(ship: RainShip): void {
    const { cover } = ship;
    this.ship = ship;
    this.weather.coverCount.value = cover.length;
    cover.forEach(({ z0, z1, y0, y1, halfWidth }, i) => {
      this.weather.coverSpans.value[i].set(z0, z1, y0, y1);
      this.weather.coverWidths.value[i] = halfWidth;
    });
  }

  /** Leva a chuva ao instante `t` do relógio do mar, com o clima de quem olha e a intensidade `amount` da atmosfera. */
  update(sea: SeaState, { heading, mix, ash }: Weather, t: number, amount: number): void {
    const { drifts, weather } = this;
    const dt = t - (this.time ?? t);
    RAIN_LAYERS.forEach((layer, i) => {
      blow(drifts.rain[i], layer, heading, dt);
      weather.rainAxes.value[i].copy(velocityOf(layer, heading)).normalize();
    });
    blow(drifts.tufts, TUFTS, heading, dt);
    blow(drifts.gusts, GUSTS, heading, dt);
    blow(drifts.flakes, FLAKES, heading, dt);
    weather.gustAxis.value.copy(velocityOf(GUSTS, heading)).normalize();
    const { tufts, drops } = rainCounts(amount, this.dropLimit);
    this.visible = true;
    this.geometry.instanceCount = MAX_TUFTS + MAX_GUSTS + drops;
    weather.gustCount.value = gustCount(mix);
    weather.tuftCount.value = tufts;
    weather.flakeCount.value = flakeCount(ash, tufts);
    this.sea = sea;
    this.time = t;
  }

  /** Põe os volumes diante da câmera. */
  place(camera: Camera): void {
    const { weather, drifts, center, eye, look } = this;
    const time = this.time ?? 0;
    eye.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(look);
    let indoors = false;
    if (this.ship) {
      const { object, cover } = this.ship;
      const toShip = weather.rayToShip.value.copy(object.matrixWorld).invert();
      const { x, y, z } = center.copy(eye).applyMatrix4(toShip);
      indoors = sheltered(cover, x, y, z);
      toShip.multiply(new Matrix4().makeTranslation(eye));
    }
    center.copy(eye).addScaledVector(look, indoors ? INDOOR_LEAD : RAIN_LEAD);
    weather.rainCenter.value.subVectors(center, eye);
    drifts.rain.forEach((drift, i) => wrapOffset(weather.rainOffsets.value[i], drift, center, RAIN_BOX));
    wrapOffset(weather.flakeOffset.value, drifts.flakes, center, FLAKES.box);
    weather.flakePulse.value = mod(time / FLAKE_TURN, 1);

    center.set(eye.x + look.x * TUFT_LEAD, 0, eye.z + look.z * TUFT_LEAD);
    weather.tuftCenter.value.subVectors(center, eye);
    wrapOffset(weather.tuftOffset.value, drifts.tufts, center, TUFT_BOX);
    weather.tuftPulse.value = mod(time / TUFT_LIFE, 1);
    center.set(eye.x + look.x * GUST_LEAD, 0, eye.z + look.z * GUST_LEAD);
    weather.gustCenter.value.subVectors(center, eye);
    wrapOffset(weather.gustOffset.value, drifts.gusts, center, GUST_BOX);
    weather.gustPulse.value = mod(time / GUST_LIFE, 1);
    setWaveUniforms(weather, seaMoment(this.sea, time, { originX: center.x, originZ: center.z }));
  }

  /** O Three.js chama antes de desenhar, já com a câmera do quadro no lugar. */
  override onBeforeRender = (_renderer: WebGLRenderer, _scene: Scene, camera: Camera): void => this.place(camera);
}
