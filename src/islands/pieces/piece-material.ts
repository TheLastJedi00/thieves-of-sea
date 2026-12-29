import { DataTexture, DoubleSide, FloatType, MeshLambertMaterial, NearestFilter, RGBAFormat, type WebGLProgramParametersWithUniforms } from 'three';
import { applyAtmosphere } from '../../lighting/atmosphere-material';
import { islandLayer, type IslandUniforms } from '../../textures/island-textures';
import { TANGENT_FRAME_GLSL } from '../../textures/surface-material';
import { getSurfaceTextures } from '../../textures/surface-textures';
import { LAYER_SIZE, TEXELS_PER_METER } from '../../textures/surfaces';
import { HEAT } from '../../world/heat';
import { HEAT_GLSL, PULSE_SLOTS, PULSE_UNIFORMS } from '../heat-glow';
import { STRATA_GLSL } from '../strata-glsl';
import { AMBIENT_FLOOR, DITHER_GLSL } from '../terrain-material';
import { PIECE_STEPS } from './packed-mesh';
import { ISLAND_CODE, MASONRY_CODE } from './piece';

/** Peças na memória ao mesmo tempo: uma ilha grande tem dezenas de paredes. */
export const MAX_PIECES = 512;
/** Passo em que as placas da lava viva se repetem, em metros: um múltiplo dos 2 m da textura. */
export const LAVA_TILE = 64;

export const createPieceUniforms = () => ({
  /**
   * Por peça: a origem, a partir da origem da malha, e quanto dela aparece. É uma textura, de 8 KiB, porque um celular
   * só garante uns 200 vetores de uniforms.
   */
  pieceOrigins: { value: originsTexture() },
});

function originsTexture(): DataTexture {
  const texture = new DataTexture(new Float32Array(4 * MAX_PIECES), MAX_PIECES, 1, RGBAFormat, FloatType);
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}
export type PieceUniforms = ReturnType<typeof createPieceUniforms>;

const VERTEX_PARS = /* glsl */ `
attribute vec4 pieceTint; // raiz da tinta; calor
attribute vec2 pieceUv;
attribute vec4 pieceLook; // código da superfície; céu de frente e do verso
attribute vec4 piecePoint; // o buffer de position inteiro: o quarto número é o lugar da peça e do pulso
uniform highp sampler2D pieceOrigins;
uniform float islandPulses[${PULSE_SLOTS}];
varying vec3 vPieceTint;
varying vec2 vPieceUv;
varying vec2 vPieceSky;
varying float vPieceHeat;
flat varying vec3 vPieceLook; // código; quanto aparece; pulso do vulcão
varying highp vec3 vPieceWorld;
`;

const VERTEX_POSITION = /* glsl */ `
int piecePlace = int(piecePoint.w + 0.5);
vec4 pieceOrigin = texelFetch(pieceOrigins, ivec2(piecePlace % ${MAX_PIECES}, 0), 0);
vec3 transformed = position / ${PIECE_STEPS}.0 + pieceOrigin.xyz;
vPieceTint = pieceTint.rgb * pieceTint.rgb;
vPieceHeat = pieceTint.a;
vPieceUv = pieceUv / ${PIECE_STEPS}.0;
vPieceSky = pieceLook.yz / 255.0;
vPieceLook = vec3(pieceLook.x, pieceOrigin.w, islandPulses[piecePlace / ${MAX_PIECES}]);
vPieceWorld = transformed + vec3(modelMatrix[3].x, 0.0, modelMatrix[3].z);
`;

/**
 * A lava viva é colada ao terreno, que ao longe muda de forma: a profundidade dela fica um pouco à frente, no
 * mesmo lugar da tela. São 30 cm de perto e 7 m a 300 m.
 */
const VERTEX_DEPTH = /* glsl */ `
if (pieceTint.a > ${((HEAT.warm + HEAT.live) / 2).toFixed(2)}) {
  float away = -mvPosition.z;
  vec4 nearer = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + min(0.3 + 0.00008 * away * away, 0.1 * away), 1.0);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}
`;

const fragmentPars = (surfaces: number): string => /* glsl */ `
uniform highp sampler2DArray surfaceColorMap;
uniform highp sampler2DArray surfaceNormalMap;
uniform highp sampler2DArray islandColorMap;
uniform highp sampler2DArray islandNormalMap;
uniform vec4 islandLayers[${surfaces}];
varying vec3 vPieceTint;
varying vec2 vPieceUv;
varying vec2 vPieceSky;
varying float vPieceHeat;
flat varying vec3 vPieceLook;
varying highp vec3 vPieceWorld;
${DITHER_GLSL}
${STRATA_GLSL}
${HEAT_GLSL}
${TANGENT_FRAME_GLSL}
float lavaHash(ivec2 cell, int period) {
  uvec2 q = uvec2((cell % period + period) % period) * uvec2(1597334677u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334677u;
  n ^= n >> 15u;
  return float((n * 2246822519u) >> 8u) / 16777216.0;
}
/** Placas da lava viva, de 0 a 1, com pontos a cada \`size\` metros. */
float lavaPlates(vec2 p, float size) {
  vec2 cell = floor(p / size);
  vec2 f = p / size - cell;
  f *= f * (3.0 - 2.0 * f);
  ivec2 c = ivec2(cell);
  int period = int(${LAVA_TILE}.0 / size);
  return mix(mix(lavaHash(c, period), lavaHash(c + ivec2(1, 0), period), f.x), mix(lavaHash(c + ivec2(0, 1), period), lavaHash(c + ivec2(1, 1), period), f.x), f.y);
}
`;

