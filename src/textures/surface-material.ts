import { Color, DoubleSide, MeshBasicMaterial, MeshDepthMaterial, MeshLambertMaterial, type Material, type Texture, type Vector2, type Vector4, type WebGLProgramParametersWithUniforms } from 'three';
import { applyAtmosphere } from '../lighting/atmosphere-material';
import { SAIL_SHAPE_GLSL } from '../ships/sail-shape';
import { SURFACE_AO_ATTRIBUTE, SURFACE_AO_BACK_ATTRIBUTE, SURFACE_LAYER_ATTRIBUTE, SURFACE_UV_ATTRIBUTE, SURFACE_ZONES_ATTRIBUTE } from '../core/mesh-builder';
import { getSurfaceTextures, type SurfaceTextures } from './surface-textures';
import { LAYER_SIZE, surfaceLayer, TEXELS_PER_METER } from './surfaces';

/**
 * Uniforms de luz comuns a todos os materiais de superfície. `surfaceSunOcclusion`: quanto a oclusão
 * também atenua a luz direta; 1 sem sombras (o sol atravessaria as paredes dos cômodos), 0 com elas.
 */
export const SURFACE_LIGHTING = { surfaceSunOcclusion: { value: 1 } };

/** Luminárias acesas de um navio, no espaço dele, agrupadas por zona (`ships/lamps.ts`). */
export interface LampUniforms {
  /** Posição e alcance. */
  surfaceLamps: { value: Vector4[] };
  /** Por zona: a primeira luminária e quantas são. */
  surfaceLampZones: { value: Vector2[] };
}

/** Luz da chama, já com a intensidade. */
const LAMP_LIGHT = new Color(1, 0.56, 0.24).multiplyScalar(7);

/** Luz ambiente que resta onde não se vê céu nenhum: os cômodos ficam escuros, mas legíveis. */
const AMBIENT_FLOOR = 0.7;

export interface SurfaceMaterialOptions {
  /** Intensidade do normal map (1 = como gerado). */
  normalScale?: number;
  textures?: SurfaceTextures;
  /** Usa o alfa da textura (vidraças). */
  transparent?: boolean;
  /** Move cada vértice com a sua peça, lida desta textura (`PartPoses`). */
  poses?: Texture;
  /** Vela: vai da forma recolhida à aberta conforme a peça. Precisa de `poses`. */
  sail?: boolean;
  /** A malha leva mais do que pano: a luz só atravessa e as dobras só correm nas camadas de tecido. Precisa de `sail`. */
  mixed?: boolean;
  /** Luminárias do navio. */
  lamps?: LampUniforms;
  /** Gente: cada peça traz a sua luz de luminária e o quanto aparece (`PartPoses.shine`). Precisa de `poses`. */
  crowd?: boolean;
  /** Parte da luz direta que atravessa a superfície e aparece do outro lado (velas), de 0 a 1. */
  translucency?: number;
}

const VERTEX_PARS = /* glsl */ `
attribute vec2 ${SURFACE_UV_ATTRIBUTE};
attribute float ${SURFACE_LAYER_ATTRIBUTE};
attribute float ${SURFACE_AO_ATTRIBUTE};
attribute float ${SURFACE_AO_BACK_ATTRIBUTE};
attribute float ${SURFACE_ZONES_ATTRIBUTE};
uniform float surfaceUvScale;
varying vec3 vShipPosition;
flat varying vec2 vSurfaceZones;
varying vec2 vSurfaceUv;
flat varying float vSurfaceLayer;
varying vec2 vSurfaceAo;
`;

const VERTEX_MAIN = /* glsl */ `
vSurfaceUv = ${SURFACE_UV_ATTRIBUTE} * surfaceUvScale;
vSurfaceLayer = ${SURFACE_LAYER_ATTRIBUTE};
vSurfaceAo = vec2(${SURFACE_AO_ATTRIBUTE}, ${SURFACE_AO_BACK_ATTRIBUTE});
vSurfaceZones = vec2(mod(${SURFACE_ZONES_ATTRIBUTE}, 5.0), floor(${SURFACE_ZONES_ATTRIBUTE} / 5.0));
`;

