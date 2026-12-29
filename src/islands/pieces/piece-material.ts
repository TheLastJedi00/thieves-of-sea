import { DataTexture, DoubleSide, FloatType, MeshLambertMaterial, NearestFilter, RGBAFormat, type WebGLProgramParametersWithUniforms } from 'three';
import { applyAtmosphere } from '../../lighting/atmosphere-material';
import { islandLayer, type IslandUniforms } from '../../textures/island-textures';
import { TANGENT_FRAME_GLSL } from '../../textures/surface-material';
import { getSurfaceTextures } from '../../textures/surface-textures';
import { LAYER_SIZE, TEXELS_PER_METER } from '../../textures/surfaces';
import { STRATA_GLSL } from '../strata-glsl';
import { DITHER_GLSL } from '../terrain-material';
import { PIECE_STEPS } from './packed-mesh';
import { ISLAND_CODE, MASONRY_CODE } from './piece';

/** Peças na memória ao mesmo tempo: uma ilha grande tem dezenas de paredes. */
export const MAX_PIECES = 512;
/** Luz ambiente que resta onde não se vê céu nenhum: o fundo de uma gruta é quase preto. */
const AMBIENT_FLOOR = 0.09;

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
attribute vec4 pieceTint; // tinta; parte alta do lugar da peça
attribute vec2 pieceUv;
attribute vec4 pieceLook; // código da superfície; céu de frente e do verso; parte baixa do lugar da peça
uniform highp sampler2D pieceOrigins;
varying vec3 vPieceTint;
varying vec2 vPieceUv;
varying vec2 vPieceSky;
flat varying vec2 vPieceLook; // código; quanto aparece
varying highp vec3 vPieceWorld;
`;

const VERTEX_POSITION = /* glsl */ `
vec4 pieceOrigin = texelFetch(pieceOrigins, ivec2(int(pieceLook.w + 0.5) + 256 * int(255.0 * pieceTint.w + 0.5), 0), 0);
vec3 transformed = position / ${PIECE_STEPS}.0 + pieceOrigin.xyz;
vPieceTint = pieceTint.rgb * pieceTint.rgb;
vPieceUv = pieceUv / ${PIECE_STEPS}.0;
vPieceSky = pieceLook.yz / 255.0;
vPieceLook = vec2(pieceLook.x, pieceOrigin.w);
vPieceWorld = transformed + vec3(modelMatrix[3].x, 0.0, modelMatrix[3].z);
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
flat varying vec2 vPieceLook;
varying highp vec3 vPieceWorld;
${DITHER_GLSL}
${STRATA_GLSL}
${TANGENT_FRAME_GLSL}
`;

const FRAGMENT_COLOR = /* glsl */ `
if (vPieceLook.y < 1.0 && terrainHidden(vPieceLook.y)) discard;
const float PIECE_SCALE = ${TEXELS_PER_METER / LAYER_SIZE};
int pieceCode = int(vPieceLook.x + 0.5);
vec2 pieceDx = dFdx(vPieceUv) * PIECE_SCALE, pieceDy = dFdy(vPieceUv) * PIECE_SCALE;
vec3 pieceBump = vec3(0.0, 0.0, 1.0);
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
  if (masonry) at = 0.5 * (fract(vPieceUv) + vec2(float(pieceCode & 1), float((pieceCode >> 1) & 1)));
  if (layer.w >= 0.0) {
    diffuseColor.rgb *= textureGrad(islandColorMap, vec3(at, layer.w), pieceDx, pieceDy).rgb / layer.rgb;
    pieceBump = textureGrad(islandNormalMap, vec3(at, layer.w), pieceDx, pieceDy).xyz * 2.0 - 1.0;
  }
  if (pieceCode == ${ISLAND_CODE + islandLayer('cliffRock')}) {
    vec3 rockDx = dFdx(vPieceWorld), rockDy = dFdy(vPieceWorld);
    diffuseColor.rgb = strataColor(diffuseColor.rgb, vPieceTint, vPieceWorld, normalize(cross(rockDx, rockDy)), sqrt(length(rockDx) * length(rockDy)));
  }
}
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
    Object.assign(shader.uniforms, uniforms, islands, { surfaceColorMap: { value: color }, surfaceNormalMap: { value: normal } });
    shader.vertexShader = replace(shader.vertexShader, 'common', `#include <common>\n${VERTEX_PARS}`);
    shader.vertexShader = replace(shader.vertexShader, 'begin_vertex', VERTEX_POSITION);
    shader.fragmentShader = replace(shader.fragmentShader, 'common', `#include <common>\n${fragmentPars(islands.islandLayers.value.length)}`);
    shader.fragmentShader = replace(shader.fragmentShader, 'map_fragment', FRAGMENT_COLOR);
    shader.fragmentShader = replace(shader.fragmentShader, 'normal_fragment_maps', FRAGMENT_NORMAL);
    shader.fragmentShader = replace(shader.fragmentShader, 'aomap_fragment', `#include <aomap_fragment>\n${FRAGMENT_SKY}`);
  };
  material.customProgramCacheKey = () => 'island-pieces';
  return applyAtmosphere(material);
}
