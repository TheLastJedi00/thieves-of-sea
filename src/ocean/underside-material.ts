import { BackSide, Color, MeshBasicMaterial, type IUniform, type WebGLProgramParametersWithUniforms } from 'three';
import type { Atmosphere, LinearRGB } from '../atmosphere/atmosphere';
import { applyAtmosphere } from '../lighting/atmosphere-material';
import { RIPPLE_MEAN } from '../textures/water-textures';
import { FULL_FOG } from './ocean-grid';
import { RIPPLES_GLSL, VERTEX_NORMAL, VERTEX_PARS, inject } from './water-material';

/** Índice de refração da água: o céu inteiro cabe num círculo de 48,6° acima do olho. */
export const REFRACTION = 1.333;
/** Texels por metro da superfície vista de dentro. */
const DENSITY = 32;
/** Quanto as marolas e as ondas inclinam a superfície: é o que faz o círculo ondular. */
const RIPPLE_TILT = 0.22;
/** Degraus de cor da borda do círculo, das marolas e do sol. */
const STEPS = 5;

/** O céu de fora, que a atmosfera submersa tirou de `ATMOSPHERE_UNIFORMS`. */
export const createAirUniforms = () => ({
  airZenith: { value: new Color() },
  airHorizon: { value: new Color() },
  airGlow: { value: new Color() },
  /** Luz do astro, já com quanto dele se vê. */
  airSun: { value: new Color() },
});

export function setAir({ airZenith, airHorizon, airGlow, airSun }: ReturnType<typeof createAirUniforms>, a: Atmosphere): void {
  const put = ({ value }: { value: Color }, [r, g, b]: LinearRGB, scale = 1): void => void value.setRGB(r * scale, g * scale, b * scale);
  put(airZenith, a.zenith);
  put(airHorizon, a.horizon);
  put(airGlow, a.glow, a.glowStrength);
  put(airSun, a.lightColor, a.lightIntensity * (a.sunDisc + a.moonDisc));
}

const FRAGMENT_PARS = /* glsl */ `
varying vec2 vOceanRest;
varying vec3 vOceanNormal;
uniform highp sampler2DArray waterTexture;
uniform vec2 waterOrigin;
uniform vec4 waterDrift;
uniform vec3 airZenith;
uniform vec3 airHorizon;
uniform vec3 airGlow;
uniform vec3 airSun;
${RIPPLES_GLSL}
float stepped(float value) {
  return floor(value * ${STEPS}.0 + 0.5) / ${STEPS}.0;
}
`;

const FRAGMENT_COLOR = /* glsl */ `
vec2 waterMeters = vOceanRest + waterOrigin;
vec2 waterDx = dFdx(waterMeters), waterDy = dFdy(waterMeters);
vec3 rayDx = dFdx(vAtmosphereRay), rayDy = dFdy(vAtmosphereRay);
vec3 normalDx = dFdx(vOceanNormal), normalDy = dFdy(vOceanNormal);
diffuseColor.rgb = atmosphereHorizon;
if (atmosphereVeil(vAtmosphereRay) < ${FULL_FOG}) {
  // Como na superfície de cima, cada texel tem uma só cor: tudo é calculado no centro dele.
  float footprint = ${DENSITY}.0 * sqrt(max(dot(waterDx, waterDx), dot(waterDy, waterDy)));
  vec2 texelDelta = (floor(waterMeters * ${DENSITY}.0) + 0.5) / ${DENSITY}.0 - waterMeters;
  float texelDet = waterDx.x * waterDy.y - waterDy.x * waterDx.y;
  vec2 toTexel = abs(texelDet) < 1e-14 ? vec2(0.0) : vec2(waterDy.y * texelDelta.x - waterDy.x * texelDelta.y, waterDx.x * texelDelta.y - waterDx.y * texelDelta.x) / texelDet;
  toTexel *= 1.0 - smoothstep(0.7, 1.6, footprint);
  vec3 look = normalize(vAtmosphereRay + rayDx * toTexel.x + rayDy * toTexel.y);
  vec3 ripples = readRipples(waterMeters, ${DENSITY}.0, waterDx, waterDy);
  vec3 up = normalize(normalize(vOceanNormal + normalDx * toTexel.x + normalDy * toTexel.y) + vec3(ripples.x, 0.0, ripples.y) * ${RIPPLE_TILT});

  // Fora do círculo, a superfície é um espelho do fundo, com as marolas em degraus.
  float tone = stepped(clamp(0.5 + 1.1 * (ripples.z - ${RIPPLE_MEAN}), 0.0, 1.0));
  vec3 color = atmosphereSky(reflect(look, -up)) * mix(0.72, 1.4, tone);
  float rise = dot(look, up);
  float leaving = 1.0 - ${(REFRACTION ** 2).toFixed(4)} * (1.0 - rise * rise);
  if (rise > 0.0 && leaving > 0.0) {
    // O olhar sai da água: o céu inteiro, espremido no círculo, e o astro partido pelas marolas.
    vec3 away = ${REFRACTION.toFixed(3)} * look + (sqrt(leaving) - ${REFRACTION.toFixed(3)} * rise) * up;
    vec3 sky = skyOf(airHorizon, airZenith, airGlow, away) * mix(0.9, 1.1, tone);
    float sun = max(dot(away, atmosphereSun), 0.0);
    sky += airSun * (0.5 * stepped(pow(sun, 60.0)) + 0.1 * stepped(pow(sun, 8.0)));
    // A borda clareia a água antes do céu: à noite, é ela que recorta a superfície.
    color = mix(color * 1.35, sky + 0.6 * atmosphereZenith, stepped(smoothstep(0.0, 0.5, sqrt(leaving))));
  }
  diffuseColor.rgb = color;
}
`;

/**
 * A superfície vista de dentro da água: a mesma malha, com as mesmas ondas, pelo avesso. Não recorta os
 * cascos: por baixo, o costado os fecha.
 */
export function createUndersideMaterial(uniforms: Record<string, IUniform>): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ side: BackSide });
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = inject(shader.vertexShader, 'common', `#include <common>\n${VERTEX_PARS}`);
    shader.vertexShader = inject(shader.vertexShader, 'begin_vertex', `${VERTEX_NORMAL}\nvec3 transformed = position + oceanOffset;`);
    shader.vertexShader = inject(shader.vertexShader, 'project_vertex', '#include <project_vertex>\nvOceanPoint = transformed;');
    shader.fragmentShader = inject(shader.fragmentShader, 'common', `#include <common>\n${FRAGMENT_PARS}`);
    shader.fragmentShader = inject(shader.fragmentShader, 'map_fragment', FRAGMENT_COLOR);
  };
  material.customProgramCacheKey = () => 'water-underside';
  return applyAtmosphere(material);
}
