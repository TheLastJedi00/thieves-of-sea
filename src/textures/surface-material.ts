import { DoubleSide, MeshBasicMaterial, MeshDepthMaterial, MeshLambertMaterial, type Material, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import { applyAtmosphere } from '../lighting/atmosphere-material';
import { SURFACE_AO_ATTRIBUTE, SURFACE_AO_BACK_ATTRIBUTE, SURFACE_LAYER_ATTRIBUTE, SURFACE_UV_ATTRIBUTE } from '../core/mesh-builder';
import { getSurfaceTextures, type SurfaceTextures } from './surface-textures';
import { LAYER_SIZE, TEXELS_PER_METER } from './surfaces';

/**
 * Uniforms de luz comuns a todos os materiais de superfície. `surfaceSunOcclusion`: quanto a oclusão
 * também atenua a luz direta; 1 sem sombras (o sol atravessaria as paredes dos cômodos), 0 com elas.
 */
export const SURFACE_LIGHTING = { surfaceSunOcclusion: { value: 1 } };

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
  /** Parte da luz direta que atravessa a superfície e aparece do outro lado (velas), de 0 a 1. */
  translucency?: number;
}

const VERTEX_PARS = /* glsl */ `
attribute vec2 ${SURFACE_UV_ATTRIBUTE};
attribute float ${SURFACE_LAYER_ATTRIBUTE};
attribute float ${SURFACE_AO_ATTRIBUTE};
attribute float ${SURFACE_AO_BACK_ATTRIBUTE};
uniform float surfaceUvScale;
varying vec2 vSurfaceUv;
flat varying float vSurfaceLayer;
varying vec2 vSurfaceAo;
`;

const VERTEX_MAIN = /* glsl */ `
vSurfaceUv = ${SURFACE_UV_ATTRIBUTE} * surfaceUvScale;
vSurfaceLayer = ${SURFACE_LAYER_ATTRIBUTE};
vSurfaceAo = vec2(${SURFACE_AO_ATTRIBUTE}, ${SURFACE_AO_BACK_ATTRIBUTE});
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
`;

/** Destaque da peça na mira. */
const FRAGMENT_PART_GLOW = /* glsl */ `
totalEmissiveRadiance += diffuseColor.rgb * vPartGlow * 0.6;
`;

const SAIL_PARS = /* glsl */ `
attribute vec3 furledPosition;
`;

const SAIL_POSITION = /* glsl */ `
transformed = mix(furledPosition, transformed, poseTexel(3).y);
`;

const SAIL_SURFACE_PARS = /* glsl */ `
attribute vec3 furledNormal;
attribute vec2 furledUv;
`;

const SAIL_NORMAL = /* glsl */ `
objectNormal = normalize(mix(furledNormal, objectNormal, poseTexel(3).y));
`;

/** O pano que sobe leva a textura junto, sem esticar nem apertar os pixels. */
const SAIL_UV = /* glsl */ `
vSurfaceUv = mix(furledUv, surfaceUv, poseTexel(3).y) * surfaceUvScale;
`;

/** Posição da peça e da vela, igual em todos os materiais de uma malha móvel. */
function injectPose(vertexShader: string, sail: boolean): string {
  let source = inject(vertexShader, 'common', POSE_PARS + (sail ? SAIL_PARS : ''), 'after');
  // De trás para a frente: cada trecho entra logo depois do `include`.
  source = inject(source, 'begin_vertex', (sail ? SAIL_POSITION : '') + POSE_POSITION, 'after');
  return source;
}