/** Lê a pose da peça do vértice: três linhas da matriz e os ajustes (oclusão que some, abertura da vela). */
const POSE_PARS = /* glsl */ `
attribute float partIndex;
uniform highp sampler2D partPoses;

vec4 poseTexel(int column) {
  return texelFetch(partPoses, ivec2(column, int(partIndex + 0.5)), 0);
}

vec3 posed(vec4 p) {
  return vec3(dot(poseTexel(0), p), dot(poseTexel(1), p), dot(poseTexel(2), p));
}
`;

const POSE_NORMAL = /* glsl */ `
objectNormal = posed(vec4(objectNormal, 0.0));
`;

const POSE_POSITION = /* glsl */ `
transformed = posed(vec4(transformed, 1.0));
`;

/** Só no material de cor: o de profundidade não tem oclusão nem textura. */
const POSE_AO = /* glsl */ `
vSurfaceAo *= 1.0 - poseTexel(3).x;
vSurfaceUv.y += poseTexel(3).z * surfaceUvScale;
vPartGlow = poseTexel(3).w;
vPartLit = poseTexel(3).y;
`;

const PART_VARYINGS = 'varying float vPartGlow;\nvarying float vPartLit;';

/** Destaque da peça na mira. */
const FRAGMENT_PART_GLOW = /* glsl */ `
totalEmissiveRadiance += diffuseColor.rgb * vPartGlow * 0.6;
`;

const FURLED_PARS = 'attribute vec3 furledPosition;\n';
/** O que se move com a peça: sólido, vela (que infla e se recolhe) ou cabo (preso aos punhos dela). */
type Posed = 'solid' | 'sail' | 'rope';

const SAIL_POSITION = /* glsl */ `
transformed = sailShape(transformed, poseTexel(4));
`;

const FURLED_POSITION = /* glsl */ `
transformed = mix(furledPosition, transformed, poseTexel(3).y);
`;

const SAIL_SURFACE_PARS = /* glsl */ `
attribute vec3 furledNormal;
attribute vec2 furledUv;
`;

const SAIL_NORMAL = /* glsl */ `
{
  vec3 plane = dot(sailFlat.xyz, objectNormal) < 0.0 ? -sailFlat.xyz : sailFlat.xyz;
  // A onda que passa inclina o pano ao longo dele; o bojo menor o endireita.
  vec4 wind = poseTexel(4);
  vec3 along = normalize(cross(vec3(0.0, 1.0, 0.0), plane) + vec3(1e-4, 0.0, 0.0));
  vec3 open = mix(plane, objectNormal, wind.x) - along * cos(sailFlat.w - wind.z) * wind.y * step(1e-4, sailBulge.w) * 0.35;
  objectNormal = normalize(mix(furledNormal, open, poseTexel(3).y));
}
`;

/** O pano que sobe leva a textura junto, sem esticar nem apertar os pixels. */
const SAIL_UV = /* glsl */ `
vSurfaceUv = mix(furledUv, surfaceUv, poseTexel(3).y) * surfaceUvScale;
{
  vec4 wind = poseTexel(4);
  vSlack = vec2(poseTexel(3).y * smoothstep(0.2, 0.9, wind.y), wind.z);
}
`;

/** Folga do pano, de 0 (esticado) a 1 (murcho), e a fase do relógio. */
const SLACK_VARYING = 'varying vec2 vSlack;';

/** Dobras que correm pelo pano murcho, em degraus e presas aos pixels da textura, como se fossem pintadas. */
const FRAGMENT_SLACK = /* glsl */ `
{
  vec2 cloth = floor(vSurfaceUv * ${LAYER_SIZE}.0) / ${TEXELS_PER_METER}.0;
  float bend = 4.0 * cloth.x + 0.9 * cloth.y + 0.9 * sin(1.1 * cloth.y + 0.6 * cloth.x);
  float fold = 0.7 * sin(bend - vSlack.y) + 0.3 * sin(2.3 * bend + vSlack.y);
  fold = floor(fold * 2.5 + 0.5) / 2.5;
  // Sombra que puxa para o quente, como na rampa da lona.
  diffuseColor.rgb *= mix(vec3(1.0), fold < 0.0 ? 1.0 + fold * vec3(0.34, 0.39, 0.45) : vec3(1.0 + 0.08 * fold), vSlack.x);
}
`;

