import { DoubleSide, MeshDepthMaterial, MeshLambertMaterial, type WebGLProgramParametersWithUniforms } from 'three';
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
  /** Gira cada vértice em torno do seu eixo vertical (`doorPivot`), pelo seu `doorAngle`. */
  swinging?: boolean;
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

/** Eixo do giro (x, z) e ângulo de cada vértice das portas. */
export const DOOR_PIVOT_ATTRIBUTE = 'doorPivot';
export const DOOR_ANGLE_ATTRIBUTE = 'doorAngle';

const SWING_PARS = /* glsl */ `
attribute vec2 ${DOOR_PIVOT_ATTRIBUTE};
attribute float ${DOOR_ANGLE_ATTRIBUTE};

/** Giro em Y, como o do Three.js. */
vec3 swing(vec3 v) {
  float s = sin(${DOOR_ANGLE_ATTRIBUTE});
  float c = cos(${DOOR_ANGLE_ATTRIBUTE});
  return vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x);
}
`;

const SWING_NORMAL = /* glsl */ `
objectNormal = swing(objectNormal);
`;

/** Só no material de cor: o de profundidade não tem oclusão. */
const SWING_AO = /* glsl */ `
// Aberta, a folha fica dentro do cômodo, e a face de fora escurece como ele.
vSurfaceAo *= 1.0 - abs(sin(${DOOR_ANGLE_ATTRIBUTE}));
`;

const SWING_POSITION = /* glsl */ `
{
  vec3 pivot = vec3(${DOOR_PIVOT_ATTRIBUTE}.x, 0.0, ${DOOR_PIVOT_ATTRIBUTE}.y);
  transformed = pivot + swing(transformed - pivot);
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

/** Profundidade das portas no mapa de sombras, com o mesmo giro de `swinging`. */
export function createSwingingDepthMaterial(): MeshDepthMaterial {
  const material = new MeshDepthMaterial();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.vertexShader = inject(shader.vertexShader, 'common', SWING_PARS, 'after');
    shader.vertexShader = inject(shader.vertexShader, 'begin_vertex', SWING_POSITION, 'after');
  };
  material.customProgramCacheKey = () => 'surface-depth-swinging';
  return material;
}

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
  const { transparent = false, swinging = false, translucency = 0 } = options;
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
  };
  material.userData.surfaceUniforms = uniforms;

  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = inject(shader.vertexShader, 'common', VERTEX_PARS, 'after');
    shader.vertexShader = inject(shader.vertexShader, 'uv_vertex', VERTEX_MAIN, 'after');
    if (swinging) {
      shader.vertexShader = inject(shader.vertexShader, 'common', SWING_PARS, 'after');
      shader.vertexShader = inject(shader.vertexShader, 'beginnormal_vertex', SWING_NORMAL, 'after');
      shader.vertexShader = inject(shader.vertexShader, 'begin_vertex', SWING_POSITION, 'after');
      shader.vertexShader = inject(shader.vertexShader, 'begin_vertex', SWING_AO, 'after');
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
  material.customProgramCacheKey = () => `surface-material${swinging ? '-swinging' : ''}${translucency > 0 ? '-translucent' : ''}`;
  return applyAtmosphere(material);
}
