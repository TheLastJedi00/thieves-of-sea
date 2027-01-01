import { BufferGeometry, Float32BufferAttribute, Mesh, NoBlending, ShaderMaterial, type IUniform } from 'three';

export const FULLSCREEN_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** Um triângulo que cobre a tela. */
export function fullscreen<M extends ShaderMaterial>(material: M): Mesh<BufferGeometry, M> {
  const mesh = new Mesh(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), material);
  mesh.frustumCulled = false;
  return mesh;
}

/** Um passe de tela inteira: escreve a cor como ela sai do shader. */
export const pass = (fragmentShader: string, uniforms: Record<string, IUniform>): Mesh<BufferGeometry, ShaderMaterial> =>
  fullscreen(new ShaderMaterial({ vertexShader: FULLSCREEN_VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: NoBlending }));
