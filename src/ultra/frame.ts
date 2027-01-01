import { BufferGeometry, Float32BufferAttribute, HalfFloatType, LinearToneMapping, Mesh, NoBlending, ShaderChunk, ShaderMaterial, SRGBColorSpace, Vector2, WebGLRenderTarget, type Camera, type Object3D, type WebGLRenderer } from 'three';
import type { FrameOutput, Stage } from '../viewer/stage';

const SAMPLES = 4;

const CLAMPED = 'return saturate( toneMappingExposure * color );';
const OPEN = 'return toneMappingExposure * color;';

/** No alvo HDR, a cena leva só a exposição: o que passa de 1 fica para a curva do passe final. */
function openExposure(): void {
  const chunk = ShaderChunk.tonemapping_pars_fragment;
  if (chunk.includes(CLAMPED)) ShaderChunk.tonemapping_pars_fragment = chunk.replace(CLAMPED, OPEN);
  else if (!chunk.includes(OPEN)) throw new Error('O Three.js mudou o LinearToneMapping');
}

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D scene;
void main() {
  gl_FragColor = vec4(sRGBTransferEOTF(texture2D(scene, vUv)).rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Quadro do Ultra: a cena num alvo HDR com MSAA e um passe final com a curva do jogo. O alvo guarda a cor já na
 * codificação da tela, sem limite em 1: transparências, brilhos somados e bordas se misturam como nos outros níveis.
 */
export class UltraFrame implements FrameOutput {
  private readonly target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, colorSpace: SRGBColorSpace, samples: SAMPLES });
  private readonly finish = new Mesh(
    new BufferGeometry().setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)),
    new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { scene: { value: null } }, depthTest: false, depthWrite: false, blending: NoBlending }),
  );
  private readonly size = new Vector2();

  constructor() {
    openExposure();
    // É como o Three.js sabe que um alvo recebe a imagem final, com exposição e codificação de tela, e não luz linear.
    (this.target as { isXRRenderTarget?: boolean }).isXRRenderTarget = true;
    this.finish.material.uniforms.scene.value = this.target.texture;
    this.finish.frustumCulled = false;
  }

  /** Memória dos alvos: cor de 8 bytes e profundidade de 4 em cada amostra, mais a imagem já resolvida. */
  get bytes(): number {
    const { width, height } = this.target;
    return width * height * (SAMPLES * 12 + 8);
  }

  /** Compila a cena para o alvo enquanto a imagem anterior segue na tela. */
  async prepare({ renderer, scene, camera }: Stage): Promise<this> {
    await this.inTarget(renderer, () => renderer.compileAsync(scene, camera));
    return this;
  }

  render(renderer: WebGLRenderer, scene: Object3D, camera: Camera): void {
    renderer.getDrawingBufferSize(this.size);
    this.target.setSize(this.size.x, this.size.y);
    this.inTarget(renderer, () => renderer.render(scene, camera));
    const exposure = renderer.toneMappingExposure;
    renderer.toneMappingExposure = 1;
    try {
      renderer.render(this.finish, camera);
    } finally {
      renderer.toneMappingExposure = exposure;
    }
  }

  dispose(): void {
    this.target.dispose();
    this.finish.geometry.dispose();
    this.finish.material.dispose();
  }

  private inTarget<T>(renderer: WebGLRenderer, draw: () => T): T {
    const { toneMapping } = renderer;
    renderer.toneMapping = LinearToneMapping;
    renderer.setRenderTarget(this.target);
    try {
      return draw();
    } finally {
      renderer.setRenderTarget(null);
      renderer.toneMapping = toneMapping;
    }
  }
}

export const openUltra = (stage: Stage): Promise<FrameOutput> => {
  const frame = new UltraFrame();
  return frame.prepare(stage).catch((error: unknown) => {
    frame.dispose();
    throw error;
  });
};
