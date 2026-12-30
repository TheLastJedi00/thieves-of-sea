import { MeshLambertMaterial, Vector3, Vector4, type IUniform, type WebGLProgramParametersWithUniforms } from 'three';
import { applyAtmosphere } from '../lighting/atmosphere-material';
import { LAYER_SIZE, TEXELS_PER_METER } from '../textures/surfaces';
import type { IslandUniforms } from '../textures/island-textures';
import { PACKED_STEP, unpackHeight } from '../world/sheet';
import { LANDMARK_ID } from '../world/volcano';
import { HEAT_GLSL, PULSE_SLOTS, PULSE_UNIFORMS, pulseSlot } from './heat-glow';
import { MORPH, SHEET_CELLS, TOP_LEVEL } from './levels';
import { CANOPY_LIFT, CANOPY_RANGE } from './patches';
import { FORMS_WIDTH } from './sheet-textures';
import { RETREAT_GLSL } from './retreat';
import { CINDER_CODE, CINDER_START, CLIFF_CODE, KINDS_PER_REGION, LAVA_CODE, REGION_ORDER, SAND_CODE, canopyLooks, soilLooks } from './soil-looks';
import { STRATA_GLSL } from './strata-glsl';

/** Furos abertos ao mesmo tempo, os mais próximos do olho. */
export const MAX_HOLES = 8;
/** Quanto o terreno ganha da água na profundidade, em passos dela: longe, as duas não disputam a linha da costa. */
const DEPTH_STEPS = 6;
/** Luz ambiente que resta onde não se vê céu nenhum: o fundo de uma gruta é quase preto. */
export const AMBIENT_FLOOR = 0.09;
/** Parte da luz tapada que volta das paredes em frente. */
export const BOUNCE = 0.3;

/** Quanto cada um dos passos de tom da cinza clareia ou escurece. */
const TONE_STEP = 0.11;

const float = (value: number): string => (Number.isInteger(value) ? `${value}.0` : String(value));

/** O que o terreno lê, além das alturas e das texturas das ilhas. */
export const createTerrainUniforms = () => ({
  /** Olho, a partir da origem da malha. */
  terrainEye: { value: new Vector3() },
  /** O `k` do nível de detalhe. */
  terrainDetail: { value: 40 },
  /** Até onde a água molhou a areia, em metros acima do mar. */
  terrainWash: { value: 0 },
  terrainSoils: { value: soilLooks() },
  terrainCanopies: { value: canopyLooks() },
  /** Furos: centro a partir da origem da malha e meia altura; meios lados e o rumo. */
  terrainHoles: { value: Array.from({ length: MAX_HOLES }, () => new Vector4()) },
  terrainHoleSides: { value: Array.from({ length: MAX_HOLES }, () => new Vector4()) },
  terrainHoleCount: { value: 0 },
  /** 1 pinta cada nível de uma cor, no painel de desenvolvimento. */
  terrainLevels: { value: 0 },
});
export type TerrainUniforms = ReturnType<typeof createTerrainUniforms>;

/** Os dados de cada instância, na ordem em que ficam no buffer. */
export const PATCH_ATTRIBUTES = ['terrainPatch', 'terrainPlace', 'terrainData', 'terrainLook'] as const;