const FRAGMENT_PARS = /* glsl */ `
uniform highp sampler2DArray surfaceColorMap;
uniform highp sampler2DArray surfaceNormalMap;
uniform float surfaceNormalScale;
uniform float surfaceTranslucency;
uniform float surfaceSunOcclusion;
varying vec2 vSurfaceUv;
flat varying float vSurfaceLayer;
varying vec2 vSurfaceAo;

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

/** Luz que entra pelo lado de trás. Sem sombra: a própria superfície faria a sua no lado visto. */
const FRAGMENT_TRANSLUCENCY = /* glsl */ `
{
  float through = max(-dot(normal, (viewMatrix * vec4(atmosphereSun, 0.0)).xyz), 0.0);
  reflectedLight.directDiffuse += surfaceTranslucency * through * atmosphereSunLight * BRDF_Lambert(diffuseColor.rgb);
}
`;

/** Faz um material simples mover os vértices como o da malha móvel. */
export function poseMaterial<M extends Material>(material: M, poses: Texture, sail = false): M {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.partPoses = { value: poses };
    shader.vertexShader = injectPose(shader.vertexShader, sail);
  };
  material.customProgramCacheKey = () => `${key}|posed${sail ? '-sail' : ''}`;
  return material;
}

/** Profundidade no mapa de sombras. */
export const createPosedDepthMaterial = (poses: Texture, sail = false): MeshDepthMaterial => poseMaterial(new MeshDepthMaterial(), poses, sail);

/** Silhueta preta, para a máscara dos raios. */
export const createPosedMaskMaterial = (poses: Texture, sail = false): MeshBasicMaterial => poseMaterial(new MeshBasicMaterial({ color: 0x000000, fog: false }), poses, sail);

/** Pinturas de `glowing`: tira a marca da tinta e acende a cor com a lanterna. */
const FRAGMENT_GLOW = /* glsl */ `
if (min(vColor.r, min(vColor.g, vColor.b)) > 1.02) {
  diffuseColor.rgb *= (vColor.rgb - 1.0) / vColor.rgb;
  totalEmissiveRadiance += diffuseColor.rgb * atmosphereLantern * 1.6;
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
  const { transparent = false, poses, sail = false, translucency = 0 } = options;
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
    ...(poses ? { partPoses: { value: poses } } : {}),
  };
  material.userData.surfaceUniforms = uniforms;

  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = inject(shader.vertexShader, 'common', VERTEX_PARS, 'after');
    shader.vertexShader = inject(shader.vertexShader, 'uv_vertex', VERTEX_MAIN, 'after');
    if (poses) {
      if (sail) {
        shader.vertexShader = inject(shader.vertexShader, 'common', SAIL_SURFACE_PARS, 'after');
        shader.vertexShader = shader.vertexShader.replace(VERTEX_MAIN, () => VERTEX_MAIN + SAIL_UV);
      }
      shader.vertexShader = inject(shader.vertexShader, 'beginnormal_vertex', (sail ? SAIL_NORMAL : '') + POSE_NORMAL, 'after');
      shader.vertexShader = injectPose(shader.vertexShader, sail);
      shader.vertexShader = inject(shader.vertexShader, 'begin_vertex', POSE_AO, 'after');
      shader.vertexShader = inject(shader.vertexShader, 'common', 'varying float vPartGlow;', 'after');
      shader.fragmentShader = inject(shader.fragmentShader, 'common', 'varying float vPartGlow;', 'after');
      shader.fragmentShader = inject(shader.fragmentShader, 'color_fragment', FRAGMENT_PART_GLOW, 'after');
    }
    shader.fragmentShader = inject(shader.fragmentShader, 'common', FRAGMENT_PARS, 'after');
    shader.fragmentShader = inject(shader.fragmentShader, 'map_fragment', FRAGMENT_MAP, 'replace');
    shader.fragmentShader = inject(shader.fragmentShader, 'normal_fragment_maps', FRAGMENT_NORMAL, 'replace');
    if (translucency > 0) shader.fragmentShader = inject(shader.fragmentShader, 'lights_fragment_end', FRAGMENT_TRANSLUCENCY, 'after');
    // Depois do anterior no código, e antes dele no shader: a luz que atravessa a vela fica.
    shader.fragmentShader = inject(shader.fragmentShader, 'lights_fragment_end', FRAGMENT_FACING, 'after');
    shader.fragmentShader = inject(shader.fragmentShader, 'aomap_fragment', FRAGMENT_AO, 'after');
    shader.fragmentShader = inject(shader.fragmentShader, 'color_fragment', FRAGMENT_GLOW, 'after');
  };
  material.customProgramCacheKey = () => `surface-material${poses ? '-posed' : ''}${sail ? '-sail' : ''}${translucency > 0 ? '-translucent' : ''}`;
  return applyAtmosphere(material);
}