/** Posição da peça e da vela, igual em todos os materiais de uma malha móvel. */
function injectPose(vertexShader: string, kind: Posed): string {
  const [cloth, furled] = [kind === 'sail', kind !== 'solid'];
  let source = inject(vertexShader, 'common', POSE_PARS + (furled ? FURLED_PARS : '') + (cloth ? SAIL_SHAPE_GLSL : ''), 'after');
  // De trás para a frente: cada trecho entra logo depois do `include`.
  source = inject(source, 'begin_vertex', (cloth ? SAIL_POSITION : '') + (furled ? FURLED_POSITION : '') + POSE_POSITION, 'after');
  return source;
}

export const TANGENT_FRAME_GLSL = /* glsl */ `
// Base tangente pelas derivadas de tela (sem atributo de tangente na geometria).
mat3 surfaceTangentFrame(vec3 eyePos, vec3 surfNorm, vec2 uv) {
  vec3 q0 = dFdx(eyePos);
  vec3 q1 = dFdy(eyePos);
  vec2 st0 = dFdx(uv);
  vec2 st1 = dFdy(uv);
  vec3 q1perp = cross(q1, surfNorm);
  vec3 q0perp = cross(surfNorm, q0);
  vec3 T = q1perp * st0.x + q0perp * st1.x;
  vec3 B = q1perp * st0.y + q0perp * st1.y;
  float det = max(dot(T, T), dot(B, B));
  float scale = det == 0.0 ? 0.0 : inversesqrt(det);
  return mat3(T * scale, B * scale, surfNorm);
}
`;

const FRAGMENT_PARS = /* glsl */ `
uniform highp sampler2DArray surfaceColorMap;
uniform highp sampler2DArray surfaceNormalMap;
uniform float surfaceNormalScale;
uniform float surfaceTranslucency;
uniform float surfaceSunOcclusion;
varying vec2 vSurfaceUv;
flat varying float vSurfaceLayer;
varying vec2 vSurfaceAo;

${TANGENT_FRAME_GLSL}`;

const FRAGMENT_MAP = /* glsl */ `
diffuseColor *= texture(surfaceColorMap, vec3(vSurfaceUv, vSurfaceLayer));
`;

const FRAGMENT_NORMAL = /* glsl */ `
{
  mat3 surfaceTbn = surfaceTangentFrame(-vViewPosition, normal, vSurfaceUv);
  #ifdef DOUBLE_SIDED
    surfaceTbn[0] *= faceDirection;
    surfaceTbn[1] *= faceDirection;
  #endif
  vec3 mapN = texture(surfaceNormalMap, vec3(vSurfaceUv, vSurfaceLayer)).xyz * 2.0 - 1.0;
  mapN.xy *= surfaceNormalScale;
  normal = normalize(surfaceTbn * mapN);
}
`;

/**
 * A luz direta só vale no lado da face voltado para ela. O relevo inclina as frestas, e o teto dos
 * cômodos (o verso do convés, que não faz sombra em si mesmo) acenderia por baixo.
 */
const FRAGMENT_FACING = /* glsl */ `
reflectedLight.directDiffuse *= smoothstep(0.0, 0.1, dot(nonPerturbedNormal, (viewMatrix * vec4(atmosphereSun, 0.0)).xyz));
`;

/** Se o ponto é de pano, pela camada dele. */
const CLOTH = (['canvas', 'cloth'] as const).map((name) => `abs(vSurfaceLayer - ${surfaceLayer(name)}.0) < 0.5`).join(' || ');