/** Leitura do solo, nos dois shaders: nó da folha → classe e sombra das copas. */
const SOIL_GLSL = /* glsl */ `
uniform highp usampler2DArray terrainSheetSoils;
uniform highp usampler2D terrainFormSoils;

/** Valor do solo no nó. \`every\`: nós da folha por nó guardado; \`first\`: camada ou primeiro valor. */
int terrainSoil(vec2 node, float every, float first) {
  int last = ${SHEET_CELLS / 2} / int(every);
  ivec2 at = clamp(ivec2(node / (2.0 * every) + 0.01), ivec2(0), ivec2(last));
  int i = int(first) + at.y * (last + 1) + at.x;
  uint soil = every < 1.5 ? texelFetch(terrainSheetSoils, ivec3(at, int(first)), 0).r : texelFetch(terrainFormSoils, ivec2(i % ${FORMS_WIDTH}, i / ${FORMS_WIDTH}), 0).r;
  return int(soil);
}

/** Lugar do solo em \`terrainSoils\`. Na cinza, dois dos cinco bits baixos são a cor. */
int terrainKind(int soil, int region) {
  int kind = region * ${KINDS_PER_REGION} + (soil >> 5);
  return kind == ${CINDER_CODE} ? ${CINDER_START} + ((soil >> 3) & 3) : kind;
}

/** Sombra das copas, de 0 a 1. Na lava e na cinza, esses bits são outra coisa. */
float terrainShade(int soil, int region) {
  int kind = terrainKind(soil, region);
  return kind == ${LAVA_CODE} || kind >= ${CINDER_START} ? 0.0 : float(soil & 31) / 31.0;
}
`;

const VERTEX_PARS = /* glsl */ `
attribute vec4 terrainPatch; // quina do retalho, em nós da folha; nível; região, com o deslocamento do nível mais alto e o lugar do pulso
attribute vec4 terrainPlace; // quina da folha, a partir da origem da malha; metros por nó; olho acima do alto da ilha
attribute vec4 terrainData; // nós da folha por nó guardado; lugar das alturas e dos solos; quanto da ilha aparece
attribute vec4 terrainLook; // piso do nível; finura do solo; alto da praia; maior nível
uniform highp isampler2DArray terrainSheets;
uniform highp isampler2D terrainForms;
uniform vec3 terrainEye;
uniform float terrainDetail;
uniform float islandPulses[${PULSE_SLOTS}];
${SOIL_GLSL}
varying vec3 vTerrainPoint; // em metros, a partir da quina da folha
varying vec3 vTerrainNormal;
varying vec3 vTerrainFar; // distância do olho; quanto das copas já é terreno; céu a descoberto
flat varying vec4 vTerrainData;
flat varying vec4 vTerrainLook; // finura do solo; alto da praia; metros por nó; região
flat varying vec4 vTerrainPlace; // quina da folha; nível; pulso do vulcão
flat varying highp vec2 vTerrainOrigin; // a origem da malha, no mundo
flat varying float vTerrainLandmark; // 1 no marco do mapa

float terrainHeight(vec2 node) {
  float every = terrainData.x;
  int last = ${SHEET_CELLS} / int(every);
  ivec2 at = clamp(ivec2(node / every), ivec2(0), ivec2(last));
  int value;
  if (every < 1.5) value = texelFetch(terrainSheets, ivec3(at, int(terrainData.y)), 0).r;
  else {
    int i = int(terrainData.y) + at.y * (last + 1) + at.x;
    value = texelFetch(terrainForms, ivec2(i % ${FORMS_WIDTH}, i / ${FORMS_WIDTH}), 0).r;
  }
  return float(value) * ${PACKED_STEP} + ${float(unpackHeight(0))};
}

${RETREAT_GLSL}
/** Quanto a altura muda por metro para leste e para sul, entre os vértices vizinhos do nível. */
vec2 terrainSlope(vec2 node, int level) {
  float reach = max(float(1 << level), terrainData.x);
  vec2 rise = vec2(terrainHeight(node + vec2(reach, 0.0)) - terrainHeight(node - vec2(reach, 0.0)), terrainHeight(node + vec2(0.0, reach)) - terrainHeight(node - vec2(0.0, reach)));
  // Um paredão ao lado não inclina o chão do pé dele.
  if (level > 0) rise *= 1.0 - terrainRetreat(node) * step(1.6 * reach * terrainPlace.z, abs(rise));
  return rise / (2.0 * reach * terrainPlace.z);
}

/** Céu que se vê do chão entre os paredões dos Rochedos: quatro rumos, a 7 e a 18 m. Nas outras regiões, todo. */
float terrainOpen(vec2 node, float y) {
  if (int(mod(terrainPatch.w, 4.0)) != ${REGION_ORDER.indexOf('crags')}) return 1.0;
  float open = 0.0;
  for (int k = 0; k < 4; k++) {
    vec2 to = (k < 2 ? vec2(float(1 - 2 * k), 0.0) : vec2(0.0, float(5 - 2 * k))) / terrainPlace.z;
    float rise = max(0.0, max((terrainHeight(node + 7.0 * to) - y) / 7.0, (terrainHeight(node + 18.0 * to) - y) / 18.0));
    open += 0.25 / (1.0 + rise * rise);
  }
  return mix(${BOUNCE}, 1.0, open);
}

/** A mesma conta de \`lodAt\`. */
float terrainLod(vec2 node) {
  float away = length(vec3(terrainPlace.xy + node * terrainPlace.z - terrainEye.xz, terrainPlace.w));
  float reach = terrainDetail * terrainPlace.z;
  float level = max(0.0, ceil(log2(max(away, 0.001) / reach)));
  float share = away / (reach * exp2(level));
  return clamp(level + clamp((share - ${MORPH[0]}) / ${(MORPH[1] - MORPH[0]).toFixed(4)}, 0.0, 1.0), terrainLook.x, terrainLook.w);
}

/** Vértice do nível seguinte a que este se junta. */
vec2 terrainNext(vec2 node, int level) {
  vec2 shift = level + 1 == ${TOP_LEVEL} ? vec2(mod(floor(terrainPatch.w / 4.0), 2.0), mod(floor(terrainPatch.w / 8.0), 2.0)) * 16.0 : vec2(0.0);
  float size = float(2 << level);
  return floor((node - shift) / size) * size + shift;
}

/** Sombra das copas num nó, entre os quatro do solo em volta. */
float terrainCanopy(vec2 node) {
  float stride = 2.0 * terrainData.x;
  vec2 cell = floor(node / stride);
  vec2 f = node / stride - cell;
  int region = int(mod(terrainPatch.w, 4.0));
  #define SHADE(dx, dz) terrainShade(terrainSoil((cell + vec2(dx, dz)) * stride, terrainData.x, terrainData.z), region)
  return mix(mix(SHADE(0.0, 0.0), SHADE(1.0, 0.0), f.x), mix(SHADE(0.0, 1.0), SHADE(1.0, 1.0), f.x), f.y);
}
`;

