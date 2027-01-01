import { DoubleSide, MeshLambertMaterial, Vector2, Vector3, Vector4, type WebGLProgramParametersWithUniforms } from 'three';
import { applyAtmosphere } from '../../lighting/atmosphere-material';
import type { OutpostMaps } from '../../textures/outpost-surfaces';
import { LAMP_LIGHT, TANGENT_FRAME_GLSL } from '../../textures/surface-material';
import { getSurfaceTextures } from '../../textures/surface-textures';
import { LAYER_SIZE, TEXELS_PER_METER } from '../../textures/surfaces';
import { PIECE_STEPS } from '../pieces/packed-mesh';
import { AMBIENT_FLOOR, DITHER_GLSL } from '../terrain-material';
import { KIND_STEP, KINDS, OUTPOST_CODE } from './looks';
import { MOTIONS } from './outpost-mesh';

/** Lampiões que um material ilumina, no máximo, como nos navios. */
export const MAX_OUTPOST_LAMPS = 10;
/** Até onde um lampião ilumina, em metros. */
export const LAMP_REACH = 9;

/** Ao ar livre, a luz não volta das paredes como num cômodo: o lampião compensa. */
const OPEN_AIR = 1.7;

export const createOutpostUniforms = () => ({
  /** Quanto aparece, de 0 a 1; negativo na silhueta, que preenche os pontos que a malha de perto deixa. */
  outpostSight: { value: 1 },
  /** Lampiões no espaço da malha, com o alcance; zero no que falta. */
  outpostLamps: { value: Array.from({ length: MAX_OUTPOST_LAMPS }, () => new Vector4(0, -1000, 0, 0.001)) },
  /** De 0, apagados, a 1. */
  outpostLit: { value: 0 },
  /** Para onde o vento vai, e a força dele. */
  outpostWind: { value: new Vector3(1, 0, 0.5) },
  outpostTime: { value: 0 },
  /** O cubo da roda do moinho, e para onde ela olha. */
  outpostHub: { value: new Vector3() },
  outpostAxle: { value: new Vector2(0, 1) },
});
export type OutpostUniforms = ReturnType<typeof createOutpostUniforms>;

const VERTEX_PARS = /* glsl */ `
attribute vec4 pieceTint; // raiz da tinta; movimento
attribute vec2 pieceUv;
attribute vec4 pieceLook; // código da superfície; céu de frente e do verso
uniform vec3 outpostWind;
uniform float outpostTime;
uniform vec3 outpostHub;
uniform vec2 outpostAxle;
varying vec3 vPieceTint;
varying vec2 vPieceUv;
varying vec2 vPieceSky;
varying vec3 vPiecePoint;
flat varying float vPieceCode;
`;

/** Antes de \`beginnormal_vertex\`: a normal e a posição mudam juntas. */
const VERTEX_NORMAL = /* glsl */ `
vec3 objectNormal = normal.xyz;
vec3 transformed = position / ${PIECE_STEPS}.0;
vPieceUv = pieceUv / ${PIECE_STEPS}.0;
int pieceMotion = int(pieceTint.a * 255.0 + 0.5);
if (pieceMotion == ${MOTIONS.spin}) {
  // A roda gira no plano do eixo dela: \`side\` para o lado, e Y para cima.
  vec3 side = vec3(outpostAxle.y, 0.0, -outpostAxle.x), axle = vec3(outpostAxle.x, 0.0, outpostAxle.y);
  float turn = mod(outpostTime * 0.5, 6.2831853);
  float c = cos(turn), s = sin(turn);
  vec3 from = transformed - outpostHub;
  vec2 wheel = vec2(dot(from, side), from.y);
  transformed = outpostHub + axle * dot(from, axle) + side * (wheel.x * c - wheel.y * s) + vec3(0.0, wheel.x * s + wheel.y * c, 0.0);
  wheel = vec2(dot(objectNormal, side), objectNormal.y);
  objectNormal = axle * dot(objectNormal, axle) + side * (wheel.x * c - wheel.y * s) + vec3(0.0, wheel.x * s + wheel.y * c, 0.0);
} else if (pieceMotion == ${MOTIONS.flag}) {
  // Do mastro para a ponta, a bandeira vai com o vento.
  float away = vPieceUv.x;
  vec3 pole = transformed - vec3(objectNormal.z, 0.0, -objectNormal.x) * away;
  vec3 along = vec3(outpostWind.x, 0.0, outpostWind.y), across = vec3(-outpostWind.y, 0.0, outpostWind.x);
  float phase = away * 3.1 - outpostTime * (3.0 + 5.0 * outpostWind.z) + pole.x;
  float wave = away * (0.07 + 0.08 * outpostWind.z);
  transformed = pole + along * away * 0.97 + across * sin(phase) * wave - vec3(0.0, away * away * 0.12 * (1.0 - outpostWind.z), 0.0);
  objectNormal = normalize(across - along * cos(phase) * 3.1 * wave);
} else if (pieceMotion == ${MOTIONS.hang}) {
  float blow = dot(objectNormal.xz, outpostWind.xy) * outpostWind.z;
  transformed += objectNormal * vPieceUv.x * (0.22 * blow + 0.06 * sin(outpostTime * 2.6 + transformed.x * 1.7 + transformed.z * 1.3));
}
`;

