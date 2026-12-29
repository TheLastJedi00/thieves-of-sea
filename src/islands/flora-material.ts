import { DoubleSide, MeshLambertMaterial, Vector3, type IUniform, type WebGLProgramParametersWithUniforms } from 'three';
import { applyAtmosphere } from '../lighting/atmosphere-material';
import { CUTOUT } from '../textures/foliage-art';
import type { IslandUniforms } from '../textures/island-textures';
import { LAYER_SIZE } from '../textures/surfaces';
import { JOINTS_GLSL, MODELS_GLSL } from './models';
import { SWAY_GLSL } from './sway';

/** Trecho em que um modelo dá lugar ao outro, em metros. */
export const SWAP = 10;
/** Parte final do alcance do último modelo em que ele se desfaz. */
export const LAST_FADE = 0.1;
/** A tinta vai de 0 a isto, em 8 bits por cor. */
export const TINT_RANGE = 2;

export const createFloraUniforms = () => ({
  /** Olho, a partir da origem da malha. */
  floraEye: { value: new Vector3() },
  /** Vento no lugar do olho: X e Z vezes a força, e a fase do relógio. */
  floraWind: { value: new Vector3() },
});
export type FloraUniforms = ReturnType<typeof createFloraUniforms>;

/** Os dados de cada instância, na ordem em que ficam no buffer. */
export const FLORA_ATTRIBUTES = ['floraPlace', 'floraShape', 'floraLook', 'floraPose'] as const;
/** Os cartões não têm pose. */
export const CARD_ATTRIBUTES = 3;

const VERTEX_PARS = /* glsl */ `
attribute vec4 floraPlace; // pé, a partir da origem da malha; rumo
attribute vec4 floraShape; // tamanho; modelo; onde começa a aparecer e onde some, em metros do olho (negativo no último modelo)
attribute vec4 floraLook; // tinta; quanto da ilha se vê; fase; tombo
uniform vec3 floraEye;
${MODELS_GLSL}
#ifndef FLORA_CARD
attribute vec4 floraPose; // força da passada, cabeça, asas e inclinação
${JOINTS_GLSL}
#endif
${SWAY_GLSL}
varying vec2 vFloraUv; // em pixels, a partir do canto do recorte
flat varying vec4 vFloraRect;
flat varying vec2 vFloraSkin; // superfície; se o recorte se repete
flat varying vec3 vFloraSight; // fim do modelo, começo dele, quanto da ilha se vê
varying vec4 vFloraTint; // tinta e luz
varying vec3 vFloraNormal;
`;

const VERTEX_SHAPE = /* glsl */ `
float floraAway = distance(floraPlace.xyz, floraEye);
float floraEnd = abs(floraShape.w);
float floraBand = floraShape.w < 0.0 ? ${LAST_FADE} * floraEnd : ${SWAP}.0;
vFloraSight = vec3(clamp((floraEnd - floraAway) / floraBand, 0.0, 1.0), clamp((floraShape.z - floraAway) / ${SWAP}.0, 0.0, 1.0), floraLook.y);
vec3 objectNormal = vec3(0.0, 1.0, 0.0);
vec3 floraPoint = floraPlace.xyz;
vFloraUv = vec2(0.0);
vFloraRect = vec4(1.0);
vFloraSkin = vec2(0.0);
vFloraTint = vec4(1.0);
ModelVertex m;
// Os quads que o modelo não usa, e as instâncias já fora do alcance, encolhem num ponto.
if (vFloraSight.x > vFloraSight.y && modelAt(floraShape.y, int(position.x), m)) {
  vec2 ahead = vec2(sin(floraPlace.w), -cos(floraPlace.w));
  #ifndef FLORA_CARD
    poseModel(m, floraPose, floraLook.z, floraLook.w);
  #endif
  vec3 body = m.at * floraShape.x;
  #ifdef FLORA_CARD
    // De frente para o olho, sem sair do prumo; o z do cartão vai no rumo da planta.
    vec2 sight = normalize(floraPlace.xz - floraEye.xz + vec2(1e-4, 0.0));
    if (m.wrap == 3 && dot(vec2(-sight.y, sight.x), ahead) < 0.0) body.x = -body.x;
    floraPoint += vec3(-sight.y * body.x - ahead.x * body.z, body.y, sight.x * body.x - ahead.y * body.z);
    objectNormal = vec3(-sight.x * m.normal.z, m.normal.y, -sight.y * m.normal.z);
  #else
    #define FLORA_TURN(v) vec3(-ahead.y * v.x - ahead.x * v.z, v.y, ahead.x * v.x - ahead.y * v.z)
    floraPoint += FLORA_TURN(body);
    objectNormal = FLORA_TURN(m.normal);
  #endif
  // O pé fica parado; mais acima, a planta vai com o vento e baixa um pouco.
  float push = m.sway * floraShape.x * swayAt(floraLook.z, m.at.y);
  floraPoint.xz += floraWind.xy * push;
  floraPoint.y -= 0.3 * dot(floraWind.xy, floraWind.xy) * push;
  vFloraUv = m.wrap == 2 ? m.uv * floraShape.x : m.uv;
  vFloraRect = m.rect;
  vFloraSkin = vec2(m.surface, m.wrap == 1 || m.wrap == 2 ? 1.0 : 0.0);
  vFloraTint = vec4(vec3(mod(floraLook.x, 256.0), mod(floor(floraLook.x / 256.0), 256.0), floor(floraLook.x / 65536.0)) * ${(TINT_RANGE / 255).toFixed(7)} * m.tint, m.shade);
}
`;