const VERTEX_SHAPE = /* glsl */ `
int terrainLevel = int(terrainPatch.z + 0.5);
vec2 node = terrainPatch.xy + position.xz * float(1 << terrainLevel);
vec2 nextNode = node;
float morph = 0.0;
// Perto de um nível mais grosso, um vértice pode já ter andado mais de um.
for (int i = 0; i <= ${TOP_LEVEL}; i++) {
  morph = clamp(terrainLod(node) - float(terrainLevel), 0.0, 1.0);
  nextNode = terrainNext(node, terrainLevel);
  if (morph < 1.0) break;
  node = nextNode;
  terrainLevel++;
}
float terrainY = terrainSettled(node, terrainLevel);
vec2 slope = terrainSlope(node, terrainLevel);
if (morph > 0.0) {
  terrainY = mix(terrainY, terrainSettled(nextNode, terrainLevel + 1), morph);
  slope = mix(slope, terrainSlope(nextNode, terrainLevel + 1), morph);
}
vec2 terrainXZ = mix(node, nextNode, morph) * terrainPlace.z;
vec2 fromEye = terrainPlace.xy + terrainXZ - terrainEye.xz;
vTerrainFar.x = length(vec3(fromEye.x, terrainY - terrainEye.y, fromEye.y));
vTerrainFar.z = terrainOpen(mix(node, nextNode, morph), terrainY);
vTerrainFar.y = smoothstep(${CANOPY_RANGE.map(float).join(', ')}, vTerrainFar.x);
if (vTerrainFar.y > 0.0 && terrainY > 0.0) terrainY += ${float(CANOPY_LIFT)} * vTerrainFar.y * mix(terrainCanopy(node), terrainCanopy(nextNode), morph);
vec3 objectNormal = normalize(vec3(-slope.x, 1.0, -slope.y));
vTerrainPoint = vec3(terrainXZ.x, terrainY, terrainXZ.y);
vTerrainNormal = objectNormal;
vTerrainData = terrainData;
vTerrainLook = vec4(terrainLook.yz, terrainPlace.z, mod(terrainPatch.w, 4.0));
int pulse = int(terrainPatch.w / 16.0);
vTerrainPlace = vec4(terrainPlace.xy, terrainPatch.z, islandPulses[pulse]);
vTerrainLandmark = pulse == ${pulseSlot({ id: LANDMARK_ID })} ? 1.0 : 0.0;
vTerrainOrigin = modelMatrix[3].xz;
`;