/** Luz que entra pelo lado de trás. Sem sombra: a própria superfície faria a sua no lado visto. */
const FRAGMENT_TRANSLUCENCY = /* glsl */ `
{
  float through = max(-dot(normal, (viewMatrix * vec4(atmosphereSun, 0.0)).xyz), 0.0);
  reflectedLight.directDiffuse += surfaceTranslucency * through * atmosphereSunLight * BRDF_Lambert(diffuseColor.rgb);
}
`;

/** Faz um material simples mover os vértices como o da malha móvel. */
export function poseMaterial<M extends Material>(material: M, poses: Texture, kind: Posed = 'solid'): M {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.partPoses = { value: poses };
    shader.vertexShader = injectPose(shader.vertexShader, kind);
  };
  material.customProgramCacheKey = () => `${key}|posed-${kind}`;
  return material;
}

/** Que parte dos blocos aparece, no pontilhado: entre `low` e `high`, de 0 a 1. */
const dither = (low: string, high: string): string => /* glsl */ `
{
  ivec2 cell = ivec2(gl_FragCoord.xy / 2.0) & 3;
  int m = cell.x ^ cell.y;
  // Matriz de Bayer 4 × 4.
  int order = ((m & 1) << 3) | ((cell.y & 1) << 2) | (m & 2) | ((cell.y & 2) >> 1);
  float turn = (float(order) + 0.5) / 16.0;
  if (turn > ${high} || turn <= ${low}) discard;
}
`;

/**
 * Desfaz um material em pontilhado: fica só a faixa `sight` dos blocos. Duas malhas com faixas que se completam trocam de
 * lugar sem buraco. Só para o que é dos outros: o `discard` tira da GPU o descarte antecipado de pixels escondidos.
 */
export function ditherMaterial<M extends Material>(material: M, sight: { readonly value: Vector2 }): M {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.shipSight = sight;
    shader.fragmentShader = inject(shader.fragmentShader, 'common', 'uniform vec2 shipSight;', 'after');
    shader.fragmentShader = inject(shader.fragmentShader, 'clipping_planes_fragment', dither('shipSight.x', 'shipSight.y'), 'after');
  };
  material.customProgramCacheKey = () => `${key}|dither`;
  return material;
}

/** Profundidade no mapa de sombras. */
export const createPosedDepthMaterial = (poses: Texture, kind: Posed = 'solid'): MeshDepthMaterial => poseMaterial(new MeshDepthMaterial(), poses, kind);

/** Silhueta preta, para a máscara dos raios. */
export const createPosedMaskMaterial = (poses: Texture, kind: Posed = 'solid'): MeshBasicMaterial => poseMaterial(new MeshBasicMaterial({ color: 0x000000, fog: false }), poses, kind);

/**
 * Luz das luminárias do cômodo do lado visto da face. Sem sombra e sem o alcance de outra zona: a
 * luz não atravessa parede nem convés. Com todas apagadas, o laço não roda.
 */
const lampLight = (lamps: number, zones: number) => ({
  pars: /* glsl */ `
uniform vec4 surfaceLamps[${lamps}];
uniform vec2 surfaceLampZones[${zones}];
uniform vec3 surfaceLampLight;
uniform mat4 modelViewMatrix;
varying vec3 vShipPosition;
flat varying vec2 vSurfaceZones;
`,
  main: /* glsl */ `
{
  vec2 zone = surfaceLampZones[int((gl_FrontFacing ? vSurfaceZones.x : vSurfaceZones.y) + 0.5)];
  int first = int(zone.x + 0.5);
  int last = first + int(zone.y + 0.5);
  float lamplight = 0.0;
  for (int i = first; i < last; i++) {
    vec4 lamp = surfaceLamps[i];
    vec3 toLamp = lamp.xyz - vShipPosition;
    float d2 = dot(toLamp, toLamp);
    float fade = max(1.0 - d2 / (lamp.w * lamp.w), 0.0);
    // Meia-luz nas faces de lado, no lugar da luz que rebate nas paredes.
    float facing = dot(normal, normalize((modelViewMatrix * vec4(toLamp, 0.0)).xyz));
    facing = max(mix(facing, 1.0, surfaceTranslucency > 0.0 ? 0.5 : 0.25), 0.0);
    lamplight += facing * fade * fade / (1.0 + 0.3 * d2);
  }
  reflectedLight.indirectDiffuse += surfaceLampLight * lamplight * BRDF_Lambert(diffuseColor.rgb);
}
`,
});