const VERTEX_POSITION = /* glsl */ `
vPieceTint = pieceTint.rgb * pieceTint.rgb;
vPieceSky = pieceLook.yz / 255.0;
vPieceCode = pieceLook.x;
vPiecePoint = transformed;
`;

const FRAGMENT_PARS = /* glsl */ `
uniform highp sampler2DArray surfaceColorMap;
uniform highp sampler2DArray surfaceNormalMap;
uniform highp sampler2DArray outpostColorMap;
uniform highp sampler2DArray outpostNormalMap;
uniform float outpostSight;
uniform vec4 outpostLamps[${MAX_OUTPOST_LAMPS}];
uniform float outpostLit;
uniform float outpostTime;
uniform vec3 outpostLampLight;
varying vec3 vPieceTint;
varying vec2 vPieceUv;
varying vec2 vPieceSky;
varying vec3 vPiecePoint;
flat varying float vPieceCode;
${DITHER_GLSL}
${TANGENT_FRAME_GLSL}
`;

const FRAGMENT_COLOR = /* glsl */ `
if (outpostSight < 0.0 ? !terrainHidden(1.0 + outpostSight) : terrainHidden(outpostSight)) discard;
int pieceCode = int(vPieceCode + 0.5);
int pieceKind = pieceCode < ${OUTPOST_CODE} ? pieceCode / ${KIND_STEP} : 0;
diffuseColor.rgb = vPieceTint;
#ifndef OUTPOST_FAR
const float PIECE_SCALE = ${TEXELS_PER_METER / LAYER_SIZE};
vec2 pieceDx = dFdx(vPieceUv) * PIECE_SCALE, pieceDy = dFdy(vPieceUv) * PIECE_SCALE;
vec3 pieceBump;
if (pieceCode < ${OUTPOST_CODE}) {
  vec3 at = vec3(vPieceUv * PIECE_SCALE, float(pieceCode % ${KIND_STEP}));
  diffuseColor.rgb *= textureGrad(surfaceColorMap, at, pieceDx, pieceDy).rgb;
  pieceBump = textureGrad(surfaceNormalMap, at, pieceDx, pieceDy).xyz * 2.0 - 1.0;
} else {
  vec3 at = vec3(vPieceUv * PIECE_SCALE, float(pieceCode - ${OUTPOST_CODE}));
  diffuseColor.rgb *= textureGrad(outpostColorMap, at, pieceDx, pieceDy).rgb;
  pieceBump = textureGrad(outpostNormalMap, at, pieceDx, pieceDy).xyz * 2.0 - 1.0;
}
#endif
if (pieceKind == ${KINDS.lamp}) totalEmissiveRadiance += diffuseColor.rgb * outpostLampLight * 0.28 * outpostLit;
if (pieceKind == ${KINDS.ember}) totalEmissiveRadiance += diffuseColor.rgb * smoothstep(0.08, 0.5, diffuseColor.r) * (3.0 + 0.5 * sin(outpostTime * 1.7) + 0.3 * sin(outpostTime * 4.3));
`;

