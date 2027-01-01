import { Vector3, Vector4 } from 'three';
import type { WetEffects } from '../atmosphere/quality';
import { LAYER_SIZE } from './surfaces';

/** Quanto um navio está molhado, e as medidas dele para saber onde. */
export interface WetUniforms {
  /** Chuva, proa, estibordo e bombordo, de 0 a 1. */
  wetShares: { value: Vector4 };
  /** Meio comprimento, meia boca e altura do convés. */
  wetHull: { value: Vector3 };
  /** Altura da faixa que as ondas molham. */
  wetLine: { value: number };
}

export const createWetUniforms = (length: number, beam: number, deck: number): WetUniforms => ({
  wetShares: { value: new Vector4() },
  wetHull: { value: new Vector3(length / 2, beam / 2, deck) },
  wetLine: { value: 0 },
});

/** O aspecto do molhado no nível de qualidade, comum a todos os navios: quanto escurece, e a força do brilho do astro e do céu. */
export const WET_LOOK = { wetLook: { value: new Vector3() } };
export const setWetLook = ({ dark, sun, sky }: WetEffects): unknown => WET_LOOK.wetLook.value.set(dark, sun, sky);

/** Vem depois dos varyings da superfície e das luminárias. */
export const WET_PARS = /* glsl */ `
uniform vec4 wetShares;
uniform vec3 wetHull;
uniform float wetLine;
uniform vec3 wetLook;

float wetHash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1137));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}

float wetNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f *= f * (3.0 - 2.0 * f);
  return mix(mix(wetHash(i), wetHash(i + vec2(1.0, 0.0)), f.x), mix(wetHash(i + vec2(0.0, 1.0)), wetHash(i + 1.0), f.x), f.y);
}

/** Umidade do lugar, antes das manchas: só do lado de fora e a céu aberto. */
float wetAt(vec3 p, float zone, float sky) {
  if (zone > 0.5) return 0.0;
  float side = p.x / wetHull.y;
  float bow = smoothstep(-0.35, -0.75, p.z / wetHull.x);
  float sides = max(wetShares.z * smoothstep(0.3, 0.9, side), wetShares.w * smoothstep(0.3, 0.9, -side));
  float thrown = max(wetShares.y * bow, sides) * (1.0 - smoothstep(wetHull.z + 1.2, wetHull.z + 4.0, p.y));
  float above = max(wetShares.x, thrown) * smoothstep(0.1, 0.35, sky);
  // A faixa das ondas é só do costado: o poço da porta da sala também fica baixo, mas dentro da amurada.
  float outer = max(step(0.45, abs(side)), step(0.72, abs(p.z / wetHull.x)));
  return max(above, outer * (1.0 - smoothstep(wetLine - 0.3, wetLine + 0.5, p.y)));
}
`;

/**
 * Manchas em grupos de texels, com um degrau úmido na beira. Escurece a cor; o veio e as frestas ficam, porque a conta
 * só a multiplica. `wetShown`, de 0 a 1, diz ao brilho o que está molhado.
 */
export const WET_DARKEN = (dry: string): string => /* glsl */ `
float wetShown = 0.0;
{
  float wet = ${dry} ? 0.0 : wetAt(vShipPosition, gl_FrontFacing ? vSurfaceZones.x : vSurfaceZones.y, gl_FrontFacing ? vSurfaceAo.x : vSurfaceAo.y);
  if (wet > 0.0) {
    vec2 texel = vSurfaceUv * ${LAYER_SIZE}.0;
    vec2 spot = floor(texel) + 0.5;
    float pattern = 0.65 * wetNoise(spot / 17.0) + 0.35 * wetNoise(spot / 5.0);
    float patches = 0.5 * (step(pattern, wet * 1.25 - 0.12) + step(pattern, wet * 1.25 - 0.25));
    // De longe, onde o texel é menor que o pixel, vale a média das manchas.
    vec2 spread = fwidth(texel);
    wetShown = mix(patches, wet, smoothstep(1.0, 3.0, max(spread.x, spread.y)));
    diffuseColor.rgb *= 1.0 - wetLook.x * wetShown * vec3(1.05, 1.0, 0.88);
  }
}
`;

/**
 * Brilho em até 4 degraus por texel. O astro só brilha onde a luz dele chega: a sombra sai do que a luz direta deixou na
 * superfície. O céu só aparece rente, e pouco: madeira encerada, e não espelho.
 */
export const WET_GLOSS = /* glsl */ `
if (wetShown > 0.0 && wetLook.y > 0.0) {
  vec2 texel = vSurfaceUv * ${LAYER_SIZE}.0;
  vec3 eyeward = -vViewPosition;
  vec3 dpx = dFdx(eyeward);
  vec3 dpy = dFdy(eyeward);
  vec2 dtx = dFdx(texel);
  vec2 dty = dFdy(texel);
  float det = dtx.x * dty.y - dtx.y * dty.x;
  vec2 off = floor(texel) + 0.5 - texel;
  // De longe, o centro do texel não muda nada, e a conta perde a precisão.
  if (abs(det) > 1e-5 && abs(det) < 1.0) eyeward += dpx * ((off.x * dty.y - off.y * dty.x) / det) + dpy * ((off.y * dtx.x - off.x * dtx.y) / det);
  vec3 toEye = -normalize(eyeward);
  vec3 toSun = (viewMatrix * vec4(atmosphereSun, 0.0)).xyz;
  float facing = max(dot(normal, toSun), 0.0);
  float reached = clamp(reflectedLight.directDiffuse.g / max(facing * atmosphereSunLight.g * BRDF_Lambert(diffuseColor.rgb).g, 1e-5), 0.0, 1.0);
  float shine = pow(max(dot(normal, normalize(toSun + toEye)), 0.0), 48.0) * smoothstep(0.0, 0.15, facing);
  float rim = pow(1.0 - clamp(dot(normal, toEye), 0.0, 1.0), 4.0);
  shine = floor(shine * 4.0 + 0.5) / 4.0;
  rim = floor(rim * 4.0 + 0.5) / 4.0;
  vec3 up = reflect(-toEye, normal) * mat3(viewMatrix);
  vec3 above = wetLook.z > 0.0 && rim > 0.0 ? atmosphereSky(normalize(vec3(up.x, max(up.y, 0.02), up.z))) : vec3(0.0);
  totalEmissiveRadiance += wetShown * (wetLook.y * shine * reached * atmosphereSunLight * 0.18 + wetLook.z * rim * above * 0.22);
}
`;
