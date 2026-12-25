import { DoubleSide, MeshLambertMaterial, type WebGLProgramParametersWithUniforms } from 'three';
import { getSurfaceTextures, type SurfaceTextures } from './surface-textures';
import { LAYER_SIZE, TEXELS_PER_METER } from './surfaces';

/** Atributo com a UV da face em metros (vec2). */
export const SURFACE_UV_ATTRIBUTE = 'surfaceUv';
/** Atributo com o índice da camada da superfície (float). */
export const SURFACE_LAYER_ATTRIBUTE = 'surfaceLayer';

export interface SurfaceMaterialOptions {
  /** Intensidade do normal map (1 = como gerado). */
  normalScale?: number;
  textures?: SurfaceTextures;
}

const VERTEX_PARS = /* glsl */ `
attribute vec2 ${SURFACE_UV_ATTRIBUTE};
attribute float ${SURFACE_LAYER_ATTRIBUTE};
uniform float surfaceUvScale;
varying vec2 vSurfaceUv;
flat varying float vSurfaceLayer;
`;

const VERTEX_MAIN = /* glsl */ `
vSurfaceUv = ${SURFACE_UV_ATTRIBUTE} * surfaceUvScale;
vSurfaceLayer = ${SURFACE_LAYER_ATTRIBUTE};
`;

const FRAGMENT_PARS = /* glsl */ `
uniform highp sampler2DArray surfaceColorMap;
uniform highp sampler2DArray surfaceNormalMap;
uniform float surfaceNormalScale;
varying vec2 vSurfaceUv;
flat varying float vSurfaceLayer;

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
  const material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const uniforms = {
    surfaceColorMap: { value: textures.color },
    surfaceNormalMap: { value: textures.normal },
    surfaceNormalScale: { value: options.normalScale ?? 1 },
    surfaceUvScale: { value: TEXELS_PER_METER / LAYER_SIZE },
  };
  material.userData.surfaceUniforms = uniforms;

  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = inject(shader.vertexShader, 'common', VERTEX_PARS, 'after');
    shader.vertexShader = inject(shader.vertexShader, 'uv_vertex', VERTEX_MAIN, 'after');
    shader.fragmentShader = inject(shader.fragmentShader, 'common', FRAGMENT_PARS, 'after');
    shader.fragmentShader = inject(shader.fragmentShader, 'map_fragment', FRAGMENT_MAP, 'replace');
    shader.fragmentShader = inject(shader.fragmentShader, 'normal_fragment_maps', FRAGMENT_NORMAL, 'replace');
  };
  material.customProgramCacheKey = () => 'surface-material';
  return material;
}