const FRAGMENT_NORMAL = /* glsl */ `
#ifndef OUTPOST_FAR
{
  mat3 frame = surfaceTangentFrame(-vViewPosition, normal, vPieceUv);
  frame[0] *= faceDirection;
  frame[1] *= faceDirection;
  normal = normalize(frame * pieceBump);
}
#endif
`;

/** O céu que se vê do ponto segura também a luz direta, e os lampiões somam a deles, como nos navios. */
const FRAGMENT_LIGHT = /* glsl */ `
{
  float sky = gl_FrontFacing ? vPieceSky.x : vPieceSky.y;
  reflectedLight.indirectDiffuse *= mix(${AMBIENT_FLOOR}, 1.0, sky);
  reflectedLight.directDiffuse *= smoothstep(0.2, 0.65, sky);
  if (outpostLit > 0.0) {
    float lamplight = 0.0;
    for (int i = 0; i < ${MAX_OUTPOST_LAMPS}; i++) {
      vec3 toLamp = outpostLamps[i].xyz - vPiecePoint;
      float d2 = dot(toLamp, toLamp);
      float fade = max(1.0 - d2 / (outpostLamps[i].w * outpostLamps[i].w), 0.0);
      if (fade == 0.0) continue;
      float facing = max(dot(normal, normalize((modelViewMatrix * vec4(toLamp, 0.0)).xyz)) * 0.85 + 0.15, 0.0);
      lamplight += facing * fade * fade / (1.0 + 0.3 * d2);
    }
    reflectedLight.indirectDiffuse += outpostLampLight * lamplight * outpostLit * BRDF_Lambert(diffuseColor.rgb);
  }
}
`;

function replace(source: string, chunk: string, code: string): string {
  const include = `#include <${chunk}>`;
  if (!source.includes(include)) throw new Error(`Shader sem ${include}`);
  return source.replace(include, () => code);
}

/** Material das construções: lê o catálogo dos navios e o dos postos. Sem `maps`, o da silhueta, com a cor só no vértice. */
export function createOutpostMaterial(uniforms: OutpostUniforms, maps: OutpostMaps | null): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ side: DoubleSide });
  material.forceSinglePass = true;
  if (!maps) material.defines = { OUTPOST_FAR: '' };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms, { outpostLampLight: { value: LAMP_LIGHT.clone().multiplyScalar(OPEN_AIR) } });
    if (maps) {
      const { color, normal } = getSurfaceTextures();
      Object.assign(shader.uniforms, { surfaceColorMap: { value: color }, surfaceNormalMap: { value: normal }, outpostColorMap: { value: maps.color }, outpostNormalMap: { value: maps.normal } });
    }
    shader.vertexShader = replace(shader.vertexShader, 'common', `#include <common>\n${VERTEX_PARS}`);
    shader.vertexShader = replace(shader.vertexShader, 'beginnormal_vertex', VERTEX_NORMAL);
    shader.vertexShader = replace(shader.vertexShader, 'begin_vertex', VERTEX_POSITION);
    shader.fragmentShader = replace(shader.fragmentShader, 'common', `#include <common>\n${FRAGMENT_PARS}\nuniform mat4 modelViewMatrix;`);
    shader.fragmentShader = replace(shader.fragmentShader, 'map_fragment', FRAGMENT_COLOR);
    shader.fragmentShader = replace(shader.fragmentShader, 'normal_fragment_maps', FRAGMENT_NORMAL);
    shader.fragmentShader = replace(shader.fragmentShader, 'aomap_fragment', `#include <aomap_fragment>\n${FRAGMENT_LIGHT}`);
  };
  material.customProgramCacheKey = () => (maps ? 'outpost' : 'outpost-far');
  return applyAtmosphere(material);
}
