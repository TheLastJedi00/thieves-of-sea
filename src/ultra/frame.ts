import { DepthTexture, HalfFloatType, NoBlending, RedFormat, ShaderMaterial, SRGBColorSpace, UnsignedIntType, LessEqualCompare, LinearFilter, Vector2, WebGLRenderTarget, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { enrichMaterials } from '../lighting/atmosphere-material';
import type { Lighting } from '../lighting/lighting';
import type { FrameOutput } from '../viewer/stage';
import { createEnrichment } from './enrich';
import { FULLSCREEN_VERTEX, fullscreen } from './fullscreen';
import { Occlusion } from './occlusion';
import { SkyCube } from './sky-cube';

const SAMPLES = 4;
/** Raio da penumbra das sombras, em texels do mapa. */
const PENUMBRA = 3.5;
/** Quanto a oclusão de tela escurece, no máximo: a dos vértices já faz a parte maior. */
const OCCLUSION = 0.6;

const FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D scene;
uniform sampler2D occlusion;
void main() {
  vec3 color = sRGBTransferEOTF(texture2D(scene, vUv)).rgb;
  // O que emite luz não escurece: a oclusão vale menos quanto mais clara a cor.
  float shade = mix(1.0, texture2D(occlusion, vUv).r, ${OCCLUSION});
  gl_FragColor = vec4(color * mix(shade, 1.0, smoothstep(0.7, 1.4, max(color.r, max(color.g, color.b)))), 1.0);
  #include <colorspace_fragment>
}
`;

/** O que o quadro do Ultra usa do palco. */
export interface UltraStage {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly lighting: Lighting;
}

/**
 * Quadro do Ultra: a cena num alvo de meia precisão com MSAA e um passe final. O alvo guarda a cor já com a curva e a
 * codificação da tela, como nos outros níveis, para transparências, brilhos somados e bordas se misturarem igual. O que
 * se soma além de 1, como os raios de sol, continua lá, e só a tela o corta.
 */
export class UltraFrame implements FrameOutput {
  /** Enquanto os shaders se compilam, a imagem anterior fica na tela. */
  waiting = true;
  private readonly depths = new DepthTexture(1, 1, UnsignedIntType);
  private readonly target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, colorSpace: SRGBColorSpace, samples: SAMPLES, depthTexture: this.depths });
  private readonly sky = new SkyCube();
  private readonly occlusion = new Occlusion(this.depths);
  private readonly finish = fullscreen(
    new ShaderMaterial({ vertexShader: FULLSCREEN_VERTEX, fragmentShader: FRAGMENT, uniforms: { scene: { value: this.target.texture }, occlusion: { value: this.occlusion.texture } }, depthTest: false, depthWrite: false, toneMapped: false, blending: NoBlending }),
  );
  private readonly size = new Vector2();
  private readonly penumbra: number;

  constructor(private readonly stage: UltraStage) {
    // É como o Three.js sabe que um alvo recebe a imagem final, com exposição e codificação de tela, e não luz linear.
    (this.target as { isXRRenderTarget?: boolean }).isXRRenderTarget = true;
    const { shadow } = stage.lighting.sun;
    this.penumbra = shadow.radius;
    shadow.radius = PENUMBRA;
    this.leanShadows();
    enrichMaterials(createEnrichment(this.sky.texture));
  }

  /** Memória dos alvos: cor de 8 bytes e profundidade de 4 em cada amostra, mais a imagem já resolvida, com a profundidade. */
  get bytes(): number {
    const { width, height } = this.target;
    return width * height * (SAMPLES * 12 + 12) + this.sky.bytes + this.occlusion.bytes;
  }

  /** Compila tudo para o alvo e para os renders auxiliares da água, e só então toma a tela. */
  async prepare(): Promise<this> {
    const { renderer, scene, camera } = this.stage;
    const plain = new WebGLRenderTarget(1, 1);
    try {
      const ready = [this.inTarget(() => renderer.compileAsync(scene, camera))];
      renderer.setRenderTarget(plain);
      ready.push(renderer.compileAsync(scene, camera));
      renderer.setRenderTarget(null);
      this.sky.draw(renderer, this.skies(), 6);
      await Promise.all(ready);
    } finally {
      plain.dispose();
    }
    this.waiting = false;
    return this;
  }

  render(): void {
    const { renderer, scene, camera } = this.stage;
    renderer.getDrawingBufferSize(this.size);
    const { x: width, y: height } = this.size;
    this.target.setSize(width, height);
    this.sky.draw(renderer, this.skies());
    this.inTarget(() => renderer.render(scene, camera));
    this.occlusion.render(renderer, camera, width, height);
    renderer.render(this.finish, camera);
  }

  dispose(): void {
    enrichMaterials(null);
    this.stage.lighting.sun.shadow.radius = this.penumbra;
    this.target.dispose();
    this.depths.dispose();
    this.sky.dispose();
    this.occlusion.dispose();
    this.finish.geometry.dispose();
    this.finish.material.dispose();
  }

  private skies() {
    const clouds = this.stage.scene.getObjectByName('clouds');
    return [this.stage.lighting.sky, ...(clouds ? [clouds] : [])];
  }

  /** O mapa de sombras do Three.js tem uma cor que ninguém lê: com 1 byte, ele cabe na memória do nível. */
  private leanShadows(): void {
    const { shadow } = this.stage.lighting.sun;
    const { x: size } = shadow.mapSize;
    shadow.map?.dispose();
    shadow.map = new WebGLRenderTarget(size, size, { format: RedFormat });
    const depths = new DepthTexture(size, size, UnsignedIntType);
    depths.compareFunction = LessEqualCompare;
    depths.minFilter = depths.magFilter = LinearFilter;
    shadow.map.depthTexture = depths;
  }

  private inTarget<T>(draw: () => T): T {
    const { renderer } = this.stage;
    renderer.setRenderTarget(this.target);
    try {
      return draw();
    } finally {
      renderer.setRenderTarget(null);
    }
  }
}
