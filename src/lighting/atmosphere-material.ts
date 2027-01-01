import type { Material, WebGLProgramParametersWithUniforms } from 'three';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS } from './atmosphere-glsl';
import { LANDMARK_GLSL, LANDMARK_UNIFORMS } from './landmark-glsl';

const insert = (source: string, chunk: string, code: string, where: 'before' | 'after'): string => {
  const include = `#include <${chunk}>`;
  if (!source.includes(include)) throw new Error(`Shader sem ${include}`);
  return source.replace(include, () => (where === 'after' ? `${include}\n${code}` : `${code}\n${include}`));
};

export interface AtmosphereOptions {
  /** Material sem luzes: a cor é multiplicada pela luz média da cena. */
  unlit?: boolean;
  /** Condição em GLSL do que faz parte do marco do mapa: ali, o véu dele toma o lugar da névoa. */
  landmark?: string;
}

/**
 * Liga um material à atmosfera. A névoa entra em espaço linear, antes do tone mapping (a do
 * Three.js entra depois da conversão para sRGB e não combinaria com o céu). O shader ganha a
 * varying `vAtmosphereRay`, da câmera ao ponto, em eixos do mundo. Chamar depois de definir o
 * `onBeforeCompile` do próprio material.
 */
export function applyAtmosphere<M extends Material>(material: M, { unlit = false, landmark }: AtmosphereOptions = {}): M {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    compile.call(material, shader, renderer);
    Object.assign(shader.uniforms, ATMOSPHERE_UNIFORMS, landmark ? LANDMARK_UNIFORMS : {});
    shader.vertexShader = insert(shader.vertexShader, 'common', 'varying vec3 vAtmosphereRay;', 'after');
    // Vetor × matriz de rotação = pela inversa: do espaço da câmera para os eixos do mundo.
    shader.vertexShader = insert(shader.vertexShader, 'project_vertex', 'vAtmosphereRay = mvPosition.xyz * mat3(viewMatrix);', 'after');
    shader.fragmentShader = insert(shader.fragmentShader, 'common', `varying vec3 vAtmosphereRay;\n${ATMOSPHERE_GLSL}${landmark ? LANDMARK_GLSL : ''}`, 'after');
    if (shader.fragmentShader.includes('#include <lights_fragment_begin>')) {
      // Só a luz do astro passa pelas nuvens: a do céu e a das luminárias ficam.
      shader.fragmentShader = insert(shader.fragmentShader, 'lights_fragment_begin', 'atmosphereSunShare = atmosphereShadeAt(cameraPosition + vAtmosphereRay);\nreflectedLight.directDiffuse *= atmosphereSunShare;', 'after');
    }
    const lit = unlit ? 'gl_FragColor.rgb *= atmosphereFlatLight;\n' : '';
    const fogged = 'atmosphereFogged(gl_FragColor.rgb, vAtmosphereRay)';
    const seen = landmark ? `(${landmark}) ? landmarkFogged(gl_FragColor.rgb, vAtmosphereRay) : ${fogged}` : fogged;
    shader.fragmentShader = insert(shader.fragmentShader, 'tonemapping_fragment', `${lit}gl_FragColor.rgb = ${seen};`, 'before');
  };
  // O Three.js só distingue os programas pelo texto da função, que aqui é sempre o mesmo.
  material.customProgramCacheKey = () => `${key}|atmosphere${unlit ? '-unlit' : ''}${landmark ? '-landmark' : ''}`;
  return material;
}