const CROWD_VARYING = 'varying vec4 vCrowd;';

/** A luz da luminária mais perto, já somada na CPU: a do cômodo e do navio de cada um. Num cômodo, o sol não entra. */
const FRAGMENT_CROWD = /* glsl */ `
{
  float lamp = length(vCrowd.xyz);
  if (lamp > 0.0) {
    float facing = max(mix(dot(normal, (viewMatrix * vec4(vCrowd.xyz / lamp, 0.0)).xyz), 1.0, 0.25), 0.0);
    reflectedLight.indirectDiffuse += surfaceLampLight * lamp * facing * BRDF_Lambert(diffuseColor.rgb);
  }
}
`;
const FRAGMENT_CROWD_SUN = 'reflectedLight.directDiffuse *= smoothstep(0.05, 0.3, vSurfaceAo.x);';

/** Pinturas de `glowing`: tira a marca da tinta e acende a cor com a chama do lampião. */
const FRAGMENT_GLOW = /* glsl */ `
if (min(vColor.r, min(vColor.g, vColor.b)) > 1.02) {
  diffuseColor.rgb *= (vColor.rgb - 1.0) / vColor.rgb;
  totalEmissiveRadiance += diffuseColor.rgb * vPartLit * 1.8;
}
`;

const FRAGMENT_AO = /* glsl */ `
{
  // A oclusão do lado visto: o convés é também o teto do porão.
  float sky = gl_FrontFacing ? vSurfaceAo.x : vSurfaceAo.y;
  reflectedLight.indirectDiffuse *= mix(${AMBIENT_FLOOR}, 1.0, sky);
  reflectedLight.directDiffuse *= mix(1.0, smoothstep(0.05, 0.3, sky), surfaceSunOcclusion);
}
`;

function inject(source: string, chunk: string, code: string, mode: 'after' | 'replace'): string {
  const include = `#include <${chunk}>`;
  if (!source.includes(include)) throw new Error(`Shader sem ${include}`);
  return source.replace(include, mode === 'after' ? `${include}\n${code}` : code);
}

/**
 * Material Lambert que lê cor e normal da texture array do catálogo pela camada de cada
 * face. A cor do vértice tinge a textura (faixa e friso de cada navio). Dupla face: a
 * amurada e as velas não têm espessura. As normais vêm da geometria (planas ou suaves).
 */