const VERTEX_POSITION = 'vec3 transformed = vec3(terrainPlace.x + vTerrainPoint.x, vTerrainPoint.y, terrainPlace.y + vTerrainPoint.z);';

export const DITHER_GLSL = /* glsl */ `
/** Pontilhado de Bayer 4 × 4, o mesmo dos navios ao longe. */
bool terrainHidden(float sight) {
  ivec2 cell = ivec2(gl_FragCoord.xy / 2.0) & 3;
  int m = cell.x ^ cell.y;
  int order = ((m & 1) << 3) | ((cell.y & 1) << 2) | (m & 2) | ((cell.y & 2) >> 1);
  return (float(order) + 0.5) / 16.0 > sight;
}
`;

const fragmentPars = (surfaces: number, soils: number): string => /* glsl */ `
varying vec3 vTerrainPoint;
varying vec3 vTerrainNormal;
varying vec3 vTerrainFar;
flat varying vec4 vTerrainData;
flat varying vec4 vTerrainLook;
flat varying vec4 vTerrainPlace;
flat varying highp vec2 vTerrainOrigin;
flat varying float vTerrainLandmark;
uniform highp sampler2DArray islandColorMap;
uniform highp sampler2DArray islandNormalMap;
uniform vec4 islandLayers[${surfaces}];
uniform vec4 terrainSoils[${soils}];
uniform vec3 terrainCanopies[4];
uniform float terrainWash;
uniform float terrainLevels;
uniform vec4 terrainHoles[${MAX_HOLES}];
uniform vec4 terrainHoleSides[${MAX_HOLES}];
uniform int terrainHoleCount;
${SOIL_GLSL}

float terrainHash(ivec2 cell) {
  uvec2 q = uvec2(cell) * uvec2(1597334677u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334677u;
  n ^= n >> 15u;
  return float((n * 2246822519u) >> 8u) / 16777216.0;
}

/** Ruído suave de 0 a 1, com um valor por ponto inteiro. */
float terrainNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = p - cell;
  f *= f * (3.0 - 2.0 * f);
  ivec2 c = ivec2(cell);
  return mix(mix(terrainHash(c), terrainHash(c + ivec2(1, 0)), f.x), mix(terrainHash(c + ivec2(0, 1)), terrainHash(c + ivec2(1, 1)), f.x), f.y);
}

${DITHER_GLSL}
${STRATA_GLSL}
${HEAT_GLSL}
/** Se o ponto cai num dos furos das grutas. */
bool terrainHollow(vec3 point) {
  for (int i = 0; i < ${MAX_HOLES}; i++) {
    if (i >= terrainHoleCount) break;
    vec3 from = point - terrainHoles[i].xyz;
    vec4 sides = terrainHoleSides[i]; // meia largura, meio comprimento, seno e cosseno do rumo
    float side = abs(from.x * sides.w + from.z * sides.z);
    float along = abs(from.x * sides.z - from.z * sides.w);
    if (side < sides.x && along < sides.y && abs(from.y) < terrainHoles[i].w) return true;
  }
  return false;
}

/** Os quatro nós do solo em volta de um ponto, a cada \`stride\` nós da folha, e o peso de cada um. */
struct SoilCorners { ivec4 kinds; vec4 weights; float shade; float tone; float heat; };
SoilCorners terrainCorners(vec2 node, float stride) {
  vec2 cell = floor(node / stride);
  vec2 f = node / stride - cell;
  int region = int(vTerrainLook.w);
  SoilCorners c;
  c.weights = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  #define SOIL(dx, dz) terrainSoil((cell + vec2(dx, dz)) * stride, vTerrainData.x, vTerrainData.z)
  ivec4 soils = ivec4(SOIL(0.0, 0.0), SOIL(1.0, 0.0), SOIL(0.0, 1.0), SOIL(1.0, 1.0));
  c.shade = c.tone = c.heat = 0.0;
  for (int i = 0; i < 4; i++) {
    c.kinds[i] = terrainKind(soils[i], region);
    c.shade += c.weights[i] * terrainShade(soils[i], region);
    // Três bits com sinal.
    if (c.kinds[i] >= ${CINDER_START}) c.tone += c.weights[i] * float(((soils[i] & 7) ^ 4) - 4);
    else if (c.kinds[i] == ${LAVA_CODE}) c.heat += c.weights[i] * float(soils[i] & 31) / 31.0;
  }
  return c;
}

/**
 * Cor média do solo entre os nós. A areia para no alto da praia: com nós a dezenas de metros um do outro,
 * só assim a faixa clara continua na costa.
 */
vec3 terrainMean(SoilCorners c) {
  bool beach = vTerrainPoint.y < vTerrainLook.y;
  vec4 sum = vec4(0.0);
  vec3 all = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 color = terrainSoils[c.kinds[i]].rgb;
    all += c.weights[i] * color;
    if (((c.kinds[i] & ${KINDS_PER_REGION - 1}) == ${SAND_CODE}) == beach) sum += vec4(color, 1.0) * (c.weights[i] + 0.001);
  }
  return sum.a > 0.0 ? sum.rgb / sum.a : all;
}

/** O solo de um texel: o mais presente em volta, com a divisa irregular. */
int terrainPick(SoilCorners c, vec2 spot, float fine) {
  if (c.kinds == ivec4(c.kinds.x)) return c.kinds.x;
  int best = c.kinds.x;
  float most = -10.0;
  for (int i = 0; i < 4; i++) {
    float share = dot(c.weights, vec4(equal(c.kinds, ivec4(c.kinds[i]))));
    float offset = float(c.kinds[i]) * 37.0;
    share += 0.5 * terrainNoise(spot * 0.9 + offset) + 0.35 * fine * terrainNoise(spot * 5.3 + offset);
    if (share > most) {
      most = share;
      best = c.kinds[i];
    }
  }
  return best;
}
`;

