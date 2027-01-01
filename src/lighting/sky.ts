import { BufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial } from 'three';
import type { Atmosphere } from '../atmosphere/atmosphere';
import { CLOUD_PIXEL } from '../atmosphere/cloud-pixel';
import type { StormSky } from '../atmosphere/storm-sky';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS } from './atmosphere-glsl';
import { STORM_SKY_GLSL, STORM_SKY_UNIFORMS, updateStormSky } from './storm-glsl';

/** Pixels no raio do disco. */
const DISC_PIXELS = 8;
/** Raio aparente dos discos, em radianos: maior que o real, para o desenho ter pixels suficientes. */
const SUN_RADIUS = DISC_PIXELS * CLOUD_PIXEL;
const MOON_RADIUS = 0.045;
/** Células de estrela por lado de cada face do cubo do céu, e a fração delas com estrela. */
const STAR_CELLS = 420;
const STAR_SHARE = 0.0016;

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
varying vec3 vRay;

${STORM_SKY_GLSL}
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
  // O alfa passa de 1 no céu limpo e mais ainda no astro: só o Ultra o lê, para os raios e o halo.
  float open = 1.05 + 0.9 * step(0.02, distance(color, air)) * step(0.9, dot(dir, atmosphereSun));
  if (atmosphereStormCount > 0) {
    vec3 clear = color;
    color = stormSky(color, air, dir);
    open = mix(1.0, open, step(distance(color, clear), 0.04));
  }
  gl_FragColor = vec4(color, open);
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
        uniforms: { ...ATMOSPHERE_UNIFORMS, sunDisc: { value: 0 }, moonDisc: { value: 0 }, stars: { value: 0 }, ...STORM_SKY_UNIFORMS },
        depthWrite: false,
      }),
    );
    this.name = 'sky';
    this.frustumCulled = false;
    this.renderOrder = 1;
  }

  update({ sunDisc, moonDisc, stars }: Atmosphere, storms: StormSky, t: number): void {
    const { uniforms } = this.material;
    uniforms.sunDisc.value = sunDisc;
    uniforms.moonDisc.value = moonDisc;
    uniforms.stars.value = stars;
    updateStormSky(storms, t);
  }
}