export function createSurfaceMaterial(options: SurfaceMaterialOptions = {}): MeshLambertMaterial {
  const textures = options.textures ?? getSurfaceTextures();
  const { transparent = false, poses, sail = false, translucency = 0, mixed = false, crowd = false, lamps } = options;
  const onCloth = (code: string): string => (mixed ? `if (${CLOTH}) ${code.trim()}\n` : code);
  const material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, transparent, depthWrite: !transparent });
  // Sem isto, o Three.js desenha as faces de trás e as da frente em dois draw calls.
  material.forceSinglePass = true;
  const uniforms = {
    surfaceColorMap: { value: textures.color },
    surfaceNormalMap: { value: textures.normal },
    surfaceNormalScale: { value: options.normalScale ?? 1 },
    surfaceUvScale: { value: TEXELS_PER_METER / LAYER_SIZE },
    surfaceTranslucency: { value: translucency },
    ...SURFACE_LIGHTING,
    ...lamps,
    ...(lamps || crowd ? { surfaceLampLight: { value: LAMP_LIGHT } } : {}),
    ...(poses ? { partPoses: { value: poses } } : {}),
  };
  material.userData.surfaceUniforms = uniforms;

  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = inject(shader.vertexShader, 'common', VERTEX_PARS, 'after');
    shader.vertexShader = inject(shader.vertexShader, 'uv_vertex', VERTEX_MAIN, 'after');
    shader.vertexShader = inject(shader.vertexShader, 'project_vertex', 'vShipPosition = transformed;', 'after');
    if (poses) {
      if (sail) {
        shader.vertexShader = inject(shader.vertexShader, 'common', SLACK_VARYING, 'after');
        shader.fragmentShader = inject(shader.fragmentShader, 'common', SLACK_VARYING, 'after');
        shader.fragmentShader = inject(shader.fragmentShader, 'color_fragment', onCloth(FRAGMENT_SLACK), 'after');
        shader.vertexShader = inject(shader.vertexShader, 'common', SAIL_SURFACE_PARS, 'after');
        shader.vertexShader = shader.vertexShader.replace(VERTEX_MAIN, () => VERTEX_MAIN + SAIL_UV);
      }
      shader.vertexShader = inject(shader.vertexShader, 'beginnormal_vertex', (sail ? SAIL_NORMAL : '') + POSE_NORMAL, 'after');
      shader.vertexShader = injectPose(shader.vertexShader, sail ? 'sail' : 'solid');
      shader.vertexShader = inject(shader.vertexShader, 'begin_vertex', POSE_AO, 'after');
      shader.vertexShader = inject(shader.vertexShader, 'common', PART_VARYINGS, 'after');
      shader.fragmentShader = inject(shader.fragmentShader, 'common', PART_VARYINGS, 'after');
      shader.fragmentShader = inject(shader.fragmentShader, 'color_fragment', FRAGMENT_GLOW + FRAGMENT_PART_GLOW, 'after');
    }
    shader.fragmentShader = inject(shader.fragmentShader, 'common', FRAGMENT_PARS, 'after');
    shader.fragmentShader = inject(shader.fragmentShader, 'map_fragment', FRAGMENT_MAP, 'replace');
    shader.fragmentShader = inject(shader.fragmentShader, 'normal_fragment_maps', FRAGMENT_NORMAL, 'replace');
    if (translucency > 0) shader.fragmentShader = inject(shader.fragmentShader, 'lights_fragment_end', onCloth(FRAGMENT_TRANSLUCENCY), 'after');
    // Depois do anterior no código, e antes dele no shader: a luz que atravessa a vela fica.
    shader.fragmentShader = inject(shader.fragmentShader, 'lights_fragment_end', FRAGMENT_FACING, 'after');
    if (lamps) {
      const { pars, main } = lampLight(lamps.surfaceLamps.value.length, lamps.surfaceLampZones.value.length);
      shader.fragmentShader = inject(shader.fragmentShader, 'common', pars, 'after');
      shader.fragmentShader = inject(shader.fragmentShader, 'aomap_fragment', main, 'after');
    }
    if (crowd) {
      shader.vertexShader = inject(shader.vertexShader, 'common', CROWD_VARYING, 'after');
      shader.vertexShader = inject(shader.vertexShader, 'begin_vertex', 'vCrowd = poseTexel(4);', 'after');
      shader.fragmentShader = inject(shader.fragmentShader, 'common', `${CROWD_VARYING}\nuniform vec3 surfaceLampLight;`, 'after');
      shader.fragmentShader = inject(shader.fragmentShader, 'clipping_planes_fragment', dither('0.0', 'vCrowd.w'), 'after');
      shader.fragmentShader = inject(shader.fragmentShader, 'aomap_fragment', FRAGMENT_CROWD_SUN + FRAGMENT_CROWD, 'after');
    }
    // Depois no código, e antes no shader: a oclusão não escurece a luz das luminárias.
    shader.fragmentShader = inject(shader.fragmentShader, 'aomap_fragment', FRAGMENT_AO, 'after');
  };
  material.customProgramCacheKey = () => `surface-material${poses ? '-posed' : ''}${sail ? '-sail' : ''}${lamps ? '-lamps' : ''}${translucency > 0 ? '-translucent' : ''}${mixed ? '-mixed' : ''}${crowd ? '-crowd' : ''}`;
  return applyAtmosphere(material);
}