/** Cor do solo: de perto, texel a texel, com o desenho da superfície; de longe, a cor média. */
const FRAGMENT_COLOR = /* glsl */ `
vec3 pointDx = dFdx(vTerrainPoint), pointDy = dFdy(vTerrainPoint);
if (vTerrainData.w < 1.0 && terrainHidden(vTerrainData.w)) discard;
if (terrainHoleCount > 0 && terrainHollow(vec3(vTerrainPlace.x + vTerrainPoint.x, vTerrainPoint.y, vTerrainPlace.y + vTerrainPoint.z))) discard;

vec3 groundNormal = normalize(vTerrainNormal);
float soilStage = vTerrainLook.x;
float nodeSize = vTerrainLook.z;
// Metros por pixel da tela, entre o lado curto e o longo do chão visto de raspão.
float pixel = sqrt(length(pointDx) * length(pointDy));
float blur = max(smoothstep(0.2, 0.7, pixel), clamp(soilStage, 0.0, 1.0));

// Plano mais próximo da face, com u e v em metros.
vec3 facing = abs(groundNormal);
bool flat_ = facing.y >= max(facing.x, facing.z);
bool alongZ = !flat_ && facing.x > facing.z;
vec2 uv = flat_ ? vTerrainPoint.xz : alongZ ? vTerrainPoint.zy : vTerrainPoint.xy;
float grain = exp2(max(0.0, ceil(log2(pixel * ${TEXELS_PER_METER}.0)))) / ${TEXELS_PER_METER}.0;
vec2 texel = (floor(uv / grain) + 0.5) * grain;
// O meio do texel, no chão.
vec2 spot = flat_ ? texel : alongZ ? vec2(vTerrainPoint.x, texel.x) : vec2(texel.x, vTerrainPoint.z);

vec3 soilColor = vec3(0.0);
vec3 relief = vec3(0.0);
float shade = 0.0;
float cinderTone = 0.0;
float heat = 0.0;
if (soilStage < 1.0) {
  float stride = 2.0 * vTerrainData.x;
  SoilCorners corners = terrainCorners(spot / nodeSize, stride);
  shade = corners.shade;
  cinderTone = corners.tone;
  heat = corners.heat;
  vec3 mean = blur > 0.0 ? terrainMean(corners) : vec3(0.0);
  if (blur < 1.0) {
    vec4 soil = terrainSoils[terrainPick(corners, spot, 1.0 - smoothstep(0.05, 0.2, pixel))];
    vec4 layer = islandLayers[int(soil.w + 0.5)];
    soilColor = soil.rgb;
    if (layer.w >= 0.0) {
      const float SCALE = ${TEXELS_PER_METER / LAYER_SIZE};
      vec2 uvDx = SCALE * (flat_ ? pointDx.xz : alongZ ? pointDx.zy : pointDx.xy);
      vec2 uvDy = SCALE * (flat_ ? pointDy.xz : alongZ ? pointDy.zy : pointDy.xy);
      vec3 at = vec3(uv * SCALE, layer.w);
      soilColor *= textureGrad(islandColorMap, at, uvDx, uvDy).rgb / layer.rgb;
      vec2 bump = (textureGrad(islandNormalMap, at, uvDx, uvDy).xy * 2.0 - 1.0) * (1.0 - smoothstep(0.05, 0.3, pixel));
      relief = flat_ ? vec3(bump.x, 0.0, bump.y) : alongZ ? vec3(0.0, bump.y, bump.x) : vec3(bump, 0.0);
    }
    // Areia que a onda acabou de molhar. Debaixo d'água, quem escurece é a água.
    bool sandy = (int(soil.w + 0.5) == int(terrainSoils[${SAND_CODE}].w + 0.5));
    float wash = terrainWash + 0.12 * (terrainNoise(spot * 0.7) - 0.5);
    if (sandy && vTerrainPoint.y < wash && vTerrainPoint.y > -0.25) soilColor *= vec3(0.56, 0.57, 0.6);
  }
  soilColor = mix(soilColor, mean, blur);
}
if (soilStage > 0.0) {
  vec2 node = vTerrainPoint.xz / nodeSize;
  SoilCorners corners = terrainCorners(node, 16.0 * (soilStage < 2.0 ? 1.0 : 2.0));
  vec3 mean = terrainMean(corners);
  float farShade = corners.shade;
  float farTone = corners.tone;
  float farHeat = corners.heat;
  if (soilStage > 1.0 && soilStage < 2.0) {
    corners = terrainCorners(node, 32.0);
    mean = mix(mean, terrainMean(corners), soilStage - 1.0);
    farShade = mix(farShade, corners.shade, soilStage - 1.0);
    farTone = mix(farTone, corners.tone, soilStage - 1.0);
    farHeat = mix(farHeat, corners.heat, soilStage - 1.0);
  }
  float swap = min(soilStage, 1.0);
  soilColor = mix(soilColor, mean, swap);
  shade = mix(shade, farShade, swap);
  cinderTone = mix(cinderTone, farTone, swap);
  heat = mix(heat, farHeat, swap);
}

// As encostas a pique dos Rochedos têm as camadas da região, como os paredões.
if (int(vTerrainLook.w) == ${REGION_ORDER.indexOf('crags')}) {
  float steep = smoothstep(0.82, 0.66, groundNormal.y);
  if (steep > 0.0) {
    vec3 rock = terrainSoils[${CLIFF_CODE}].rgb;
    vec3 layered = strataColor(mix(soilColor, rock, 0.7), rock, vec3(vTerrainOrigin.x + vTerrainPlace.x + vTerrainPoint.x, vTerrainPoint.y, vTerrainOrigin.y + vTerrainPlace.y + vTerrainPoint.z), groundNormal, pixel);
    soilColor = mix(soilColor, layered, steep);
  }
}

// Manchas largas de tom, em degraus, para o desenho de 2 m não se repetir.
float tone = 0.65 * terrainNoise(spot / 23.0) + 0.35 * terrainNoise(spot / 6.0);
tone = floor(clamp(1.9 * tone - 0.45, 0.0, 0.999) * 5.0) / 4.0 - 0.5;
soilColor *= 1.0 + tone * vec3(0.44, 0.32, 0.20);
soilColor *= 1.0 + ${TONE_STEP} * cinderTone;
// Sombra das copas no chão; ao longe, as próprias copas.
soilColor *= mix(vec3(1.0), vec3(0.42, 0.5, 0.52), floor(shade * 4.0 + 0.5) / 4.0 * (1.0 - vTerrainFar.y));
soilColor = mix(soilColor, terrainCanopies[int(vTerrainLook.w)] * (1.0 + tone * 0.5), min(1.0, 1.5 * shade) * vTerrainFar.y);

if (terrainLevels > 0.0) {
  const vec3 LEVEL_COLORS[6] = vec3[6](vec3(0.9, 0.2, 0.15), vec3(0.95, 0.6, 0.1), vec3(0.85, 0.85, 0.2), vec3(0.2, 0.7, 0.3), vec3(0.2, 0.5, 0.9), vec3(0.6, 0.3, 0.8));
  soilColor = mix(soilColor, LEVEL_COLORS[int(vTerrainPlace.z + 0.5)], 0.6);
}
diffuseColor.rgb = soilColor;
// Só o clarão: a lava viva é uma peça, e o calor de um nó não passa da pedra morna.
if (heat > 0.0) totalEmissiveRadiance += heatGlow(soilColor, heat, vTerrainPlace.w);
`;

