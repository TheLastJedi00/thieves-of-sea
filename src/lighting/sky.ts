import { BufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial, Vector4 } from 'three';
import type { Atmosphere } from '../atmosphere/atmosphere';
import type { StormSky } from '../atmosphere/storm-sky';
import { MAX_WALLS, WALL_HEIGHT } from '../atmosphere/storm-wall';
import { STORM_RADIUS } from '../climate/storms';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS } from './atmosphere-glsl';

/** Raio aparente dos discos, em radianos: maior que o real, para o desenho ter pixels suficientes. */
const SUN_RADIUS = 0.04;
const MOON_RADIUS = 0.045;
/** Pixels no raio do disco. */
const DISC_PIXELS = 8;
/** Células de estrela por lado de cada face do cubo do céu, e a fração delas com estrela. */
const STAR_CELLS = 420;
const STAR_SHARE = 0.0016;
/** Lado do pixel das nuvens, em radianos, e o alto delas, em raios. */
const CLOUD_PIXEL = SUN_RADIUS / DISC_PIXELS;
const WALL_TOP = WALL_HEIGHT / STORM_RADIUS;

const VERTEX = /* glsl */ `
varying vec3 vRay;
void main() {
  // Triângulo que cobre a tela, no plano mais distante.
  gl_Position = vec4(position.xy, 1.0, 1.0);
  vec4 view = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
  vRay = (view.xyz / view.w) * mat3(viewMatrix);
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
${ATMOSPHERE_GLSL}
uniform float sunDisc;
uniform float moonDisc;
uniform float stars;
/** Clarão de cada tempestade: do meio às beiras e altura, em raios, e força; e a semente do desenho dela. */
uniform vec4 stormFlashes[${MAX_WALLS}];
uniform float stormDetail;
varying vec3 vRay;

float hash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

/** Estrelas em uma grade presa ao céu: a mesma célula acende sempre, com qualquer câmera. */
vec3 starLight(vec3 dir) {
  vec3 size = abs(dir);
  float major = max(size.x, max(size.y, size.z));
  vec3 cube = dir / major;
  vec3 face = step(vec3(major), size) * sign(dir);
  vec3 cell = floor((cube - face) * ${(STAR_CELLS / 2).toFixed(1)}) + face * 1000.0;
  float pick = hash(cell);
  if (pick > ${STAR_SHARE}) return vec3(0.0);
  float bright = hash(cell + 7.0);
  return mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.9, 0.75), hash(cell + 13.0)) * (0.15 + 0.85 * bright * bright);
}

/** Posição no disco do astro, em raios, no centro do seu pixel. */
vec2 discPixel(vec3 dir, float radius) {
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), atmosphereSun));
  vec3 up = cross(atmosphereSun, right);
  vec2 p = vec2(dot(dir, right), dot(dir, up)) / radius;
  return (floor(p * ${DISC_PIXELS}.0) + 0.5) / ${DISC_PIXELS}.0;
}

float crater(vec2 p, vec2 at, float radius) {
  return step(length(p - at), radius);
}

/** Tufos redondos em volta de \`p\`: a altura do mais saliente, de 0 a 1, e para que lado ele se vira ali. */
vec3 puffs(vec2 p, float seed) {
  vec2 corner = floor(p - 0.5);
  float top = 0.0;
  vec3 sum = vec3(0.0, 0.0, 1e-4);
  for (int i = 0; i < 4; i++) {
    vec2 cell = corner + vec2(i & 1, i >> 1);
    float pick = hash(vec3(cell, seed));
    vec2 off = (p - cell - 0.5 - 0.6 * (vec2(pick, fract(pick * 57.0)) - 0.5)) / mix(0.55, 0.72, pick);
    float bulge = 1.0 - dot(off, off);
    if (bulge <= 0.0) continue;
    top = max(top, bulge);
    sum += bulge * bulge * vec3(off, 1.0);
  }
  return vec3(top, sum.xy / sum.z);
}

/**
 * As tempestades sobre o céu, em pixels do tamanho dos do sol e presos a cada uma. A chuva é a de
 * \`atmosphereStormed\`, que o mar continua sem emenda; dela para cima, um maciço de tufos com beira
 * recortada, iluminado pelo astro em degraus, e o foco do clarão.
 */
vec3 stormSky(vec3 color, vec3 air, vec3 dir) {
  for (int i = 0; i < ${MAX_WALLS}; i++) {
    if (i >= atmosphereStormCount) break;
    vec4 storm = atmosphereStorms[i];
    float away = max(length(storm.xy), 0.001);
    vec2 toward = storm.xy / away;
    vec2 aside = vec2(-toward.y, toward.x);
    vec2 cell = (floor(vec2(atan(dot(aside, dir.xz), dot(toward, dir.xz)), asin(dir.y)) / ${CLOUD_PIXEL}) + 0.5) * ${CLOUD_PIXEL};
    cell.y = max(cell.y, 0.0);
    vec3 ray = vec3((toward * cos(cell.x) + aside * sin(cell.x)) * cos(cell.y), sin(cell.y)).xzy;
    // Lugar na frente da nuvem, em raios: para os lados e para cima.
    vec2 at = vec2(cell.x, tan(min(cell.y, 1.4))) * max(away - 0.4, 0.4);
    // As cúpulas passam do alto em que o mar e os navios veem a nuvem acabar.
    vec2 chord = stormChord(storm, ray, 1e3, atmosphereStormTop * (1.0 + stormDetail));
    if (chord.y <= chord.x) continue;
    float leave = atmosphereStormTop / max(ray.y, 0.0001);
    float depth = storm.z * stormDepth(storm, ray, min(chord.x, leave), min(chord.y, leave));
    vec3 cloud = mix(atmosphereStormLow, atmosphereStormHigh, 1.0 - exp(-4.0 * ray.y)) + storm.w * FLASH_COLOR;

    vec4 flash = stormFlashes[i];
    // Riscos da chuva sob a base, que somem junto à água.
    float streak = hash(vec3(floor(at.x * 26.0 + at.y * 5.0), flash.w, 2.0)) - 0.5;
    cloud *= 1.0 + 0.22 * streak * stormDetail * smoothstep(0.0, 0.08, at.y) * (1.0 - smoothstep(0.2, 0.32, at.y));
    vec2 off = (at - flash.xy) * vec2(2.6, 3.4);
    float glow = flash.z * smoothstep(0.0, 0.15, at.y) * exp(-dot(off, off));
    float spark = 0.4 * glow;

    // O maciço: base plana, laterais que se abrem para cima e o alto em cúpulas. Fora dele, nenhum tufo a calcular.
    float crown = ${WALL_TOP} * (0.8 + 0.2 * sin(at.x * 5.0 + flash.w) * cos(at.x * 2.3 + 2.0 * flash.w)) - 0.28 * at.x * at.x;
    float inner = min(crown - at.y, 0.6 + 0.3 * at.y - abs(at.x));
    // Ao lado dele, a chuva se desfaz antes de chegar ao alto.
    depth *= 1.0 - stormDetail * smoothstep(0.1, 0.28, at.y) * (1.0 - smoothstep(-0.08, 0.1, inner));
    if (at.y > 0.14 && inner > -0.08) {
      vec3 big = puffs(at * vec2(4.0, 5.0), flash.w);
      vec3 small = puffs(at * vec2(11.0, 13.0), flash.w + 5.0);
      float tuft = 0.65 * big.x + 0.35 * small.x;
      float mass = stormDetail * smoothstep(0.24, 0.3, at.y + 0.1 * tuft);
      depth = mix(depth, step(0.05, inner + 0.13 * tuft) * 1.4 * storm.z, mass);
      vec3 normal = vec3(0.8 * big.yz + 0.8 * small.yz, 0.6);
      vec3 sun = vec3(dot(aside, atmosphereSun.xz), atmosphereSun.y + 0.35, -dot(toward, atmosphereSun.xz));
      float light = clamp(0.35 + 0.6 * dot(normalize(normal), normalize(sun)), 0.0, 1.0) * mix(0.55, 1.0, smoothstep(0.2, 0.55, at.y));
      light = floor(light * 6.0 + 0.5) / 6.0;
      cloud = mix(cloud, cloud * mix(0.6, 1.65, light) + atmosphereSunLight * 0.08 * light * light, mass);
      spark = mix(spark, floor(glow * (0.25 + 0.5 * tuft + 0.4 * light) * 8.0 + 0.5) / 8.0, mass);
    }
    cloud += FLASH_COLOR * 0.75 * stormDetail * spark;
    color = atmosphereCloud(color, air, cloud, ray, chord, depth);
  }
  return color;
}

void main() {
  vec3 dir = normalize(vRay);
  vec3 air = atmosphereSky(dir);
  vec3 color = air;
  float above = smoothstep(0.0, 0.12, dir.y);
  if (stars > 0.0 && dir.y > 0.0) color += starLight(dir) * stars * above;
  if (dir.y > -0.01 && dot(dir, atmosphereSun) > 0.9) {
    if (sunDisc > 0.0 && length(discPixel(dir, ${SUN_RADIUS})) < 1.0) color = mix(color, atmosphereSunLight * 1.4 + 0.5, sunDisc);
    if (moonDisc > 0.0) {
      vec2 p = discPixel(dir, ${MOON_RADIUS});
      if (length(p) < 1.0) {
        float dark = max(max(crater(p, vec2(-0.3, 0.25), 0.32), crater(p, vec2(0.3, -0.2), 0.26)), crater(p, vec2(-0.1, -0.55), 0.18));
        color = mix(color, mix(vec3(0.85, 0.9, 1.0), vec3(0.5, 0.57, 0.72), dark), moonDisc);
      }
    }
  }
  if (atmosphereStormCount > 0) color = stormSky(color, air, dir);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Meio passo de ruído: o gradiente não forma faixas em 8 bits.
  gl_FragColor.rgb += (hash(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 255.0;
}
`;

/** Céu: um triângulo na tela, desenhado depois do que é opaco, só onde nada o cobre. */
export class Sky extends Mesh<BufferGeometry, ShaderMaterial> {
  constructor() {
    const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    super(
      geometry,
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: { ...ATMOSPHERE_UNIFORMS, sunDisc: { value: 0 }, moonDisc: { value: 0 }, stars: { value: 0 }, stormFlashes: { value: Array.from({ length: MAX_WALLS }, () => new Vector4()) }, stormDetail: { value: 0 } },
        depthWrite: false,
      }),
    );
    this.name = 'sky';
    this.frustumCulled = false;
    this.renderOrder = 1;
  }

  update({ sunDisc, moonDisc, stars }: Atmosphere, { walls, detail }: StormSky): void {
    const { uniforms } = this.material;
    uniforms.sunDisc.value = sunDisc;
    uniforms.moonDisc.value = moonDisc;
    uniforms.stars.value = stars;
    uniforms.stormDetail.value = detail;
    walls.forEach(({ id, flash }, i) => (uniforms.stormFlashes.value as Vector4[])[i].set(flash.across, flash.height * WALL_TOP, flash.strength, id % 97));
  }
}