const FRAGMENT_COLOR = /* glsl */ `
if (vPieceLook.y < 1.0 && terrainHidden(vPieceLook.y)) discard;
const float PIECE_SCALE = ${TEXELS_PER_METER / LAYER_SIZE};
int pieceCode = int(vPieceLook.x + 0.5);
vec2 pieceDx = dFdx(vPieceUv) * PIECE_SCALE, pieceDy = dFdy(vPieceUv) * PIECE_SCALE;
vec3 pieceBump = vec3(0.0, 0.0, 1.0);
float pieceDull = 1.0;
bool pieceLive = vPieceHeat > ${((HEAT.warm + HEAT.live) / 2).toFixed(2)};
float piecePlate = 0.5;
if (pieceLive) {
  vec2 texel = (floor(vPieceUv * ${TEXELS_PER_METER / 4}.0) + 0.5) / ${TEXELS_PER_METER / 4}.0;
  piecePlate = 0.65 * lavaPlates(texel, 4.0) + 0.35 * lavaPlates(texel + 21.0, 2.0);
}
diffuseColor.rgb = vPieceTint;
if (pieceCode < ${ISLAND_CODE}) {
  vec3 at = vec3(vPieceUv * PIECE_SCALE, float(pieceCode));
  diffuseColor.rgb *= textureGrad(surfaceColorMap, at, pieceDx, pieceDy).rgb;
  pieceBump = textureGrad(surfaceNormalMap, at, pieceDx, pieceDy).xyz * 2.0 - 1.0;
} else {
  bool masonry = pieceCode >= ${MASONRY_CODE};
  vec4 layer = islandLayers[masonry ? ${islandLayer('masonry')} : pieceCode - ${ISLAND_CODE}];
  vec2 at = vPieceUv * PIECE_SCALE;
  // Cada recorte da alvenaria tem 1 m e se repete dentro dele mesmo.
  // Num lago, a mesma prega a cada 2 m se notaria: metade das placas a tem virada.
  if (pieceLive && fract(piecePlate * 5.0) < 0.5) at = at.yx + 0.37;
  if (masonry) at = 0.5 * (fract(vPieceUv) + vec2(float(pieceCode & 1), float((pieceCode >> 1) & 1)));
  if (layer.w >= 0.0) {
    diffuseColor.rgb *= textureGrad(islandColorMap, vec3(at, layer.w), pieceDx, pieceDy).rgb / layer.rgb;
    vec4 relief = textureGrad(islandNormalMap, vec3(at, layer.w), pieceDx, pieceDy);
    pieceBump = relief.xyz * 2.0 - 1.0;
    pieceDull = relief.a;
  }
  if (pieceCode == ${ISLAND_CODE + islandLayer('cliffRock')}) {
    vec3 rockDx = dFdx(vPieceWorld), rockDy = dFdy(vPieceWorld);
    diffuseColor.rgb = strataColor(diffuseColor.rgb, vPieceTint, vPieceWorld, normalize(cross(rockDx, rockDy)), sqrt(length(rockDx) * length(rockDy)));
  }
}
if (vPieceHeat > 0.0) totalEmissiveRadiance += heatGlow(diffuseColor.rgb, vPieceHeat, vPieceLook.z) + heatEmber(pieceDull, vPieceHeat, vPieceLook.z) * mix(0.45, 1.9, smoothstep(0.25, 0.75, piecePlate));
`;

const FRAGMENT_NORMAL = /* glsl */ `
{
  mat3 frame = surfaceTangentFrame(-vViewPosition, normal, vPieceUv);
  frame[0] *= faceDirection;
  frame[1] *= faceDirection;
  normal = normalize(frame * pieceBump);
}
`;

/** Sem sombra projetada: o céu que se vê do ponto segura também a luz direta. */
const FRAGMENT_SKY = /* glsl */ `
{
  float sky = gl_FrontFacing ? vPieceSky.x : vPieceSky.y;
  reflectedLight.indirectDiffuse *= mix(${AMBIENT_FLOOR}, 1.0, sky);
  reflectedLight.directDiffuse *= smoothstep(0.15, 0.6, sky);
}
`;

function replace(source: string, chunk: string, code: string): string {
  const include = `#include <${chunk}>`;
  if (!source.includes(include)) throw new Error(`Shader sem ${include}`);
  return source.replace(include, () => code);
}

/** Material das peças: lê o catálogo dos navios e o das ilhas, conforme o código de cada face. */
export function createPieceMaterial(uniforms: PieceUniforms, islands: IslandUniforms): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ side: DoubleSide });
  // Sem isto, o Three.js desenha as faces de trás e as da frente em dois draw calls.
  material.forceSinglePass = true;
  const { color, normal } = getSurfaceTextures();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms, islands, PULSE_UNIFORMS, { surfaceColorMap: { value: color }, surfaceNormalMap: { value: normal } });
    shader.vertexShader = replace(shader.vertexShader, 'common', `#include <common>\n${VERTEX_PARS}`);
    shader.vertexShader = replace(shader.vertexShader, 'begin_vertex', VERTEX_POSITION);
    shader.vertexShader = replace(shader.vertexShader, 'project_vertex', `#include <project_vertex>\n${VERTEX_DEPTH}`);
    shader.fragmentShader = replace(shader.fragmentShader, 'common', `#include <common>\n${fragmentPars(islands.islandLayers.value.length)}`);
    shader.fragmentShader = replace(shader.fragmentShader, 'map_fragment', FRAGMENT_COLOR);
    shader.fragmentShader = replace(shader.fragmentShader, 'normal_fragment_maps', FRAGMENT_NORMAL);
    shader.fragmentShader = replace(shader.fragmentShader, 'aomap_fragment', `#include <aomap_fragment>\n${FRAGMENT_SKY}`);
  };
  material.customProgramCacheKey = () => 'island-pieces';
  return applyAtmosphere(material);
}