const FRAGMENT_NORMAL = /* glsl */ `
normal = normalize((viewMatrix * vec4(groundNormal + relief, 0.0)).xyz);
`;

/** O mesmo que nas peças: o céu tapado segura também a luz direta. */
const FRAGMENT_SKY = /* glsl */ `
reflectedLight.indirectDiffuse *= mix(${AMBIENT_FLOOR}, 1.0, vTerrainFar.z);
reflectedLight.directDiffuse *= smoothstep(0.15, 0.6, vTerrainFar.z);
`;

const inject = (source: string, chunk: string, code: string): string => {
  const include = `#include <${chunk}>`;
  if (!source.includes(include)) throw new Error(`Shader sem ${include}`);
  return source.replace(include, () => code);
};

/** Material do terreno: a forma sai das alturas na placa de vídeo, e a cor, do solo. */
export function createTerrainMaterial(uniforms: Record<string, IUniform>, islands: IslandUniforms): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -DEPTH_STEPS });
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms, islands, PULSE_UNIFORMS);
    let vertex = shader.vertexShader;
    vertex = inject(vertex, 'common', `#include <common>\n${VERTEX_PARS}`);
    vertex = inject(vertex, 'beginnormal_vertex', VERTEX_SHAPE);
    vertex = inject(vertex, 'begin_vertex', VERTEX_POSITION);
    shader.vertexShader = vertex;
    let fragment = shader.fragmentShader;
    fragment = inject(fragment, 'common', `#include <common>\n${fragmentPars(islands.islandLayers.value.length, uniforms.terrainSoils.value.length)}`);
    fragment = inject(fragment, 'map_fragment', FRAGMENT_COLOR);
    fragment = inject(fragment, 'normal_fragment_maps', FRAGMENT_NORMAL);
    fragment = inject(fragment, 'lights_fragment_end', `#include <lights_fragment_end>\n${FRAGMENT_SKY}`);
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () => 'terrain';
  return applyAtmosphere(material, { landmark: 'vTerrainLandmark > 0.5' });
}