const fragmentPars = (surfaces: number): string => /* glsl */ `
varying vec2 vFloraUv;
flat varying vec4 vFloraRect;
flat varying vec2 vFloraSkin;
flat varying vec3 vFloraSight;
varying vec4 vFloraTint;
varying vec3 vFloraNormal;
uniform highp sampler2DArray islandColorMap;
uniform highp sampler2DArray islandNormalMap;
uniform vec4 islandLayers[${surfaces}];

/** Pontilhado de Bayer 4 × 4, o mesmo do terreno. */
float floraOrder() {
  ivec2 cell = ivec2(gl_FragCoord.xy / 2.0) & 3;
  int m = cell.x ^ cell.y;
  return (float(((m & 1) << 3) | ((cell.y & 1) << 2) | (m & 2) | ((cell.y & 2) >> 1)) + 0.5) / 16.0;
}
`;

const FRAGMENT_COLOR = /* glsl */ `
// O que some e o que surge usam metades opostas do mesmo pontilhado: a planta nunca fica furada.
float order = floraOrder();
if (order > vFloraSight.x || order <= vFloraSight.y || order > vFloraSight.z) discard;
vec2 floraDx = dFdx(vFloraUv), floraDy = dFdy(vFloraUv);
vec2 skinUv = vFloraSkin.y < 0.5 ? clamp(vFloraUv, vec2(0.02), vFloraRect.zw - 0.02) : mod(vFloraUv, vFloraRect.zw);
// Além do terceiro mipmap, um recorte vazaria no vizinho.
float floraShrink = min(1.0, 7.9 / max(max(length(floraDx), length(floraDy)), 1e-4));
vec2 mapDx = floraDx * floraShrink / ${LAYER_SIZE}.0, mapDy = floraDy * floraShrink / ${LAYER_SIZE}.0;
vec4 skinLayer = islandLayers[int(vFloraSkin.x + 0.5)];
// Um recorte de camada fora da memória não tem contorno: melhor nada que um retângulo cheio.
if (skinLayer.w < 0.0 && vFloraSkin.y < 0.5) discard;
vec3 skinAt = vec3((vFloraRect.xy + skinUv) / ${LAYER_SIZE}.0, skinLayer.w);
vec4 skin = skinLayer.w < 0.0 ? vec4(skinLayer.rgb, 1.0) : textureGrad(islandColorMap, skinAt, mapDx, mapDy);
if (skin.a < ${CUTOUT}) discard;
diffuseColor.rgb = skin.rgb * vFloraTint.rgb * vFloraTint.a;
`;

/** As normais já saem da copa para fora: o verso de uma folha pega a mesma luz que a frente. */
const FRAGMENT_NORMAL = /* glsl */ `
normal = normalize(vFloraNormal);
#ifndef FLORA_CARD
{
  vec3 ex = dFdx(-vViewPosition), ey = dFdy(-vViewPosition);
  vec3 across = cross(ey, normal), down = cross(normal, ex);
  vec3 t = across * floraDx.x + down * floraDy.x;
  vec3 b = across * floraDx.y + down * floraDy.y;
  float size = max(dot(t, t), dot(b, b));
  float detail = 1.0 - smoothstep(1.0, 6.0, length(floraDx));
  if (size > 0.0 && detail > 0.0 && skinLayer.w >= 0.0) {
    vec3 bump = textureGrad(islandNormalMap, skinAt, mapDx, mapDy).xyz * 2.0 - 1.0;
    normal = normalize(mat3(t * inversesqrt(size), b * inversesqrt(size), normal) * vec3(bump.xy * detail, bump.z));
  }
}
#endif
`;

const inject = (source: string, chunk: string, code: string): string => {
  const include = `#include <${chunk}>`;
  if (!source.includes(include)) throw new Error(`Shader sem ${include}`);
  return source.replace(include, () => code);
};

/** Material das plantas, pedras e animais: a forma sai dos modelos na placa de vídeo. Com `card`, o quad vira para o olho. */
export function createFloraMaterial(uniforms: Record<string, IUniform>, islands: IslandUniforms, card: boolean): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ side: DoubleSide });
  if (card) material.defines = { FLORA_CARD: '' };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms, islands);
    let vertex = shader.vertexShader;
    vertex = inject(vertex, 'common', `#include <common>\n${VERTEX_PARS}`);
    vertex = inject(vertex, 'beginnormal_vertex', VERTEX_SHAPE);
    vertex = inject(vertex, 'begin_vertex', 'vec3 transformed = floraPoint;\nvFloraNormal = normalMatrix * objectNormal;');
    shader.vertexShader = vertex;
    let fragment = shader.fragmentShader;
    fragment = inject(fragment, 'common', `#include <common>\n${fragmentPars(islands.islandLayers.value.length)}`);
    fragment = inject(fragment, 'map_fragment', FRAGMENT_COLOR);
    fragment = inject(fragment, 'normal_fragment_maps', FRAGMENT_NORMAL);
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () => `flora${card ? '-card' : ''}`;
  return applyAtmosphere(material);
}
