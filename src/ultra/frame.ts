import { DepthTexture, HalfFloatType, RedFormat, SRGBColorSpace, UnsignedIntType, LessEqualCompare, LinearFilter, Vector2, WebGLRenderTarget, type Color, type Object3D, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { enrichMaterials } from '../lighting/atmosphere-material';
import type { Lighting } from '../lighting/lighting';
import { MIRROR_LAYER, type WaterPasses } from '../ocean/water-passes';
import type { FrameOutput, LitRoom } from '../viewer/stage';
import { Bloom } from './bloom';
import { createEnrichment } from './enrich';
import { Finish } from './finish';
import { Occlusion } from './occlusion';
import { DeepRays } from './rays';
import { SkyCube } from './sky-cube';

const SAMPLES = 4;
/** Raio da penumbra das sombras, em texels do mapa. */
const PENUMBRA = 3.5;
/** O que se espelha na água, além do navio do jogador, e de quantos em quantos quadros se procura o que chegou. */
const REFLECTED = new Set(['terrain', 'pieces', 'outposts', 'flora', 'crew', 'hull', 'sails', 'moving', 'mid', 'far']);
const REFLECT_EVERY = 30;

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
 * se soma além de 1 continua lá, e só a tela o corta. No alfa vai o que emite luz e o que é céu limpo (`OPEN_SKY`).
 */
export class UltraFrame implements FrameOutput {
  /** Enquanto os shaders se compilam, a imagem anterior fica na tela. */
  waiting = true;
  room: LitRoom | null = null;
  private readonly depths = new DepthTexture(1, 1, UnsignedIntType);
  private readonly target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, colorSpace: SRGBColorSpace, samples: SAMPLES, depthTexture: this.depths });
  private readonly sky = new SkyCube();
  private readonly occlusion = new Occlusion(this.depths);
  private readonly bloom = new Bloom(this.target.texture);
  private readonly rays: DeepRays;
  private readonly finish: Finish;
  private readonly size = new Vector2();
  private readonly penumbra: number;
  private frames = 0;
  private readonly reflected = new Set<Object3D>();

  constructor(private readonly stage: UltraStage, private readonly water: Pick<WaterPasses, 'deep' | 'mirror'>) {
    // É como o Three.js sabe que um alvo recebe a imagem final, com exposição e codificação de tela, e não luz linear.
    (this.target as { isXRRenderTarget?: boolean }).isXRRenderTarget = true;
    const { shadow } = stage.lighting.sun;
    this.penumbra = shadow.radius;
    shadow.radius = PENUMBRA;
    this.leanShadows();
    enrichMaterials(createEnrichment(this.sky.texture));
    const { rays } = stage.lighting;
    this.rays = new DeepRays(this.target.texture, rays);
    this.finish = new Finish({ scene: this.target.texture, occlusion: this.occlusion.texture, bloom: this.bloom.textures, rays: this.rays.texture, depths: this.depths }, rays.material.uniforms.color as { value: Color });
    water.deep = true;
  }

  set blur(on: boolean) {
    this.finish.blur = on;
  }

  /** Memória dos alvos: cor de 8 bytes e profundidade de 4 em cada amostra, mais a imagem já resolvida, com a profundidade. */
  get bytes(): number {
    const { width, height } = this.target;
    return width * height * (SAMPLES * 12 + 12) + this.water.mirror.width * this.water.mirror.height * 12 + this.sky.bytes + this.occlusion.bytes + this.bloom.bytes + this.rays.bytes;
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
    if (this.frames++ % REFLECT_EVERY === 0) this.reflect();
    this.sky.draw(renderer, this.skies());
    this.inTarget(() => renderer.render(scene, camera));
    this.occlusion.render(renderer, camera, width, height);
    this.bloom.render(renderer, camera, width, height);
    const shining = this.rays.render(renderer, camera, width, height);
    this.finish.prepare(camera, this.room, shining, renderer.toneMappingExposure);
    renderer.render(this.finish.mesh, camera);
  }

  dispose(): void {
    enrichMaterials(null);
    this.stage.lighting.sun.shadow.radius = this.penumbra;
    this.target.dispose();
    this.depths.dispose();
    this.sky.dispose();
    this.occlusion.dispose();
    this.bloom.dispose();
    this.rays.dispose();
    this.finish.dispose();
    this.water.deep = false;
    for (const part of this.reflected) part.layers.disable(MIRROR_LAYER);
  }

  /** Põe no espelho da água a costa, as construções e os navios dos outros, que vão e vêm com a distância. */
  private reflect(): void {
    for (const part of this.reflected) if (!part.parent) this.reflected.delete(part);
    for (const root of this.stage.scene.children) {
      root.traverse((object) => {
        if (REFLECTED.has(object.name)) object.traverse((part) => {
          if (part.layers.isEnabled(MIRROR_LAYER)) return;
          part.layers.enable(MIRROR_LAYER);
          this.reflected.add(part);
        });
      });
    }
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
