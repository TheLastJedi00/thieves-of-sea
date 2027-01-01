import { MeshLambertMaterial, ShaderChunk, Vector2, Vector3, Vector4, type IUniform, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import type { Weather } from '../climate/climate';
import { CAVE_SHADE_GLSL, CAVE_UNIFORMS } from './cave-shade';
import { regionWeights } from '../climate/regions';
import { mod } from '../core/math';
import { SEA_STATES, type SeaStateId } from '../sea/waves';
import { velocityTo } from '../sea/wind';
import { PALETTE, SEA_RAMPS } from '../textures/palette';
import { applyAtmosphere } from '../lighting/atmosphere-material';
import { RIPPLE_MEAN, WATER_SIZE, createWaterTexture } from '../textures/water-textures';
import { FOAM_LEVELS, FOAM_TRAIL } from './foam';
import { HULL_CUTOUTS_GLSL } from './hull-cutouts';
import { FULL_FOG, WAVES_REACH } from './ocean-grid';
import { SHORE_GLSL } from './shore-map';
import { REGION_WATER, SHALLOWS_GLSL, SHALLOW_STOPS, WATER_BLEND, linear } from './shallows';
import { CLIFF_REACH, CLIFF_SHELF, CLIFF_SWAY, SURF_DEPTH, SURF_GLSL } from './surf';
import { FAR_BAND, FAR_DENSITY, WATER_BANDS, WATER_BANDS_GLSL } from './water-bands';
import { WAVES_GLSL } from './wave-glsl';
import { BORDER_WIDTH } from '../world/border';
import { MAP_HALF, REGION_IDS } from '../world/map';

/** Período, em metros, de tudo o que se repete na água: as posições enviadas à GPU são módulo dele. */
export const WATER_PERIOD = 64;
/** Velocidade, em m/s, de cada uma das duas leituras das marolas, e quanto se desvia do vento, em radianos. */
const RIPPLE_DRIFT = [
  { speed: 0.51, turn: -0.08 },
  { speed: 0.45, turn: 0.36 },
] as const;
/** Até esta profundidade, em metros, a água é transparente em qualquer estado; dali em diante, começa a ficar opaca. */
const CLEAR_DEPTH = 1.5;
/** Quanto da `opaqueDepth` da região sobra em cada estado: a água agitada é mais turva. */
const CLARITY: Record<SeaStateId, number> = { coast: 1, open: 0.8, storm: 0.6 };
/** Peso mínimo da distância percorrida na água: vista de lado, uma crista não vira vidro. */
const SIDE_ABSORPTION = 0.35;
/** Quanto do fundo a cor do baixio já cobre no meio dele: a areia clareia a beira, e o turquesa vem logo depois. */
const BED_TINT = 0.75;
/** Força do reflexo do navio por estado: com ondas altas, um plano só já não representa a água. */
const MIRROR_STRENGTH: Record<SeaStateId, number> = { coast: 1, open: 0.5, storm: 0.3 };
/** Quanto a água perde de cor e de brilho nas Águas Negras: o que sobra deixa ver a espuma e as ondas. */
const BLACKNESS = 0.96;
/** Inclinação da água na crista mais íngreme da esteira, somada à da onda. */
const WAKE_TILT = 1.5;
/** Degraus de cor entre o vale e a crista. */
const TONES = 9;
/** E entre uma cor do baixio e a seguinte. */
const SHALLOW_TONES = 4;

const float = (value: number): string => (Number.isInteger(value) ? `${value}.0` : value.toPrecision(7));
const floats = (values: readonly number[]): string => values.map(float).join(', ');
/** Uma cor da rampa em cada mar: multiplicada pela mistura do ponto, dá a cor dele. */
const rampOf = (tone: 'shadow' | 'base' | 'light'): string => `mat3(${SEA_STATES.map(({ id }) => floats(linear(SEA_RAMPS[id][tone]).toArray())).join(', ')})`;

/** Uniforms da aparência da água, atualizados a cada quadro. A cor e a espuma saem do clima de cada ponto, no shader. */
export function createWaterUniforms() {
  return {
    waterTexture: { value: createWaterTexture() },
    /** Centro da malha, módulo `WATER_PERIOD`. */
    waterOrigin: { value: new Vector2() },
    /** Centro da malha no mundo. */
    waterCenter: { value: new Vector2() },
    /** Câmera, a partir do centro da malha. */
    waterEye: { value: new Vector3() },
    /** Quanto cada leitura das marolas já andou, em metros, módulo `WATER_PERIOD`. */
    waterDrift: { value: new Vector4() },
    /** Parte do período das vagas da praia (`surfPhase`). */
    surfPhase: { value: 0 },
    /** Profundidade em que a água já é opaca, em metros. */
    waterOpaqueDepth: { value: REGION_WATER.middle.opaqueDepth },
    mirrorStrength: { value: 1 },
    /** Mapa da esteira (`wake-map.ts`): o centro, a partir do da malha, o inverso do lado e se há detalhe. Lado 0 = sem esteira. */
    wakeMap: { value: null as Texture | null },
    wakeFrame: { value: new Vector4() },
    foamShadow: { value: linear(PALETTE.foam.shadow) },
    foamBase: { value: linear(PALETTE.foam.base) },
    foamLight: { value: linear(PALETTE.foam.light) },
  };
}
export type WaterUniforms = ReturnType<typeof createWaterUniforms>;

/**
 * Leva a água `dt` segundos adiante. O clima e a região são os de quem olha: transparência, reflexo e rumo das marolas
 * não mudam de um ponto da água para outro. A deriva se soma quadro a quadro: multiplicada pelo relógio,
 * ela saltaria quilômetros a cada giro do vento.
 */
export function updateWaterUniforms(uniforms: WaterUniforms, { heading, mix }: Weather, dt: number, originX: number, originZ: number): void {
  uniforms.waterOrigin.value.set(mod(originX, WATER_PERIOD), mod(originZ, WATER_PERIOD));
  uniforms.waterCenter.value.set(originX, originZ);
  const drift = uniforms.waterDrift.value;
  const [a, b] = RIPPLE_DRIFT.map(({ speed, turn }) => velocityTo(heading + turn, speed * dt));
  drift.set(mod(drift.x + a.x, WATER_PERIOD), mod(drift.y + a.z, WATER_PERIOD), mod(drift.z + b.x, WATER_PERIOD), mod(drift.w + b.z, WATER_PERIOD));
  const regions = regionWeights(originX, originZ, WATER_BLEND);
  const clear = REGION_IDS.reduce((sum, id) => sum + regions[id] * REGION_WATER[id].opaqueDepth, 0);
  uniforms.waterOpaqueDepth.value = clear * SEA_STATES.reduce((sum, { id }) => sum + mix[id] * CLARITY[id], 0);
  uniforms.mirrorStrength.value = SEA_STATES.reduce((sum, { id }) => sum + mix[id] * MIRROR_STRENGTH[id], 0);
}

/** Declarações e deslocamento da malha, os mesmos na superfície vista de cima e na vista de dentro da água. */
export const VERTEX_PARS = /* glsl */ `
${WAVES_GLSL}
${SHALLOWS_GLSL}
uniform vec2 waveFocus;
uniform vec2 waterCenter;
varying vec3 vOceanPoint; // a partir do centro da malha
varying vec2 vOceanRest;
varying vec3 vOceanNormal;
varying vec3 vOceanCompression;
varying vec3 vOceanSeas; // peso de cada mar, na cor
varying vec3 vOceanSwell; // e nas ondas
varying vec4 vOceanRegions; // e de cada região, na cor do baixio
`;

export const VERTEX_NORMAL = /* glsl */ `
vec3 objectNormal;
// A saia repete o clima da borda: a janela de nós não vai até ela e, ao andar, mudaria a cor de longe.
vec4 climate = oceanClimate(position.xz * min(1.0, ${WAVES_REACH}.0 / max(1.0, max(abs(position.x), abs(position.z)))));
vOceanSwell = oceanSwell(position.xz, climate);
vec3 oceanOffset = oceanWave(position.xz, climate.x, vOceanSwell, shoreBed(position.xz), length(position.xz - waveFocus), objectNormal, vOceanCompression);
vOceanSeas = oceanMix(climate);
vOceanRegions = waterRegions(waterCenter + position.xz);
vOceanRest = position.xz;
vOceanNormal = objectNormal;
`;

/** Leitura da textura da água, para qualquer material que declare `waterTexture` e `waterDrift`. */
export const RIPPLES_GLSL = /* glsl */ `
/** Camada da água na densidade pedida; a deriva anda em texels inteiros, para o desenho não borrar. */
vec4 readWater(float layer, vec2 meters, vec2 drift, float density, vec2 dx, vec2 dy) {
  float scale = density / ${WATER_SIZE}.0;
  vec2 uv = meters * scale - floor(drift * density) / ${WATER_SIZE}.0;
  return textureGrad(waterTexture, vec3(uv, layer), dx * scale, dy * scale);
}

/** Marolas na densidade pedida: inclinação (xy) e altura (z). A segunda leitura é espelhada, para não repetir o desenho da primeira. */
vec3 readRipples(vec2 meters, float density, vec2 dx, vec2 dy) {
  const vec2 MIRROR = vec2(-1.0, 1.0);
  vec4 a = readWater(0.0, meters, waterDrift.xy, density, dx, dy);
  vec4 b = readWater(0.0, meters * MIRROR + 1.5, waterDrift.zw * MIRROR, density, dx * MIRROR, dy * MIRROR);
  return vec3((a.xy * 2.0 - 1.0) + (b.xy * 2.0 - 1.0) * MIRROR, (a.z + b.z) * 0.5);
}
`;

const FRAGMENT_PARS = /* glsl */ `
varying vec3 vOceanPoint;
varying vec2 vOceanRest;
varying vec3 vOceanNormal;
varying vec3 vOceanCompression;
varying vec3 vOceanSeas;
varying vec3 vOceanSwell;
varying vec4 vOceanRegions;
uniform highp sampler2DArray waterTexture;
uniform vec2 waterOrigin;
uniform vec2 waterCenter;
uniform vec3 waterEye;
uniform vec4 waterDrift;
uniform float waterOpaqueDepth;
uniform highp sampler2D submergedMap;
uniform highp sampler2D submergedDepth;
uniform float waterPasses;
uniform highp sampler2D mirrorMap;
uniform mat4 mirrorMatrix;
uniform float mirrorStrength;
uniform sampler2D wakeMap;
uniform vec4 wakeFrame;
uniform mat4 waterViewProjection;
uniform vec2 waterDepthRange;
uniform vec3 foamShadow;
uniform vec3 foamBase;
uniform vec3 foamLight;
${HULL_CUTOUTS_GLSL}
${SHORE_GLSL}
${SHALLOWS_GLSL}
${SURF_GLSL}
${WATER_BANDS_GLSL}
const float WATER_DENSITIES[${FAR_BAND + 1}] = float[${FAR_BAND + 1}](${[...WATER_BANDS.map((b) => b.density), FAR_DENSITY].map((d) => `${d}.0`).join(', ')});

// Uma coluna por mar: Litoral, Alto mar e Tempestade.
const mat3 WATER_TROUGHS = ${rampOf('shadow')};
const mat3 WATER_BASES = ${rampOf('base')};
const mat3 WATER_CRESTS = ${rampOf('light')};
const vec3 WATER_CREST_HEIGHTS = vec3(${floats(SEA_STATES.map(({ amplitudes }) => 0.75 * amplitudes.reduce((sum, value) => sum + value, 0)))});
/** Compressão em que a espuma começa e em que cobre tudo. */
const mat3x2 FOAM_RANGES = mat3x2(${floats(SEA_STATES.flatMap(({ id }) => [FOAM_LEVELS[id].start, FOAM_LEVELS[id].full]))});

${RIPPLES_GLSL}
/** Metros de água que o olhar atravessa em \`uv\`, da superfície ao que há dentro dela: negativo se está à frente, e enorme se não há nada. */
float submergedReach(vec2 uv, float surfaceDepth) {
  float depth = texture(submergedDepth, uv).x;
  if (depth >= 1.0) return 1e5;
  return waterDepthRange.x * waterDepthRange.y / (waterDepthRange.y - depth * (waterDepthRange.y - waterDepthRange.x)) - surfaceDepth;
}

/**
 * O que está dentro da água em \`uv\`: cor e quanto dela sobra depois de atravessar a água. \`descent\` é quanto
 * o olhar desce por metro, e \`bed\`, a profundidade ali: o fundo toma a cor do baixio antes do que boia sobre ele.
 */
vec4 readSubmerged(vec2 uv, float surfaceDepth, float descent, float bed) {
  float water = submergedReach(uv, surfaceDepth);
  if (water > 1e4) return vec4(0.0);
  // À frente da superfície: é a parte seca do casco, que não está dentro da água.
  if (water < 0.0) return vec4(0.0, 0.0, 0.0, -1.0);
  float below = water * max(descent, ${SIDE_ABSORPTION});
  float ground = smoothstep(0.5, 0.9, water * descent / max(bed, 0.1));
  float tinted = ${BED_TINT} * ground * clamp(bed / ${float(SHALLOW_STOPS[1] - SHALLOW_STOPS[0])}, 0.0, 1.0);
  return vec4(texture(submergedMap, uv).rgb, (1.0 - tinted) * (1.0 - smoothstep(${CLEAR_DEPTH}, waterOpaqueDepth, below)));
}
`;

/** Água dentro das grutas, em metros: sem a espuma da beira, que só aparece onde o piso sobe. */
const CAVE_BED = 4;

/** Tudo é calculado no centro do texel, a partir das derivadas de tela: cada pixel da água tem uma só cor. */
const FRAGMENT_COLOR = /* glsl */ `
vec3 waterTrough = WATER_TROUGHS * vOceanSeas;
vec3 waterBase = WATER_BASES * vOceanSeas;
vec3 waterCrest = WATER_CRESTS * vOceanSeas;
// Altura de uma crista comum, que leva o tom até o fim da rampa.
float waterCrestHeight = max(0.5, dot(WATER_CREST_HEIGHTS, vOceanSwell));
vec2 foamRange = FOAM_RANGES * vOceanSwell;
vec2 waterMeters = vOceanRest + waterOrigin;
vec2 waterDx = dFdx(waterMeters);
vec2 waterDy = dFdy(waterMeters);
vec3 pointDx = dFdx(vOceanPoint), pointDy = dFdy(vOceanPoint);
vec3 normalDx = dFdx(vOceanNormal), normalDy = dFdy(vOceanNormal);
vec3 compressionDx = dFdx(vOceanCompression), compressionDy = dFdy(vOceanCompression);
// Sob névoa fechada só resta a cor do céu. As derivadas vêm antes: depois de um desvio, não valem.
if (atmosphereVeil(vAtmosphereRay) >= ${FULL_FOG}) {
  vec3 air = atmosphereSky(normalize(vAtmosphereRay));
  gl_FragColor = vec4(atmosphereStormed(air, air, normalize(vAtmosphereRay), length(vAtmosphereRay)), 1.0);
  ${ShaderChunk.tonemapping_fragment}
  ${ShaderChunk.colorspace_fragment}
  return;
}
if (insideHull(vOceanPoint)) discard;

float waterPixel = sqrt(max(dot(waterDx, waterDx), dot(waterDy, waterDy)));
float bandShare;
int waterBandIndex = waterBand(waterMeters, -waterOrigin, bandShare);
bool waterFar = waterBandIndex == ${FAR_BAND};
float waterDensity = WATER_DENSITIES[waterBandIndex];
float waterDetailLeft = waterDetail(detailDistance(vOceanRest));
// Texels por pixel de tela: acima de 1, não há mais pixel nítido a preservar, e o desenho suaviza.
float waterFootprint = waterDensity * waterPixel;
float waterSoft = waterFar ? 1.0 : smoothstep(0.7, 1.6, waterFootprint);
vec2 texelDelta = (floor(waterMeters * waterDensity) + 0.5) / waterDensity - waterMeters;
float texelDet = waterDx.x * waterDy.y - waterDy.x * waterDx.y;
vec2 toTexel = abs(texelDet) < 1e-14 ? vec2(0.0) : vec2(waterDy.y * texelDelta.x - waterDy.x * texelDelta.y, waterDx.x * texelDelta.y - waterDx.y * texelDelta.x) / texelDet;
toTexel *= 1.0 - waterSoft;
#define AT_TEXEL(v, dx, dy) ((v) + (dx) * toTexel.x + (dy) * toTexel.y)

vec3 waterPoint = AT_TEXEL(vOceanPoint, pointDx, pointDy);
vec3 waveNormal = normalize(AT_TEXEL(vOceanNormal, normalDx, normalDy));

vec3 ripples = readRipples(waterMeters, waterDensity, waterDx, waterDy);
if (bandShare > 0.0) ripples = mix(ripples, readRipples(waterMeters, WATER_DENSITIES[waterBandIndex + 1], waterDx, waterDy), bandShare);
float ripple = ripples.z;

// Baixio: a cor da região, do claro da beira ao mar aberto, em degraus que as marolas recortam.
float waterBed = shoreBed(waterPoint.xz);
// Dentro de uma gruta marinha, o mapa só conhece o morro por cima: o fundo é o do piso dela.
float caveSky = caveLight(waterCenter + waterPoint.xz);
if (caveSky < 1.0) waterBed = max(waterBed, ${float(CAVE_BED)} * (1.0 - smoothstep(0.93, 1.0, caveSky)));
if (waterBed < ${float(SHALLOW_STOPS[3])}) {
  float shoal = shallowRamp(waterBed * (1.0 + 0.5 * waterDetailLeft * (ripple - RIPPLE_MEAN)));
  shoal = mix(floor(shoal * ${SHALLOW_TONES}.0 + 0.5) / ${SHALLOW_TONES}.0, shoal, waterSoft);
  vec3 shoalLight = SHALLOW_LIGHTS * vOceanRegions;
  vec3 shoalColor = shoal < 1.0 ? mix(shoalLight, SHALLOW_BASES * vOceanRegions, shoal) : mix(SHALLOW_BASES * vOceanRegions, SHALLOW_SHADOWS * vOceanRegions, min(shoal - 1.0, 1.0));
  float openShare = max(shoal - 2.0, 0.0);
  waterTrough = mix(shoalColor * 0.86, waterTrough, openShare);
  waterBase = mix(shoalColor, waterBase, openShare);
  waterCrest = mix(mix(shoalColor, shoalLight, 0.45), waterCrest, openShare);
}

// Esteira: inclinação, espuma e força, lidas uma vez no mapa. Sem navio em marcha, só um desvio por uniform.
vec2 wakeSlope = vec2(0.0);
float wakeFoam = 0.0;
float waterGloss = 90.0;
if (wakeFrame.z > 0.0) {
  vec2 wakeAt = (waterPoint.xz - wakeFrame.xy) * wakeFrame.z;
  float wakeShare = (1.0 - smoothstep(0.42, 0.5, max(abs(wakeAt.x), abs(wakeAt.y)))) * smoothstep(0.6, 1.4, waterBed) * smoothstep(0.9, 1.0, caveSky) * waterDetailLeft;
  vec4 wake = wakeShare > 0.0 ? textureLod(wakeMap, wakeAt + 0.5, 0.0) : vec4(0.0);
  float wakeForce = wake.a * wakeShare;
  if (wakeForce > 0.004) {
    wakeSlope = (wake.xy - 128.0 / 255.0) * 2.0 * wakeShare;
    wakeFoam = 1.5 * wake.z * wakeShare;
    // Nas cristas, a água se quebra; na faixa da popa, onde nada se inclina, ela fica mais lisa que o mar em volta.
    float churn = clamp(3.0 * length(wakeSlope) + wakeFoam, 0.0, 1.0);
    float roughness = mix(0.1, 0.6, churn);
    if (wakeFrame.w > 0.0) {
      vec4 broken = readWater(2.0, waterMeters, vec2(0.0), waterDensity, waterDx, waterDy);
      if (bandShare > 0.0) broken = mix(broken, readWater(2.0, waterMeters, vec2(0.0), WATER_DENSITIES[waterBandIndex + 1], waterDx, waterDy), bandShare);
      ripples.xy = mix(ripples.xy, (broken.xy * 2.0 - 1.0) * 1.6, 0.7 * churn * wakeForce);
      wakeFoam *= 0.55 + 0.9 * broken.z;
      roughness = mix(0.1, broken.a, churn);
    }
    ripples.xy *= 1.0 - 0.65 * wakeForce * (1.0 - churn);
    waterGloss = mix(90.0, mix(160.0, 24.0, roughness), min(2.0 * wakeForce, 1.0));
  }
}

vec3 waterNormal = normalize(waveNormal + vec3(ripples.x, 0.0, ripples.y) * 0.45 - vec3(wakeSlope.x, 0.0, wakeSlope.y) * WAKE_TILT);
// Ao longe sobra o azul médio da rampa; as marolas e as ondas só aparecem pela luz.
float waterTone = 0.5 + waterDetailLeft * (0.34 * clamp(waterPoint.y / waterCrestHeight, -1.0, 1.0) + 0.55 * (ripple - RIPPLE_MEAN));
float steppedTone = floor(waterTone * ${TONES}.0 + 0.5) / ${TONES}.0;
// Do vale à base e dela à crista.
float rampTone = 2.0 * clamp(mix(waterTone, steppedTone, (1.0 - waterSoft) * waterDetailLeft), 0.0, 1.0);
diffuseColor.rgb = rampTone < 1.0 ? mix(waterTrough, waterBase, rampTone) : mix(waterBase, waterCrest, rampTone - 1.0);

// Espuma: a quantidade vem da onda e o desenho, do limiar de cada texel, com borda recortada.
// O lugar do ponto na tela dos renders extras e quanto o olhar desce por metro.
vec4 clip = waterViewProjection * vec4(waterPoint, 1.0);
vec2 screen = clip.xy / clip.w * 0.5 + 0.5;
float descent = (waterEye.y - waterPoint.y) / clip.w;
vec3 foamAmounts = clamp((foamRange.x - AT_TEXEL(vOceanCompression, compressionDx, compressionDy)) / (foamRange.x - foamRange.y), 0.0, 1.0) * FOAM_STRENGTH;
float foamAmount = max(foamAmounts.x, max(foamAmounts.y, foamAmounts.z)) * waterDetailLeft;
// Espuma da praia: a beira, de perto, sai da água que se vê sobre o fundo; o resto, da janela.
if (waterBed < ${float(SURF_DEPTH)} + 1.0) {
  float shallow = waterBed + waterPoint.y;
  float edgeDepth = shallow;
  // De longe ou de raspão, um pixel do render extra já cobre mais que a beira.
  float close = waterPasses * (1.0 - smoothstep(0.03, 0.1, waterPixel));
  if (close > 0.0) {
    float seen = submergedReach(screen, clip.w) * descent;
    if (seen < shallow) edgeDepth = mix(shallow, max(seen, 0.0), close);
  }
  // Menor que um pixel, a linha só cintilaria.
  float surf = surfFoam(shallow, edgeDepth, waterCenter + waterPoint.xz) * (1.0 - smoothstep(1.0, 5.0, waterPixel));
  foamAmount = max(foamAmount, surf * dot(SHALLOW_FOAM, vOceanRegions));
}
// Paredões dos Rochedos: a faixa sobre a sapata, que tem 1 m de água.
if (vOceanRegions.w > 0.0 && waterBed < ${float(CLIFF_SHELF)}) {
  float away = shoreDistance(waterPoint.xz);
  if (away < ${float(CLIFF_REACH + CLIFF_SWAY)}) {
    float cliff = cliffFoam(away, waterBed, waterPoint.y, waterCenter + waterPoint.xz);
    if (cliff > 0.0) foamAmount = max(foamAmount, cliff * cliffBeside(waterPoint.xz, away) * vOceanRegions.w * (1.0 - smoothstep(1.0, 5.0, waterPixel)));
  }
}
foamAmount = max(foamAmount, wakeFoam);
float foamCover = 0.0;
if (foamAmount > 0.0) {
  vec3 pattern = readWater(1.0, waterMeters, vec2(0.0), waterDensity, waterDx, waterDy).xyz;
  if (bandShare > 0.0) pattern = mix(pattern, readWater(1.0, waterMeters, vec2(0.0), WATER_DENSITIES[waterBandIndex + 1], waterDx, waterDy).xyz, bandShare);
  // Quanto a espuma passa do limiar do texel: a borda é a parte fina, azulada.
  float thickness = foamAmount - (1.0 - pattern.z);
  float edge = 0.5 * waterSoft + 1e-4;
  float foam = smoothstep(-edge, edge, thickness) * min(1.0, foamAmount * 12.0);
  vec3 foamColor = thickness < 0.1 ? foamShadow : thickness < 0.3 ? foamBase : foamLight;
  foamColor = mix(foamColor, foamBase, waterSoft);
  diffuseColor.rgb = mix(diffuseColor.rgb, foamColor, foam);
  waterNormal = normalize(mix(waterNormal, waveNormal + vec3(pattern.x * 2.0 - 1.0, 0.0, pattern.y * 2.0 - 1.0) * 0.6, foam));
  foamCover = foam;
}
`;

/** Depois da luz: o que se vê através da superfície. */
const FRAGMENT_SURFACE = /* glsl */ `
// Longe do foco e dos cascos, o olhar entra na água longe demais para alcançar um deles, e o fundo dá lugar à cor do baixio.
if (waterPasses > 0.0 && !waterFar) {
  vec2 bend = (viewMatrix * vec4(waterNormal - vec3(0.0, 1.0, 0.0), 0.0)).xy;
  vec4 submerged = readSubmerged(screen + bend * 0.35 / clip.w, clip.w, descent, waterBed);
  if (submerged.a < 0.0) submerged = readSubmerged(screen, clip.w, descent, waterBed);
  float seen = max(submerged.a, 0.0) * 0.85 * waterDetailLeft * (1.0 - foamCover);
  // A água tinge o que está dentro dela, sem escurecer: no mar escuro, o casco sumiria.
  vec3 waterTint = waterCrest / max(waterCrest.r, max(waterCrest.g, waterCrest.b));
  outgoingLight = mix(outgoingLight, submerged.rgb * mix(vec3(1.0), waterTint, 0.5), seen);
}

// Reflexo: o céu clareia a água vista de raspão, e o navio cobre o céu. As duas forças crescem com o ângulo.
vec3 toEye = normalize(waterEye - waterPoint);
float grazing = pow(1.0 - clamp(dot(toEye, normalize(mix(waveNormal, waterNormal, 0.6))), 0.0, 1.0), 3.0);
vec3 mirroredSky = reflect(-toEye, normalize(mix(waveNormal, waterNormal, 0.6)));
mirroredSky.y = abs(mirroredSky.y);
outgoingLight = mix(outgoingLight, atmosphereMirrored(mirroredSky), (0.02 + 0.24 * grazing) * (1.0 - foamCover));
// Caminho de luz sob o astro, em degraus como a cor da água.
float glint = pow(max(dot(reflect(-toEye, waterNormal), atmosphereSun), 0.0), waterGloss);
glint = mix(floor(glint * 4.0 + 0.5) / 4.0, glint, waterSoft);
outgoingLight += atmosphereSunLight * atmosphereSunClear * atmosphereSunShare * 0.35 * glint * (1.0 - foamCover);
// Contraluz: a luz atravessa a crista e a deixa esverdeada, mais com o astro baixo.
float backlit = pow(max(dot(-toEye, atmosphereSun), 0.0), 3.0) * (1.0 - atmosphereSun.y) * clamp(waterPoint.y / waterCrestHeight, 0.0, 1.0);
outgoingLight += waterCrest * vec3(0.5, 1.15, 0.85) * atmosphereSunLight * atmosphereSunClear * atmosphereSunShare * 0.3 * backlit * waterDetailLeft * (1.0 - foamCover);
if (waterPasses > 0.0 && waterDetailLeft > 0.0) {
  vec4 mirrored = mirrorMatrix * vec4(waterPoint + vec3(waterNormal.x, 0.0, waterNormal.z) * 1.4, 1.0);
  vec2 mirrorUv = mirrored.xy / mirrored.w;
  if (mirrored.w > 0.0 && all(greaterThan(mirrorUv, vec2(0.0))) && all(lessThan(mirrorUv, vec2(1.0)))) {
    vec4 ship = texture(mirrorMap, mirrorUv);
    outgoingLight = mix(outgoingLight, ship.rgb, ship.a * (0.3 + 0.55 * grazing) * mirrorStrength * waterDetailLeft * (1.0 - foamCover));
  }
}
// Águas Negras: a mesma conta de borderAt, no ponto da água, para a borda se ver de longe.
outgoingLight *= 1.0 - ${BLACKNESS} * min(length(max(abs(waterCenter + waterPoint.xz) - ${MAP_HALF}.0, 0.0)) / ${BORDER_WIDTH}.0, 1.0);
// Dentro de uma gruta marinha.
outgoingLight *= caveSky;
#include <opaque_fragment>
`;

export const inject = (source: string, chunk: string, code: string): string => {
  const include = `#include <${chunk}>`;
  if (!source.includes(include)) throw new Error(`Shader sem ${include}`);
  return source.replace(include, code);
};

/** Material Lambert da água: malha deslocada pelas ondas e superfície em pixel art. */
export function createWaterMaterial(uniforms: Record<string, IUniform>): MeshLambertMaterial {
  const material = new MeshLambertMaterial();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms, CAVE_UNIFORMS);
    let vertex = shader.vertexShader;
    vertex = inject(vertex, 'common', `#include <common>\n${VERTEX_PARS}`);
    vertex = inject(vertex, 'beginnormal_vertex', VERTEX_NORMAL);
    vertex = inject(vertex, 'begin_vertex', 'vec3 transformed = position + oceanOffset;');
    vertex = inject(vertex, 'project_vertex', '#include <project_vertex>\nvOceanPoint = transformed;');
    shader.vertexShader = vertex;
    let fragment = shader.fragmentShader;
    fragment = inject(fragment, 'common', `#include <common>\n#define RIPPLE_MEAN ${RIPPLE_MEAN}\n#define WAKE_TILT ${float(WAKE_TILT)}\n#define FOAM_STRENGTH vec3(1.0, ${FOAM_TRAIL.map((f) => f.strength).join(', ')})\n${FRAGMENT_PARS}${CAVE_SHADE_GLSL}`);
    fragment = inject(fragment, 'map_fragment', FRAGMENT_COLOR);
    fragment = inject(fragment, 'normal_fragment_maps', 'normal = normalize((viewMatrix * vec4(waterNormal, 0.0)).xyz);');
    fragment = inject(fragment, 'opaque_fragment', FRAGMENT_SURFACE);
    shader.fragmentShader = fragment;
  };
  return applyAtmosphere(material);
}
